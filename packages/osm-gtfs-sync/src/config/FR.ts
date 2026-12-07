import type { NetworkConfig } from '../types/config.def.js';

export const FR: NetworkConfig[] = [
  {
    code: 'FR-PDL-Oléane',
    region: 'FR-PDL',
    networkName: 'Oléane',
    networkWikidata: 'Q21008239',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://www.data.gouv.fr/api/1/datasets/r/d5920d40-ea72-4e22-b506-2ca583950282',
    },
    licenseWaiverUrl: 'https://opendatacommons.org/licenses/odbl/summary/',
  },
];
