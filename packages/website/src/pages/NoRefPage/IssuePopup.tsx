import { use, useState } from 'react';
import { ActionIcon, Alert, Group, Stack, Text, Tooltip } from '@mantine/core';
import {
  IconAlertTriangle,
  IconCopy,
  IconEye,
  IconEyeOff,
  IconLock,
  IconPencil,
} from '@tabler/icons-react';
import TimeAgo from 'react-timeago-i18n';
import type { LngLat } from 'maplibre-gl';
import type { OsmFeatureTypeShort } from '@osm-conflation-engine/cli';
import type { OsmPatchFeature } from 'osm-api';
import {
  type IgnoredRow,
  type Lock,
  type Project,
  lockDataset,
} from '../../api/conflation.js';
import { AuthContext } from '../../context/AuthContext.js';
import { LocaleContext } from '../../context/LocaleContext.js';
import { calcBBox } from '../../util/geo.js';
import iDLogo from '../../assets/iD.svg';
import JosmLogo from '../../assets/JOSM.png';
import OsmLogo from '../../assets/OSM.svg';
import { iD_URL } from '../ProjectPage/ImportStep/loadViaPostMessage.js';
import { EXPAND_FEATURE_TYPE } from '../../util/osm.js';
import { OsmUsername } from '../../components/OsmUsername.js';
import { QuickFixModal } from './QuickFixModal.js';
import { IgnoreModal } from './IgnoreModal.js';

const ICON_SIZE = 18;

interface Props {
  project: Project;
  issue: OsmPatchFeature;
  /** where the user clicked */
  lngLat: LngLat;
  ignoredRow: IgnoredRow | undefined;
  lock: Lock | undefined;
  onIgnore(): void;
  onLock(lock: Lock): void;
}

export const IssuePopup: React.FC<Props> = ({
  project,
  issue,
  lngLat,
  ignoredRow,
  lock,
  onIgnore,
  onLock,
}) => {
  const { $, $$ } = use(LocaleContext);
  const { user } = use(AuthContext);
  const [quickFixOpen, setQuickFixOpen] = useState(false);
  const [isIgnoreModalOpen, setIsIgnoreModalOpen] = useState(false);

  const name = issue.properties.name || '';
  const datasetId = issue.properties.__datasetId;

  const nearMatchName =
    issue.properties.__action === 'edit' && issue.properties.__oldTags?.name;

  /** only supported for highway=*, not waterway=* or others */
  const enableQuickRename =
    project.metrics.config.osm_data.source.type === 'pbf' &&
    project.metrics.config.osm_data.source.pbf_filter.some((filter) =>
      filter.includes('highway'),
    );

  /** if this is a typo, the OSM feature which needs to be renamed */
  const osmType =
    issue.properties.__action === 'edit'
      ? EXPAND_FEATURE_TYPE[`${issue.id}`[0]! as OsmFeatureTypeShort]
      : undefined;
  const osmId = osmType && `${issue.id}`.slice(1);

  const { lat, lng } = lngLat;

  async function lockIssue() {
    if (!datasetId || !user) return; // silently skip if not logged in

    try {
      // we're slighly misusing this API, by treating specific issue as
      // a 'dataset'
      const newLock = await lockDataset(project.refTag, datasetId);
      onLock(newLock);
    } catch (ex) {
      console.error(ex);
    }
  }

  function openInID() {
    const qs = new URLSearchParams({ map: `18/${lat}/${lng}` });
    if (osmType) {
      qs.set('id', `${issue.id}`);
    }
    if (project.metrics.config.metadata.default_imagery) {
      qs.set('background', project.metrics.config.metadata.default_imagery);
    }
    if (project.metrics.config.metadata.default_imagery_overlays) {
      qs.set(
        'overlays',
        project.metrics.config.metadata.default_imagery_overlays.join(','),
      );
    }
    window.open(`${iD_URL}#${qs}`, '_blank', 'noopener');
    lockIssue();
  }

  async function openInJosm() {
    // no need for a loading indicator, since calling a localhost API
    // should be an instantaneous success or failure.
    try {
      const bounds = calcBBox([issue.geometry])!;
      // docs: https://josm.openstreetmap.de/wiki/Help/RemoteControlCommands
      const qs = new URLSearchParams({
        left: `${bounds.getWest()}`,
        right: `${bounds.getEast()}`,
        top: `${bounds.getNorth()}`,
        bottom: `${bounds.getSouth()}`,
      });
      if (osmType) qs.set('select', `${osmType}${osmId}`);

      await fetch(`http://127.0.0.1:8111/load_and_zoom?${qs}`, {
        mode: 'no-cors',
        signal: AbortSignal.timeout(5000),
      });
      lockIssue();
    } catch {
      // eslint-disable-next-line no-alert
      alert($('NoRefPage.josm_failed'));
    }
  }

  function openOnOsm() {
    window.open(
      osmType
        ? `https://www.openstreetmap.org/${osmType}/${osmId}`
        : `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`,
      '_blank',
      'noopener',
    );
  }

  return (
    <Stack gap="xs" align="center" p="xs">
      <Text size="lg" fw="bold" ta="center">
        {name}
      </Text>

      {nearMatchName && (
        <Alert
          color="orange"
          p="xs"
          icon={<IconAlertTriangle size={ICON_SIZE} />}
        >
          {$$('NoRefPage.near_match', { name: nearMatchName })}
        </Alert>
      )}

      {ignoredRow && (
        <Alert color="gray" p="xs" icon={<IconEyeOff size={ICON_SIZE} />}>
          {$$(
            'NoRefPage.ignored_by',
            {
              note: ignoredRow.note,
            },
            {
              user: () => <OsmUsername user={ignoredRow.username} />,
            },
          )}
        </Alert>
      )}

      {lock && (
        <Alert color="gray" p="xs" icon={<IconLock size={ICON_SIZE} />}>
          {$$(
            'NoRefPage.locked_by',
            { isAnonymous: `${!lock.username}` }, // for translations boolean switch
            {
              user: () => <OsmUsername user={lock.username} />,
              when: () => <TimeAgo date={lock.timestamp} />,
            },
          )}
        </Alert>
      )}

      <Group gap={4}>
        <Tooltip label={$('NoRefPage.copy')}>
          <ActionIcon
            variant="default"
            onClick={() => navigator.clipboard.writeText(name)}
          >
            <IconCopy size={ICON_SIZE} />
          </ActionIcon>
        </Tooltip>
        {enableQuickRename && (
          <Tooltip label={$('NoRefPage.quick_rename')}>
            <ActionIcon variant="default" onClick={() => setQuickFixOpen(true)}>
              <IconPencil size={ICON_SIZE} />
            </ActionIcon>
          </Tooltip>
        )}
        <Tooltip label={$('NoRefPage.edit_in', { app: 'iD' })}>
          <ActionIcon variant="default" onClick={openInID}>
            <img src={iDLogo} alt="" width={ICON_SIZE} height={ICON_SIZE} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={$('NoRefPage.edit_in', { app: 'JOSM' })}>
          <ActionIcon variant="default" onClick={openInJosm}>
            <img src={JosmLogo} alt="" width={ICON_SIZE} height={ICON_SIZE} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={$('NoRefPage.open_on_osm')}>
          <ActionIcon variant="default" onClick={openOnOsm}>
            <img src={OsmLogo} alt="" width={ICON_SIZE} height={ICON_SIZE} />
          </ActionIcon>
        </Tooltip>
        <Tooltip
          label={ignoredRow ? $('NoRefPage.unignore') : $('NoRefPage.ignore')}
        >
          <ActionIcon
            variant="default"
            onClick={() => setIsIgnoreModalOpen(true)}
            disabled={!datasetId}
          >
            {ignoredRow ? (
              <IconEye size={ICON_SIZE} />
            ) : (
              <IconEyeOff size={ICON_SIZE} />
            )}
          </ActionIcon>
        </Tooltip>
      </Group>

      {quickFixOpen && (
        <QuickFixModal
          project={project}
          issue={issue}
          onClose={() => setQuickFixOpen(false)}
          onComplete={lockIssue}
        />
      )}
      {isIgnoreModalOpen && datasetId && (
        <IgnoreModal
          project={project}
          issue={issue}
          datasetId={datasetId}
          ignoredRow={ignoredRow}
          onIgnore={onIgnore}
          onClose={() => setIsIgnoreModalOpen(false)}
        />
      )}
    </Stack>
  );
};
