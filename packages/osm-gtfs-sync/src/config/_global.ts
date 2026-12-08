// if less than this percentage of trips stop at a certain bus stop, we don't include that stop
// in the route relation, because it's so rarely serviced. e.g. 1 of 1000 trips of the 82 bus
// stops at the night-bus stops along ECB road.
// likewise with public bus routes that are extended as school bus routes twice a day.
export const TRIP_PERCENT_THRESHOLD = 10;

/**
 * percentage (0-1) for what proportion of dates need to have the same first and last
 * service of the day. (If too many days differ, then we can't generate `service_times=*`)
 */
export const SCHEDULE_PATTERN_THRESHOLD = 0.6;

/**
 * if the longest headway is >X times longer than the shortest headway, then abort.
 * (If the headway variation is too big, then we can't generate `interval=*`)
 */
export const HEADWAY_MAX_RATIO = 2;

/**
 * if there are only sporadic services with no pattern, then you can't claim
 * that there is an interval.
 */
export const MIN_DEPARTURES_PER_DAY = 4;

/**
 * if the opening_hours of two days differs by only X minutes, then both days will
 * be merged together, using min(start) - max(end). For example:
 * `Mo-Fr 06:01-22:59; Sa 06:00-23:01` would be merged into
 * `Mo-Sa 06:00-23:01`
 */
export const OPENING_HOURS_MERGE_THRESHOLD = 5;
