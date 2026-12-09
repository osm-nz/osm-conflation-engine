import { use } from 'react';
import { Kbd, List, Modal, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { LocaleContext } from '../../context/LocaleContext.js';

export const HelpModal: React.FC<{ onClose(): void }> = ({ onClose }) => {
  const { $, $$ } = use(LocaleContext);

  return (
    <Modal opened onClose={onClose} title={$('Common.help')}>
      <Stack>
        <Title order={4}>{$('NoRefPage.shortcuts')}</Title>
        <List spacing="xs">
          <List.Item icon={<Kbd>b</Kbd>}>
            {$('NoRefPage.shortcut_imagery')}
          </List.Item>
          <List.Item icon={<Kbd>h</Kbd>}>
            {$('NoRefPage.shortcut_hide')}
          </List.Item>
        </List>

        <Title order={4}>{$('NoRefPage.tips')}</Title>
        <Text>
          {$$('NoRefPage.tip_export', undefined, {
            icon: () => (
              <ThemeIcon
                variant="default"
                size="sm"
                style={{ verticalAlign: 'middle' }}
              >
                <IconDownload size={14} />
              </ThemeIcon>
            ),
          })}
        </Text>
      </Stack>
    </Modal>
  );
};
