import {
  LocationType,
  type Stop,
  TranslationsTableName,
  VehicleType,
  WheelchairBoardingType,
} from 'gtfs-types';
import type { Tags } from 'osm-api';
import type { Network, NetworkConfig } from '../../types/config.def.js';
import { getStopTagsForTransportMode } from '../../helpers/tagging.js';
import { getBaseRole, getOsmRef } from '../../helpers/data.js';
import type { GetTranslations } from '../translations.ts';
import type { ScheduleTags } from '../timetable/schedule.ts';
import { deleteIgnoredTags } from './tagHelpers.js';
import { conflateName } from './conflateName.ts';

// no point editting a node if it's purely to edit these tags
export const NON_MEANINGFUL_TAGS = new Set([
  'name',
  'official_name',
  'network',
  'network:wikidata',
  'network:wikipedia',
  'operator',
  'operator:wikidata',
  'operator:wikipedia',
  'public_transport',
  'bus',
  'service_times',
  'interval',
  // crap that we remove:
  'gtfs:feed',
  'gtfs:id',
  'gtfs:name',
  'gtfs:stop_id',
]);
export const NON_MEANINGFUL_TAGS_RE = /^(official_)?name:(.+)$/i;

export const transformName = (name: string) =>
  // TODO: this should be moved into the respective config files
  name
    .replace(' Train Station', '')
    .replace(' Ferry Terminal', '')
    .replace(/ \(school stop\)/, '') // Metlink
    .replace(/ ?\(hail(2| and )ride\)$/, ''); // BUSIT Waikato and Metlink

/**
 * run on both the OSM and GTFS name before comparison, so that
 * simple things like whitespace doesn't get flagged as different names.
 */
export const normalizeName = (name: string | undefined) =>
  name
    ?.normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .replace(' ', '')
    .trim();

export function getNetwork(
  network: Network,
  gtfsModeOfTransports: Iterable<VehicleType>,
): string {
  if (typeof network === 'string') return network;

  const match = [...gtfsModeOfTransports]
    .map((mode) => network[mode])
    .find(Boolean);
  return match || network.__default;
}
export function getAllPossibleNetworks(network: Network): string[] {
  return typeof network === 'string' ? [network] : Object.values(network);
}

export function conflateStopTags(
  config: NetworkConfig,
  getTranslations: GetTranslations | undefined,
  tags: Tags,
  gtfsModeOfTransports: Set<VehicleType>,
  gtfsItem: Stop,
  gtfsStopCode: string,
  schedule: ScheduleTags | undefined,
  warnings: Set<string>,
) {
  const tagChanges: Tags = {};

  const isEntrance = gtfsItem.location_type === LocationType.ENTRANCE_EXIT;

  // 0. check the ref tag. Pointless, but included for consistency
  const { key: refKey, value: ref } = getOsmRef(
    isEntrance ? 'entrance' : 'stop',
    config,
    tags,
  );
  if (ref !== gtfsStopCode) tagChanges[refKey] = gtfsStopCode;

  // 1. ensure base tags are defined
  const baseTags: Tags = {};
  for (const modeOfTransport of gtfsModeOfTransports) {
    Object.assign(
      baseTags,
      getStopTagsForTransportMode(modeOfTransport, warnings),
    );
  }
  for (const [key, value] of Object.entries(baseTags)) {
    if (tags[key] !== value) {
      // don't try to add highway=bus_stop if it's mising
      // but if we're creating a brand new feature, then do add highway=bus_stop
      if (key === 'highway' && !!Object.keys(tags).length) continue;

      tagChanges[key] = value;
    }
  }

  // 1a. special case for school_bus-only stops
  if (
    gtfsModeOfTransports.size === 1 &&
    gtfsModeOfTransports.has(VehicleType.SCHOOL_BUS)
  ) {
    if (tags.access !== 'no') tagChanges.access = 'no';
    if (tags.school_bus !== 'designated') tagChanges.school_bus = 'designated';
  } else {
    // if this stop is not school_bus-only, then remove any school_bus tags.
    if (tags.school_bus === 'designated') {
      tagChanges.access = '🗑️';
      tagChanges.school_bus = '🗑️';
    }
  }

  // 1b. different logic for entrances:
  if (isEntrance && getBaseRole(tags) !== 'entrance') {
    // it's supposed to be an entrance, but it has no entrance-like tags.
    // therefore, make an arbitrary choice for an entrance tag, as
    // a default suggestion. the user can change this of course.
    tagChanges.railway = 'subway_entrance';
  }

  // 2. add NSI tags for network
  const expectedNetworkName = getNetwork(
    config.networkName,
    gtfsModeOfTransports,
  );
  const expectedNetworkWikidata = getNetwork(
    config.networkWikidata,
    gtfsModeOfTransports,
  );

  if (!isEntrance && !tags.network?.split(';').includes(expectedNetworkName)) {
    tagChanges.network = tags.network
      ? `${tags.network};${expectedNetworkName}`
      : expectedNetworkName;
  }
  if (
    !isEntrance &&
    expectedNetworkWikidata &&
    !tags['network:wikidata']?.split(';').includes(expectedNetworkWikidata)
  ) {
    tagChanges['network:wikidata'] = tags['network:wikidata']
      ? `${tags['network:wikidata']};${expectedNetworkWikidata}`
      : expectedNetworkWikidata;
  }

  // 3. delete spammy NSI tags
  if (tags['network:wikipedia']) tagChanges['network:wikipedia'] = '🗑️';
  if (tags['operator:wikipedia']) tagChanges['operator:wikipedia'] = '🗑️';
  if (tags['brand:wikipedia']) tagChanges['brand:wikipedia'] = '🗑️';

  // 4. delete redundant operator tags that duplicate the network tag
  if (tags.operator === expectedNetworkName) tagChanges.operator = '🗑️';
  if (
    expectedNetworkWikidata &&
    tags['operator:wikidata'] === expectedNetworkWikidata
  ) {
    tagChanges['operator:wikidata'] = '🗑️';
  }

  // 5. sync name/official_name
  const translations = getTranslations?.(
    TranslationsTableName.STOPS,
    'stop_name',
    gtfsItem.stop_id,
    gtfsItem.stop_name,
  );

  const gtfsName = gtfsItem.stop_name && transformName(gtfsItem.stop_name);
  if (gtfsName) {
    const nameDiff = conflateName(config, tags, gtfsName, translations);
    Object.assign(tagChanges, nameDiff);
  }

  // 6. sync local_ref. We also accept loc_ref, but not both
  //    For entrances it's different, they use `ref` for the local ref.
  const preferredLocalKey = isEntrance ? 'ref' : 'local_ref';
  const fallbackLocalKey = 'loc_ref';
  if (
    gtfsItem.platform_code &&
    (tags[preferredLocalKey] || tags[fallbackLocalKey]) !==
      gtfsItem.platform_code
  ) {
    tagChanges[preferredLocalKey] = gtfsItem.platform_code;
  }
  if (tags[fallbackLocalKey] && tags[preferredLocalKey]) {
    tagChanges[fallbackLocalKey] = '🗑️';
  }

  // 7. delete tags that duplicate each other
  const finalishTags = { ...tags, ...tagChanges };
  if (finalishTags.ref && finalishTags.ref === finalishTags.local_ref) {
    tagChanges.local_ref = '🗑️';
  }
  if (gtfsName && finalishTags.ref && finalishTags.ref === finalishTags.name) {
    tagChanges.name = gtfsName;
    if (finalishTags.official_name) tagChanges.official_name = '🗑️';
  }
  if (finalishTags.name && finalishTags.name === finalishTags.official_name) {
    tagChanges.official_name = '🗑️';
  }

  // 8. delete spammy tags from previous imports
  //    gtfs:* is useless, but gtfs:*:* is okay,
  //    since it's feed-specific information.
  for (const key in tags) {
    if (key.startsWith('gtfs:') && key.split(':').length <= 2) {
      tagChanges[key] = '🗑️';
    }
  }

  // 9. sync wheelchair=*
  if (
    gtfsItem.wheelchair_boarding === WheelchairBoardingType.ACCESSIBLE &&
    tags.wheelchair !== 'yes'
  ) {
    tagChanges.wheelchair = 'yes';
  }
  if (
    gtfsItem.wheelchair_boarding === WheelchairBoardingType.NOT_ACCESSIBLE &&
    tags.wheelchair !== 'no'
  ) {
    tagChanges.wheelchair = 'no';
  }

  // 10. sync service_times & interval, skip if the stop is serviced by
  //     multiple networks (bc then we don't know the overall timetable)
  if (
    !isEntrance &&
    !((tagChanges.network || tags.network)?.split(';').length > 1)
  ) {
    for (const [key, value] of Object.entries(schedule || {})) {
      if (value && tags[key] !== value) {
        tagChanges[key] = value;
      }
    }
  }

  deleteIgnoredTags(config, tagChanges);
  return tagChanges;
}
