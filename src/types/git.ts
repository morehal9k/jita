export interface GitCommitInfo {
  hash: string;
  shortHash: string;
  message: string;
  author: string;
  email: string;
  relativeTime: string;
  timestamp: number;
}

export interface LocalRepoStatus {
  name: string;
  path: string;
  branch: string;
  group?: string;
  isClean: boolean;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  stashed: boolean;
  stashCount: number;
  ahead: number;
  behind: number;
  lastCommit?: GitCommitInfo;
  isMyLastCommit?: boolean;
  error?: string;
}

export interface GitOverview {
  source?: "gita" | "repo_dir" | "none";
  configuredRepoDir?: string;
  groups?: string[];
  repositories: LocalRepoStatus[];
  leftOffRepositories?: LocalRepoStatus[];
  error?: string;
}
