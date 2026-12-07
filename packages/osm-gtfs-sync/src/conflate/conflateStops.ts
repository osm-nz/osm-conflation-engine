import type { OsmFeature, OsmPatch, OsmPatchFeature } from 'osm-api';
import {
  Alight,
  GTFSBool,
  LocationType,
  type RouteId,
  type ServiceId,
  type Stop,
  type StopId,
  type TripId,
  type VehicleType,
} from 'gtfs-types';
import type { SqlWorker } from 'gtfs-sqlite';
import type { NetworkConfig } from '../types/config.def.js';
import { distanceBetween, isInBbox } from '../helpers/geo.js';
import { createDiamond } from '../helpers/createDiamond.js';
import { TRIP_PERCENT_THRESHOLD } from '../config/_global.ts';
import type { Count, Merged } from '../types/general.def.js';
import {
  type BaseRole,
  getBaseRole,
  getChangesetTags,
  getOsmRef,
  getStopCode,
} from '../helpers/data.js';
import { hhmmss } from '../helpers/js.js';
import {
  NON_MEANINGFUL_TAGS,
  NON_MEANINGFUL_TAGS_RE,
  conflateStopTags,
  getAllPossibleNetworks,
} from './tags/conflateStopTags.js';
import type { GetTranslations } from './translations.ts';
import {
  type Departure,
  type Headway,
  type ScheduleTags,
  getHeadway,
  getScheduleByStopId,
  getScheduleTags,
  getTypicalWeek,
  loadCalendar,
} from './timetable/schedule.ts';
import { mergeHeadways } from './timetable/timetableHelpers.ts';

export enum Flags {
  None = 0,
  PickUp = 1 << 0,
  DropOff = 1 << 1,
  OnDemand = 1 << 2,
}

export const flagsToString = (
  flags: Flags,
  base: BaseRole,
):
  | `${BaseRole}${'' | '_on_demand'}${'' | '_exit_only' | '_entry_only'}`
  | undefined => {
  const extra = flags & Flags.OnDemand ? '_on_demand' : '';

  const type =
    flags & Flags.PickUp && flags & Flags.DropOff
      ? '' // normal, no suffix
      : flags & Flags.PickUp
        ? '_entry_only'
        : flags & Flags.DropOff
          ? '_exit_only'
          : undefined;

  // if there are 0 flags, then the stop allows neither
  // picking up, nor dropping off. This is a bit illogical,
  // but it occurs in the NZ-AKL feed. It means the service
  // doesn't actually stop here, and so it should not be included.
  if (type === undefined) return undefined;

  return `${base}${extra}${type}`;
};

export interface JourneyStop {
  stopId: StopId;
  flags: Flags;
}

type RawPatternStop = [
  //
  stopId: StopId,
  pickupType: Alight,
  dropOffType: Alight,
];

type RawPatternTrip = [
  tripId: TripId,
  serviceId: ServiceId,
  headsign: string | null,
  wheelchair: GTFSBool | null,
  bicycle: GTFSBool | null,
  startTime: string | null,
  endTime: string | null,
];

/**
 * A _Journey_ is not a concept that exists in GTFS. We use this
 * term to refer to a group of _Trips_ which share the same stopping
 * pattern. Mapping:
 *  - GTFS {@link Route} = OSM `route_master`
 *  - GTFS {@link Journey} = OSM `route`
 *  - GTFS {@link Trip} = _no osm equivilant_
 */
export interface Journey {
  tripIds: TripId[];
  headsigns: Set<string>;
  wheelchair: Set<GTFSBool>;
  bicycle: Set<GTFSBool>;
  stopIds: JourneyStop[];
  /** length of each trip in seconds */
  duration: number[];
  departures: Departure[];
  headway: Headway | undefined;
  schedule: ScheduleTags;
  /** true if common enough to be included in OSM */
  keep: boolean;
  match?: { rId: number };
}

export interface GtfsDetailedRoute {
  /** every route_id where the route_long_name = `.rln` (for translations) */
  rlnRouteIds: RouteId[];
  vehicleType: VehicleType;
  rsn: string;
  rln: string | undefined;
  colour: string | undefined;
  operators: string[];
  tripIds: Set<TripId>;
  journeys: Journey[];
  /** the schedule of the entire route (only use for PTv1) */
  schedule: ScheduleTags;
  ignore: boolean;
  match?: { PTv: 1 | 2; rId: number };
}

export interface FinalGTFSOutput {
  [rsn: string]: GtfsDetailedRoute;
}

function createPatchFile(config: NetworkConfig, comment: string): OsmPatch {
  return {
    type: 'FeatureCollection',
    features: [],
    changesetTags: {
      ...getChangesetTags(config),
      comment,
    },
  };
}

/**
 * if we find two stops in OSM with the same ref, then
 * determine the most likely match using a numeric ranking.
 */
function getRanking(config: NetworkConfig, existing: OsmFeature) {
  const network = existing.tags?.network?.split(';');
  const networkQId = existing.tags?.['network:wikidata']?.split(';');
  const refKey = getOsmRef('stop', config, existing.tags)!.key;
  // TODO: consider geolocation as a factor

  // explicit ref for this feed, can't get any better
  if (refKey.startsWith('gtfs:')) return 4;

  const expectedNetworks = new Set(getAllPossibleNetworks(config.networkName));
  const expectedNetworkWikidatas = new Set(
    getAllPossibleNetworks(config.networkWikidata),
  );
  if (networkQId?.some((qId) => expectedNetworkWikidatas.has(qId))) return 3;
  if (network?.some((name) => expectedNetworks.has(name))) return 2;

  // penalise if there is a network[:wikidata] with the wrong value
  if (network || networkQId) return 0;

  return 1;
}

export function getOsmStopsByRef(osmRaw: OsmFeature[], config: NetworkConfig) {
  const duplicateRefs: { [ref: string]: Set<string> } = {};
  const temporary: { [ref: string]: OsmFeature[] } = {};
  const osmRawByRef: { [stopCode: string]: OsmFeature } = {};

  for (const feature of osmRaw) {
    const role = getBaseRole(feature.tags);

    const ref = getOsmRef(
      role === 'entrance' ? 'entrance' : 'stop',
      config,
      feature.tags,
    ).value;
    if (role && ref) {
      temporary[ref] ||= [];
      temporary[ref].push(feature);
    }
  }

  for (const ref in temporary) {
    const stops = temporary[ref];
    if (stops.length === 1) {
      // easy
      osmRawByRef[ref] = stops[0];
    } else {
      // multiple matches. try to find the best one
      const withRanking = stops
        .map((stop) => ({
          stop,
          ranking:
            getRanking(config, stop) +
            (getBaseRole(stop.tags) === 'platform' ? 0.5 : 0),
        }))
        .toSorted((a, b) => b.ranking - a.ranking);

      if (withRanking[0].ranking === withRanking[1].ranking) {
        // we couldn't resolve the ambiguity, the 2 best candidates
        // have a equal probability. So we'll have to skip this stop,
        // and emit a warning later if we need it.
        duplicateRefs[ref] ||= new Set(stops.map((s) => s.type[0] + s.id));
      } else {
        // one of the duplicates is distinctly more likely than
        // the others, so use it
        osmRawByRef[ref] = withRanking[0].stop;
      }
    }
  }

  for (const stopCode in duplicateRefs) {
    delete temporary[stopCode];
  }

  return { osmRawByRef, duplicateRefs };
}

/**
 * This is straightforward, no relations to deal with.
 * Just looking at the tags on each node.
 */
export async function conflateStops(
  config: NetworkConfig,
  getTranslations: GetTranslations | undefined,
  osmRaw: OsmFeature[],
  comms: SqlWorker,
) {
  const warnings = new Set<string>();

  const allStops = await comms.exec<Stop>(/* sql */ 'SELECT * FROM stops');
  const allStopsById = Object.groupBy(allStops, (s) => s.stop_id);
  const allStopsByCode = Object.groupBy(allStops, (s) =>
    getStopCode(s, config),
  );

  // some columns are options, so we need to check if they exist in this feed first
  const cols = {
    st: await comms.getColumns('stop_times'),
    t: await comms.getColumns('trips'),
    r: await comms.getColumns('routes'),
  };

  const calendar = await loadCalendar(comms);

  const operatorsByRsn = Object.groupBy(
    await comms.exec<
      Merged<
        'route_id' | 'route_short_name' | 'route_long_name' | 'agency_name'
      >
    >(/* sql */ `
    SELECT DISTINCT
      a.agency_name,
      r.route_id,
      r.route_short_name,
      r.route_long_name
    FROM routes r
    LEFT JOIN agency a ON
      ${cols.r.has('agency_id') ? 'a.agency_id = r.agency_id OR' : ''}
      (SELECT count(*) FROM agency) = 1
    `),
    // r.agency_id is optional if the feed has exactly 1 agency.
    // in that case, we need to automatically match to the only
    // row in agency.txt
    (row) => row.route_short_name,
  );

  const _rawPatterns = await comms.exec<
    Merged<'route_short_name' | 'route_type' | 'route_color'> & {
      stops: Stringified<RawPatternStop[]>;
      trips: Stringified<RawPatternTrip[]>;
    }
  >(/* sql */ `
    WITH trip_patterns AS (
      SELECT
        st.trip_id,
        json_group_array(
          json_array(
            ${/** this is building {@link RawPatternStop} */ ''}
            st.stop_id,
            ${cols.st.has('pickup_type') ? `coalesce(CAST(nullif(st.pickup_type, '') AS INTEGER), ${Alight.AVAILABLE})` : Alight.AVAILABLE},
            ${cols.st.has('drop_off_type') ? `coalesce(CAST(nullif(st.drop_off_type, '') AS INTEGER), ${Alight.AVAILABLE})` : Alight.AVAILABLE}
          ) ORDER BY st.stop_sequence
        ) AS stops,
        json_group_array(
          coalesce(
            nullif(st.arrival_time, ''),
            nullif(st.departure_time, '')
          )
          ORDER BY st.stop_sequence
        ) AS times
      FROM stop_times st
      GROUP BY st.trip_id
    )
    SELECT
      ${cols.r.has('route_color') ? 'r.route_color,' : ''}
      r.route_short_name,
      r.route_type,
      p.stops,
      json_group_array(
        json_array(
          ${/** this is building {@link RawPatternTrip} */ ''}
          t.trip_id,
          t.service_id,
          ${cols.t.has('trip_headsign') ? 't.trip_headsign' : 'NULL'},
          ${cols.t.has('wheelchair_accessible') ? 't.wheelchair_accessible' : 'NULL'},
          ${cols.t.has('bikes_allowed') ? 't.bikes_allowed' : 'NULL'},
          p.times ->> '$[0]',
          p.times ->> '$[#-1]'
        )
      ) AS trips
    FROM trip_patterns p
    INNER JOIN trips t ON p.trip_id = t.trip_id
    INNER JOIN routes r ON t.route_id = r.route_id
    GROUP BY r.route_short_name, p.stops
  `);

  const gtfsRouteData: FinalGTFSOutput = {};

  /**
   * some trip_ids have the same stopping pattern, so
   * we group them all together by a "patternKey" which is just
   * the stop_ids concatenating in the correct order. We ignore
   * flags for this comparison, since we can can bitwise-merge
   * the flags later.
   */
  const patternsByRsn: {
    [rsn: string]: {
      [patternKey: string]: {
        stopIds: JourneyStop[];
        journey: Omit<Journey, 'stopIds' | 'keep' | 'headway' | 'schedule'>;
        isInFrequenciesTxt: boolean;
      };
    };
  } = {};

  for (const row of _rawPatterns) {
    const routes = operatorsByRsn[row.route_short_name]!;
    const rln = routes[0].route_long_name; // just take the first RLN

    gtfsRouteData[row.route_short_name] ||= {
      rlnRouteIds: routes
        .filter((route) => route.route_long_name === rln)
        .map((route) => route.route_id),
      rsn: row.route_short_name,
      rln,
      colour: row.route_color,
      operators: [
        ...new Set(
          operatorsByRsn[row.route_short_name]!.map(
            (item) => item.agency_name,
          ).filter(Boolean),
        ),
      ],
      vehicleType:
        config.overrideTransportModes?.[row.route_short_name] || row.route_type,
      tripIds: new Set<string>(),
      journeys: [],
      schedule: {},
      ignore: !!config.ignoreRoutes?.includes(row.route_short_name),
    };

    const rawStops = JSON.parse(row.stops);
    const sequence = rawStops.map(
      ([rawStopId, pickupType, dropOffType], index): JourneyStop => {
        const isOnDemand =
          dropOffType === Alight.MUST_CONTACT_DRIVER ||
          dropOffType === Alight.MUST_CONTACT_AGENCY ||
          pickupType === Alight.MUST_CONTACT_DRIVER ||
          pickupType === Alight.MUST_CONTACT_AGENCY;

        const isDropOff =
          dropOffType !== Alight.NOT_AVAILABLE &&
          // the first stop cannot be dropoff
          index !== 0;

        const isPickUp =
          pickupType !== Alight.NOT_AVAILABLE &&
          // the last stop cannot be pickup
          index !== rawStops.length - 1;

        let flags = Flags.None;
        if (isDropOff) flags |= Flags.DropOff;
        if (isPickUp) flags |= Flags.PickUp;
        if (isOnDemand) flags |= Flags.OnDemand;

        let stopId = rawStopId;

        const stop = allStopsById[rawStopId]?.[0];
        const overrideId =
          stop && config.ignoreStops?.[getStopCode(stop, config)];
        if (overrideId) {
          const override = allStopsByCode[overrideId]?.[0];
          if (override) {
            stopId = override.stop_id;
          } else {
            warnings.add(
              `Stop ${rawStopId} is overriden to be ${overrideId}, but there is no such stop`,
            );
          }
        }

        return { stopId, flags };
      },
    );

    const patternKey = sequence.map((stop) => stop.stopId).join('␞');

    patternsByRsn[row.route_short_name] ||= {};
    patternsByRsn[row.route_short_name][patternKey] ||= {
      stopIds: sequence.map((stop) => ({ ...stop, flags: Flags.None })),
      journey: {
        tripIds: [],
        headsigns: new Set(),
        wheelchair: new Set(),
        bicycle: new Set(),
        duration: [],
        departures: [],
      },
      isInFrequenciesTxt: false,
    };
    const pattern = patternsByRsn[row.route_short_name][patternKey];
    const { stopIds, journey } = pattern;

    // merge the flags together for each stop
    for (let i = 0; i < sequence.length; i++) {
      stopIds[i].flags |= sequence[i].flags;
    }

    const rawTrips = JSON.parse(row.trips);
    for (const rawTrip of rawTrips) {
      const [
        tripId,
        serviceId,
        headsign,
        wheelchair,
        bicycle,
        startTime,
        endTime,
      ] = rawTrip;
      gtfsRouteData[row.route_short_name].tripIds.add(tripId);

      journey.tripIds.push(tripId);
      if (headsign) journey.headsigns.add(headsign);
      journey.wheelchair.add(wheelchair || GTFSBool.NOT_SPECIFIED);
      journey.bicycle.add(bicycle || GTFSBool.NOT_SPECIFIED);
      if (calendar.tripIdsInFrequenciesTxt.has(tripId)) {
        pattern.isInFrequenciesTxt = true;
      }

      if (startTime && endTime) {
        const start = hhmmss.toSeconds(startTime);
        const end = hhmmss.toSeconds(endTime);
        const duration = end - start;
        if (duration) journey.duration.push(duration);
        journey.departures.push({ serviceId, start, end });
      }
    }
  }

  for (const rsn in gtfsRouteData) {
    const patterns = Object.values(patternsByRsn[rsn]);
    gtfsRouteData[rsn].journeys = patterns.map(
      ({ stopIds, journey, isInFrequenciesTxt: hasFrequencies }): Journey => {
        // less than TRIP_PERCENT_THRESHOLD% of trips stop here, so it must be a special
        // stop e.g. the night-bus version of the 82
        const keep =
          (journey.tripIds.length / gtfsRouteData[rsn].tripIds.size) * 100 >=
            TRIP_PERCENT_THRESHOLD || !!config.includeAllStops;

        const week =
          calendar.serviceCalendar && !hasFrequencies
            ? getTypicalWeek(journey.departures, calendar.serviceCalendar)
            : undefined;
        const headway = week && getHeadway(week);

        return {
          ...journey,
          stopIds,
          keep,
          headway,
          schedule: getScheduleTags(week, headway),
        };
      },
    );

    // for PTv1, schedule/interval is only supported for simple cases (one journey per direction)
    const keptJourneys = gtfsRouteData[rsn].journeys.filter((j) => j.keep);
    const week =
      calendar.serviceCalendar && !patterns.some((p) => p.isInFrequenciesTxt)
        ? getTypicalWeek(
            keptJourneys.flatMap((j) => j.departures),
            calendar.serviceCalendar,
          )
        : undefined;
    gtfsRouteData[rsn].schedule = getScheduleTags(
      week,
      keptJourneys.length <= 2
        ? mergeHeadways(keptJourneys.map((j) => j.headway))
        : undefined,
    );
  }

  const scheduleByStopId = await getScheduleByStopId(
    config,
    comms,
    calendar.serviceCalendar,
    calendar.tripIdsInFrequenciesTxt,
  );

  // store which stops are actually in use, so that we don't add disused ones.
  // also store the stop's mode of transport.
  const stopsInUse: { [stopId: StopId]: Set<VehicleType> } = {};
  for (const rsn in gtfsRouteData) {
    const totalTripIds = gtfsRouteData[rsn].journeys
      .map((journey) => journey.tripIds.length)
      .reduce((a, b) => a + b, 0);

    for (const journey of gtfsRouteData[rsn].journeys) {
      const isRegularTrip =
        (journey.tripIds.length / totalTripIds) * 100 >
          TRIP_PERCENT_THRESHOLD || config.includeAllStops;

      if (!isRegularTrip) continue;

      for (const stop of journey.stopIds) {
        // it's possible for multiple modes of transport to stop at the same stop
        // e.g. light rail/bus/school bus
        stopsInUse[stop.stopId] ||= new Set();
        stopsInUse[stop.stopId].add(gtfsRouteData[rsn].vehicleType);
      }
    }
  }

  const osmPatchMissing = createPatchFile(
    config,
    'Auto-add missing transit stops from GTFS data',
  );
  const osmPatchWrong = createPatchFile(
    config,
    'Auto-fix transit stops from GTFS data',
  );
  const osmPatchEntrancesMissing = createPatchFile(
    config,
    'Auto-add missing transit station entrances from GTFS data',
  );
  const osmPatchEntrancesWrong = createPatchFile(
    config,
    'Auto-fix transit station entrances from GTFS data',
  );
  const osmPatchDisused = createPatchFile(
    config,
    '[do not upload this diff, its just an FYI]',
  );

  config.ignoreStops ||= {};

  const { osmRawByRef, duplicateRefs } = getOsmStopsByRef(osmRaw, config);

  let skippedStops = 0;
  let skippedEntrances = 0;
  let totalEntrances = 0;

  for (const stopCode in allStopsByCode) {
    const osmItem = osmRawByRef[stopCode];

    // try to find the stopId that's acutally in use
    const gtfsItem =
      allStopsByCode[stopCode]!.find((s) => s.stop_id in stopsInUse) ||
      allStopsByCode[stopCode]![0];

    const isEntrance = gtfsItem.location_type === LocationType.ENTRANCE_EXIT;
    if (isEntrance) totalEntrances++;

    // don't import stops that the user wants to ignore
    if (stopCode in config.ignoreStops) continue;

    // if the stop is outside the user-defined bbox, skip it.
    if (
      config.bbox &&
      !isInBbox(config.bbox, gtfsItem.stop_lat!, gtfsItem.stop_lon!)
    ) {
      if (isEntrance) skippedEntrances++;
      else skippedStops++;
      continue;
    }

    const modeOfTransports = stopsInUse[gtfsItem.stop_id] || new Set();

    if (!modeOfTransports.size && !isEntrance) {
      // skip stops that are not used by any routes.
      // this is a design decision but also a technical
      // limitation because we need at least 1 route to
      // determine the mode of transport for the stop.
      osmPatchDisused.features.push({
        type: 'Feature',
        id: stopCode,
        geometry: {
          type: 'Point',
          coordinates: [+gtfsItem.stop_lon!, +gtfsItem.stop_lat!],
        },
        properties: { name: gtfsItem.stop_name!, ref: stopCode },
      });
      continue;
    }

    if (duplicateRefs[stopCode]) {
      warnings.add(
        `Skipping ${stopCode} because there are multiple matches in OSM (${[...duplicateRefs[stopCode]].join(', ')})`,
      );
      if (isEntrance) skippedEntrances++;
      else skippedStops++;
      continue;
    }

    const fallback: OsmPatchFeature = {
      type: 'Feature',
      id: stopCode,
      geometry: {
        type: 'Point',
        coordinates: [+gtfsItem.stop_lon!, +gtfsItem.stop_lat!],
      },
      properties: {
        ...conflateStopTags(
          config,
          getTranslations,
          {},
          modeOfTransports,
          gtfsItem,
          stopCode,
          scheduleByStopId[gtfsItem.stop_id],
          warnings,
        ),
      },
    };

    if (osmItem?.tags) {
      // this is a good start, the stop already exists in OSM.

      // skip non-nodes, we can't conflate them if anything is wrong
      if (osmItem.type !== 'node') {
        warnings.add(
          `can’t conflate non-node tagged as a stop: ${osmItem.type[0]}${osmItem.id}`,
        );
        continue;
      }

      // within 500m
      const osmItemIsPrettyClose =
        distanceBetween(
          +gtfsItem.stop_lat!,
          +gtfsItem.stop_lon!,
          osmItem.lat,
          osmItem.lon,
        ) < 400; // 400m is what the java research paper used

      if (osmItemIsPrettyClose) {
        const tagChanges = conflateStopTags(
          config,
          getTranslations,
          osmItem.tags,
          modeOfTransports,
          gtfsItem,
          stopCode,
          scheduleByStopId[gtfsItem.stop_id],
          warnings,
        );

        // no point editing a node just to "upgrade tags"
        const anyMeaningfulChanges =
          !!Object.keys(tagChanges).length &&
          !Object.keys(tagChanges).every(
            (tag) =>
              NON_MEANINGFUL_TAGS.has(tag) || NON_MEANINGFUL_TAGS_RE.test(tag),
          );

        if (anyMeaningfulChanges) {
          // some tags need changing
          (isEntrance ? osmPatchEntrancesWrong : osmPatchWrong).features.push({
            type: 'Feature',
            id: osmItem.type[0] + osmItem.id,
            geometry: {
              type: 'Polygon',
              coordinates: createDiamond({
                lat: osmItem.lat,
                lng: osmItem.lon,
              }),
            },
            properties: { __action: 'edit', ...tagChanges },
          });
        } else {
          // this stop is perfect
        }
      } else {
        // stop is too far away to conceively be the one we're looking for.
        // so suggest creating a new one
        (isEntrance ? osmPatchEntrancesMissing : osmPatchMissing).features.push(
          fallback,
        );
      }
    } else {
      // stop does not exist in OSM -> so suggest creating it
      (isEntrance ? osmPatchEntrancesMissing : osmPatchMissing).features.push(
        fallback,
      );
    }
  }

  const count: Count = {
    add: osmPatchMissing.features.length,
    edit: osmPatchWrong.features.length,
    skipped: skippedStops,
    total:
      Object.keys(allStopsByCode).length -
      osmPatchDisused.features.length -
      totalEntrances,
  };
  const entranceCount: Count = {
    add: osmPatchEntrancesMissing.features.length,
    edit: osmPatchEntrancesWrong.features.length,
    skipped: skippedEntrances,
    total: totalEntrances,
  };

  return {
    osmPatchMissing,
    osmPatchWrong,
    osmPatchDisused,
    gtfsRouteData,
    osmRawByRef,
    count,
    warnings,

    entranceCount,
    osmPatchEntrancesMissing,
    osmPatchEntrancesWrong,
  };
}
