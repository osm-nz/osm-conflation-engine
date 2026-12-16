import { use } from 'react';
import { Group, HoverCard, Text } from '@mantine/core';
import { IconRosetteDiscountCheckFilled } from '@tabler/icons-react';
import TimeAgo from 'react-timeago-i18n';
import { LocaleContext } from '../context/LocaleContext.js';
import { OsmUsername } from './OsmUsername.js';

export const SelfBadge: React.FC<{
  username: string;
  timestamp: string;
  size?: number;
}> = ({ username, timestamp, size = 18 }) => {
  const { $, $$ } = use(LocaleContext);

  return (
    <HoverCard width={390} shadow="md" withArrow openDelay={150}>
      <HoverCard.Target>
        <IconRosetteDiscountCheckFilled
          size={size}
          color="var(--mantine-color-blue-5)"
          style={{ cursor: 'help', flexShrink: 0 }}
        />
      </HoverCard.Target>

      <HoverCard.Dropdown>
        <Group gap="xs" mb={4} wrap="nowrap">
          <IconRosetteDiscountCheckFilled
            size={20}
            color="var(--mantine-color-blue-5)"
          />
          <Text fw={600} size="sm">
            {$('OidcBadge.verified')}
          </Text>
        </Group>
        <Text component="div" size="sm" c="dimmed">
          {$$(
            'SelfBadge.explanation',
            {},
            {
              user: () => <OsmUsername user={username} />,
              when: () => <TimeAgo date={timestamp} />,
            },
          )}
        </Text>
      </HoverCard.Dropdown>
    </HoverCard>
  );
};
