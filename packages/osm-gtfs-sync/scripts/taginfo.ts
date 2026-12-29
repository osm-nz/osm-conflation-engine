import { promises as fs } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { DateString, Schema, Tag } from 'taginfo-projects';
// import nsi from 'name-suggestion-index/dist/wikidata/wikidata.json' with { type: 'json' };
import type { NsiWikidataJSON } from 'name-suggestion-index';
import _file from '../taginfo.template.json' with { type: 'json' };
import { CONFIG } from '../src/config/_index.ts';

const nsi: NsiWikidataJSON = JSON.parse(
  await fs.readFile(
    new URL(
      '../wikidata/wikidata.json', // it resolves to ./lib
      import.meta.resolve('name-suggestion-index'),
    ),
    'utf8',
  ),
);

// importing from a JSON file doesn't work well
const file = _file as Schema;

//
// this file takes the taginfo template file, and adds the tags
// that are specific to each region.
//

const BASE_URL = file.project.project_url!;

for (const region of CONFIG) {
  const allNetworkNames =
    typeof region.networkName === 'string'
      ? [region.networkName]
      : Object.values(region.networkName);
  const networkWikidatas =
    typeof region.networkWikidata === 'string'
      ? [region.networkWikidata]
      : Object.values(region.networkWikidata);

  const nsiEntry = networkWikidatas.map((w) => nsi.wikidata[w]).find(Boolean);

  const countryName = new Intl.DisplayNames(undefined, { type: 'region' }).of(
    region.region.split('-', 1)[0],
  );

  const basic = {
    description: `Used for conflating GTFS data with OSM, for ${allNetworkNames.map((n) => `‘${n}’`).join(' and ')} (${countryName})`,
    icon_url: Object.values(nsiEntry?.logos || {})[0]?.replaceAll(' ', '%20'),
    object_types: ['node', 'relation'],
    doc_url: `${BASE_URL}#/project/::gtfs::${region.code}`,
  } satisfies Partial<Tag>;

  file.tags.push(
    ...allNetworkNames.map((value) => ({ ...basic, key: 'network', value })),
    ...networkWikidatas.map((value) => ({
      ...basic,
      key: 'network:wikidata',
      value,
    })),
  );
  const gtfsKeyPrefixes = [
    'gtfs:stop_id:',
    'gtfs:stop_code:',
    'gtfs:route_id:',
    'gtfs:route_short_name:',
  ];
  for (const keyPrefix of gtfsKeyPrefixes) {
    file.tags.push({
      ...basic,
      object_types: keyPrefix.includes('route') ? ['relation'] : ['node'],
      description: `Used as a BACKUP OPTION ONLY, the ref=* tag is strongly preferred. This tag should only be used as a last-resort solution if multiple networks use the same stop, and ‘${region.networkName}’ (${countryName}) uses a different ref=* to the other networks.`,
      key: keyPrefix + region.code,
    });
  }

  for (const agency in region.operatorMap) {
    const { name, wikidata } = region.operatorMap[agency];
    const description = `Used for the agency ‘${agency}’ within the network ‘${region.networkName}’ in ${countryName}.`;

    file.tags.push(
      { ...basic, description, key: 'operator', value: name },
      { ...basic, description, key: 'operator:wikidata', value: wikidata },
    );
  }
}

file.data_updated = new Date()
  .toISOString()
  .replaceAll(/([-:]|\.\d+)/g, '') as DateString;

const outputFile = join(
  import.meta.dirname,
  `../../website/public/${basename(file.data_url!)}`,
);
await fs.mkdir(dirname(outputFile), { recursive: true });
await fs.writeFile(outputFile, JSON.stringify(file, null, 2));
