import { HEADWAY_MAX_RATIO } from '../../config/_global.ts';
import type { Headway } from './schedule.ts';

export const CALENDAR_KEYS = <const>[
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];
export type Weekday = (typeof CALENDAR_KEYS)[number];

const OSM_WEEKDAYS: Record<Weekday, string> = {
  monday: 'Mo',
  tuesday: 'Tu',
  wednesday: 'We',
  thursday: 'Th',
  friday: 'Fr',
  saturday: 'Sa',
  sunday: 'Su',
};

/** groups adjacent weekdays to produce a format like `Mo-We,Fr,Sa` */
export function formatWeekdays(weekdays: Weekday[]) {
  const groups: Weekday[][] = [];
  for (const weekday of weekdays) {
    const lastGroup = groups.at(-1);
    const lastGroupsEnd = lastGroup?.at(-1);
    if (
      lastGroup &&
      lastGroupsEnd &&
      CALENDAR_KEYS.indexOf(weekday) ===
        CALENDAR_KEYS.indexOf(lastGroupsEnd) + 1
    ) {
      lastGroup.push(weekday);
    } else {
      groups.push([weekday]);
    }
  }
  return groups
    .flatMap((run) =>
      run.length > 2
        ? `${OSM_WEEKDAYS[run[0]]}-${OSM_WEEKDAYS[run.at(-1)!]}`
        : run.map((weekday) => OSM_WEEKDAYS[weekday]),
    )
    .join(',');
}

/** returns `undefined` if the range is too wide */
export function mergeHeadways(
  headways: (Headway | undefined)[],
): Headway | undefined {
  if (!headways.length || headways.some((h) => !h)) return undefined;

  const min = Math.min(...headways.map((h) => h![0]));
  const max = Math.max(...headways.map((h) => h![1]));

  if (max > HEADWAY_MAX_RATIO * min) return undefined;
  return [min, max];
}

/** generates the `interval` tag, in minutes */
export function formatInterval([min, max]: Headway) {
  // less than 5 mins difference between the shortest/longest headway,
  // probably caused by traffic. so use the average
  if (max - min < 5) {
    // round towards the nearest modulo-5, so that 44.5 and 45.5 become 45
    const avg = (min + max) / 2;
    const floor = Math.floor(avg);
    const ceil = Math.ceil(avg);
    if (!(floor % 5)) return `${floor}`;
    if (!(ceil % 5)) return `${ceil}`;
    return `${Math.round(avg)}`;
  }

  return `${min}-${max}`;
}
