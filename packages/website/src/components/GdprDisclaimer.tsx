import { use } from 'react';
import { Avatar, Text } from '@mantine/core';
import { AuthContext } from '../context/AuthContext.js';
import { LocaleContext } from '../context/LocaleContext.js';
import { OsmUsername } from './OsmUsername.js';

export const GdprDisclaimer: React.FC = () => {
  const { user } = use(AuthContext);
  const { $$ } = use(LocaleContext);

  if (!user) return null;

  return (
    <Text component="div" size="xs" c="dimmed">
      {$$('ReviewModal.username_notice', undefined, {
        user: () => <OsmUsername user={user.display_name} fw={700} inherit />,
        avatar: () => (
          <Avatar
            src={user.img?.href}
            name={user.display_name}
            size={18}
            radius="xl"
            display="inline-flex"
            style={{ verticalAlign: 'text-bottom' }}
          />
        ),
      })}
    </Text>
  );
};
