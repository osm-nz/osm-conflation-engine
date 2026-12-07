import type { NetworkConfig } from '../types/config.def.js';

export const US: NetworkConfig[] = [
  {
    code: 'US-OH-SVRTA',
    region: 'US-OH',
    networkName: 'Steel Valley Regional Transit Authority',
    networkWikidata: '',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://rapid.nationalrtap.org/GTFSFileManagement/UserUploadFiles/5972/svrta_draft.zip',
    },
    licenseWaiverUrl:
      'https://osm.wiki/File:SVRTA_permission_to_import_GTFS_data_to_OpenStreetMap.pdf',
  },
  {
    code: 'US-WA-KCM',
    region: 'US-WA',
    networkName: 'King County Metro',
    networkWikidata: 'Q6411393',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://www.soundtransit.org/GTFS-KCM/google_transit.zip',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#King_County,_Washington',
  },
];
