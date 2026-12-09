import { type PropsWithChildren, use, useState } from 'react';
import { Button, Center, Stack, Text } from '@mantine/core';
import { LocaleContext } from '../../context/LocaleContext.js';

const STORAGE_KEY = 'ackMobileData';

const isMobileDevice = /Android|iP(hone|[oa]d)/i.test(navigator.userAgent);

function hasAcknowledged() {
  try {
    return !!localStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
}

/** warns mobile users before downloading a large file */
export const MobileDataGateway: React.FC<PropsWithChildren> = ({
  children,
}) => {
  const { $ } = use(LocaleContext);
  const [isConfirmed, setIsConfirmed] = useState(
    () => !isMobileDevice || hasAcknowledged(),
  );

  if (isConfirmed) return children;

  return (
    <Center p="xl">
      <Stack align="center" maw={500}>
        <Text>{$('NoRefPage.mobile_data_warning')}</Text>
        <Button
          onClick={() => {
            setIsConfirmed(true);
            try {
              localStorage.setItem(STORAGE_KEY, '1');
            } catch {
              // not important
            }
          }}
        >
          {$('Common.continue')}
        </Button>
      </Stack>
    </Center>
  );
};
