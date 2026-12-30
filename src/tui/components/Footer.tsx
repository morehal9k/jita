import React from 'react';
import { Box, Text } from 'ink';

export function Footer({
  chatMode,
  commandMode,
  commandInput,
  filterMode,
  filterInput,
  isChatInputActive,
  chatInput,
  activeFilter,
  quotaInfo,
}: {
  chatMode: 'closed' | 'split' | 'fullscreen';
  commandMode: boolean;
  commandInput: string;
  filterMode: boolean;
  filterInput: string;
  isChatInputActive: boolean;
  chatInput: string;
  activeFilter?: string;
  quotaInfo?: string;
}) {
  // 1. Command Mode (k9s style ':')
  if (commandMode) {
    return (
      <Box marginTop={1} borderStyle="single" borderColor="cyan" paddingX={1} justifyContent="space-between">
        <Box gap={1}>
          <Text bold color="cyan">
            :{commandInput}
          </Text>
          <Text color="cyan">▋</Text>
        </Box>
        <Box gap={1}>
          <Text color="gray">
            Commands: <Text color="white">:action</Text>, <Text color="white">:jira</Text>, <Text color="white">:pr</Text>, <Text color="white">:git</Text>, <Text color="white">:chat [-f]</Text>, <Text color="white">:full</Text>, <Text color="white">:r</Text>, <Text color="white">:q</Text> | [Esc] cancel
          </Text>
        </Box>
      </Box>
    );
  }

  // 2. Filter Mode (vim style '/')
  if (filterMode) {
    return (
      <Box marginTop={1} borderStyle="single" borderColor="yellow" paddingX={1} justifyContent="space-between">
        <Box gap={1}>
          <Text bold color="yellow">
            /{filterInput}
          </Text>
          <Text color="yellow">▋</Text>
        </Box>
        <Box gap={1}>
          <Text color="gray">[Enter] apply filter | [Esc] clear</Text>
        </Box>
      </Box>
    );
  }

  // 3. Chat Prompt Input Mode
  if (isChatInputActive) {
    return (
      <Box marginTop={1} borderStyle="single" borderColor="cyan" paddingX={1} justifyContent="space-between">
        <Box gap={1}>
          <Text bold color="cyan">
            &gt; {chatInput}
          </Text>
          <Text color="cyan">▋</Text>
        </Box>
        <Box gap={1}>
          <Text color="gray">[Enter] Send prompt to Gemini | [Esc] Exit input</Text>
        </Box>
      </Box>
    );
  }

  // 4. Standard k9s-style keybinding footer
  return (
    <Box marginTop={1} borderStyle="single" borderColor="gray" paddingX={1} justifyContent="space-between">
      <Box gap={1} flexWrap="wrap">
        <Text>
          <Text bold color="yellow">&lt;1-5&gt;</Text> View
        </Text>
        <Text color="gray">|</Text>
        <Text>
          <Text bold color="yellow">&lt;:&gt;</Text> Cmd
        </Text>
        <Text color="gray">|</Text>
        <Text>
          <Text bold color="yellow">&lt;/&gt;</Text> Filter{activeFilter ? ` [${activeFilter}]` : ''}
        </Text>
        <Text color="gray">|</Text>
        <Text>
          <Text bold color="yellow">&lt;g&gt;</Text> {chatMode === 'closed' ? 'Open Chat' : 'Close Chat'}
        </Text>
        <Text color="gray">|</Text>
        <Text>
          <Text bold color="yellow">&lt;z&gt;</Text> {chatMode === 'fullscreen' ? 'Unzoom' : 'Fullscreen'}
        </Text>
        <Text color="gray">|</Text>
        <Text>
          <Text bold color="yellow">&lt;j/k&gt;</Text> Nav
        </Text>
        <Text color="gray">|</Text>
        <Text>
          <Text bold color="yellow">&lt;Enter&gt;</Text> Open
        </Text>
        <Text color="gray">|</Text>
        <Text>
          <Text bold color="yellow">&lt;c&gt;</Text> Copy
        </Text>
      </Box>

      <Box gap={1}>
        {quotaInfo ? (
          <>
            <Text color="cyan">{quotaInfo}</Text>
            <Text color="gray">|</Text>
          </>
        ) : null}
        <Text>
          <Text bold color="yellow">&lt;r&gt;</Text> Refresh
        </Text>
        <Text color="gray">|</Text>
        <Text>
          <Text bold color="yellow">&lt;:q&gt;</Text> Quit
        </Text>
      </Box>
    </Box>
  );
}
