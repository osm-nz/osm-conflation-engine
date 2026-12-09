import { describe, expect, it } from 'vitest';
import type { Feature, LineString } from 'geojson';
import { mergeLineSegments } from '../mergeLineSegments.js';

const segment = (
  id: number,
  name: string,
  coordinates: [number, number][],
): Feature<LineString, { name: string }> => ({
  type: 'Feature',
  id,
  geometry: { type: 'LineString', coordinates },
  properties: { name },
});

describe(mergeLineSegments, () => {
  it('merges adjoining segments with the same key', () => {
    const result = mergeLineSegments(
      [
        segment(1, 'A St', [
          [0, 0],
          [0, 1],
        ]),
        segment(2, 'B St', [
          [0, 1],
          [1, 1],
        ]), // touches A St but has a different name
        segment(3, 'A St', [
          [0, 2],
          [0, 1],
        ]), // touches #1 at its end
        segment(4, 'A St', [
          [5, 5],
          [6, 6],
        ]), // same name, but somewhere else
        segment(5, '', [
          [0, 0],
          [0, 1],
        ]), // no key
      ],
      (f) => f.properties.name,
    );

    expect(result.map((f) => f.id)).toStrictEqual([1, 2, 4, 5]);
    expect(result[0]!.geometry).toStrictEqual({
      type: 'MultiLineString',
      coordinates: [
        [
          [0, 0],
          [0, 1],
        ],
        [
          [0, 2],
          [0, 1],
        ],
      ],
    });
    expect(result[1]!.geometry.type).toBe('LineString');
  });

  it('can customise the merged properties', () => {
    const [result] = mergeLineSegments(
      [
        segment(1, 'A St', [
          [0, 0],
          [0, 1],
        ]),
        segment(2, 'A St', [
          [0, 1],
          [0, 2],
        ]),
      ],
      (f) => f.properties.name,
      (segments) => ({ name: segments.map((s) => s.id).join(',') }),
    );
    expect(result!.properties).toStrictEqual({ name: '1,2' });
  });
});
