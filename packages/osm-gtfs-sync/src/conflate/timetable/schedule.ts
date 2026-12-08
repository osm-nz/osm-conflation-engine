import {
  type Calendar,
  type CalendarDates,
  ExceptionType,
  type ServiceId,
  type StopId,
  type TripId,
} from 'gtfs-types';
import type { SqlWorker } from 'gtfs-sqlite';
import type { NetworkConfig } from '../../types/config.def.ts';
import {
  MIN_DEPARTURES_PER_DAY,
  OPENING_HOURS_MERGE_THRESHOLD,
  SCHEDULE_PATTERN_THRESHOLD,
} from '../../config/_global.ts';
import { hhmmss } from '../../helpers/js.ts';
import {
  CALENDAR_KEYS,
  type Weekday,
  formatInterval,
  formatWeekdays,
  mergeHeadways,
} from './timetableHelpers.ts';

export type ServiceCalendar = {
  [P in Weekday]?: Set<ServiceId>[];
};

export interface Departure {
  serviceId: ServiceId;
  /** seconds since midmight, can be >24 hours */
  start: number;
  /** seconds since midmight, can be >24 hours */
  end: number;
}

export type TypicalWeek = {
  [P in Weekday]?: Departure[] | undefined;
};

/** in minutes */
export type Headway = [min: number, max: number];

export interface ScheduleTags {
  service_times?: string;
  interval?: string;
}

function parseDate(yyyymmdd: string) {
  return +new Date(
    `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}T00:00:00Z`,
  );
}

function getWeekday(ms: number): Weekday {
  return CALENDAR_KEYS[(new Date(ms).getUTCDay() + 6) % 7];
}

/** groups by weekday instead of by absolute day */
export function parseCalendarTables(
  calendar: Calendar[],
  calendarDates: CalendarDates[],
): ServiceCalendar | undefined {
  const allDates = [
    ...calendar.flatMap((row) => [row.start_date, row.end_date]),
    ...calendarDates.map((row) => row.date),
  ].map(parseDate);
  if (!allDates.length) return undefined;

  const feedStart = Math.min(...allDates);
  const feedEnd = Math.min(
    Math.max(...allDates),
    feedStart + 365 * 24 * 60 * 60 * 1000, // max 1 year for ridiculously long feeds
  );

  const servicesByDate: Record<number, Set<ServiceId>> = {};
  for (let ms = feedStart; ms <= feedEnd; ms += 24 * 60 * 60 * 1000) {
    servicesByDate[ms] = new Set();
  }

  for (const row of calendar) {
    const start = Math.max(feedStart, parseDate(row.start_date));
    const end = Math.min(feedEnd, parseDate(row.end_date));
    for (let ms = start; ms <= end; ms += 24 * 60 * 60 * 1000) {
      if (+row[getWeekday(ms)] === 1) {
        servicesByDate[ms] ||= new Set();
        servicesByDate[ms].add(row.service_id);
      }
    }
  }

  for (const row of calendarDates) {
    const services = servicesByDate[parseDate(row.date)];
    if (!services) continue; // outside the window

    if (+row.exception_type === ExceptionType.SERVICE_ADDED) {
      services.add(row.service_id);
    } else if (+row.exception_type === ExceptionType.SERVICE_REMOVED) {
      services.delete(row.service_id);
    }
  }

  const byWeekday: ServiceCalendar = {};
  for (const [ms, services] of Object.entries(servicesByDate)) {
    byWeekday[getWeekday(+ms)] ||= [];
    byWeekday[getWeekday(+ms)]!.push(services);
  }

  // the feed covers less than a week, so we can't determine a weekly pattern
  if (Object.keys(byWeekday).length < 7) return undefined;

  return byWeekday;
}

export async function loadCalendar(comms: SqlWorker) {
  const hasCalendar = !!(await comms.getColumns('calendar')).size;
  const hasCalendarDates = !!(await comms.getColumns('calendar_dates')).size;
  const hasFrequencies = !!(await comms.getColumns('frequencies')).size;

  const calendar = hasCalendar
    ? await comms.exec<Calendar>(/* sql */ 'SELECT * FROM calendar')
    : [];
  const calendarDates = hasCalendarDates
    ? await comms.exec<CalendarDates>(/* sql */ 'SELECT * FROM calendar_dates')
    : [];

  // we don't support frequencies.txt yet, so skip all those trip_ids
  const tripIdsInFrequenciesTxt = new Set(
    hasFrequencies
      ? await comms
          .exec<{ trip_id: TripId }>(
            /* sql */ 'SELECT DISTINCT trip_id FROM frequencies',
          )
          .then((r) => r.map((row) => row.trip_id))
      : [],
  );

  return {
    serviceCalendar: parseCalendarTables(calendar, calendarDates),
    tripIdsInFrequenciesTxt,
  };
}

/** returns `undefined` if there is no clear pattern */
export function getTypicalWeek(
  departures: Departure[],
  serviceCalendar: ServiceCalendar,
): TypicalWeek | undefined {
  const byService: Record<
    ServiceId,
    { first: number; last: number; departures: Departure[] }
  > = {};
  for (const departure of departures) {
    const existing = byService[departure.serviceId];
    if (existing) {
      existing.first = Math.min(existing.first, departure.start);
      existing.last = Math.max(existing.last, departure.end);
      existing.departures.push(departure);
    } else {
      byService[departure.serviceId] = {
        first: departure.start,
        last: departure.end,
        departures: [departure],
      };
    }
  }

  const week: TypicalWeek = {};
  for (const _weekday in serviceCalendar) {
    const weekday = <Weekday>_weekday;
    const dates = serviceCalendar[weekday]!;
    const counts: {
      [key: string]: { count: number; activeServices: ServiceId[] };
    } = {};
    for (const services of dates) {
      let first = Infinity;
      let last = -Infinity;
      const activeServices: ServiceId[] = [];
      for (const serviceId in byService) {
        const service = byService[serviceId];
        if (services.has(serviceId)) {
          first = Math.min(first, service.first);
          last = Math.max(last, service.last);
          activeServices.push(serviceId);
        }
      }

      const key = activeServices.length ? `${first}-${last}` : 'none';
      counts[key] ||= { count: 0, activeServices };
      counts[key].count++;
    }

    const mode = Object.values(counts).toSorted((a, b) => b.count - a.count)[0];

    // no clear pattern for this weekday
    if (mode.count < SCHEDULE_PATTERN_THRESHOLD * dates.length) {
      return undefined;
    }

    week[weekday] = mode.activeServices.length
      ? mode.activeServices.flatMap(
          (serviceId) => byService[serviceId].departures,
        )
      : undefined;
  }

  return week;
}

/** generates the `service_times` tag, from the first departure to the last arrival */
export function getOpeningHours(week: TypicalWeek): string | undefined {
  const spans: Partial<Record<Weekday, [number, number] | undefined>> = {};
  for (const weekday of CALENDAR_KEYS) {
    if (!week[weekday]) continue;
    spans[weekday] = [
      Math.min(...week[weekday].map((d) => d.start)),
      Math.max(...week[weekday].map((d) => d.end)),
    ];
  }

  if (!Object.keys(spans).length) return undefined;

  // for now, skip if any service starts after midnight, or if the service runs 24/7.
  const hasLateNightServices = Object.values(spans).some(
    ([start, end]) => start >= 24 * 60 * 60 || end - start >= 24 * 60 * 60,
  );
  if (hasLateNightServices) return undefined;

  // group together days which have almost identical opening hours
  const groups: { start: number; end: number; weekdays: Weekday[] }[] = [];
  for (const [_weekday, span] of Object.entries(spans)) {
    const weekday = <Weekday>_weekday;
    if (!span) continue;
    const [start, end] = span;
    const group = groups.find(
      (g) =>
        Math.abs(g.start - start) < OPENING_HOURS_MERGE_THRESHOLD * 60 &&
        Math.abs(g.end - end) < OPENING_HOURS_MERGE_THRESHOLD * 60,
    );
    if (group) {
      group.start = Math.min(group.start, start);
      group.end = Math.max(group.end, end);
      group.weekdays.push(weekday);
    } else {
      groups.push({ start, end, weekdays: [weekday] });
    }
  }

  return groups
    .map(({ start, end, weekdays }) => {
      const time = `${hhmmss.fromSeconds(start, true)}-${hhmmss.fromSeconds(end > 24 * 60 * 60 ? end - 24 * 60 * 60 : end, true)}`;
      return weekdays.length === 7
        ? time
        : `${formatWeekdays(weekdays)} ${time}`;
    })
    .join('; ');
}

function percentile(arr: number[], p: number) {
  const sorted = arr.toSorted((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

export function getHeadway(week: TypicalWeek): Headway | undefined {
  const headways: Headway[] = [];
  for (const departures of Object.values(week)) {
    if (!departures) continue;
    if (departures.length < MIN_DEPARTURES_PER_DAY) return undefined;

    const starts = departures.map((d) => d.start).toSorted((a, b) => a - b);
    const gaps = starts
      .slice(1)
      .map((start, index) => Math.round((start - starts[index]) / 60));

    const min = Math.max(1, percentile(gaps, 0.1));
    const max = Math.max(min, percentile(gaps, 0.9));
    headways.push([min, max]);
  }
  return mergeHeadways(headways);
}

export function getScheduleTags(
  week: TypicalWeek | undefined,
  headway: Headway | undefined,
): ScheduleTags {
  const tags: ScheduleTags = {};
  const openingHours = week && getOpeningHours(week);
  if (openingHours) tags.service_times = openingHours;
  if (headway) tags.interval = formatInterval(headway);
  return tags;
}

/**
 * calculate `service_times=*` and `interval=*` for every **stop**
 * (based on every route that stops there).
 */
export async function getScheduleByStopId(
  config: NetworkConfig,
  comms: SqlWorker,
  serviceCalendar: ServiceCalendar | undefined,
  tripIdsInFrequenciesTxt: Set<TripId>,
) {
  const scheduleByStopId: { [stopId: StopId]: ScheduleTags } = {};
  if (!serviceCalendar) return scheduleByStopId;

  const rows = await comms.exec<{
    stop_id: StopId;
    service_id: ServiceId;
    times: Stringified<string[]>;
    isInFrequenciesTxt: 0 | 1;
  }>(
    /* sql */ `
      SELECT
        st.stop_id,
        t.service_id,
        json_group_array(coalesce(nullif(st.departure_time, ''), nullif(st.arrival_time, ''))) AS times,
        ${tripIdsInFrequenciesTxt.size ? 'max(st.trip_id IN (SELECT trip_id FROM frequencies))' : '0'} AS isInFrequenciesTxt

      FROM stop_times st
      INNER JOIN trips t ON st.trip_id = t.trip_id
      INNER JOIN routes r ON t.route_id = r.route_id

      WHERE
        coalesce(nullif(st.departure_time, ''), nullif(st.arrival_time, '')) IS NOT NULL
        AND r.route_short_name NOT IN (${(config.ignoreRoutes || []).map(() => '?').join(', ')})

      GROUP BY st.stop_id, t.service_id
    `,
    { bind: config.ignoreRoutes || [] }, // TODO: why?
  );

  const departuresByStopId: { [stopId: StopId]: Departure[] } = {};
  const stopsWithFrequencies = new Set<StopId>();
  for (const row of rows) {
    if (row.isInFrequenciesTxt) stopsWithFrequencies.add(row.stop_id);

    departuresByStopId[row.stop_id] ||= [];
    for (const time of JSON.parse(row.times)) {
      const seconds = hhmmss.toSeconds(time);
      departuresByStopId[row.stop_id].push({
        serviceId: row.service_id,
        start: seconds,
        end: seconds,
      });
    }
  }

  for (const stopId in departuresByStopId) {
    if (stopsWithFrequencies.has(stopId)) continue; // skip, to complicated

    const week = getTypicalWeek(departuresByStopId[stopId], serviceCalendar);
    scheduleByStopId[stopId] = getScheduleTags(week, week && getHeadway(week));
  }

  return scheduleByStopId;
}
