import { geoDistance } from 'd3-geo';
import type { Ctx, OsmFeature, SourceDataFeature } from '../../types/index.js';
import { EARTH_RADIUS } from '../../common/geo.js';
import type { OsmId } from '../../../dist/index.mjs';

const featureToKeys: Record<OsmId, string[]> = {};

/** If there are multiple osm addresses found, none of which have a linz ref, find the most likely ones */
export const findPotentialOsmFeatures = (
  ctx: Ctx,
  sourceDataFeature: SourceDataFeature,
  osmFeaturesWithNoRef: OsmFeature[],
): OsmFeature[] => {
  const _sourceKeys = ctx.callbacks.getLocalKeyForSource(sourceDataFeature);
  const sourceKeys = Array.isArray(_sourceKeys) ? _sourceKeys : [_sourceKeys];

  const perfectMatches = osmFeaturesWithNoRef
    .filter((osmFeature) => {
      // this 1st filter runs millions of times and needs to be fast
      let keys = featureToKeys[osmFeature.id];
      if (!keys) {
        const raw = ctx.callbacks.getLocalKeyForOsm(osmFeature);
        keys = Array.isArray(raw) ? raw : [raw];
        featureToKeys[osmFeature.id] = keys;
      }
      return sourceKeys.some((key) => keys.includes(key));
    })
    .map((osmFeature) => {
      // all following maps/filters only runs tens of times, so they can be expensive
      const offsetMetres =
        EARTH_RADIUS *
        geoDistance(osmFeature.centroid, sourceDataFeature.centroid);

      return Object.assign(osmFeature, { offset: offsetMetres });
    })
    // if our best guess is more than 200m from the gazetted location, it's definitely wrong
    .filter((o) => o.offset < 200)
    .toSorted((a, b) => a.offset - b.offset);

  return perfectMatches;
};
