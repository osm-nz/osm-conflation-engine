import { use, useEffect, useMemo, useState } from 'react';
import { ActionIcon, Alert, Center, Loader, Tooltip } from '@mantine/core';
import { IconDownload, IconHelp } from '@tabler/icons-react';
import type { OsmPatch } from 'osm-api';
import type { Project } from '../../api/conflation.js';
import { getDataset } from '../../api/static.js';
import { PageNotFound } from '../../components/PageNotFound.js';
import { LocaleContext } from '../../context/LocaleContext.js';
import { useProject } from '../../hooks/useProject.js';
import { HelpModal } from './HelpModal.js';
import { MobileDataGateway } from './MobileDataGateway.js';
import { NoRefMap } from './NoRefMap.js';
import classes from './NoRefPage.module.css';

const NoRefPageInner: React.FC<{ project: Project }> = ({ project }) => {
  const { $ } = use(LocaleContext);
  const [data, setData] = useState<OsmPatch>();
  const [error, setError] = useState<unknown>();
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    setData(undefined);
    setError(undefined);
    getDataset(project.refTag, '_all').then(setData).catch(setError);
  }, [project.refTag]);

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
        <NoRefMap project={project} osmPatch={data}>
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
              variant="default"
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
  const { project, notFound } = useProject();

  if (notFound) return <PageNotFound />;
  if (!project) return null;

  return (
    <MobileDataGateway>
      <NoRefPageInner project={project} />
    </MobileDataGateway>
  );
};

export default NoRefPage;
