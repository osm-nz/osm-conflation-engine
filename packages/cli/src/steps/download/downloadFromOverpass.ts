import { existsSync, promises as fs } from 'node:fs';
import type { OsmFeature as StandardOsmFeature } from 'osm-api';
import { getHttpHeaders } from '../../constants/defaults.js';
import type { Ctx, OSMData } from '../../types/internal.def.js';
import {
  type OsmFeature,
  type OsmFeatureTypeShort,
  OsmFlags,
} from '../../types/callbacks.def.js';
import { validateOsmTagsInConfig } from './util/validateOsmTagsInConfig.js';
import {
  loadOsmFeature,
  saveLoadedOsmFeatures,
} from './util/loadOsmFeature.js';

const getDefaultQuery = (osmKey: string) => `
  [out:json][timeout:480];
  nwr["${osmKey}"];
  out meta center;
`;

export async function downloadFromOverpass(
  ctx: Ctx,
  queryFile: string | undefined,
  serverUrl: string | undefined,
) {
  const cacheFile = ctx.tempFileNames.overpass;

  if (ctx.use_cache && existsSync(cacheFile)) {
    console.info('Using cached overpass response');
    const cached: OSMData = JSON.parse(await fs.readFile(cacheFile, 'utf8'));
    await saveLoadedOsmFeatures(ctx, cached);
    return;
  }

  const DEFAULT_SERVER_URL = 'https://overpass-api.de/api/interpreter';
  const { osm_key: osmKey } = ctx.config.merge;
  let query: string;
  if (queryFile) {
    query = await fs.readFile(queryFile, 'utf8');
  } else if (osmKey === null) {
    throw new Error(
      'You must specify osm_data.source.overpass_query_file if merge.osm_key is null',
    );
  } else {
    query = getDefaultQuery(osmKey);
  }

  console.info('fetching OSM data via overpass…');
  const response = await fetch(
    `${serverUrl || DEFAULT_SERVER_URL}?data=${encodeURIComponent(query)}`,
    { headers: getHttpHeaders(ctx.config) },
  );
  if (!response.ok) {
    const status = (await response.text()) || response.statusText;
    throw new Error(`HTTP Error ${response.status} ${status}`);
  }

  const responseJson = (await response.json()) as {
    elements: (StandardOsmFeature & {
      center?: { lat: number; lon: number };
    })[];
  };

  const { pickTags } = validateOsmTagsInConfig(ctx);

  const out: OSMData = {
    withRef: {},
    noRef: {},
    duplicateRefs: {},
    semi: {},
    count: 0,
  };
  for (const feature of responseJson.elements) {
    const object: OsmFeature = {
      id: `${feature.type[0]! as OsmFeatureTypeShort}${feature.id}`,
      centroid:
        feature.type === 'node'
          ? [feature.lon, feature.lat]
          : feature.center
            ? [feature.center.lon, feature.center.lat]
            : [0, 0],

      tags: pickTags(feature.tags),
      metadata: {
        changeset: feature.changeset,
        timestamp: feature.timestamp,
        user: feature.user,
        version: feature.version,
      },

      // added later
      sectors: [],
      flags: OsmFlags.None,
    };
    loadOsmFeature(ctx, out, object);
  }

  await fs.writeFile(cacheFile, JSON.stringify(out));
  await saveLoadedOsmFeatures(ctx, out);
}
