import { use, useState } from 'react';
import { Alert, Button, Group, Modal, Stack, Textarea } from '@mantine/core';
import type { OsmPatchFeature } from 'osm-api';
import {
  type IgnoredRow,
  type Project,
  addToIgnoreList,
  markIgnoreListAsReviewed,
} from '../../api/conflation.js';
import { AuthGateway } from '../../components/AuthGateway.js';
import { OsmUsername } from '../../components/OsmUsername.js';
import { GdprDisclaimer } from '../../components/GdprDisclaimer.js';
import { LocaleContext } from '../../context/LocaleContext.js';

type Status =
  | { type: 'idle' }
  //
  | { type: 'saving' }
  | { type: 'error'; error: Error };

interface Props {
  project: Project;
  issue: OsmPatchFeature;
  datasetId: string;
  ignoredRow: IgnoredRow | undefined;
  onIgnore(): void;
  onClose(): void;
}

const IgnoreModalInner: React.FC<Props> = ({
  project,
  issue,
  datasetId,
  ignoredRow,
  onIgnore,
  onClose,
}) => {
  const { $, $$ } = use(LocaleContext);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<Status>({ type: 'idle' });

  async function onSave() {
    setStatus({ type: 'saving' });
    try {
      if (ignoredRow) {
        // already ignored, so "reject" the ignore to undo it.
        await markIgnoreListAsReviewed(project.refTag, {
          rowIds: [datasetId],
          review_comment: note.trim(),
          review_decision: false,
        });
      } else {
        await addToIgnoreList(project.refTag, {
          rowId: datasetId,
          note: note.trim(),
          label: '', // should we be using this field?
          local_key: issue.properties.name || '',
        });
      }
      onIgnore();
      onClose();
    } catch (ex) {
      console.error(ex);
      setStatus({
        type: 'error',
        error: ex instanceof Error ? ex : new Error(`${ex}`),
      });
    }
  }

  return (
    <Stack>
      <Textarea
        label={
          ignoredRow
            ? $$('IgnoreModal.unignore_note_label', undefined, {
                user: () => <OsmUsername user={ignoredRow.username} inherit />,
              })
            : $('IgnoreModal.note_label')
        }
        value={note}
        onChange={(event) => setNote(event.currentTarget.value)}
        autosize
        minRows={2}
        required
        data-autofocus
      />

      <GdprDisclaimer />

      {status.type === 'error' && (
        <Alert color="red">{status.error.message}</Alert>
      )}

      <Group justify="flex-end">
        <Button variant="default" onClick={onClose}>
          {$('Common.cancel')}
        </Button>
        <Button
          onClick={onSave}
          disabled={!note.trim()}
          loading={status.type === 'saving'}
        >
          {$('Common.save')}
        </Button>
      </Group>
    </Stack>
  );
};

export const IgnoreModal: React.FC<Props> = (props) => {
  const { $ } = use(LocaleContext);
  return (
    <Modal
      opened
      onClose={props.onClose}
      title={props.ignoredRow ? $('NoRefPage.unignore') : $('NoRefPage.ignore')}
    >
      <AuthGateway>
        <IgnoreModalInner {...props} />
      </AuthGateway>
    </Modal>
  );
};
