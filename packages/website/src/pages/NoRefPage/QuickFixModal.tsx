import { use, useEffect, useState } from 'react';
import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  Select,
  Stack,
  Text,
} from '@mantine/core';
import {
  type BBox,
  type OsmFeature,
  type OsmPatchFeature,
  type Tags,
  getMapData,
  uploadChangeset,
} from 'osm-api';
// eslint-disable-next-line import-x/no-extraneous-dependencies
import pkg from '@osm-conflation-engine/cli/package.json' with { type: 'json' };
import type { Project } from '../../api/conflation.js';
import { AuthGateway } from '../../components/AuthGateway.js';
import { LocaleContext } from '../../context/LocaleContext.js';
import { calcBBox } from '../../util/geo.js';

interface Candidates {
  [name: string]: OsmFeature[];
}

type Status =
  | { type: 'idle' }
  | { type: 'uploading' }
  | { type: 'done'; changesetId: number }
  | { type: 'error'; error: Error };

/** expand the bbox by ~222 metres in all directions */
const BUFFER = 0.002;

interface Props {
  project: Project;
  issue: OsmPatchFeature;
  onClose(): void;
  onComplete(): void;
}

const QuickFixForm: React.FC<Props> = ({
  project,
  issue,
  onClose,
  onComplete,
}) => {
  const { $, $$ } = use(LocaleContext);
  const [candidates, setCandidates] = useState<Candidates>();
  const [loadError, setLoadError] = useState<unknown>();
  const [chosenName, setChosenName] = useState<string | null>(null);
  const [addNotName, setAddNotName] = useState(false);
  const [status, setStatus] = useState<Status>({ type: 'idle' });

  const newName = issue.properties.name || '';

  useEffect(() => {
    const bounds = calcBBox([issue.geometry]);
    if (!bounds) return;

    const bbox: BBox = [
      bounds.getWest() - BUFFER,
      bounds.getSouth() - BUFFER,
      bounds.getEast() + BUFFER,
      bounds.getNorth() + BUFFER,
    ];

    getMapData(bbox)
      .then((elements) => {
        const result: Candidates = {};
        for (const element of elements) {
          const name = element.tags?.name;
          // this modal is only shown for projects about roads
          if (element.type !== 'node' && element.tags?.highway && name) {
            result[name] ||= [];
            result[name].push(element);
          }
        }
        setCandidates(result);

        // if this is a typo, preselect the OSM feature with the similar name
        const nearMatchName =
          issue.properties.__action === 'edit' &&
          issue.properties.__oldTags?.name;
        if (nearMatchName && result[nearMatchName]) {
          setChosenName(nearMatchName);
        }
      })
      .catch(setLoadError);
  }, [issue]);

  async function onSave() {
    if (!candidates || !chosenName) return;
    setStatus({ type: 'uploading' });
    try {
      const modify = candidates[chosenName]!.map((element) => {
        const tags: Tags = { ...element.tags, name: newName };
        if (addNotName) {
          const existing = tags['not:name']?.split(';') || [];
          tags['not:name'] = [...new Set([...existing, chosenName])].join(';');
        }
        return { ...element, tags };
      });

      const result = await uploadChangeset(
        {
          comment: `Fix name (${chosenName} → ${newName})`,
          created_by: `osm-conflation-engine ${pkg.version}`,
          source: project.metrics.config.metadata.wiki_page,
          host:
            window.location.origin +
            window.location.pathname +
            window.location.hash,
        },
        { create: [], modify, delete: [] },
      );
      const changesetId = +Object.keys(result)[0]!;
      setStatus({ type: 'done', changesetId });
      onComplete();
    } catch (ex) {
      console.error(ex);
      setStatus({
        type: 'error',
        error: ex instanceof Error ? ex : new Error(`${ex}`),
      });
    }
  }

  if (status.type === 'done') {
    return (
      <Stack>
        <Text>
          {$$(
            'NoRefPage.QuickFix.done',
            {},
            {
              a: (props) => (
                <Anchor
                  {...props}
                  href={`https://www.openstreetmap.org/changeset/${status.changesetId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              ),
            },
          )}
        </Text>
        <Group justify="flex-end">
          <Button onClick={onClose}>{$('Common.close')}</Button>
        </Group>
      </Stack>
    );
  }

  if (loadError) {
    return <Alert color="red">{$('NoRefPage.QuickFix.load_failed')}</Alert>;
  }

  if (!candidates) return <Loader m="auto" />;

  const options = Object.entries(candidates)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([name, features]) => ({
      value: name,
      label: `${name} (${features.length})`,
    }));

  return (
    <Stack>
      {options.length ? (
        <Select
          label={$('NoRefPage.QuickFix.select_label', { name: newName })}
          placeholder={$('NoRefPage.QuickFix.select_placeholder')}
          data={options}
          value={chosenName}
          onChange={setChosenName}
          searchable
        />
      ) : (
        <Text>{$('NoRefPage.QuickFix.no_candidates')}</Text>
      )}

      <Checkbox
        checked={addNotName}
        onChange={(event) => setAddNotName(event.currentTarget.checked)}
        label={$$('NoRefPage.QuickFix.add_not_name')}
      />

      {status.type === 'error' && (
        <Alert color="red">
          {$('NoRefPage.QuickFix.failed', { message: status.error.message })}
        </Alert>
      )}

      <Group justify="flex-end">
        <Button variant="default" onClick={onClose}>
          {$('Common.cancel')}
        </Button>
        <Button
          onClick={onSave}
          disabled={!chosenName}
          loading={status.type === 'uploading'}
        >
          {$('Common.save')}
        </Button>
      </Group>
    </Stack>
  );
};

export const QuickFixModal: React.FC<Props> = (props) => {
  const { $ } = use(LocaleContext);
  return (
    <Modal opened onClose={props.onClose} title={$('NoRefPage.quick_rename')}>
      <AuthGateway>
        <QuickFixForm {...props} />
      </AuthGateway>
    </Modal>
  );
};
