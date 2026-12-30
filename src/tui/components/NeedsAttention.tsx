import React from "react";
import { Box, Text } from "ink";
import { JiraIssue } from "@/types/jira";
import { GitHubPullRequest } from "@/types/github";
import { LocalRepoStatus } from "@/types/git";

export function NeedsAttention({
  reviewRequests,
  inProgressJira,
  dirtyRepos = [],
  leftOffRepos = [],
}: {
  reviewRequests: GitHubPullRequest[];
  inProgressJira: JiraIssue[];
  dirtyRepos?: LocalRepoStatus[];
  leftOffRepos?: LocalRepoStatus[];
}) {
  const activeLeftOff = dirtyRepos.length === 0 ? leftOffRepos.slice(0, 2) : [];
  const totalCount = reviewRequests.length + inProgressJira.length + dirtyRepos.length + activeLeftOff.length;
  if (totalCount === 0) return null;

  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="yellow"
      paddingX={1}
      marginBottom={1}
    >
      <Box marginBottom={0}>
        <Text bold color="yellow">
          ⚠ ACTION ITEMS & FOCUS ({totalCount})
        </Text>
      </Box>
      <Box flexDirection="column">
        {reviewRequests.slice(0, 3).map((pr) => (
          <Box key={pr.id} gap={1}>
            <Text bold color="magenta">
              [Review Request]
            </Text>
            <Text bold color="white">
              {pr.repo}#{pr.number}:
            </Text>
            <Text color="gray" wrap="truncate">
              {pr.title}
            </Text>
          </Box>
        ))}
        {inProgressJira.slice(0, 3).map((issue) => (
          <Box key={issue.id} gap={1}>
            <Text bold color="cyan">
              [{issue.key}]
            </Text>
            <Text bold color="yellow">
              (In Progress):
            </Text>
            <Text color="white" wrap="truncate">
              {issue.summary}
            </Text>
          </Box>
        ))}
        {dirtyRepos.slice(0, 3).map((repo) => (
          <Box key={repo.path} gap={1}>
            <Text bold color="red">
              [Local Repo]
            </Text>
            <Text bold color="white">
              {repo.group ? `[${repo.group}] ` : ""}{repo.name} ({repo.branch}):
            </Text>
            <Text color="yellow">
              {[
                repo.staged && "+staged",
                repo.unstaged && "*unstaged",
                repo.untracked && "?untracked",
                repo.stashed && `$stash(${repo.stashCount})`,
                repo.ahead > 0 && `↑${repo.ahead}`,
                repo.behind > 0 && `↓${repo.behind}`,
              ].filter(Boolean).join(" ")}
            </Text>
          </Box>
        ))}
        {activeLeftOff.map((repo) => (
          <Box key={repo.path} gap={1}>
            <Text bold color="cyan">
              [Left Off]
            </Text>
            <Text bold color="white">
              {repo.group ? `[${repo.group}] ` : ""}{repo.name} ({repo.branch}):
            </Text>
            <Text color="gray" wrap="truncate">
              {repo.lastCommit?.message || "active session"}
            </Text>
          </Box>
        ))}
        {totalCount > 6 && (
          <Text color="gray" italic>
            + {totalCount - 6} more action items...
          </Text>
        )}
      </Box>
    </Box>
  );
}
