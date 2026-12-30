import { describe, it, expect } from "vitest";
import os from "os";
import path from "path";
import fs from "fs";
import {
  parseRepoDirs,
  parseGitPorcelainV2,
  parseGitStashCount,
  parseGitLog,
  loadGitaConfig,
  computeLeftOffRepos,
} from "../src/lib/git/status";

describe("parseRepoDirs", () => {
  it("parses colon-separated directories and expands home directory", () => {
    const parsed = parseRepoDirs("~/projects:/tmp/repos");
    expect(parsed.length).toBe(2);
    expect(parsed[0].startsWith("~")).toBe(false);
    expect(parsed[1]).toBe("/tmp/repos");
  });

  it("handles empty or unset variable cleanly", () => {
    expect(parseRepoDirs(undefined)).toEqual([]);
    expect(parseRepoDirs("")).toEqual([]);
    expect(parseRepoDirs("   ")).toEqual([]);
  });
});

describe("parseGitPorcelainV2", () => {
  it("parses clean state on main with upstream in sync", () => {
    const raw = [
      "# branch.oid 1234567890abcdef",
      "# branch.head main",
      "# branch.upstream origin/main",
      "# branch.ab +0 -0",
    ].join("\n");

    const result = parseGitPorcelainV2(raw);
    expect(result.branch).toBe("main");
    expect(result.isClean).toBe(true);
    expect(result.staged).toBe(false);
    expect(result.unstaged).toBe(false);
    expect(result.untracked).toBe(false);
    expect(result.ahead).toBe(0);
    expect(result.behind).toBe(0);
  });

  it("parses dirty state with staged, unstaged, untracked changes and ahead/behind", () => {
    const raw = [
      "# branch.oid 1234567890abcdef",
      "# branch.head feature/test",
      "# branch.upstream origin/feature/test",
      "# branch.ab +3 -1",
      "1 M. N... 100644 100644 100644 abc def src/index.ts",
      "1 .M N... 100644 100644 100644 abc def src/other.ts",
      "? untracked.txt",
    ].join("\n");

    const result = parseGitPorcelainV2(raw);
    expect(result.branch).toBe("feature/test");
    expect(result.isClean).toBe(false);
    expect(result.staged).toBe(true);
    expect(result.unstaged).toBe(true);
    expect(result.untracked).toBe(true);
    expect(result.ahead).toBe(3);
    expect(result.behind).toBe(1);
  });

  it("handles detached HEAD", () => {
    const raw = [
      "# branch.oid 1234567890abcdef",
      "# branch.head (detached)",
    ].join("\n");

    const result = parseGitPorcelainV2(raw);
    expect(result.branch).toBe("(detached)");
    expect(result.isClean).toBe(true);
    expect(result.ahead).toBe(0);
    expect(result.behind).toBe(0);
  });
});

describe("parseGitStashCount", () => {
  it("counts stash lines correctly", () => {
    expect(parseGitStashCount("")).toBe(0);
    expect(parseGitStashCount("stash@{0}: WIP on main\nstash@{1}: WIP on dev\n")).toBe(2);
  });
});

describe("parseGitLog", () => {
  it("parses valid null-byte delimited git log output", () => {
    const raw = [
      "hash123",
      "h123",
      "feat: add gita support",
      "Steve Melo",
      "smelo@atb.com",
      "2 hours ago",
      "1700000000",
    ].join("\0");

    const commit = parseGitLog(raw);
    expect(commit).toBeDefined();
    expect(commit?.hash).toBe("hash123");
    expect(commit?.shortHash).toBe("h123");
    expect(commit?.message).toBe("feat: add gita support");
    expect(commit?.author).toBe("Steve Melo");
    expect(commit?.email).toBe("smelo@atb.com");
    expect(commit?.relativeTime).toBe("2 hours ago");
    expect(commit?.timestamp).toBe(1700000000);
  });

  it("returns undefined on empty or invalid log output", () => {
    expect(parseGitLog("")).toBeUndefined();
    expect(parseGitLog("not-enough-parts\0two")).toBeUndefined();
  });
});

describe("loadGitaConfig", () => {
  it("loads repos and groups from a gita directory", () => {
    const tmpDir = path.join(os.tmpdir(), "jita-gita-test-" + Date.now());
    fs.mkdirSync(tmpDir, { recursive: true });

    const repoPath = path.join(tmpDir, "repo1");
    fs.mkdirSync(path.join(repoPath, ".git"), { recursive: true });

    fs.writeFileSync(path.join(tmpDir, "repos.csv"), `${repoPath},repo1,,\n`);
    fs.writeFileSync(path.join(tmpDir, "groups.csv"), "apps:repo1:\n");

    const config = loadGitaConfig(tmpDir);
    expect(config.source).toBe("gita");
    expect(config.repos.length).toBe(1);
    expect(config.repos[0].name).toBe("repo1");
    expect(config.repos[0].group).toBe("apps");
    expect(config.groups).toContain("apps");

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns source none when repos.csv is missing", () => {
    const nonExistent = path.join(os.tmpdir(), "does-not-exist-" + Date.now());
    const config = loadGitaConfig(nonExistent);
    expect(config.source).toBe("none");
    expect(config.repos).toEqual([]);
    expect(config.groups).toEqual([]);
  });
});

describe("computeLeftOffRepos", () => {
  it("surfaces repos with dirty changes or unpushed commits", () => {
    const repos = [
      {
        name: "clean-main",
        path: "/path/clean",
        branch: "main",
        isClean: true,
        staged: false,
        unstaged: false,
        untracked: false,
        stashed: false,
        stashCount: 0,
        ahead: 0,
        behind: 0,
      },
      {
        name: "dirty-repo",
        path: "/path/dirty",
        branch: "main",
        isClean: false,
        staged: true,
        unstaged: false,
        untracked: false,
        stashed: false,
        stashCount: 0,
        ahead: 0,
        behind: 0,
        lastCommit: {
          hash: "abc",
          shortHash: "abc",
          message: "wip",
          author: "Steve",
          email: "s@atb.com",
          relativeTime: "10 mins ago",
          timestamp: Math.floor(Date.now() / 1000) - 600,
        },
      },
      {
        name: "feature-branch-repo",
        path: "/path/feat",
        branch: "feat/issue-1",
        isClean: true,
        staged: false,
        unstaged: false,
        untracked: false,
        stashed: false,
        stashCount: 0,
        ahead: 2,
        behind: 0,
        lastCommit: {
          hash: "def",
          shortHash: "def",
          message: "feat: add stuff",
          author: "Steve",
          email: "s@atb.com",
          relativeTime: "1 hour ago",
          timestamp: Math.floor(Date.now() / 1000) - 3600,
        },
      },
    ];

    const leftOff = computeLeftOffRepos(repos);
    expect(leftOff.length).toBe(2);
    expect(leftOff[0].name).toBe("dirty-repo");
    expect(leftOff[1].name).toBe("feature-branch-repo");
  });
});
