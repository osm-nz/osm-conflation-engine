import { createWriteStream, promises as fs } from 'node:fs';
import { once } from 'node:events';
import { dirname } from 'node:path';
import { finished } from 'node:stream/promises';
import { setTimeout } from 'node:timers/promises';
import type { FeatureCollection } from 'geojson';
import { REPO_URL } from '../constants/defaults.js';

type Headers = Record<string, string>;

interface QueryObjectIdChunk {
  objectIds: number[] | null;
  exceededTransferLimit?: boolean;
}

interface QueryAllObjectIds {
  features: { attributes: { max: number } }[];
}

interface Meta {
  maxRecordCount?: number;
  objectIdField: string;
}

const MAX_RETRIES = 5;
const DEFAULT_PAGE_SIZE = 1000;
const MAX_IDS_PER_DUMP = 500_000;

async function arcgisRequest<T>(
  url: string,
  options: RequestInit,
  retry = 1,
): Promise<T> {
  try {
    const headers = new Headers(options.headers);
    if (!headers.has('User-Agent')) {
      headers.set('User-Agent', REPO_URL);
    }
    const response = await fetch(url, {
      ...options,
      headers,
    });
    const json = (await response.json()) as T & { error?: unknown };
    if (!response.ok || json.error) {
      throw new Error(`ArcGIS: ${JSON.stringify(json.error)}`);
    }
    return json;
  } catch (ex) {
    if (retry >= MAX_RETRIES) throw ex;
    console.warn(`\tRetrying (attempt ${retry}/${MAX_RETRIES})`, ex);
    await setTimeout(retry * 5000);
    return arcgisRequest(url, options, retry + 1);
  }
}

/**
 * Gets every single object_id in the dataset.
 * Fetching by primary key is much more efficient
 * (and thereby faster) than cursor-based pagination.
 */
async function listAllObjectIds(
  url: string,
  headers: Headers | undefined,
  objectIdField: string,
) {
  const stats = await arcgisRequest<QueryAllObjectIds>(
    `${url}/query?${new URLSearchParams({
      where: '1=1',
      f: 'json',
      outStatistics: JSON.stringify([
        {
          statisticType: 'max',
          onStatisticField: objectIdField,
          outStatisticFieldName: 'max',
        },
      ]),
    })}`,
    { headers },
  );
  const maxId = stats.features[0]!.attributes.max;

  const objectIds: number[] = [];
  for (let start = 0; start < maxId; start += MAX_IDS_PER_DUMP) {
    const result = await arcgisRequest<QueryObjectIdChunk>(
      `${url}/query?${new URLSearchParams({
        where: `${objectIdField} > ${start} AND ${objectIdField} <= ${start + MAX_IDS_PER_DUMP}`,
        returnIdsOnly: 'true',
        f: 'json',
      })}`,
      { headers },
    );
    if (result.exceededTransferLimit) {
      throw new Error('exceededTransferLimit, MAX_IDS_PER_DUMP is too high');
    }
    for (const id of result.objectIds || []) objectIds.push(id);
  }
  return objectIds;
}

/**
 * Queries every item from a FeatureServer's dataset,
 * in chunks of usually 2000 rows, then streams the
 * result to a jsonl file.
 * {@link https://developers.arcgis.com/rest/services-reference/enterprise/query-feature-service-layer/ docs}
 */
export async function arcgisFeatureServerDownloader(
  url: string,
  outputFile: string,
  headers?: Headers,
) {
  const { maxRecordCount, objectIdField } = await arcgisRequest<Meta>(
    `${url}?f=json`,
    { headers },
  );
  const perPage = maxRecordCount || DEFAULT_PAGE_SIZE;

  const objectIds = await listAllObjectIds(url, headers, objectIdField);
  const count = objectIds.length;
  console.info(`Expecting ${count.toLocaleString()} features.`);

  await fs.mkdir(dirname(outputFile), { recursive: true });
  const fileStream = createWriteStream(outputFile);

  const totalPages = Math.ceil(objectIds.length / perPage);
  const startTime = Date.now();
  for (let page = 0; page < totalPages; page++) {
    const timePerChunk = (Date.now() - startTime) / page / 1e3; // seconds
    const timeRemaining = ((totalPages - page) * timePerChunk) | 0; // seconds
    const timeRemainingHHMMSS = new Date(timeRemaining * 1e3)
      .toISOString()
      .slice(11, 19);

    console.info(
      `Fetching page ${page + 1} of ${totalPages}… (~${timeRemainingHHMMSS} remaining)`,
    );

    const qs = new URLSearchParams({
      outFields: '*',
      f: 'geojson',
      objectIds: objectIds
        .slice(page * perPage, (page + 1) * perPage)
        .join(','),
    });
    const result = await arcgisRequest<FeatureCollection>(`${url}/query`, {
      method: 'POST',
      body: qs,
      headers,
    });
    console.info('\tgot', result.features.length);

    for (const row of result.features) {
      const ok = fileStream.write(JSON.stringify(row));
      if (!ok) await once(fileStream, 'drain');
      fileStream.write('\n');
    }
  }

  fileStream.end();
  await finished(fileStream);
}
