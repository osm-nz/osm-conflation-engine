import { geoDistance } from 'd3-geo';
import {
  type Ctx,
  type DatasetId,
  type MatchOutput,
  MatchType,
  type OSMData,
  type OsmFeature,
  type OsmId,
  type SourceData,
  type Vec2,
} from '../../types/index.js';
import { EARTH_RADIUS, getVertices } from '../../common/geo.js';
import {
  getDeleteVariants,
  getMaxEditDistance,
  stripMacrons,
} from './helpers/fuzzy.js';
import { isWithinEditDistance } from './helpers/editDistance.js';

type KeyIndex = { [key: string]: OsmFeature[] };

interface Unmatched {
  datasetId: DatasetId;
  keys: string[];
  vertices: Vec2[];
}
/** metres, from the closest vertex of the feature */
const MAX_MATCH_DISTANCE = 10_000;

/** metres, from the closest vertex of the feature */
const MAX_NEAR_MATCH_DISTANCE = 1000;

/** checks if `point` is within `maxDistance` of any `vertices` */
function isWithinDistance(point: Vec2, vertices: Vec2[], maxDistance: number) {
  const maxRadians = maxDistance / EARTH_RADIUS;
  for (const vertex of vertices) {
    if (geoDistance(point, vertex) < maxRadians) return true;
  }
  return false;
}

/** metres between the point and the closest vertex, see {@link isWithinDistance} */
function distanceToVertices(point: Vec2, vertices: Vec2[]) {
  let min = Infinity;
  for (const vertex of vertices) {
    const distance = EARTH_RADIUS * geoDistance(point, vertex);
    if (distance < min) min = distance;
  }
  return min;
}

/**
 * Groups every OSM feature by sector and by key. The index
 * includes each key with and without macrons.
 */
function createIndex(ctx: Ctx, osmData: OSMData) {
  const index: Record<string, KeyIndex> = {};
  for (const _osmId in osmData.noRef) {
    const osmFeature = osmData.noRef[<OsmId>_osmId]!;

    const keys = new Set<string>();

    const _raw = ctx.callbacks.getLocalKeyForOsm(osmFeature);
    const raw = Array.isArray(_raw) ? _raw : [_raw];

    for (const key of raw) {
      if (!key) continue;
      keys.add(key);
      keys.add(stripMacrons(key));
    }
    if (!keys.size) continue;

    for (const sector of osmFeature.sectors) {
      let sectorIndex = index[sector];
      if (!sectorIndex) {
        sectorIndex = {};
        index[sector] = sectorIndex;
      }
      for (const key of keys) {
        sectorIndex[key] ||= [];
        sectorIndex[key].push(osmFeature);
      }
    }
  }
  return index;
}

/** see {@link getDeleteVariants} */
function createDeletionIndex(sectorIndex: KeyIndex) {
  const byDeletion: Record<string, string[]> = {};
  for (const key in sectorIndex) {
    // only the macron-less form of each key needs to be indexed
    if (stripMacrons(key) !== key) continue;

    for (const variant of getDeleteVariants(key)) {
      byDeletion[variant] ||= [];
      byDeletion[variant].push(key);
    }
  }
  return byDeletion;
}

/**
 * Matches features which have the same name, within a certain distance.
 * If there is no match, then OSM features with a similar name are
 * suggested as candidates.
 */
export function matchByName(
  ctx: Ctx,
  sourceData: SourceData,
  osmData: OSMData,
  ignoreList: Set<string>,
): MatchOutput {
  const count = Object.keys(sourceData).length;

  console.info('Indexing OSM data by name...');
  console.time('matchIndex');
  const index = createIndex(ctx, osmData);
  console.timeEnd('matchIndex');

  const output: MatchOutput = {
    [MatchType.OneToOne]: [],
    [MatchType.OneToMany]: [],
    [MatchType.ManyToOne]: {},
    [MatchType.ManyToMany]: [],
    [MatchType.Delete]: [],
    [MatchType.Guess]: [],
  };

  // 1. find exact matches
  console.info('Finding exact matches...');
  console.time('matchLoop');
  let i = 0;
  const exactlyMatched = new Set<OsmFeature>();
  const unmatched: Unmatched[] = [];
  const unmatchedBySector: Record<string, Unmatched[]> = {};

  for (const _datasetId in sourceData) {
    const datasetId = <DatasetId>_datasetId;

    // someone has explicitly ignored this row, so act as if it doesn't exist.
    if (ignoreList.has(datasetId)) continue;

    const sourceFeature = sourceData[datasetId]!;
    const _keys = ctx.callbacks.getLocalKeyForSource(sourceFeature);
    const keys = Array.isArray(_keys) ? _keys : [_keys];

    const validKeys = keys.filter(Boolean);
    if (!validKeys.length) continue;

    const vertices = getVertices(sourceFeature.geometry);

    const matches = new Set<OsmFeature>();
    for (const sector of sourceFeature.sectors) {
      const sectorIndex = index[sector];
      if (!sectorIndex) continue;
      for (const key of validKeys) {
        for (const osmFeature of sectorIndex[key] || []) {
          if (matches.has(osmFeature)) continue;
          if (
            isWithinDistance(osmFeature.centroid, vertices, MAX_MATCH_DISTANCE)
          ) {
            matches.add(osmFeature);
          }
        }
      }
    }

    if (matches.size === 1) {
      // [1:1]
      const [osmFeature] = matches;
      output[MatchType.OneToOne].push({
        source: datasetId,
        osm: osmFeature!.id,
      });
    } else if (matches.size) {
      // [1:many] usually because OSM splits roads into multiple ways
      output[MatchType.OneToMany].push({
        source: datasetId,
        osm: [...matches].map((f) => f.id),
      });
    } else {
      // [1:?] we'll look for similar names later
      const item: Unmatched = { datasetId, keys: validKeys, vertices };
      unmatched.push(item);
      for (const sector of sourceFeature.sectors) {
        unmatchedBySector[sector] ||= [];
        unmatchedBySector[sector].push(item);
      }
    }
    for (const osmFeature of matches) exactlyMatched.add(osmFeature);

    i += 1;
    if (!(i % 1000)) {
      /* istanbul ignore next */
      process.stdout.write(`${((i / count) * 100).toFixed(1)}% `);
    }
  }
  console.timeEnd('matchLoop');

  // 2. for the unmatched features, look for similar names. This is
  //    done one sector at a time, since the deletion index is huge.
  console.info(`Finding near matches for ${unmatched.length} features...`);
  console.time('matchNear');
  const candidates: Record<DatasetId, Record<OsmId, number>> = {};

  for (const sector in unmatchedBySector) {
    const items = unmatchedBySector[sector]!;
    const sectorIndex = index[sector];
    if (!sectorIndex) continue;
    const byDeletion = createDeletionIndex(sectorIndex);

    for (const item of items) {
      let found = candidates[item.datasetId];
      if (!found) {
        found = {};
        candidates[item.datasetId] = found;
      }

      for (const key of item.keys) {
        const sourceKey = stripMacrons(key);

        const similarKeys = new Set<string>();
        for (const variant of getDeleteVariants(
          sourceKey,
          getMaxEditDistance(sourceKey),
        )) {
          for (const osmKey of byDeletion[variant] || []) {
            similarKeys.add(osmKey);
          }
        }

        for (const osmKey of similarKeys) {
          const maxEdits = getMaxEditDistance(osmKey);
          if (!isWithinEditDistance(sourceKey, osmKey, maxEdits)) continue;

          for (const osmFeature of sectorIndex[osmKey]!) {
            if (exactlyMatched.has(osmFeature) || osmFeature.id in found) {
              continue;
            }
            const distance = distanceToVertices(
              osmFeature.centroid,
              item.vertices,
            );
            if (distance < MAX_NEAR_MATCH_DISTANCE) {
              found[osmFeature.id] = distance;
            }
          }
        }
      }
    }
  }

  for (const item of unmatched) {
    const found = candidates[item.datasetId];
    output[MatchType.Guess].push({
      source: item.datasetId,
      osmCandidates: found
        ? Object.entries(found)
            .toSorted((a, b) => a[1] - b[1])
            .map(([f]) => f as OsmId)
        : [],
    });
  }
  console.timeEnd('matchNear');

  return output;
}
