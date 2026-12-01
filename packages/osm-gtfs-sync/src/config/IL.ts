import type { NetworkConfig } from '../types/config.def.ts';

export const IL: NetworkConfig[] = [
  {
    code: 'IL-MOT',
    region: 'IL',
    networkName: 'ישראל',
    networkWikidata: 'Q801',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://gtfs.mot.gov.il/gtfsfiles/israel-public-transportation.zip',
    },
    licenseWaiverUrl: 'https://c.osm.org/t/117873/32',
  },
];
