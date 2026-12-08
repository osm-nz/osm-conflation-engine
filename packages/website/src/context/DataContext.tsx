import {
  type PropsWithChildren,
  createContext,
  use,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ConflateResult } from '@osm-conflation-engine/cli';
import { CONFIG as GTFS_CONFIG } from '@osm-conflation-engine/osm-gtfs-sync/src/config/_index.js';
import { type Project, getAllProjects } from '../api/conflation.js';
import { FullPageError } from '../components/FullPageError.js';
import { FullPageLoading } from '../components/FullPageLoading.js';
import {
  type MissingStreets,
  getMissingStreets,
} from '../api/missing-streets.js';
import { isTruthy } from '../util/object.js';
import { LocaleContext } from './LocaleContext.js';

export interface HomePageItem {
  count: number;
  region: string;
  regionFlag: string | undefined;
  osmKey: string | undefined;
  refTag: string;
  timestamp: string;
  operator: string;
  name: string;
  description: string;
  metrics: ConflateResult['countsByPhase']['conflated'];
  wikiPageLink: string;
  image: string | undefined;
}

function projectToHomePageItem(p: Project): HomePageItem {
  return {
    count: p.metrics.countsByPhase.init.sourceDataset,
    region: p.metrics.config.metadata.region,
    regionFlag: p.extra.regionFlagImage,
    name: p.metrics.config.metadata.name,
    description: p.metrics.config.metadata.description,
    osmKey: p.metrics.config.merge.osm_key,
    refTag: p.refTag,
    timestamp: p.timestamp,
    operator: p.operator,
    metrics: p.metrics.countsByPhase.conflated,
    wikiPageLink: p.metrics.config.metadata.wiki_page,
    image: p.extra.image,
  };
}

export interface IDataContext {
  allProjects: Project[];
  homePageItems: HomePageItem[];
}
export const DataContext = createContext<IDataContext>(undefined!);
DataContext.displayName = 'DataContext';

export const DataWrapper: React.FC<PropsWithChildren> = ({ children }) => {
  const { $ } = use(LocaleContext);
  const [allProjects, setAllProjects] = useState<Project[]>();
  const [extraInfo, setExtraInfo] = useState<MissingStreets.StatsFile>();
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    getAllProjects().then(setAllProjects).catch(setError);
    getMissingStreets().then(setExtraInfo).catch(console.error);
  }, []);

  const homePageItems = useMemo(() => {
    return [
      ...(allProjects || [])
        .filter((p) => !p.refTag.startsWith('::noref::')) // temporary skip these until the FE is upgraded
        .filter((p) => p.operator.startsWith('https://')) // only OIDC-verified rows
        .map(projectToHomePageItem),
      ...(extraInfo?.metadata || [])
        .map((extra): HomePageItem | undefined => {
          const lastRow = extraInfo?.rows.at(-1)?.regions[extra.code];
          if (!lastRow) return undefined; // e.g. if one dataset failed
          return {
            region: extra.code.replace('_', '-'),
            regionFlag: extra.icon,
            count: lastRow.totalDataset,
            name: `Missing Streets in ${extra.name}`,
            description: '',
            operator: extraInfo.operator,
            timestamp: extraInfo.lastUpdated,
            osmKey: undefined,
            refTag: `::missing_streets::${extra.code}`,
            wikiPageLink: extra.source,
            metrics: {
              delete: 0,
              edit: 0,
              perfect: lastRow.totalDataset - lastRow.issues,
              create: lastRow.issues,
            },
            image: extra.image,
          };
        })
        .filter(isTruthy),
      ...GTFS_CONFIG.map((config): HomePageItem => {
        const refTag = `::gtfs::${config.code}`;
        const match = allProjects?.find((p) => p.refTag === refTag);

        const networkQIds =
          typeof config.networkWikidata === 'string'
            ? config.networkWikidata
            : Object.values(config.networkWikidata).join(';');

        const projectName =
          typeof config.networkName === 'string'
            ? config.networkName
            : config.networkName.__default;

        return {
          // fallback values:
          regionFlag: '',
          count: 0,
          metrics: { delete: 1, edit: 0, perfect: 0, create: 0 },
          image: '',
          operator: '',
          timestamp: new Date(0).toISOString(),

          // use the stored data if it exists:
          ...(match && projectToHomePageItem(match)),

          // prefer our local trusted data for trivial things:
          region: config.region,
          name: `Public Transport — ${projectName}`,
          description: `GTFS data in ${config.code}`,
          osmKey: `network:wikidata=${networkQIds}`,
          refTag,
          wikiPageLink: config.licenseWaiverUrl,
        };
      }).toSorted((a, b) => b.timestamp.localeCompare(a.timestamp)),
    ];
  }, [allProjects, extraInfo]);

  const ctx = useMemo<IDataContext>(
    () => ({
      homePageItems,
      allProjects: allProjects!,
    }),
    [allProjects, homePageItems],
  );

  if (error) {
    return (
      <FullPageError error={error}>{$('DataContext.error')}</FullPageError>
    );
  }

  // this one blocks the whole app from loading
  if (!allProjects) return <FullPageLoading />;

  return <DataContext value={ctx}>{children}</DataContext>;
};
