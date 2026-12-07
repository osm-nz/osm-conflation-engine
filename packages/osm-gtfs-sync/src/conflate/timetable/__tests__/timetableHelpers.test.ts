import { describe, expect, it } from 'vitest';
import {
  formatInterval,
  formatWeekdays,
  mergeHeadways,
} from '../timetableHelpers.ts';

describe(formatWeekdays, () => {
  it.each`
    input                                                                             | output
    ${['monday', 'tuesday']}                                                          | ${'Mo,Tu'}
    ${['monday', 'wednesday']}                                                        | ${'Mo,We'}
    ${['monday', 'tuesday', 'wednesday']}                                             | ${'Mo-We'}
    ${['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']} | ${'Mo-Su'}
    ${['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'sunday']}             | ${'Mo-Fr,Su'}
    ${['monday', 'tuesday', 'wednesday', 'friday', 'saturday']}                       | ${'Mo-We,Fr,Sa'}
  `('$input -> $output', ({ input, output }) => {
    expect(formatWeekdays(input)).toStrictEqual(output);
  });
});

describe(mergeHeadways, () => {
  it.each`
    input                    | output
    ${[[10, 15], [12, 20]]}  | ${[10, 20]}
    ${[[10, 15], [15, 30]]}  | ${undefined}
    ${[[10, 15], undefined]} | ${undefined}
    ${[]}                    | ${undefined}
  `('$input -> $output', ({ input, output }) => {
    expect(mergeHeadways(input)).toStrictEqual(output);
  });
});

describe(formatInterval, () => {
  it.each`
    input       | output
    ${[30, 30]} | ${'30'}
    ${[30, 31]} | ${'30'}
    ${[29, 30]} | ${'30'}
    ${[44, 45]} | ${'45'}
    ${[45, 46]} | ${'45'}
    ${[56, 60]} | ${'58'}
    ${[55, 60]} | ${'55-60'}
    ${[20, 30]} | ${'20-30'}
  `('$input -> $output', ({ input, output }) => {
    expect(formatInterval(input)).toBe(output);
  });
});
