import { use, useCallback, useEffect, useMemo, useState } from 'react';
import { ActionIcon, Alert, Center, Loader, Tooltip } from '@mantine/core';
import {
  IconDownload,
  IconEye,
  IconEyeOff,
  IconHelp,
  IconLock,
  IconLockOff,
} from '@tabler/icons-react';
import { type OsmPatch, authReady } from 'osm-api';
import {
  type IgnoredRow,
  type Lock,
  type Project,
  getLocks,
} from '../../api/conflation.js';
import { getDataset } from '../../api/static.js';
import { PageNotFound } from '../../components/PageNotFound.js';
import { LocaleContext } from '../../context/LocaleContext.js';
import { useProject } from '../../hooks/useProject.js';
import { ReviewDecision } from '../IgnoredPage/columns.js';
import { HelpModal } from './HelpModal.js';
import { MobileDataGateway } from './MobileDataGateway.js';
import { NoRefMap } from './NoRefMap.js';
import classes from './NoRefPage.module.css';

const NoRefPageInner: React.FC<{
  project: Project;
  ignoreList: IgnoredRow[] | undefined;
  fetchIgnoreList(): void;
}> = ({ project, ignoreList, fetchIgnoreList }) => {
  const { $ } = use(LocaleContext);
  const [data, setData] = useState<OsmPatch>();
  const [error, setError] = useState<unknown>();
  const [helpOpen, setHelpOpen] = useState(false);
  const [showIgnored, setShowIgnored] = useState(false);
  const [locks, setLocks] = useState<Record<string, Lock>>({});
  const [showLocked, setShowLocked] = useState(false);

  const ignored = useMemo(
    () =>
      Object.fromEntries(
        ignoreList
          ?.filter((row) => row.review_decision !== ReviewDecision.Rejected)
          .map((row) => [row.rowId, row]) || [],
      ),
    [ignoreList],
  );

  useEffect(() => {
    setData(undefined);
    setError(undefined);
    getDataset(project.refTag, '_all').then(setData).catch(setError);
  }, [project.refTag]);

  useEffect(() => {
    setLocks({});
    authReady
      .then(() => getLocks(project.refTag))
      .then((list) => {
        setLocks(
          Object.fromEntries(list.map((lock) => [lock.datasetId, lock])),
        );
      })
      .catch(console.error);
  }, [project.refTag]);

  const onLock = useCallback((lock: Lock) => {
    setLocks((current) => ({ ...current, [lock.datasetId]: lock }));
  }, []);

  const downloadUrl = useMemo(
    () => data && URL.createObjectURL(new Blob([JSON.stringify(data)])),
    [data],
  );

  const { metadata } = project.metrics.config;

  return (
    <div className={classes.page}>
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

      {error ? (
        <Alert color="red" m="md">
          {$('NoRefPage.load_failed')}
        </Alert>
      ) : data ? (
        <NoRefMap
          project={project}
          osmPatch={data}
          ignored={ignored}
          showIgnored={showIgnored}
          locks={locks}
          showLocked={showLocked}
          onIgnore={fetchIgnoreList}
          onLock={onLock}
        >
          <Tooltip
            label={
              showIgnored
                ? $('NoRefPage.ignored_hide')
                : $('NoRefPage.ignored_show')
            }
          >
            <ActionIcon
              variant={showIgnored ? 'filled' : 'default'}
              size="input-xs"
              onClick={() => setShowIgnored((current) => !current)}
            >
              {showIgnored ? <IconEye size={16} /> : <IconEyeOff size={16} />}
            </ActionIcon>
          </Tooltip>
          <Tooltip
            label={
              showLocked
                ? $('NoRefPage.locked_hide')
                : $('NoRefPage.locked_show')
            }
          >
            <ActionIcon
              variant={showLocked ? 'filled' : 'default'}
              size="input-xs"
              onClick={() => setShowLocked((current) => !current)}
            >
              {showLocked ? <IconLock size={16} /> : <IconLockOff size={16} />}
            </ActionIcon>
          </Tooltip>
          <Tooltip label={$('NoRefPage.export')}>
            <ActionIcon
              component="a"
              href={downloadUrl}
              download={`${metadata.project_id}.geo.json`}
              variant="default"
              size="input-xs"
            >
              <IconDownload size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={$('Common.help')}>
            <ActionIcon
              variant={helpOpen ? 'filled' : 'default'}
              size="input-xs"
              onClick={() => setHelpOpen(true)}
            >
              <IconHelp size={16} />
            </ActionIcon>
          </Tooltip>
        </NoRefMap>
      ) : (
        <Center flex={1}>
          <Loader />
        </Center>
      )}
    </div>
  );
};

const NoRefPage: React.FC = () => {
  const { project, ignoreList, fetchIgnoreList, notFound } = useProject();

  if (notFound) return <PageNotFound />;
  if (!project) return null;

  return (
    <MobileDataGateway>
      <NoRefPageInner
        project={project}
        ignoreList={ignoreList}
        fetchIgnoreList={fetchIgnoreList}
      />
    </MobileDataGateway>
  );
};

export default NoRefPage;
