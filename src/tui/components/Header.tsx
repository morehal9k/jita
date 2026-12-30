import React from 'react';
import { Box, Text } from 'ink';
import { TuiView } from '../utils/commands';

export function Header({
  jiraConnected,
  githubConnected,
  gitConnected,
  jiraUser,
  lastRefreshedAt,
  toastMessage,
  activePage,
  actionCount,
  actionTotal,
  jiraCount,
  jiraTotal,
  githubCount,
  githubTotal,
  gitCount,
  gitTotal,
  chatMode,
  activeFilter,
  quotaInfo,
}: {
  jiraConnected: boolean;
  githubConnected: boolean;
  gitConnected?: boolean;
  jiraUser?: string;
  lastRefreshedAt?: string;
  toastMessage?: string;
  activePage: TuiView;
  actionCount: number;
  actionTotal: number;
  jiraCount: number;
  jiraTotal: number;
  githubCount: number;
  githubTotal: number;
  gitCount: number;
  gitTotal: number;
  chatMode: 'closed' | 'split' | 'fullscreen';
  activeFilter?: string;
  quotaInfo?: string;
}) {
  const tabs: { id: TuiView; key: string; label: string; count: number; total: number; color: string }[] = [
    { id: 'actionItems', key: '1', label: 'actions', count: actionCount, total: actionTotal, color: 'yellow' },
    { id: 'jira', key: '2', label: 'jira', count: jiraCount, total: jiraTotal, color: 'blue' },
    { id: 'github', key: '3', label: 'prs', count: githubCount, total: githubTotal, color: 'magenta' },
    { id: 'git', key: '4', label: 'repos', count: gitCount, total: gitTotal, color: 'green' },
    {
      id: 'chat',
      key: '5',
      label: chatMode === 'fullscreen' ? 'gemini:full' : chatMode === 'split' ? 'gemini:split' : 'gemini',
      count: 0,
      total: 0,
      color: 'cyan',
    },
  ];

  const formatCount = (count: number, total: number) => {
    if (activeFilter && count !== total) {
      return `[${count}/${total}]`;
    }
    return `[${total}]`;
  };

  return (
    <Box flexDirection="column" marginBottom={0}>
      {/* k9s Cluster/Environment Info Block */}
      <Box flexDirection="row" gap={1}>
        {/* Left Box: Environment Status */}
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor="blue"
          paddingX={1}
          flexGrow={1}
        >
          <Box justifyContent="space-between">
            <Text bold color="cyan">
              ┌/ JITA (v0.1.0)
            </Text>
            {toastMessage ? (
              <Text bold color="yellow">
                ● {toastMessage}
              </Text>
            ) : (
              <Text color="gray">
                {lastRefreshedAt
                  ? new Date(lastRefreshedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                  : ''}
              </Text>
            )}
          </Box>
          <Box gap={1} marginTop={0}>
            <Text color={jiraConnected ? 'green' : 'red'}>
              Jira: {jiraConnected ? '● Connected' : '○ Error'} {jiraUser ? `(${jiraUser})` : ''}
            </Text>
            <Text color="gray">•</Text>
            <Text color={githubConnected ? 'green' : 'red'}>
              GitHub: {githubConnected ? '● Connected' : '○ Error'}
            </Text>
            {gitConnected !== undefined && (
              <>
                <Text color="gray">•</Text>
                <Text color={gitConnected ? 'green' : 'gray'}>
                  Git: {gitConnected ? '● Ready' : '○ Off'} ({gitTotal} repos)
                </Text>
              </>
            )}
          </Box>
        </Box>

        {/* Right Box: Active View Context (k9s style) */}
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor="gray"
          paddingX={1}
          width={36}
        >
          <Box justifyContent="space-between">
            <Text color="gray">View:</Text>
            <Text bold color="yellow">
              {activePage === 'actionItems'
                ? `Actions ${formatCount(actionCount, actionTotal)}`
                : activePage === 'jira'
                ? `Jira ${formatCount(jiraCount, jiraTotal)}`
                : activePage === 'github'
                ? `PRs ${formatCount(githubCount, githubTotal)}`
                : activePage === 'git'
                ? `Repos ${formatCount(gitCount, gitTotal)}`
                : 'Gemini Chat'}
            </Text>
          </Box>
          <Box justifyContent="space-between">
            <Text color="gray">Filter:</Text>
            <Text color={activeFilter ? 'yellow' : 'gray'}>
              {activeFilter ? `/${activeFilter}` : '<none>'}
            </Text>
          </Box>
        </Box>
      </Box>

      {/* k9s Menu Bar */}
      <Box gap={1} marginY={0} paddingX={1} justifyContent="space-between" flexWrap="wrap">
        <Box gap={1}>
          {tabs.map((tab) => {
            const isActive = activePage === tab.id;
            return (
              <Box key={tab.id} marginRight={1}>
                <Text>
                  <Text bold color="yellow">&lt;{tab.key}&gt;</Text>{' '}
                  <Text
                    bold={isActive}
                    color={isActive ? 'black' : (tab.color as any)}
                    backgroundColor={isActive ? (tab.color as any) : undefined}
                  >
                    {tab.label}
                    {tab.total > 0 ? ` ${formatCount(tab.count, tab.total)}` : ''}
                  </Text>
                </Text>
              </Box>
            );
          })}
        </Box>

        <Box gap={1}>
          <Text>
            <Text bold color="yellow">&lt;d&gt;</Text> describe
          </Text>
          <Text color="gray">•</Text>
          <Text>
            <Text bold color="yellow">&lt;c&gt;</Text> copy
          </Text>
          <Text color="gray">•</Text>
          <Text>
            <Text bold color="yellow">&lt;:&gt;</Text> cmd
          </Text>
          <Text color="gray">•</Text>
          <Text>
            <Text bold color="yellow">&lt;/&gt;</Text> filter
          </Text>
        </Box>
      </Box>
    </Box>
  );
}
