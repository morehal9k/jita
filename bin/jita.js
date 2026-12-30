#!/usr/bin/env node

// src/tui/index.tsx
import React8 from "react";
import { render } from "ink";

// src/tui/App.tsx
import React7, { useState, useEffect, useCallback, useMemo } from "react";
import { Box as Box7, Text as Text7, useInput, useApp } from "ink";

// src/lib/auth/jira-auth.ts
import fs from "fs";
import path from "path";
import os from "os";
async function resolveJiraCredentials() {
  if (process.env.JIRA_API_TOKEN && process.env.JIRA_USERNAME) {
    return {
      url: process.env.JIRA_URL || "https://atbfinancial.atlassian.net",
      username: process.env.JIRA_USERNAME,
      token: process.env.JIRA_API_TOKEN,
      source: "env"
    };
  }
  const homeDir = os.homedir();
  const mcpConfigPath = path.join(homeDir, ".gemini/config/mcp_config.json");
  if (fs.existsSync(mcpConfigPath)) {
    try {
      const content = fs.readFileSync(mcpConfigPath, "utf-8");
      const parsed = JSON.parse(content);
      const mcpEnv = parsed?.mcpServers?.["mcp-atlassian"]?.env;
      if (mcpEnv?.JIRA_API_TOKEN && mcpEnv?.JIRA_USERNAME) {
        return {
          url: mcpEnv.JIRA_URL || "https://atbfinancial.atlassian.net",
          username: mcpEnv.JIRA_USERNAME,
          token: mcpEnv.JIRA_API_TOKEN,
          source: "mcp_config"
        };
      }
    } catch {
    }
  }
  return null;
}

// src/lib/auth/github-auth.ts
import { execFileSync } from "child_process";
async function resolveGitHubToken() {
  try {
    const stdout = execFileSync("gh", ["auth", "token"], {
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "ignore"]
    });
    const token = stdout ? stdout.trim() : "";
    if (token) {
      return { token, source: "gh_cli" };
    }
  } catch {
  }
  const envToken = process.env.GITHUB_PERSONAL_ACCESS_TOKEN || process.env.GITHUB_TOKEN;
  if (envToken) {
    return { token: envToken.trim(), source: "env" };
  }
  return null;
}

// src/lib/jira/client.ts
function categorizeJiraIssues(rawIssues, baseUrl) {
  const inProgress = [];
  const toDo = [];
  const recentlyCompleted = [];
  for (const issue of rawIssues) {
    const fields = issue.fields || {};
    const catKey = fields.status?.statusCategory?.key;
    const mapped = {
      id: issue.id,
      key: issue.key,
      summary: fields.summary || "",
      issueType: fields.issuetype?.name || "Task",
      priority: fields.priority?.name || "Medium",
      status: {
        name: fields.status?.name || "Unknown",
        category: catKey === "done" ? "Done" : catKey === "indeterminate" ? "In Progress" : "To Do",
        color: fields.status?.statusCategory?.colorName || "blue-gray"
      },
      browseUrl: `${baseUrl}/browse/${issue.key}`,
      updated: fields.updated || "",
      created: fields.created || ""
    };
    if (catKey === "done") {
      recentlyCompleted.push(mapped);
    } else if (catKey === "indeterminate") {
      inProgress.push(mapped);
    } else {
      toDo.push(mapped);
    }
  }
  return { inProgress, toDo, recentlyCompleted };
}
async function fetchJiraOverview(creds) {
  const authHeader = "Basic " + Buffer.from(`${creds.username}:${creds.token}`).toString("base64");
  const jql = "assignee = currentUser() AND (statusCategory != Done OR updated >= -7d) ORDER BY updated DESC";
  const url = `${creds.url}/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&maxResults=50&fields=summary,status,priority,issuetype,updated,created`;
  const res = await fetch(url, {
    headers: {
      Authorization: authHeader,
      Accept: "application/json"
    }
  });
  if (!res.ok) {
    throw new Error(`Jira API returned ${res.status}: ${res.statusText}`);
  }
  const data = await res.json();
  return categorizeJiraIssues(data.issues || [], creds.url);
}

// src/lib/github/client.ts
function parseGitHubIssueOrPR(item) {
  const repo = item.repository_url ? item.repository_url.replace("https://api.github.com/repos/", "") : "";
  return {
    id: item.id,
    number: item.number,
    title: item.title,
    repo,
    url: item.html_url,
    author: item.user?.login || "",
    isDraft: Boolean(item.draft),
    state: item.state,
    createdAt: item.created_at,
    updatedAt: item.updated_at
  };
}
async function searchGitHub(query, token) {
  const url = `https://api.github.com/search/issues?q=${encodeURIComponent(query)}&sort=updated&order=desc&per_page=30`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.v3+json",
      "User-Agent": "developer-dashboard-app"
    }
  });
  if (!res.ok) {
    throw new Error(`GitHub API error (${res.status}): ${res.statusText}`);
  }
  const data = await res.json();
  return data.items || [];
}
async function fetchGitHubOverview(token) {
  const d = /* @__PURE__ */ new Date();
  d.setDate(d.getDate() - 7);
  const sevenDaysAgo = d.toISOString().split("T")[0];
  const [authoredPRs, reviewReqs, assignedIssues, mergedPRs] = await Promise.all([
    searchGitHub("is:pr author:@me archived:false is:open", token),
    searchGitHub("is:pr review-requested:@me archived:false is:open", token),
    searchGitHub("is:issue assignee:@me archived:false is:open", token),
    searchGitHub(`is:pr author:@me is:merged closed:>=${sevenDaysAgo}`, token)
  ]);
  return {
    myPullRequests: authoredPRs.map(parseGitHubIssueOrPR),
    reviewRequests: reviewReqs.map(parseGitHubIssueOrPR),
    assignedIssues: assignedIssues.map(parseGitHubIssueOrPR),
    recentlyMerged: mergedPRs.map(parseGitHubIssueOrPR)
  };
}

// src/lib/git/status.ts
import fs2 from "fs";
import path2 from "path";
import os2 from "os";
import { execFile } from "child_process";
import { promisify } from "util";
var execFileAsync = promisify(execFile);
function parseRepoDirs(repoDirEnv) {
  if (!repoDirEnv || !repoDirEnv.trim()) {
    return [];
  }
  const rawPaths = repoDirEnv.split(":").map((p) => p.trim()).filter(Boolean);
  const home = os2.homedir();
  return rawPaths.map((p) => {
    if (p === "~") return home;
    if (p.startsWith("~/")) return path2.join(home, p.slice(2));
    return path2.resolve(p);
  });
}
function parseGitPorcelainV2(output) {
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
    behind
  };
}
function parseGitStashCount(output) {
  if (!output || !output.trim()) return 0;
  return output.trim().split("\n").filter(Boolean).length;
}
function parseGitLog(output) {
  if (!output || !output.trim()) return void 0;
  const parts = output.trim().split("\0");
  if (parts.length < 7) return void 0;
  return {
    hash: parts[0],
    shortHash: parts[1],
    message: parts[2],
    author: parts[3],
    email: parts[4],
    relativeTime: parts[5],
    timestamp: parseInt(parts[6], 10) || 0
  };
}
function loadGitaConfig(configDir) {
  const gitaDir = configDir ?? path2.join(os2.homedir(), ".config", "gita");
  const reposCsv = path2.join(gitaDir, "repos.csv");
  const groupsCsv = path2.join(gitaDir, "groups.csv");
  if (!fs2.existsSync(reposCsv)) {
    return { source: "none", repos: [], groups: [] };
  }
  try {
    const repoToGroup = {};
    const groupSet = /* @__PURE__ */ new Set();
    if (fs2.existsSync(groupsCsv)) {
      const groupLines = fs2.readFileSync(groupsCsv, "utf8").split("\n");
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
    const repoLines = fs2.readFileSync(reposCsv, "utf8").split("\n");
    const repos = [];
    for (const line of repoLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split(",");
      if (parts.length >= 2) {
        const repoPath = parts[0].trim();
        const repoName = parts[1].trim();
        if (fs2.existsSync(repoPath) && fs2.existsSync(path2.join(repoPath, ".git"))) {
          const group = repoToGroup[repoName];
          repos.push({
            name: repoName,
            path: repoPath,
            group
          });
        }
      }
    }
    return {
      source: repos.length > 0 ? "gita" : "none",
      repos,
      groups: Array.from(groupSet)
    };
  } catch {
    return { source: "none", repos: [], groups: [] };
  }
}
var cachedGitUser = null;
async function resolveGitUser() {
  if (cachedGitUser) return cachedGitUser;
  const emails = /* @__PURE__ */ new Set();
  const names = /* @__PURE__ */ new Set();
  if (process.env.GIT_AUTHOR_EMAIL) emails.add(process.env.GIT_AUTHOR_EMAIL.toLowerCase());
  if (process.env.GIT_COMMITTER_EMAIL) emails.add(process.env.GIT_COMMITTER_EMAIL.toLowerCase());
  if (process.env.GIT_AUTHOR_NAME) names.add(process.env.GIT_AUTHOR_NAME.toLowerCase());
  if (process.env.GIT_COMMITTER_NAME) names.add(process.env.GIT_COMMITTER_NAME.toLowerCase());
  try {
    const emailRes = await execFileAsync("git", ["config", "user.email"]).catch(() => ({ stdout: "" }));
    if (emailRes.stdout.trim()) emails.add(emailRes.stdout.trim().toLowerCase());
  } catch {
  }
  try {
    const nameRes = await execFileAsync("git", ["config", "user.name"]).catch(() => ({ stdout: "" }));
    if (nameRes.stdout.trim()) names.add(nameRes.stdout.trim().toLowerCase());
  } catch {
  }
  cachedGitUser = {
    email: Array.from(emails)[0],
    name: Array.from(names)[0]
  };
  return cachedGitUser;
}
async function discoverGitRepositories(dirs) {
  const repoPaths = /* @__PURE__ */ new Set();
  for (const dir of dirs) {
    try {
      if (!fs2.existsSync(dir)) continue;
      const stat = await fs2.promises.stat(dir);
      if (!stat.isDirectory()) continue;
      if (fs2.existsSync(path2.join(dir, ".git"))) {
        repoPaths.add(dir);
        continue;
      }
      const entries = await fs2.promises.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const subDir = path2.join(dir, entry.name);
          if (fs2.existsSync(path2.join(subDir, ".git"))) {
            repoPaths.add(subDir);
          }
        }
      }
    } catch {
    }
  }
  return Array.from(repoPaths);
}
async function inspectGitRepo(repoPath, group, currentUser) {
  const name = path2.basename(repoPath);
  try {
    const [statusResult, stashResult, logResult] = await Promise.all([
      execFileAsync("git", ["status", "--porcelain=v2", "--branch"], {
        cwd: repoPath,
        timeout: 5e3
      }),
      execFileAsync("git", ["stash", "list"], {
        cwd: repoPath,
        timeout: 5e3
      }).catch(() => ({ stdout: "" })),
      execFileAsync("git", ["log", "-1", "--format=%H%x00%h%x00%s%x00%an%x00%ae%x00%cr%x00%ct"], {
        cwd: repoPath,
        timeout: 5e3
      }).catch(() => ({ stdout: "" }))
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
      isMyLastCommit
    };
  } catch (err) {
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
      error: err.message || "Failed to inspect git repository"
    };
  }
}
function computeLeftOffRepos(repositories) {
  const nowSec = Math.floor(Date.now() / 1e3);
  const seventyTwoHoursSec = 72 * 3600;
  const candidates = repositories.filter((r) => {
    if (!r.isClean || r.stashed) return true;
    if (r.ahead > 0) return true;
    const isStandardBranch = ["main", "master", "develop", "HEAD", "(detached)"].includes(r.branch);
    if (!isStandardBranch) return true;
    if (r.isMyLastCommit && r.lastCommit && nowSec - r.lastCommit.timestamp <= seventyTwoHoursSec) {
      return true;
    }
    return false;
  });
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
async function mapConcurrently(items, limit, fn) {
  const results = [];
  for (let i = 0; i < items.length; i += limit) {
    const chunk = items.slice(i, i + limit);
    const chunkResults = await Promise.all(chunk.map(fn));
    results.push(...chunkResults);
  }
  return results;
}
async function fetchLocalReposOverview(repoDirEnv) {
  const gitaConfig = loadGitaConfig();
  const currentUser = await resolveGitUser();
  try {
    let repoItems = [];
    let source = "none";
    let configuredRepoDir = void 0;
    let groups = [];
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
        repoItems = paths.map((p) => ({ path: p, name: path2.basename(p) }));
      }
    }
    if (repoItems.length === 0) {
      return {
        source,
        configuredRepoDir,
        groups: [],
        repositories: [],
        leftOffRepositories: []
      };
    }
    const repositories = await mapConcurrently(
      repoItems,
      15,
      (item) => inspectGitRepo(item.path, item.group, currentUser)
    );
    const leftOffRepositories = computeLeftOffRepos(repositories);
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
      leftOffRepositories
    };
  } catch (err) {
    return {
      source: gitaConfig.source,
      repositories: [],
      leftOffRepositories: [],
      error: err.message
    };
  }
}

// src/lib/gemini/client.ts
import { spawn, execFile as execFile2 } from "child_process";
import { promisify as promisify2 } from "util";

// src/lib/gemini/types.ts
function formatTokenCount(num) {
  if (num >= 1e6) {
    return `${(num / 1e6).toFixed(1)}M`;
  }
  if (num >= 1e3) {
    return `${(num / 1e3).toFixed(1)}k`;
  }
  return String(num);
}

// src/lib/gemini/client.ts
var execFileAsync2 = promisify2(execFile2);
function extractGeminiStats(rawStats) {
  if (!rawStats || typeof rawStats !== "object") return void 0;
  const modelKeys = Object.keys(rawStats.models || {});
  const modelName = modelKeys[0] || "gemini-3.8-flash";
  const modelData = rawStats.models?.[modelName] || {};
  const tokens = modelData.tokens || {};
  const api = modelData.api || {};
  const tools = rawStats.tools || {};
  const toolsBreakdown = {};
  if (tools.byName && typeof tools.byName === "object") {
    for (const [tName, tInfo] of Object.entries(tools.byName)) {
      toolsBreakdown[tName] = {
        count: tInfo.count || 0,
        success: tInfo.success || 0,
        fail: tInfo.fail || 0
      };
    }
  }
  return {
    modelName,
    totalTokens: tokens.total || 0,
    promptTokens: tokens.prompt || 0,
    candidateTokens: tokens.candidates || 0,
    cachedTokens: tokens.cached || 0,
    thoughtTokens: tokens.thoughts || 0,
    totalRequests: api.totalRequests || 1,
    totalLatencyMs: api.totalLatencyMs || 0,
    totalTools: tools.totalCalls || 0,
    toolsBreakdown
  };
}
function getSanitizedEnv(baseEnv = process.env) {
  const blockedPrefixes = ["GEMINI_CLI"];
  const out = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (blockedPrefixes.some((prefix) => key.startsWith(prefix))) {
      continue;
    }
    if (value !== void 0) {
      out[key] = value;
    }
  }
  return out;
}
function buildPromptWithContext(prompt, contextSummary) {
  if (!contextSummary || !contextSummary.trim()) {
    return prompt;
  }
  return `You are Jita's embedded AI assistant in the developer dashboard.
Here is the developer's current dashboard context:
${contextSummary.trim()}

User question:
${prompt}`;
}
async function askLocalGemini(options) {
  const { prompt, sessionId, contextSummary, timeoutMs = 6e4 } = options;
  const fullPrompt = buildPromptWithContext(prompt, contextSummary);
  const env = getSanitizedEnv();
  const args = [
    "-p",
    fullPrompt,
    "--output-format",
    "json",
    "--approval-mode",
    "yolo",
    "--model",
    "auto"
  ];
  if (sessionId) {
    args.push("--resume", sessionId);
  }
  return new Promise((resolve) => {
    let stdoutData = "";
    let stderrData = "";
    const child = spawn("gemini", args, {
      env,
      stdio: ["ignore", "pipe", "pipe"]
    });
    const timer = setTimeout(() => {
      try {
        child.kill("SIGTERM");
      } catch {
      }
      resolve({
        sessionId: sessionId || "",
        response: "",
        error: `Gemini request timed out after ${timeoutMs}ms`
      });
    }, timeoutMs);
    child.stdout?.on("data", (chunk) => {
      stdoutData += chunk.toString();
    });
    child.stderr?.on("data", (chunk) => {
      stderrData += chunk.toString();
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        sessionId: sessionId || "",
        response: "",
        error: `Failed to spawn Gemini CLI: ${err.message}. Make sure 'gemini' is installed and logged in.`
      });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const jsonStart = stdoutData.indexOf("{");
      if (jsonStart !== -1) {
        try {
          const rawJson = stdoutData.slice(jsonStart);
          const parsed = JSON.parse(rawJson);
          const stats = extractGeminiStats(parsed.stats);
          return resolve({
            sessionId: parsed.session_id || sessionId || "",
            response: parsed.response || "",
            stats
          });
        } catch {
        }
      }
      if (code === 0 && stdoutData.trim()) {
        return resolve({
          sessionId: sessionId || "",
          response: stdoutData.trim()
        });
      }
      resolve({
        sessionId: sessionId || "",
        response: "",
        error: stderrData.trim() || `Gemini exited with code ${code}`
      });
    });
  });
}

// src/tui/utils/commands.ts
function parseK9sCommand(raw) {
  const cmd = raw.trim().replace(/^:/, "").toLowerCase();
  if (!cmd) return { type: "unknown", command: raw };
  const parts = cmd.split(/\s+/);
  const name = parts[0];
  const arg = parts[1];
  if (["action", "actions", "focus", "1"].includes(name)) {
    return { type: "switch_view", view: "actionItems" };
  }
  if (["jira", "tasks", "issues", "2"].includes(name)) {
    return { type: "switch_view", view: "jira" };
  }
  if (["pr", "prs", "github", "reviews", "pulls", "3"].includes(name)) {
    return { type: "switch_view", view: "github" };
  }
  if (["git", "repos", "repositories", "worktrees", "4"].includes(name)) {
    return { type: "switch_view", view: "git" };
  }
  if (["chat", "gemini", "ai", "5"].includes(name)) {
    const fullscreen = arg === "-f" || arg === "full" || arg === "fullscreen";
    return { type: "switch_view", view: "chat", fullscreen };
  }
  if (["full", "fullscreen", "zoom", "z"].includes(name)) {
    return { type: "chat_toggle", fullscreen: true };
  }
  if (["q", "quit", "exit"].includes(name)) {
    return { type: "quit" };
  }
  if (["r", "refresh", "reload"].includes(name)) {
    return { type: "refresh" };
  }
  if (["help", "?"].includes(name)) {
    return { type: "help" };
  }
  return { type: "unknown", command: raw };
}

// src/tui/components/Header.tsx
import React from "react";
import { Box, Text } from "ink";
function Header({
  jiraConnected,
  githubConnected,
  gitConnected,
  jiraUser,
  lastRefreshedAt,
  toastMessage,
  activePage,
  actionCount,
  jiraCount,
  githubCount,
  gitCount,
  chatMode
}) {
  const tabs = [
    { id: "actionItems", key: "1", label: "Action Items", count: actionCount, color: "yellow" },
    { id: "jira", key: "2", label: "Jira Tasks", count: jiraCount, color: "blue" },
    { id: "github", key: "3", label: "GitHub PRs", count: githubCount, color: "magenta" },
    { id: "git", key: "4", label: "Repositories", count: gitCount, color: "green" },
    {
      id: "chat",
      key: "5",
      label: chatMode === "fullscreen" ? "Gemini [FULL]" : chatMode === "split" ? "Gemini [SPLIT]" : "Gemini",
      color: "cyan"
    }
  ];
  return /* @__PURE__ */ React.createElement(Box, { flexDirection: "column", marginBottom: 1 }, /* @__PURE__ */ React.createElement(Box, { justifyContent: "space-between", borderStyle: "single", borderColor: "gray", paddingX: 1 }, /* @__PURE__ */ React.createElement(Box, { gap: 1 }, /* @__PURE__ */ React.createElement(Text, { bold: true, color: "cyan" }, "\u25C6 JITA"), /* @__PURE__ */ React.createElement(Text, { color: "gray" }, "|"), /* @__PURE__ */ React.createElement(Text, { color: jiraConnected ? "green" : "red" }, "\u25CF Jira ", jiraUser ? `(${jiraUser})` : ""), /* @__PURE__ */ React.createElement(Text, { color: "gray" }, "\u2022"), /* @__PURE__ */ React.createElement(Text, { color: githubConnected ? "green" : "red" }, "\u25CF GitHub"), gitConnected !== void 0 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Text, { color: "gray" }, "\u2022"), /* @__PURE__ */ React.createElement(Text, { color: gitConnected ? "green" : "gray" }, "\u25CF Git (", gitCount, ")"))), /* @__PURE__ */ React.createElement(Box, { gap: 1 }, toastMessage ? /* @__PURE__ */ React.createElement(Text, { bold: true, color: "yellow" }, toastMessage) : lastRefreshedAt ? /* @__PURE__ */ React.createElement(Text, { color: "gray" }, "Updated ", new Date(lastRefreshedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })) : null)), /* @__PURE__ */ React.createElement(Box, { gap: 1, marginTop: 0, paddingX: 1 }, tabs.map((tab) => {
    const isActive = activePage === tab.id;
    return /* @__PURE__ */ React.createElement(Box, { key: tab.id, marginRight: 1 }, /* @__PURE__ */ React.createElement(
      Text,
      {
        bold: isActive,
        color: isActive ? tab.color : "gray",
        backgroundColor: isActive ? "gray" : void 0
      },
      isActive ? " " : "",
      "<",
      tab.key,
      "> ",
      tab.label,
      tab.count !== void 0 ? ` (${tab.count})` : "",
      isActive ? " " : ""
    ));
  })));
}

// src/tui/components/Footer.tsx
import React2 from "react";
import { Box as Box2, Text as Text2 } from "ink";
function Footer({
  chatMode,
  commandMode,
  commandInput,
  filterMode,
  filterInput,
  isChatInputActive,
  chatInput,
  activeFilter,
  quotaInfo
}) {
  if (commandMode) {
    return /* @__PURE__ */ React2.createElement(Box2, { marginTop: 1, borderStyle: "single", borderColor: "cyan", paddingX: 1, justifyContent: "space-between" }, /* @__PURE__ */ React2.createElement(Box2, { gap: 1 }, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "cyan" }, ":", commandInput), /* @__PURE__ */ React2.createElement(Text2, { color: "cyan" }, "\u258B")), /* @__PURE__ */ React2.createElement(Box2, { gap: 1 }, /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "Commands: ", /* @__PURE__ */ React2.createElement(Text2, { color: "white" }, ":action"), ", ", /* @__PURE__ */ React2.createElement(Text2, { color: "white" }, ":jira"), ", ", /* @__PURE__ */ React2.createElement(Text2, { color: "white" }, ":pr"), ", ", /* @__PURE__ */ React2.createElement(Text2, { color: "white" }, ":git"), ", ", /* @__PURE__ */ React2.createElement(Text2, { color: "white" }, ":chat [-f]"), ", ", /* @__PURE__ */ React2.createElement(Text2, { color: "white" }, ":full"), ", ", /* @__PURE__ */ React2.createElement(Text2, { color: "white" }, ":r"), ", ", /* @__PURE__ */ React2.createElement(Text2, { color: "white" }, ":q"), " | [Esc] cancel")));
  }
  if (filterMode) {
    return /* @__PURE__ */ React2.createElement(Box2, { marginTop: 1, borderStyle: "single", borderColor: "yellow", paddingX: 1, justifyContent: "space-between" }, /* @__PURE__ */ React2.createElement(Box2, { gap: 1 }, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "/", filterInput), /* @__PURE__ */ React2.createElement(Text2, { color: "yellow" }, "\u258B")), /* @__PURE__ */ React2.createElement(Box2, { gap: 1 }, /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "[Enter] apply filter | [Esc] clear")));
  }
  if (isChatInputActive) {
    return /* @__PURE__ */ React2.createElement(Box2, { marginTop: 1, borderStyle: "single", borderColor: "cyan", paddingX: 1, justifyContent: "space-between" }, /* @__PURE__ */ React2.createElement(Box2, { gap: 1 }, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "cyan" }, "> ", chatInput), /* @__PURE__ */ React2.createElement(Text2, { color: "cyan" }, "\u258B")), /* @__PURE__ */ React2.createElement(Box2, { gap: 1 }, /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "[Enter] Send prompt to Gemini | [Esc] Exit input")));
  }
  return /* @__PURE__ */ React2.createElement(Box2, { marginTop: 1, borderStyle: "single", borderColor: "gray", paddingX: 1, justifyContent: "space-between" }, /* @__PURE__ */ React2.createElement(Box2, { gap: 1, flexWrap: "wrap" }, /* @__PURE__ */ React2.createElement(Text2, null, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "<1-5>"), " View"), /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "|"), /* @__PURE__ */ React2.createElement(Text2, null, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "<:>"), " Cmd"), /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "|"), /* @__PURE__ */ React2.createElement(Text2, null, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "</>"), " Filter", activeFilter ? ` [${activeFilter}]` : ""), /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "|"), /* @__PURE__ */ React2.createElement(Text2, null, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "<g>"), " ", chatMode === "closed" ? "Open Chat" : "Close Chat"), /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "|"), /* @__PURE__ */ React2.createElement(Text2, null, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "<z>"), " ", chatMode === "fullscreen" ? "Unzoom" : "Fullscreen"), /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "|"), /* @__PURE__ */ React2.createElement(Text2, null, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "<j/k>"), " Nav"), /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "|"), /* @__PURE__ */ React2.createElement(Text2, null, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "<Enter>"), " Open"), /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "|"), /* @__PURE__ */ React2.createElement(Text2, null, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "<c>"), " Copy")), /* @__PURE__ */ React2.createElement(Box2, { gap: 1 }, quotaInfo ? /* @__PURE__ */ React2.createElement(React2.Fragment, null, /* @__PURE__ */ React2.createElement(Text2, { color: "cyan" }, quotaInfo), /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "|")) : null, /* @__PURE__ */ React2.createElement(Text2, null, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "<r>"), " Refresh"), /* @__PURE__ */ React2.createElement(Text2, { color: "gray" }, "|"), /* @__PURE__ */ React2.createElement(Text2, null, /* @__PURE__ */ React2.createElement(Text2, { bold: true, color: "yellow" }, "<:q>"), " Quit")));
}

// src/tui/components/Panel.tsx
import React3 from "react";
import { Box as Box3, Text as Text3 } from "ink";
function Panel({
  title,
  count,
  isActive,
  children
}) {
  return /* @__PURE__ */ React3.createElement(
    Box3,
    {
      flexDirection: "column",
      flexGrow: 1,
      borderStyle: isActive ? "double" : "round",
      borderColor: isActive ? "blue" : "gray",
      paddingX: 1,
      height: "100%"
    },
    /* @__PURE__ */ React3.createElement(Box3, { justifyContent: "space-between", marginBottom: 1 }, /* @__PURE__ */ React3.createElement(Text3, { bold: true, color: isActive ? "blue" : "white" }, isActive ? "\u25B6 " : "  ", title, " (", count, ")"), /* @__PURE__ */ React3.createElement(Text3, { color: "gray" }, isActive ? "[FOCUSED]" : "")),
    /* @__PURE__ */ React3.createElement(Box3, { flexDirection: "column", flexGrow: 1, overflow: "hidden" }, children)
  );
}

// src/tui/components/JiraItem.tsx
import React4 from "react";
import { Box as Box4, Text as Text4 } from "ink";
function JiraItem({
  issue,
  isSelected
}) {
  const statusColor = issue.status.category === "Done" ? "green" : issue.status.category === "In Progress" ? "yellow" : "blue";
  return /* @__PURE__ */ React4.createElement(Box4, null, /* @__PURE__ */ React4.createElement(Text4, { color: isSelected ? "cyan" : void 0, bold: isSelected }, isSelected ? "\u276F " : "  "), /* @__PURE__ */ React4.createElement(Box4, { width: 12 }, /* @__PURE__ */ React4.createElement(Text4, { bold: true, color: "cyan" }, issue.key)), /* @__PURE__ */ React4.createElement(Box4, { width: 14 }, /* @__PURE__ */ React4.createElement(Text4, { color: statusColor }, "[", issue.status.name.slice(0, 11), "]")), /* @__PURE__ */ React4.createElement(Box4, { flexGrow: 1 }, /* @__PURE__ */ React4.createElement(Text4, { color: isSelected ? "white" : "gray", wrap: "truncate" }, issue.summary)));
}

// src/tui/components/GitHubItem.tsx
import React5 from "react";
import { Box as Box5, Text as Text5 } from "ink";
function GitHubItem({
  pr,
  isSelected,
  category
}) {
  return /* @__PURE__ */ React5.createElement(Box5, null, /* @__PURE__ */ React5.createElement(Text5, { color: isSelected ? "magenta" : void 0, bold: isSelected }, isSelected ? "\u276F " : "  "), /* @__PURE__ */ React5.createElement(Box5, { width: 24 }, /* @__PURE__ */ React5.createElement(Text5, { bold: true, color: "magenta", wrap: "truncate" }, pr.repo.split("/")[1] || pr.repo)), /* @__PURE__ */ React5.createElement(Box5, { width: 8 }, /* @__PURE__ */ React5.createElement(Text5, { color: "gray" }, "#", pr.number)), /* @__PURE__ */ React5.createElement(Box5, { flexGrow: 1 }, /* @__PURE__ */ React5.createElement(Text5, { color: isSelected ? "white" : "gray", wrap: "truncate" }, category === "review" ? "\u{1F440} " : "", pr.title)));
}

// src/tui/components/GitItem.tsx
import React6 from "react";
import { Box as Box6, Text as Text6 } from "ink";
function GitItem({
  repo,
  isSelected
}) {
  const flags = [];
  if (repo.staged) flags.push("+");
  if (repo.unstaged) flags.push("*");
  if (repo.untracked) flags.push("?");
  if (repo.stashed) flags.push(`$(${repo.stashCount})`);
  let syncStr = "";
  if (repo.ahead > 0 && repo.behind > 0) {
    syncStr = `\u2191${repo.ahead}\u2193${repo.behind}`;
  } else if (repo.ahead > 0) {
    syncStr = `\u2191${repo.ahead}`;
  } else if (repo.behind > 0) {
    syncStr = `\u2193${repo.behind}`;
  }
  const isDirty = !repo.isClean || Boolean(syncStr);
  return /* @__PURE__ */ React6.createElement(
    Box6,
    {
      flexDirection: "column",
      paddingX: 1,
      borderStyle: isSelected ? "single" : void 0,
      borderColor: isSelected ? "cyan" : void 0
    },
    /* @__PURE__ */ React6.createElement(Box6, { flexDirection: "row", justifyContent: "space-between" }, /* @__PURE__ */ React6.createElement(Box6, { gap: 1 }, /* @__PURE__ */ React6.createElement(Text6, { bold: true, color: isSelected ? "cyan" : "white" }, isSelected ? "\u203A " : "  ", repo.group ? `[${repo.group}] ` : "", repo.name), /* @__PURE__ */ React6.createElement(Text6, { color: "gray" }, "(", repo.branch, ")")), /* @__PURE__ */ React6.createElement(Box6, { gap: 1 }, flags.length > 0 && /* @__PURE__ */ React6.createElement(Text6, { color: "yellow", bold: true }, "[", flags.join(""), "]"), syncStr && /* @__PURE__ */ React6.createElement(Text6, { color: "magenta", bold: true }, syncStr), !isDirty && /* @__PURE__ */ React6.createElement(Text6, { color: "green" }, "\u2713 clean"), repo.lastCommit?.relativeTime && /* @__PURE__ */ React6.createElement(Text6, { color: "gray" }, repo.lastCommit.relativeTime))),
    isSelected && repo.lastCommit && /* @__PURE__ */ React6.createElement(Box6, { paddingLeft: 3 }, /* @__PURE__ */ React6.createElement(Text6, { color: "gray", italic: true, wrap: "truncate" }, "\u21B3 ", repo.lastCommit.message, " (", repo.isMyLastCommit ? "you" : repo.lastCommit.author, ")"))
  );
}

// src/tui/utils/browser.ts
import { execFile as execFile3, spawn as spawn2 } from "child_process";
function openInBrowser(url) {
  try {
    const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
    execFile3(opener, [url], () => {
    });
  } catch {
  }
}
function openInEditor(filePath) {
  try {
    const editor = process.env.EDITOR || (process.platform === "darwin" ? "open" : "vi");
    const parts = editor.split(" ");
    const cmd = parts[0];
    const args = [...parts.slice(1), filePath];
    spawn2(cmd, args, { detached: true, stdio: "ignore" }).unref();
  } catch {
  }
}

// src/tui/utils/clipboard.ts
import { execSync } from "child_process";
function copyToClipboard(text) {
  try {
    execSync("pbcopy", { input: text, stdio: ["pipe", "ignore", "ignore"] });
    return true;
  } catch {
    return false;
  }
}

// src/tui/App.tsx
function getVisibleSlice(items, selectedIndex, maxVisible) {
  if (items.length <= maxVisible) {
    return { slice: items, startIndex: 0 };
  }
  let startIndex = Math.max(0, selectedIndex - Math.floor(maxVisible / 2));
  if (startIndex + maxVisible > items.length) {
    startIndex = Math.max(0, items.length - maxVisible);
  }
  return {
    slice: items.slice(startIndex, startIndex + maxVisible),
    startIndex
  };
}
function App() {
  const { exit } = useApp();
  const [loading, setLoading] = useState(true);
  const [lastRefreshedAt, setLastRefreshedAt] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [dimensions, setDimensions] = useState({
    columns: process.stdout.columns || 100,
    rows: process.stdout.rows || 30
  });
  useEffect(() => {
    const onResize = () => {
      setDimensions({
        columns: process.stdout.columns || 100,
        rows: process.stdout.rows || 30
      });
    };
    process.stdout.on("resize", onResize);
    return () => {
      process.stdout.off("resize", onResize);
    };
  }, []);
  const [jiraData, setJiraData] = useState(null);
  const [jiraUser, setJiraUser] = useState("");
  const [jiraError, setJiraError] = useState(null);
  const [githubData, setGithubData] = useState(null);
  const [githubError, setGithubError] = useState(null);
  const [gitData, setGitData] = useState(null);
  const [gitError, setGitError] = useState(null);
  const [activePage, setActivePage] = useState("actionItems");
  const [chatMode, setChatMode] = useState("closed");
  const [commandMode, setCommandMode] = useState(false);
  const [commandInput, setCommandInput] = useState("");
  const [filterMode, setFilterMode] = useState(false);
  const [filterInput, setFilterInput] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [actionIndex, setActionIndex] = useState(0);
  const [jiraIndex, setJiraIndex] = useState(0);
  const [githubIndex, setGithubIndex] = useState(0);
  const [gitIndex, setGitIndex] = useState(0);
  const [chatMessages, setChatMessages] = useState([
    {
      role: "assistant",
      content: "Hi! I am your local Gemini assistant. Press [i] or [:chat] to ask a question.",
      timestamp: (/* @__PURE__ */ new Date()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    }
  ]);
  const [chatInput, setChatInput] = useState("");
  const [isChatInputActive, setIsChatInputActive] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatSessionId, setChatSessionId] = useState("");
  const [latestStats, setLatestStats] = useState(null);
  const [showActivityDetail, setShowActivityDetail] = useState(false);
  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 2500);
  };
  const loadData = useCallback(async () => {
    setLoading(true);
    setToastMessage("Refreshing...");
    try {
      const [jiraCreds, ghAuth] = await Promise.all([
        resolveJiraCredentials(),
        resolveGitHubToken()
      ]);
      const tasks = [];
      if (jiraCreds) {
        setJiraUser(jiraCreds.username);
        tasks.push(
          fetchJiraOverview(jiraCreds).then((issues) => {
            setJiraData(issues);
            setJiraError(null);
          }).catch((err) => {
            setJiraError(err.message);
          })
        );
      } else {
        setJiraError("Jira credentials not found in env or MCP");
      }
      if (ghAuth) {
        tasks.push(
          fetchGitHubOverview(ghAuth.token).then((overview) => {
            setGithubData(overview);
            setGithubError(null);
          }).catch((err) => {
            setGithubError(err.message);
          })
        );
      } else {
        setGithubError("GitHub token not found");
      }
      tasks.push(
        fetchLocalReposOverview().then((overview) => {
          setGitData(overview);
          setGitError(overview.error || null);
        }).catch((err) => {
          setGitError(err.message);
        })
      );
      await Promise.allSettled(tasks);
      setLastRefreshedAt((/* @__PURE__ */ new Date()).toISOString());
      setToastMessage("");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 5 * 60 * 1e3);
    return () => clearInterval(timer);
  }, [loadData]);
  const allJiraItems = useMemo(() => {
    if (!jiraData) return [];
    const list = [
      ...jiraData.inProgress,
      ...jiraData.toDo,
      ...jiraData.recentlyCompleted
    ];
    if (!activeFilter) return list;
    const q = activeFilter.toLowerCase();
    return list.filter((i) => i.key.toLowerCase().includes(q) || i.summary.toLowerCase().includes(q));
  }, [jiraData, activeFilter]);
  const allGithubItems = useMemo(() => {
    if (!githubData) return [];
    const list = [
      ...githubData.reviewRequests.map((pr) => ({ pr, category: "review" })),
      ...githubData.myPullRequests.map((pr) => ({ pr, category: "authored" }))
    ];
    if (!activeFilter) return list;
    const q = activeFilter.toLowerCase();
    return list.filter(({ pr }) => pr.title.toLowerCase().includes(q) || pr.repo.toLowerCase().includes(q));
  }, [githubData, activeFilter]);
  const allGitItems = useMemo(() => {
    if (!gitData) return [];
    const list = gitData.repositories;
    if (!activeFilter) return list;
    const q = activeFilter.toLowerCase();
    return list.filter((r) => r.name.toLowerCase().includes(q) || r.branch.toLowerCase().includes(q) || r.group && r.group.toLowerCase().includes(q));
  }, [gitData, activeFilter]);
  const dirtyRepos = useMemo(() => {
    return (gitData?.repositories || []).filter((r) => !r.isClean || r.ahead > 0 || r.behind > 0);
  }, [gitData?.repositories]);
  const actionItems = useMemo(() => {
    const list = [];
    if (githubData?.reviewRequests) {
      for (const pr of githubData.reviewRequests) {
        list.push({
          id: `pr-${pr.id}`,
          category: "review",
          label: `${pr.repo} #${pr.number}`,
          badge: "Review Request",
          badgeColor: "magenta",
          detail: pr.title,
          targetUrl: pr.url,
          copyValue: pr.url
        });
      }
    }
    if (jiraData?.inProgress) {
      for (const issue of jiraData.inProgress) {
        list.push({
          id: `jira-${issue.id}`,
          category: "jira",
          label: issue.key,
          badge: issue.status?.name || "In Progress",
          badgeColor: "cyan",
          detail: issue.summary,
          targetUrl: issue.browseUrl,
          copyValue: issue.key
        });
      }
    }
    for (const repo of dirtyRepos) {
      const flags = [
        repo.staged && "+staged",
        repo.unstaged && "*unstaged",
        repo.untracked && "?untracked",
        repo.stashed && `$stash(${repo.stashCount})`,
        repo.ahead > 0 && `\u2191${repo.ahead}`,
        repo.behind > 0 && `\u2193${repo.behind}`
      ].filter(Boolean).join(" ");
      list.push({
        id: `git-${repo.path}`,
        category: "git",
        label: `${repo.group ? `[${repo.group}] ` : ""}${repo.name}`,
        badge: repo.branch,
        badgeColor: "red",
        detail: flags || "uncommitted changes",
        targetUrl: repo.path,
        copyValue: repo.path,
        isEditorTarget: true
      });
    }
    if (gitData?.leftOffRepositories && dirtyRepos.length === 0) {
      for (const repo of gitData.leftOffRepositories.slice(0, 5)) {
        list.push({
          id: `leftoff-${repo.path}`,
          category: "leftoff",
          label: `${repo.group ? `[${repo.group}] ` : ""}${repo.name}`,
          badge: repo.branch,
          badgeColor: "yellow",
          detail: repo.lastCommit?.message || "recent commit",
          targetUrl: repo.path,
          copyValue: repo.path,
          isEditorTarget: true
        });
      }
    }
    if (!activeFilter) return list;
    const q = activeFilter.toLowerCase();
    return list.filter((i) => i.label.toLowerCase().includes(q) || i.detail.toLowerCase().includes(q));
  }, [githubData?.reviewRequests, jiraData?.inProgress, dirtyRepos, gitData?.leftOffRepositories, activeFilter]);
  const contextSummary = useMemo(() => {
    const parts = [];
    if (jiraData?.inProgress?.length) {
      parts.push(
        `Jira in-progress: ` + jiraData.inProgress.map((t) => `${t.key} (${t.summary})`).join(", ")
      );
    }
    if (githubData?.reviewRequests?.length) {
      parts.push(
        `GitHub reviews: ` + githubData.reviewRequests.map((p) => `#${p.number} in ${p.repo}`).join(", ")
      );
    }
    if (dirtyRepos.length) {
      parts.push(
        `Dirty repos: ` + dirtyRepos.map((r) => `${r.name} (${r.branch})`).join(", ")
      );
    }
    return parts.join("\n");
  }, [jiraData?.inProgress, githubData?.reviewRequests, dirtyRepos]);
  const handleSendChat = async (promptToSend) => {
    if (!promptToSend.trim() || chatLoading) return;
    const userEntry = {
      role: "user",
      content: promptToSend.trim(),
      timestamp: (/* @__PURE__ */ new Date()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };
    setChatMessages((prev) => [...prev, userEntry]);
    setChatInput("");
    setChatLoading(true);
    try {
      const res = await askLocalGemini({
        prompt: promptToSend.trim(),
        sessionId: chatSessionId || void 0,
        contextSummary
      });
      if (res.sessionId) {
        setChatSessionId(res.sessionId);
      }
      if (res.stats) {
        setLatestStats(res.stats);
      }
      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.response || res.error || "No response returned.",
          timestamp: (/* @__PURE__ */ new Date()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          stats: res.stats
        }
      ]);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Error: ${err?.message || "Failed to connect with local Gemini"}`,
          timestamp: (/* @__PURE__ */ new Date()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }
      ]);
    } finally {
      setChatLoading(false);
    }
  };
  useInput((input, key) => {
    if (commandMode) {
      if (key.escape) {
        setCommandMode(false);
        setCommandInput("");
        return;
      }
      if (key.return) {
        const cmd = commandInput;
        setCommandMode(false);
        setCommandInput("");
        const res = parseK9sCommand(cmd);
        if (res.type === "switch_view") {
          setActivePage(res.view);
          if (res.view === "chat") {
            setChatMode(res.fullscreen ? "fullscreen" : "split");
          }
          showToast(`Switched to :${res.view}`);
        } else if (res.type === "chat_toggle") {
          setChatMode((curr) => curr === "fullscreen" ? "split" : "fullscreen");
        } else if (res.type === "refresh") {
          loadData();
        } else if (res.type === "quit") {
          exit();
        } else if (res.type === "help") {
          showToast("Commands: :action :jira :pr :git :chat [-f] :full :r :q");
        } else {
          showToast(`Unknown command: ${res.command}`);
        }
        return;
      }
      if (key.backspace || key.delete) {
        setCommandInput((curr) => curr.slice(0, -1));
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        setCommandInput((curr) => curr + input);
        return;
      }
      return;
    }
    if (filterMode) {
      if (key.escape) {
        setFilterMode(false);
        setFilterInput("");
        setActiveFilter("");
        showToast("Filter cleared");
        return;
      }
      if (key.return) {
        setActiveFilter(filterInput);
        setFilterMode(false);
        showToast(filterInput ? `Filter: ${filterInput}` : "Filter cleared");
        return;
      }
      if (key.backspace || key.delete) {
        setFilterInput((curr) => curr.slice(0, -1));
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        setFilterInput((curr) => curr + input);
        return;
      }
      return;
    }
    if (isChatInputActive) {
      if (key.escape) {
        setIsChatInputActive(false);
        return;
      }
      if (key.return) {
        const text = chatInput;
        setIsChatInputActive(false);
        handleSendChat(text);
        return;
      }
      if (key.backspace || key.delete) {
        setChatInput((curr) => curr.slice(0, -1));
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        setChatInput((curr) => curr + input);
        return;
      }
      return;
    }
    if (input === ":") {
      setCommandMode(true);
      setCommandInput("");
      return;
    }
    if (input === "/") {
      setFilterMode(true);
      setFilterInput(activeFilter);
      return;
    }
    if (key.escape) {
      if (activeFilter) {
        setActiveFilter("");
        showToast("Filter cleared");
        return;
      }
      if (chatMode === "fullscreen") {
        setChatMode("split");
        return;
      }
      if (chatMode === "split") {
        setChatMode("closed");
        return;
      }
    }
    if (input === "q") {
      exit();
      return;
    }
    if (input === "r") {
      loadData();
      return;
    }
    if (input === "1") {
      setActivePage("actionItems");
      return;
    }
    if (input === "2") {
      setActivePage("jira");
      return;
    }
    if (input === "3") {
      setActivePage("github");
      return;
    }
    if (input === "4") {
      setActivePage("git");
      return;
    }
    if (input === "5") {
      setActivePage("chat");
      setChatMode("fullscreen");
      return;
    }
    if (input === "a" || input === "A") {
      setShowActivityDetail((v) => {
        const next = !v;
        showToast(next ? "Agent activity expanded" : "Agent activity collapsed");
        return next;
      });
      return;
    }
    if (input === "g") {
      setChatMode((curr) => curr === "closed" ? "split" : "closed");
      return;
    }
    if (input === "z" || input === "Z") {
      setChatMode((curr) => curr === "fullscreen" ? "split" : "fullscreen");
      return;
    }
    if ((input === "i" || input === "I") && chatMode !== "closed") {
      setIsChatInputActive(true);
      return;
    }
    if (input === "l" || key.tab || key.rightArrow) {
      setActivePage((curr) => {
        if (curr === "actionItems") return "jira";
        if (curr === "jira") return "github";
        if (curr === "github") return "git";
        if (curr === "git") return "chat";
        return "actionItems";
      });
      return;
    }
    if (input === "h" || key.leftArrow) {
      setActivePage((curr) => {
        if (curr === "actionItems") return "chat";
        if (curr === "chat") return "git";
        if (curr === "git") return "github";
        if (curr === "github") return "jira";
        return "actionItems";
      });
      return;
    }
    if (key.upArrow || input === "k") {
      if (activePage === "actionItems") {
        setActionIndex((curr) => Math.max(0, curr - 1));
      } else if (activePage === "jira") {
        setJiraIndex((curr) => Math.max(0, curr - 1));
      } else if (activePage === "github") {
        setGithubIndex((curr) => Math.max(0, curr - 1));
      } else if (activePage === "git") {
        setGitIndex((curr) => Math.max(0, curr - 1));
      }
      return;
    }
    if (key.downArrow || input === "j") {
      if (activePage === "actionItems") {
        setActionIndex((curr) => Math.min(Math.max(0, actionItems.length - 1), curr + 1));
      } else if (activePage === "jira") {
        setJiraIndex((curr) => Math.min(Math.max(0, allJiraItems.length - 1), curr + 1));
      } else if (activePage === "github") {
        setGithubIndex((curr) => Math.min(Math.max(0, allGithubItems.length - 1), curr + 1));
      } else if (activePage === "git") {
        setGitIndex((curr) => Math.min(Math.max(0, allGitItems.length - 1), curr + 1));
      }
      return;
    }
    if (input === "G") {
      if (activePage === "actionItems") setActionIndex(Math.max(0, actionItems.length - 1));
      if (activePage === "jira") setJiraIndex(Math.max(0, allJiraItems.length - 1));
      if (activePage === "github") setGithubIndex(Math.max(0, allGithubItems.length - 1));
      if (activePage === "git") setGitIndex(Math.max(0, allGitItems.length - 1));
      return;
    }
    if (key.return) {
      if (activePage === "actionItems" && actionItems[actionIndex]) {
        const item = actionItems[actionIndex];
        if (item.isEditorTarget) {
          openInEditor(item.targetUrl);
          showToast(`Opened ${item.label} in $EDITOR`);
        } else {
          openInBrowser(item.targetUrl);
          showToast(`Opened ${item.label} in browser`);
        }
      } else if (activePage === "jira" && allJiraItems[jiraIndex]) {
        openInBrowser(allJiraItems[jiraIndex].browseUrl);
        showToast(`Opened ${allJiraItems[jiraIndex].key} in browser`);
      } else if (activePage === "github" && allGithubItems[githubIndex]) {
        openInBrowser(allGithubItems[githubIndex].pr.url);
        showToast(`Opened PR #${allGithubItems[githubIndex].pr.number} in browser`);
      } else if (activePage === "git" && allGitItems[gitIndex]) {
        openInEditor(allGitItems[gitIndex].path);
        showToast(`Opened ${allGitItems[gitIndex].name} in $EDITOR`);
      } else if (activePage === "chat") {
        setIsChatInputActive(true);
      }
      return;
    }
    if (input === "c") {
      if (activePage === "actionItems" && actionItems[actionIndex]) {
        copyToClipboard(actionItems[actionIndex].copyValue);
        showToast(`Copied ${actionItems[actionIndex].label}!`);
      } else if (activePage === "jira" && allJiraItems[jiraIndex]) {
        copyToClipboard(allJiraItems[jiraIndex].key);
        showToast(`Copied ${allJiraItems[jiraIndex].key}!`);
      } else if (activePage === "github" && allGithubItems[githubIndex]) {
        copyToClipboard(allGithubItems[githubIndex].pr.url);
        showToast(`Copied PR #${allGithubItems[githubIndex].pr.number} URL!`);
      } else if (activePage === "git" && allGitItems[gitIndex]) {
        copyToClipboard(allGitItems[gitIndex].path);
        showToast(`Copied ${allGitItems[gitIndex].path}!`);
      }
      return;
    }
  }, { isActive: Boolean(process.stdin.isTTY) });
  const isChatSplit = chatMode === "split" && activePage !== "chat";
  const isChatFull = chatMode === "fullscreen" || activePage === "chat";
  const usableRows = isChatSplit ? Math.max(4, Math.floor((dimensions.rows - 14) * 0.6)) : Math.max(5, dimensions.rows - 9);
  const visibleActionItems = useMemo(() => {
    return getVisibleSlice(actionItems, actionIndex, usableRows);
  }, [actionItems, actionIndex, usableRows]);
  const visibleJiraItems = useMemo(() => {
    return getVisibleSlice(allJiraItems, jiraIndex, usableRows);
  }, [allJiraItems, jiraIndex, usableRows]);
  const visibleGithubItems = useMemo(() => {
    return getVisibleSlice(allGithubItems, githubIndex, usableRows);
  }, [allGithubItems, githubIndex, usableRows]);
  const visibleGitItems = useMemo(() => {
    return getVisibleSlice(allGitItems, gitIndex, usableRows);
  }, [allGitItems, gitIndex, usableRows]);
  if (loading && !jiraData && !githubData && !gitData) {
    return /* @__PURE__ */ React7.createElement(
      Box7,
      {
        flexDirection: "column",
        width: dimensions.columns,
        height: dimensions.rows,
        alignItems: "center",
        justifyContent: "center"
      },
      /* @__PURE__ */ React7.createElement(Text7, { color: "cyan" }, "Loading Developer Dashboard tasks...")
    );
  }
  return /* @__PURE__ */ React7.createElement(
    Box7,
    {
      flexDirection: "column",
      width: dimensions.columns,
      height: dimensions.rows,
      paddingX: 1,
      paddingY: 0,
      overflow: "hidden"
    },
    /* @__PURE__ */ React7.createElement(
      Header,
      {
        jiraConnected: !jiraError,
        githubConnected: !githubError,
        gitConnected: !gitError,
        jiraUser,
        lastRefreshedAt,
        toastMessage,
        activePage: isChatFull ? "chat" : activePage,
        actionCount: actionItems.length,
        jiraCount: allJiraItems.length,
        githubCount: allGithubItems.length,
        gitCount: allGitItems.length,
        chatMode
      }
    ),
    /* @__PURE__ */ React7.createElement(Box7, { flexDirection: "column", flexGrow: 1, overflow: "hidden" }, isChatFull ? /* @__PURE__ */ React7.createElement(Panel, { title: "Gemini Assistant (Full-Screen View)", count: chatMessages.length, isActive: true }, /* @__PURE__ */ React7.createElement(Box7, { flexDirection: "column", gap: 1, flexGrow: 1, overflow: "hidden" }, /* @__PURE__ */ React7.createElement(Box7, { justifyContent: "space-between" }, /* @__PURE__ */ React7.createElement(Text7, { color: "gray" }, "Auth passthrough via local Gemini CLI \u2022 Press [z] to unzoom, [Esc] to exit"), chatLoading ? /* @__PURE__ */ React7.createElement(Text7, { color: "yellow" }, "[Gemini: Thinking...]") : /* @__PURE__ */ React7.createElement(Text7, { color: "green" }, "[Ready]")), /* @__PURE__ */ React7.createElement(Box7, { flexDirection: "column", flexGrow: 1, gap: 1, overflow: "hidden" }, chatMessages.slice(-Math.max(3, Math.floor(dimensions.rows / 4))).map((msg, i) => /* @__PURE__ */ React7.createElement(Box7, { key: i, flexDirection: "column" }, /* @__PURE__ */ React7.createElement(Text7, { bold: true, color: msg.role === "user" ? "yellow" : "cyan" }, msg.role === "user" ? "You" : "Gemini", " [", msg.timestamp, "]:"), msg.stats && /* @__PURE__ */ React7.createElement(Box7, { flexDirection: "column", marginY: 0 }, /* @__PURE__ */ React7.createElement(Text7, { color: "yellow" }, "\u26A1 [Activity: ", formatTokenCount(msg.stats.thoughtTokens), " thoughts \u2022 ", msg.stats.totalTools, " tools \u2022 ", (msg.stats.totalLatencyMs / 1e3).toFixed(1), "s \u2022 Feedback: Auto-approved] ", showActivityDetail ? "\u25B2" : "\u25BC (press a)"), showActivityDetail && Object.keys(msg.stats.toolsBreakdown).length > 0 && /* @__PURE__ */ React7.createElement(Box7, { gap: 1, paddingLeft: 2 }, Object.entries(msg.stats.toolsBreakdown).map(([tool, info]) => /* @__PURE__ */ React7.createElement(Text7, { key: tool, color: "gray" }, tool, " (", info.count, ")")))), /* @__PURE__ */ React7.createElement(Text7, { color: "white" }, msg.content)))), /* @__PURE__ */ React7.createElement(
      Box7,
      {
        borderStyle: "single",
        borderColor: isChatInputActive ? "cyan" : "gray",
        paddingX: 1
      },
      isChatInputActive ? /* @__PURE__ */ React7.createElement(Text7, { color: "white" }, "> ", chatInput, /* @__PURE__ */ React7.createElement(Text7, { color: "cyan" }, "\u258B")) : /* @__PURE__ */ React7.createElement(Text7, { color: "gray", italic: true }, "Press [i] or [Enter] to type prompt...")
    ))) : /* @__PURE__ */ React7.createElement(React7.Fragment, null, activePage === "actionItems" && /* @__PURE__ */ React7.createElement(
      Panel,
      {
        title: "Action Items & Focus",
        count: actionItems.length,
        isActive: true
      },
      actionItems.length === 0 ? /* @__PURE__ */ React7.createElement(Box7, { paddingY: 1 }, /* @__PURE__ */ React7.createElement(Text7, { color: "green" }, "\u2714 All caught up! No review requests or uncommitted repos.")) : /* @__PURE__ */ React7.createElement(Box7, { flexDirection: "column", gap: 0, flexGrow: 1 }, visibleActionItems.slice.map((item, idx) => {
        const actualIdx = visibleActionItems.startIndex + idx;
        const isSelected = actualIdx === actionIndex;
        return /* @__PURE__ */ React7.createElement(Box7, { key: item.id, gap: 1 }, /* @__PURE__ */ React7.createElement(Text7, { color: isSelected ? "yellow" : "gray" }, isSelected ? "\u25B6" : " "), /* @__PURE__ */ React7.createElement(Text7, { bold: true, color: item.badgeColor }, "[", item.badge, "]"), /* @__PURE__ */ React7.createElement(Text7, { bold: true, color: isSelected ? "yellow" : "white" }, item.label, ":"), /* @__PURE__ */ React7.createElement(Text7, { color: isSelected ? "white" : "gray", wrap: "truncate" }, item.detail));
      }), actionItems.length > usableRows && /* @__PURE__ */ React7.createElement(Text7, { color: "gray", italic: true }, "Showing ", visibleActionItems.startIndex + 1, "\u2013", Math.min(actionItems.length, visibleActionItems.startIndex + usableRows), " of ", actionItems.length, " items (use j/k to scroll)"))
    ), activePage === "jira" && /* @__PURE__ */ React7.createElement(
      Panel,
      {
        title: "Jira Issues (Assigned to You)",
        count: allJiraItems.length,
        isActive: true
      },
      jiraError ? /* @__PURE__ */ React7.createElement(Text7, { color: "red" }, "Error: ", jiraError) : allJiraItems.length === 0 ? /* @__PURE__ */ React7.createElement(Text7, { color: "gray" }, "No assigned Jira issues found.") : /* @__PURE__ */ React7.createElement(Box7, { flexDirection: "column", gap: 0, flexGrow: 1 }, visibleJiraItems.slice.map((issue, idx) => {
        const actualIdx = visibleJiraItems.startIndex + idx;
        return /* @__PURE__ */ React7.createElement(
          JiraItem,
          {
            key: issue.id,
            issue,
            isSelected: actualIdx === jiraIndex
          }
        );
      }), allJiraItems.length > usableRows && /* @__PURE__ */ React7.createElement(Text7, { color: "gray", italic: true }, "Showing ", visibleJiraItems.startIndex + 1, "\u2013", Math.min(allJiraItems.length, visibleJiraItems.startIndex + usableRows), " of ", allJiraItems.length, " tasks (use j/k to scroll)"))
    ), activePage === "github" && /* @__PURE__ */ React7.createElement(
      Panel,
      {
        title: "GitHub Pull Requests & Reviews",
        count: allGithubItems.length,
        isActive: true
      },
      githubError ? /* @__PURE__ */ React7.createElement(Text7, { color: "red" }, "Error: ", githubError) : allGithubItems.length === 0 ? /* @__PURE__ */ React7.createElement(Text7, { color: "gray" }, "No GitHub pull requests found.") : /* @__PURE__ */ React7.createElement(Box7, { flexDirection: "column", gap: 0, flexGrow: 1 }, visibleGithubItems.slice.map(({ pr, category }, idx) => {
        const actualIdx = visibleGithubItems.startIndex + idx;
        return /* @__PURE__ */ React7.createElement(
          GitHubItem,
          {
            key: pr.id,
            pr,
            category,
            isSelected: actualIdx === githubIndex
          }
        );
      }), allGithubItems.length > usableRows && /* @__PURE__ */ React7.createElement(Text7, { color: "gray", italic: true }, "Showing ", visibleGithubItems.startIndex + 1, "\u2013", Math.min(allGithubItems.length, visibleGithubItems.startIndex + usableRows), " of ", allGithubItems.length, " PRs (use j/k to scroll)"))
    ), activePage === "git" && /* @__PURE__ */ React7.createElement(
      Panel,
      {
        title: gitData?.source === "gita" ? "Local Repositories (Gita ~/.config/gita)" : "Local Repositories ($REPO_DIR)",
        count: allGitItems.length,
        isActive: true
      },
      gitError ? /* @__PURE__ */ React7.createElement(Text7, { color: "red" }, "Error: ", gitError) : allGitItems.length === 0 ? /* @__PURE__ */ React7.createElement(Text7, { color: "gray" }, "No git repositories found") : /* @__PURE__ */ React7.createElement(Box7, { flexDirection: "column", gap: 0, flexGrow: 1 }, visibleGitItems.slice.map((repo, idx) => {
        const actualIdx = visibleGitItems.startIndex + idx;
        return /* @__PURE__ */ React7.createElement(
          GitItem,
          {
            key: repo.path,
            repo,
            isSelected: actualIdx === gitIndex
          }
        );
      }), allGitItems.length > usableRows && /* @__PURE__ */ React7.createElement(Text7, { color: "gray", italic: true }, "Showing ", visibleGitItems.startIndex + 1, "\u2013", Math.min(allGitItems.length, visibleGitItems.startIndex + usableRows), " of ", allGitItems.length, " repos (use j/k to scroll)"))
    ), isChatSplit && /* @__PURE__ */ React7.createElement(
      Box7,
      {
        flexDirection: "column",
        borderStyle: "double",
        borderColor: "cyan",
        paddingX: 1,
        marginTop: 1,
        minHeight: 6
      },
      /* @__PURE__ */ React7.createElement(Box7, { justifyContent: "space-between" }, /* @__PURE__ */ React7.createElement(Box7, { gap: 1 }, /* @__PURE__ */ React7.createElement(Text7, { bold: true, color: "cyan" }, "\u25C6 Gemini Assistant"), /* @__PURE__ */ React7.createElement(Text7, { color: "gray" }, "[z: fullscreen \u2022 g: close]")), chatLoading ? /* @__PURE__ */ React7.createElement(Text7, { color: "yellow" }, "[Thinking...]") : /* @__PURE__ */ React7.createElement(Text7, { color: "green" }, "[Ready]")),
      /* @__PURE__ */ React7.createElement(Box7, { flexDirection: "column", gap: 0, marginY: 1 }, chatMessages.slice(-2).map((msg, idx) => /* @__PURE__ */ React7.createElement(Box7, { key: idx, flexDirection: "column" }, /* @__PURE__ */ React7.createElement(Box7, { gap: 1 }, /* @__PURE__ */ React7.createElement(Text7, { bold: true, color: msg.role === "user" ? "yellow" : "cyan" }, msg.role === "user" ? "You:" : "Gemini:"), /* @__PURE__ */ React7.createElement(Text7, { color: "white", wrap: "truncate" }, msg.content)), msg.stats && /* @__PURE__ */ React7.createElement(Text7, { color: "yellow" }, "\u26A1 [", formatTokenCount(msg.stats.thoughtTokens), " thoughts \u2022 ", msg.stats.totalTools, " tools \u2022 ", (msg.stats.totalLatencyMs / 1e3).toFixed(1), "s]")))),
      /* @__PURE__ */ React7.createElement(
        Box7,
        {
          borderStyle: "single",
          borderColor: isChatInputActive ? "cyan" : "gray",
          paddingX: 1
        },
        isChatInputActive ? /* @__PURE__ */ React7.createElement(Text7, { color: "white" }, "> ", chatInput, /* @__PURE__ */ React7.createElement(Text7, { color: "cyan" }, "\u258B")) : /* @__PURE__ */ React7.createElement(Text7, { color: "gray", italic: true }, "Press [i] to type prompt...")
      )
    ))),
    /* @__PURE__ */ React7.createElement(
      Footer,
      {
        chatMode,
        commandMode,
        commandInput,
        filterMode,
        filterInput,
        isChatInputActive,
        chatInput,
        activeFilter,
        quotaInfo: latestStats ? `Quota: ${formatTokenCount(latestStats.totalTokens)} tok | ${latestStats.totalRequests} req` : void 0
      }
    )
  );
}

// src/tui/index.tsx
if (process.stdout.isTTY) {
  process.stdout.write("\x1B[?1049h\x1B[H\x1B[2J");
}
var cleanedUp = false;
var cleanup = () => {
  if (cleanedUp) return;
  cleanedUp = true;
  if (process.stdout.isTTY) {
    process.stdout.write("\x1B[?1049l\x1B[?25h");
  }
};
process.on("exit", cleanup);
process.on("SIGINT", () => {
  cleanup();
  process.exit(0);
});
process.on("SIGTERM", () => {
  cleanup();
  process.exit(0);
});
var instance = render(React8.createElement(App), {
  exitOnCtrlC: true
});
instance.waitUntilExit().then(() => {
  cleanup();
});
