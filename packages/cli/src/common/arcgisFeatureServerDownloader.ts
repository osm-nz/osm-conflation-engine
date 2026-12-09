import { createWriteStream } from 'node:fs';
import type { FeatureCollection } from 'geojson';

type Headers = Record<string, string>;

/**
 * Makes a random request with the page size set to a
 * huge number, to see how many items the API will
 * return per page. There might be a better way of
 * getting this info…
 */
async function getPageSizeLimit(url: string, headers: Headers) {
  const qs2 = new URLSearchParams({
    where: '1=1',
    outFields: '*',
    f: 'geojson',
    resultRecordCount: `${1e9}`,
  });
  const result = await fetch(`${url}/query?${qs2}`, {
    headers,
  }).then((r) => r.json() as Promise<FeatureCollection>);

  return result.features.length;
}

/**
 * Gets every single object_id in the dataset.
 * Fetching by primary key is much more efficient
 * (and thereby faster) than cursor-based pagination.
 */
async function listAllObjectIds(url: string, headers: Headers) {
  const metadata = await fetch(
    `${url}/query?${new URLSearchParams({ where: '1=1', returnIdsOnly: 'true', f: 'json' })}`,
    { headers },
  ).then((r) => r.json() as Promise<{ objectIds: number[] }>);
  return metadata;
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
  headers: Headers,
) {
  const perPage = await getPageSizeLimit(url, headers);
  const { objectIds } = await listAllObjectIds(url, headers);
  const count = objectIds.length;
  console.info(`Expecting ${count.toLocaleString()} features.`);

  const fileStream = createWriteStream(outputFile);

  const startTime = Date.now();
  for (let i = 0; i < count; i += perPage) {
    const page = i / perPage;
    const totalPages = (count / perPage) | 0;

    const timePerChunk = (Date.now() - startTime) / (i / perPage) / 1e3; // seconds
    const timeRemaining = (((count - i) / perPage) * timePerChunk) | 0; // seconds
    const timeRemainingMMSS = new Date(timeRemaining * 1e3)
      .toISOString()
      .slice(14, 19);

    console.info(
      `Fetching page ${page} of ${totalPages}… (~${timeRemainingMMSS}s remaining)`,
    );

    const qs = new URLSearchParams({
      where: '1=1',
      outFields: '*',
      f: 'geojson',
      objectIds: objectIds.slice(i, i + perPage).join(','),
    });
    const result = await fetch(`${url}/query`, {
      method: 'POST',
      body: qs,
      headers,
    }).then((r) => r.json() as Promise<FeatureCollection>);
    console.info('\tgot', result.features.length);

    for (const row of result.features) {
      fileStream.write(JSON.stringify(row));
      fileStream.write('\n');
    }
  }

  fileStream.end();

  await new Promise((resolve) => fileStream.on('finish', resolve));
}
