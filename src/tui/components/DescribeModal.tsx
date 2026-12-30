import React from 'react';
import { Box, Text } from 'ink';

export interface DescribeItem {
  title: string;
  fields: { label: string; value: string | number | boolean | undefined; color?: string }[];
}

export function DescribeModal({
  item,
  onClose,
}: {
  item: DescribeItem;
  onClose: () => void;
}) {
  return (
    <Box
      flexDirection="column"
      borderStyle="double"
      borderColor="cyan"
      paddingX={1}
      flexGrow={1}
      height="100%"
    >
      <Box justifyContent="space-between" marginBottom={1}>
        <Text bold color="cyan">
          ◆ Describe: {item.title}
        </Text>
        <Text color="gray">[Esc or d to close]</Text>
      </Box>

      <Box flexDirection="column" gap={0} flexGrow={1} overflow="hidden">
        {item.fields.map((f, i) => {
          if (f.value === undefined || f.value === null || f.value === '') return null;
          return (
            <Box key={i} gap={1}>
              <Box width={16}>
                <Text bold color="cyan">
                  {f.label}:
                </Text>
              </Box>
              <Box flexGrow={1}>
                <Text color={(f.color as any) || 'white'}>
                  {String(f.value)}
                </Text>
              </Box>
            </Box>
          );
        })}
      </Box>

      <Box marginTop={1} borderStyle="single" borderColor="gray" paddingX={1} justifyContent="space-between">
        <Text color="gray">Press [Enter] to open • [c] to copy path/url • [Esc] to return to table</Text>
      </Box>
    </Box>
  );
}
