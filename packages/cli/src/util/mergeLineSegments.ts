import type {
  Feature,
  GeoJsonProperties,
  LineString,
  MultiLineString,
} from 'geojson';
import { DisjointSet } from '../common/DisjointSet.js';
import { getCoordKey } from '../common/geo.js';

type LineFeature<P extends GeoJsonProperties> = Feature<
  LineString | MultiLineString,
  P
>;

/**
 * Some datasets split a street at each junction, which is a bit
 * unhelpful. We want to merge it into a single MultiLineString
 * feature, representing a single 'problem'.
 *
 * Currently this assumes that a road name can only exist once
 * per sector, which is a poor assumption.
 * But it makes no difference to the FE, the total number of
 * issues will just be slightly too low.
 */
export function mergeLineSegments<P extends GeoJsonProperties>(
  features: LineFeature<P>[],
  getKey: (feature: LineFeature<P>) => string | undefined,
  mergeProperties?: (segments: LineFeature<P>[]) => P,
): LineFeature<P>[] {
  const set = new DisjointSet<LineFeature<P>>();

  for (const feature of features) {
    const key = getKey(feature);
    if (!key) {
      set.add(feature, []); // can't be merged
      continue;
    }

    const lines =
      feature.geometry.type === 'LineString'
        ? [feature.geometry.coordinates]
        : feature.geometry.coordinates;

    const endpoints = lines.flatMap((line) =>
      [line[0], line.at(-1)]
        .filter((coord) => !!coord)
        .map(([lng, lat]) => `${key}␞${getCoordKey(lat!, lng!)}`),
    );
    set.add(feature, endpoints);
  }

  return set.dump().map((segments): LineFeature<P> => {
    if (segments.length === 1) return segments[0]!;

    const [first] = segments;
    return {
      ...first!,
      geometry: {
        type: 'MultiLineString',
        coordinates: segments.flatMap((segment) =>
          segment.geometry.type === 'LineString'
            ? [segment.geometry.coordinates]
            : segment.geometry.coordinates,
        ),
      },
      properties: mergeProperties
        ? mergeProperties(segments)
        : first!.properties,
    };
  });
}
