import fs from "fs";
import path from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import { LocalRepoStatus, GitOverview, GitCommitInfo } from "../../types/git";

const execFileAsync = promisify(execFile);

/**
 * Parses REPO_DIR value, handling colon separation and tilde expansion.
 */
export function parseRepoDirs(repoDirEnv?: string): string[] {
  if (!repoDirEnv || !repoDirEnv.trim()) {
    return [];
  }

  const rawPaths = repoDirEnv.split(":").map((p) => p.trim()).filter(Boolean);
  const home = os.homedir();

  return rawPaths.map((p) => {
    if (p === "~") return home;
    if (p.startsWith("~/")) return path.join(home, p.slice(2));
    return path.resolve(p);
  });
}

/**
 * Parses output of `git status --porcelain=v2 --branch`
 */
export function parseGitPorcelainV2(output: string): {
  branch: string;
  isClean: boolean;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  ahead: number;
  behind: number;
} {
  let branch = "HEAD";
  let ahead = 0;
  let behind = 0;
  let staged = false;
  let unstaged = false;
  let untracked = false;

  const lines = output.split("\n");
  for (const line of lines) {
    if (!line) continue;

    if (line.startsWith("# branch.head ")) {
      branch = line.slice("# branch.head ".length).trim();
    } else if (line.startsWith("# branch.ab ")) {
      const match = line.match(/\+(\d+)\s+-(\d+)/);
      if (match) {
        ahead = parseInt(match[1], 10);
        behind = parseInt(match[2], 10);
      }
    } else if (line.startsWith("1 ") || line.startsWith("2 ")) {
      const parts = line.split(" ");
      const xy = parts[1];
      if (xy) {
        if (xy[0] !== ".") staged = true;
        if (xy[1] !== ".") unstaged = true;
      }
    } else if (line.startsWith("u ")) {
      staged = true;
      unstaged = true;
    } else if (line.startsWith("? ")) {
      untracked = true;
    }
  }

  const isClean = !staged && !unstaged && !untracked;

  return {
    branch,
    isClean,
    staged,
    unstaged,
    untracked,
    ahead,
    behind,
  };
}

/**
 * Parses output of `git stash list`
 */
export function parseGitStashCount(output: string): number {
  if (!output || !output.trim()) return 0;
  return output.trim().split("\n").filter(Boolean).length;
}

/**
 * Parses output of `git log -1 --format=%H%x00%h%x00%s%x00%an%x00%ae%x00%cr%x00%ct`
 */
export function parseGitLog(output: string): GitCommitInfo | undefined {
  if (!output || !output.trim()) return undefined;
  const parts = output.trim().split("\0");
  if (parts.length < 7) return undefined;

  return {
    hash: parts[0],
    shortHash: parts[1],
    message: parts[2],
    author: parts[3],
    email: parts[4],
    relativeTime: parts[5],
    timestamp: parseInt(parts[6], 10) || 0,
  };
}

/**
 * Discovers repositories and groups directly from Gita configuration.
 * Default path: ~/.config/gita/
 */
export function loadGitaConfig(configDir?: string): {
  source: "gita" | "none";
  repos: { name: string; path: string; group?: string }[];
  groups: string[];
} {
  const gitaDir = configDir ?? path.join(os.homedir(), ".config", "gita");
  const reposCsv = path.join(gitaDir, "repos.csv");
  const groupsCsv = path.join(gitaDir, "groups.csv");

  if (!fs.existsSync(reposCsv)) {
    return { source: "none", repos: [], groups: [] };
  }

  try {
    // 1. Parse groups.csv -> { repoName: groupName }
    const repoToGroup: Record<string, string> = {};
    const groupSet = new Set<string>();

    if (fs.existsSync(groupsCsv)) {
      const groupLines = fs.readFileSync(groupsCsv, "utf8").split("\n");
      for (const line of groupLines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const parts = trimmed.split(":");
        if (parts.length >= 2) {
          const groupName = parts[0].trim();
          if (groupName) groupSet.add(groupName);
          const repoNames = parts[1].split(/\s+/).filter(Boolean);
          for (const r of repoNames) {
            repoToGroup[r] = groupName;
          }
        }
      }
    }

    // 2. Parse repos.csv
    const repoLines = fs.readFileSync(reposCsv, "utf8").split("\n");
    const repos: { name: string; path: string; group?: string }[] = [];

    for (const line of repoLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split(",");
      if (parts.length >= 2) {
        const repoPath = parts[0].trim();
        const repoName = parts[1].trim();

        // Verify directory exists on disk
        if (fs.existsSync(repoPath) && fs.existsSync(path.join(repoPath, ".git"))) {
          const group = repoToGroup[repoName];
          repos.push({
            name: repoName,
            path: repoPath,
            group,
          });
        }
      }
    }

    return {
      source: repos.length > 0 ? "gita" : "none",
      repos,
      groups: Array.from(groupSet),
    };
  } catch {
    return { source: "none", repos: [], groups: [] };
  }
}

/**
 * Resolves current user name and email from local git configuration and environment.
 */
let cachedGitUser: { email?: string; name?: string } | null = null;
export async function resolveGitUser(): Promise<{ email?: string; name?: string }> {
  if (cachedGitUser) return cachedGitUser;

  const emails = new Set<string>();
  const names = new Set<string>();

  if (process.env.GIT_AUTHOR_EMAIL) emails.add(process.env.GIT_AUTHOR_EMAIL.toLowerCase());
  if (process.env.GIT_COMMITTER_EMAIL) emails.add(process.env.GIT_COMMITTER_EMAIL.toLowerCase());
  if (process.env.GIT_AUTHOR_NAME) names.add(process.env.GIT_AUTHOR_NAME.toLowerCase());
  if (process.env.GIT_COMMITTER_NAME) names.add(process.env.GIT_COMMITTER_NAME.toLowerCase());

  try {
    const emailRes = await execFileAsync("git", ["config", "user.email"]).catch(() => ({ stdout: "" }));
    if (emailRes.stdout.trim()) emails.add(emailRes.stdout.trim().toLowerCase());
  } catch {}

  try {
    const nameRes = await execFileAsync("git", ["config", "user.name"]).catch(() => ({ stdout: "" }));
    if (nameRes.stdout.trim()) names.add(nameRes.stdout.trim().toLowerCase());
  } catch {}

  cachedGitUser = {
    email: Array.from(emails)[0],
    name: Array.from(names)[0],
  };
  return cachedGitUser;
}

/**
 * Finds all git repositories directly in or immediate subdirectories of given directories.
 */
export async function discoverGitRepositories(dirs: string[]): Promise<string[]> {
  const repoPaths: Set<string> = new Set();

  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      const stat = await fs.promises.stat(dir);
      if (!stat.isDirectory()) continue;

      if (fs.existsSync(path.join(dir, ".git"))) {
        repoPaths.add(dir);
        continue;
      }

      const entries = await fs.promises.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const subDir = path.join(dir, entry.name);
          if (fs.existsSync(path.join(subDir, ".git"))) {
            repoPaths.add(subDir);
          }
        }
      }
    } catch {}
  }

  return Array.from(repoPaths);
}

/**
 * Inspects a single git repository.
 */
export async function inspectGitRepo(
  repoPath: string,
  group?: string,
  currentUser?: { email?: string; name?: string }
): Promise<LocalRepoStatus> {
  const name = path.basename(repoPath);

  try {
    const [statusResult, stashResult, logResult] = await Promise.all([
      execFileAsync("git", ["status", "--porcelain=v2", "--branch"], {
        cwd: repoPath,
        timeout: 5000,
      }),
      execFileAsync("git", ["stash", "list"], {
        cwd: repoPath,
        timeout: 5000,
      }).catch(() => ({ stdout: "" })),
      execFileAsync("git", ["log", "-1", "--format=%H%x00%h%x00%s%x00%an%x00%ae%x00%cr%x00%ct"], {
        cwd: repoPath,
        timeout: 5000,
      }).catch(() => ({ stdout: "" })),
    ]);

    const parsedStatus = parseGitPorcelainV2(statusResult.stdout);
    const stashCount = parseGitStashCount(stashResult.stdout);
    const lastCommit = parseGitLog(logResult.stdout);

    let isMyLastCommit = false;
    if (lastCommit && currentUser) {
      if (currentUser.email && lastCommit.email.toLowerCase() === currentUser.email.toLowerCase()) {
        isMyLastCommit = true;
      } else if (currentUser.name && lastCommit.author.toLowerCase() === currentUser.name.toLowerCase()) {
        isMyLastCommit = true;
      }
    }

    return {
      name,
      path: repoPath,
      group,
      ...parsedStatus,
      stashed: stashCount > 0,
      stashCount,
      lastCommit,
      isMyLastCommit,
    };
  } catch (err: any) {
    return {
      name,
      path: repoPath,
      group,
      branch: "unknown",
      isClean: false,
      staged: false,
      unstaged: false,
      untracked: false,
      stashed: false,
      stashCount: 0,
      ahead: 0,
      behind: 0,
      error: err.message || "Failed to inspect git repository",
    };
  }
}

/**
 * Computes the "Where You Left Off" active repository collection.
 * Surfaces repositories that:
 *  1. Have uncommitted/stashed changes
 *  2. Have unpushed commits (ahead > 0)
 *  3. Are on an active feature branch
 *  4. Or had commits by the current user within the last 72 hours
 * Sorted by newest activity timestamp first.
 */
export function computeLeftOffRepos(repositories: LocalRepoStatus[]): LocalRepoStatus[] {
  const nowSec = Math.floor(Date.now() / 1000);
  const seventyTwoHoursSec = 72 * 3600;

  const candidates = repositories.filter((r) => {
    // Has dirty changes or stash
    if (!r.isClean || r.stashed) return true;
    // Has unpushed commits
    if (r.ahead > 0) return true;
    // On a feature branch (not main, master, develop, or detached)
    const isStandardBranch = ["main", "master", "develop", "HEAD", "(detached)"].includes(r.branch);
    if (!isStandardBranch) return true;
    // Was touched by current user in the last 72 hours
    if (r.isMyLastCommit && r.lastCommit && nowSec - r.lastCommit.timestamp <= seventyTwoHoursSec) {
      return true;
    }
    return false;
  });

  // Sort: dirty worktrees first, then newest commit timestamp
  return candidates.sort((a, b) => {
    const aDirty = !a.isClean || a.stashed || a.ahead > 0;
    const bDirty = !b.isClean || b.stashed || b.ahead > 0;
    if (aDirty && !bDirty) return -1;
    if (!aDirty && bDirty) return 1;

    const aTime = a.lastCommit?.timestamp ?? 0;
    const bTime = b.lastCommit?.timestamp ?? 0;
    return bTime - aTime;
  });
}

/**
 * Concurrency helper to run promises in bounded batches.
 */
async function mapConcurrently<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += limit) {
    const chunk = items.slice(i, i + limit);
    const chunkResults = await Promise.all(chunk.map(fn));
    results.push(...chunkResults);
  }
  return results;
}

/**
 * Resolves all repositories from Gita config or REPO_DIR.
 */
export async function fetchLocalReposOverview(repoDirEnv?: string): Promise<GitOverview> {
  const gitaConfig = loadGitaConfig();
  const currentUser = await resolveGitUser();

  try {
    let repoItems: { path: string; name: string; group?: string }[] = [];
    let source: "gita" | "repo_dir" | "none" = "none";
    let configuredRepoDir: string | undefined = undefined;
    let groups: string[] = [];

    if (gitaConfig.source === "gita" && gitaConfig.repos.length > 0) {
      source = "gita";
      repoItems = gitaConfig.repos;
      groups = gitaConfig.groups;
    } else {
      const rawEnv = repoDirEnv ?? process.env.REPO_DIR;
      configuredRepoDir = rawEnv;
      const dirs = parseRepoDirs(rawEnv);

      if (dirs.length > 0) {
        source = "repo_dir";
        const paths = await discoverGitRepositories(dirs);
        repoItems = paths.map((p) => ({ path: p, name: path.basename(p) }));
      }
    }

    if (repoItems.length === 0) {
      return {
        source,
        configuredRepoDir,
        groups: [],
        repositories: [],
        leftOffRepositories: [],
      };
    }

    // Inspect repositories concurrently in batches of 15
    const repositories = await mapConcurrently(repoItems, 15, (item) =>
      inspectGitRepo(item.path, item.group, currentUser)
    );

    // Compute left off repositories
    const leftOffRepositories = computeLeftOffRepos(repositories);

    // Sort catalog: attention items first, then by group, then by name
    repositories.sort((a, b) => {
      const aNeedsAttention = !a.isClean || a.ahead > 0 || a.behind > 0;
      const bNeedsAttention = !b.isClean || b.ahead > 0 || b.behind > 0;
      if (aNeedsAttention && !bNeedsAttention) return -1;
      if (!aNeedsAttention && bNeedsAttention) return 1;

      if (a.group && b.group && a.group !== b.group) {
        return a.group.localeCompare(b.group);
      }
      return a.name.localeCompare(b.name);
    });

    return {
      source,
      configuredRepoDir,
      groups,
      repositories,
      leftOffRepositories,
    };
  } catch (err: any) {
    return {
      source: gitaConfig.source,
      repositories: [],
      leftOffRepositories: [],
      error: err.message,
    };
  }
}
