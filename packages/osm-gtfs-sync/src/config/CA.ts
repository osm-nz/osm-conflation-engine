import type { NetworkConfig } from '../types/config.def.js';

export const CA: NetworkConfig[] = [
  {
    code: 'CA-QC-STLevis',
    region: 'CA-QC',
    networkName: 'STLévis',
    networkWikidata: 'Q3488027',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://www.stlevis.ca/sites/default/files/public/assets/gtfs/transit/gtfs_stlevis.zip',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#Lévis',
  },
  {
    code: 'CA-AB-CT',
    region: 'CA-AB',
    networkName: 'Calgary Transit',
    networkWikidata: 'Q143630',
    gtfsSource: {
      mode: 'manual',
      url: 'https://data.calgary.ca/Transportation-Transit/Calgary-Transit-Scheduling-Data/npk7-z3bj/about_data',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#Calgary',
  },
  {
    code: 'CA-AB-ETS',
    region: 'CA-AB',
    networkName: 'ETS',
    networkWikidata: 'Q3048058',
    gtfsSource: {
      mode: 'manual',
      url: 'https://data.edmonton.ca/Transit/ETS-Bus-Schedule-GTFS-Data-Schedules-zipped-files/urjq-fvmq/about_data',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#Edmonton',
  },
  {
    code: 'CA-MB-WT',
    region: 'CA-MB',
    networkName: 'Winnipeg Transit',
    networkWikidata: 'Q3569372',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://gtfs.winnipegtransit.com/google_transit.zip',
    },
    licenseWaiverUrl: 'https://c.osm.org/t/137020/1',
  },
  {
    code: 'CA-ON-GO',
    region: 'CA-ON',
    networkName: 'GO Transit',
    networkWikidata: 'Q1357727',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://assets.metrolinx.com/raw/upload/Documents/Metrolinx/Open%20Data/GO-GTFS.zip',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#Ontario',
  },
  {
    code: 'CA-ON-GRTBUS',
    region: 'CA-ON',
    networkName: 'Grand River Transit',
    networkWikidata: 'Q3459117',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://webapps.regionofwaterloo.ca/api/grt-routes/api/staticfeeds/1',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#Waterloo_Region',
  },
  {
    code: 'CA-ON-GRTION',
    region: 'CA-ON',
    networkName: 'Ion',
    networkWikidata: 'Q106676138',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://webapps.regionofwaterloo.ca/api/grt-routes/api/staticfeeds/2',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#Waterloo_Region',
  },
  {
    code: 'CA-ON-GT',
    region: 'CA-ON',
    networkName: 'Guelph Transit',
    networkWikidata: 'Q5614797',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://drive.usercontent.google.com/download?id=1SsCgQ0agO_EONavJoOuBPMlbcu2VcUs4&export=download',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#Guelph',
  },
  {
    code: 'CA-ON-HSR',
    region: 'CA-ON',
    networkName: 'Hamilton Street Railway',
    networkWikidata: 'Q3126462',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://opendata.hamilton.ca/GTFS-Static/google_transit.zip',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#Hamilton',
  },
  {
    code: 'CA-ON-UPX',
    region: 'CA-ON',
    networkName: 'UP Express',
    networkWikidata: 'Q497520',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://assets.metrolinx.com/raw/upload/Documents/Metrolinx/Open%20Data/UP-GTFS.zip',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#Ontario',
  },
  {
    code: 'CA-QC-RTC',
    region: 'CA-QC',
    networkName: 'RTC',
    networkWikidata: 'Q3456768',
    gtfsSource: {
      mode: 'automatic',
      url: 'https://cdn.rtcquebec.ca/Site_Internet/DonneesOuvertes/googletransit.zip',
    },
    licenseWaiverUrl: 'https://osm.wiki/Contributors#Québec_(City)',
  },
];
