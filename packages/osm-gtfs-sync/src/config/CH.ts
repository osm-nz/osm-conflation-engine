import type { NetworkConfig } from '../types/config.def.js';

export const CH: NetworkConfig[] = [
  {
    code: 'CH-Alle',
    region: 'CH',
    // TODO: this feed covers multiple networks
    networkName: 'opentransportdata.swiss',
    networkWikidata: '',
    gtfsSource: {
      mode: 'manual',
      url: 'https://archive.opentransportdata.swiss/timetable_gtfs_archive.htm',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#opentransportdata.swiss',
  },
];
