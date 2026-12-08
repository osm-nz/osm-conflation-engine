import { describe, expect, it } from 'vitest';
import { type TypicalWeek, getOpeningHours } from '../schedule.ts';
import { hhmmss } from '../../../helpers/js.ts';

const createDay = (start: string, end: string) => [
  {
    serviceId: 's1',
    start: hhmmss.toSeconds(start),
    end: hhmmss.toSeconds(end),
  },
];

describe(getOpeningHours, () => {
  it('works', () => {
    const week: TypicalWeek = {
      monday: [
        {
          serviceId: 's1',
          start: hhmmss.toSeconds('06:00:00'),
          end: hhmmss.toSeconds('22:00:00'),
        },
      ],
      tuesday: [
        {
          serviceId: 's1',
          start: hhmmss.toSeconds('06:05:00'),
          end: hhmmss.toSeconds('22:00:00'),
        },
      ],
    };
    expect(getOpeningHours(week)).toBe('Mo 06:00-22:00; Tu 06:05-22:00');
  });

  it('merges days if the timerange differs by <5 minutes', () => {
    const mofr = createDay('05:59:00', '23:57:00');
    const week: TypicalWeek = {
      monday: mofr,
      tuesday: mofr,
      wednesday: mofr,
      thursday: mofr,
      friday: mofr,
      saturday: createDay('07:01:00', '25:01:00'),
      sunday: createDay('07:03:00', '25:03:00'),
    };
    expect(getOpeningHours(week)).toBe('Mo-Fr 05:59-23:57; Sa,Su 07:01-01:03');
  });
});
