'use client';

import React, { useEffect, useState, useMemo, useCallback } from "react";
import { DashboardOverview } from "@/types/dashboard";
import { LocalRepoStatus } from "@/types/git";
import { Header } from "@/components/Header";
import { LeftNav, NavSection } from "@/components/LeftNav";
import { GeminiChat } from "@/components/GeminiChat";
import { NeedsAttention } from "@/components/NeedsAttention";
import { IssueCard } from "@/components/IssueCard";
import { PullRequestCard } from "@/components/PullRequestCard";
import { RepoCard } from "@/components/RepoCard";
import { WhereYouLeftOff } from "@/components/WhereYouLeftOff";
import {
  ChevronDown,
  ChevronRight,
  FolderGit2,
  AlertCircle,
  ChevronsUpDown,
  CheckSquare,
  GitPullRequest,
  CheckCircle2,
  Sparkles,
} from "lucide-react";

export default function DashboardPage() {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");

  // Navigation & panel states
  const [activeSection, setActiveSection] = useState<NavSection>('actionItems');
  const [isLeftNavCollapsed, setIsLeftNavCollapsed] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Restore navigation and panel preferences from localStorage on mount
  useEffect(() => {
    try {
      const savedNav = localStorage.getItem("jita_active_section");
      if (savedNav && ['actionItems', 'whereYouLeftOff', 'jira', 'github', 'git'].includes(savedNav)) {
        setActiveSection(savedNav as NavSection);
      }
      const savedLeftCollapsed = localStorage.getItem("jita_left_nav_collapsed");
      if (savedLeftCollapsed !== null) {
        setIsLeftNavCollapsed(JSON.parse(savedLeftCollapsed));
      }
      const savedChatOpen = localStorage.getItem("jita_chat_open");
      if (savedChatOpen !== null) {
        setIsChatOpen(JSON.parse(savedChatOpen));
      }
    } catch {}
  }, []);

  const handleSelectSection = (section: NavSection) => {
    setActiveSection(section);
    try {
      localStorage.setItem("jita_active_section", section);
    } catch {}
  };

  const handleToggleLeftNav = () => {
    setIsLeftNavCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("jita_left_nav_collapsed", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleToggleChat = () => {
    setIsChatOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("jita_chat_open", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const fetchOverview = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/overview");
      const json = await res.json();
      setData(json);
    } catch (err) {
      console.error("Failed to load overview", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
    const interval = setInterval(fetchOverview, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchOverview]);

  // Keyboard shortcuts:
  // 'r' -> refresh
  // '1'-'5' -> navigate views
  // 'c' or 'g' -> toggle chat (when not in input)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement).tagName)) {
        return;
      }

      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        fetchOverview();
      } else if (e.key === "1") {
        e.preventDefault();
        handleSelectSection("actionItems");
      } else if (e.key === "2") {
        e.preventDefault();
        handleSelectSection("whereYouLeftOff");
      } else if (e.key === "3") {
        e.preventDefault();
        handleSelectSection("jira");
      } else if (e.key === "4") {
        e.preventDefault();
        handleSelectSection("github");
      } else if (e.key === "5") {
        e.preventDefault();
        handleSelectSection("git");
      } else if (e.key === "[" || e.key === "\\") {
        e.preventDefault();
        handleToggleLeftNav();
      } else if (e.key === "]" || e.key === "g" || e.key === "G") {
        e.preventDefault();
        handleToggleChat();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fetchOverview]);

  const filteredJira = useMemo(() => {
    if (!data?.jira) return { inProgress: [], toDo: [], recentlyCompleted: [] };
    const q = search.toLowerCase();
    const filterFn = (item: any) =>
      item.key.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q);

    return {
      inProgress: (data.jira.inProgress || []).filter(filterFn),
      toDo: (data.jira.toDo || []).filter(filterFn),
      recentlyCompleted: (data.jira.recentlyCompleted || []).filter(filterFn),
    };
  }, [data?.jira, search]);

  const filteredGitHub = useMemo(() => {
    if (!data?.github) return { myPullRequests: [], reviewRequests: [], assignedIssues: [], recentlyMerged: [] };
    const q = search.toLowerCase();
    const filterFn = (item: any) =>
      item.title.toLowerCase().includes(q) || item.repo.toLowerCase().includes(q);

    return {
      myPullRequests: (data.github.myPullRequests || []).filter(filterFn),
      reviewRequests: (data.github.reviewRequests || []).filter(filterFn),
      assignedIssues: (data.github.assignedIssues || []).filter(filterFn),
      recentlyMerged: (data.github.recentlyMerged || []).filter(filterFn),
    };
  }, [data?.github, search]);

  const filteredGit = useMemo(() => {
    const repos = data?.git?.repositories || [];
    const q = search.toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.branch.toLowerCase().includes(q) ||
        r.path.toLowerCase().includes(q) ||
        (r.group && r.group.toLowerCase().includes(q))
    );
  }, [data?.git?.repositories, search]);

  const dirtyRepos = useMemo(() => {
    return (data?.git?.repositories || []).filter((r) => !r.isClean || r.ahead > 0 || r.behind > 0);
  }, [data?.git?.repositories]);

  // Group repositories by gita group
  const groupedRepos = useMemo(() => {
    const map: Record<string, LocalRepoStatus[]> = {};
    for (const repo of filteredGit) {
      const grp = repo.group || "ungrouped";
      if (!map[grp]) map[grp] = [];
      map[grp].push(repo);
    }
    return map;
  }, [filteredGit]);

  const toggleGroup = (grp: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [grp]: !prev[grp],
    }));
  };

  const toggleAllGroups = () => {
    const allGroups = Object.keys(groupedRepos);
    const someClosed = allGroups.some((g) => collapsedGroups[g]);
    const newState: Record<string, boolean> = {};
    for (const g of allGroups) {
      newState[g] = !someClosed;
    }
    setCollapsedGroups(newState);
  };

  const actionItemsCount =
    filteredGitHub.reviewRequests.length +
    filteredJira.inProgress.length +
    dirtyRepos.length;

  const leftOffCount = data?.git?.leftOffRepositories?.length ?? 0;
  const jiraTotalCount = filteredJira.inProgress.length + filteredJira.toDo.length;
  const githubTotalCount = filteredGitHub.myPullRequests.length + filteredGitHub.reviewRequests.length;
  const gitTotalCount = filteredGit.length;

  // Context summary for Gemini Chat
  const contextSummary = useMemo(() => {
    if (!data) return undefined;
    const parts: string[] = [];

    if (filteredJira.inProgress.length > 0) {
      parts.push(
        `In-Progress Jira Tasks (${filteredJira.inProgress.length}): ` +
          filteredJira.inProgress.map((t) => `${t.key} - ${t.summary} [${t.status}]`).join(", ")
      );
    }

    if (filteredGitHub.reviewRequests.length > 0) {
      parts.push(
        `Pending GitHub Reviews (${filteredGitHub.reviewRequests.length}): ` +
          filteredGitHub.reviewRequests.map((p) => `#${p.number} ${p.title} (${p.repo})`).join(", ")
      );
    }

    if (dirtyRepos.length > 0) {
      parts.push(
        `Dirty/Unpushed Repositories (${dirtyRepos.length}): ` +
          dirtyRepos
            .map(
              (r) =>
                `${r.name} [branch: ${r.branch}, +${r.ahead} -${r.behind}, staged: ${r.staged}, unstaged: ${r.unstaged}]`
            )
            .join(", ")
      );
    }

    return parts.join("\n");
  }, [data, filteredJira.inProgress, filteredGitHub.reviewRequests, dirtyRepos]);

  const sectionTitles: Record<NavSection, string> = {
    actionItems: 'Action Items & Focus',
    whereYouLeftOff: 'Where You Left Off',
    jira: 'Jira Tasks',
    github: 'GitHub Activity',
    git: 'Tracked Repositories',
  };

  return (
    <div className="min-h-screen bg-neutral-50/40 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 flex flex-col">
      <Header
        lastRefreshedAt={data?.lastRefreshedAt || ""}
        isRefreshing={refreshing}
        onRefresh={fetchOverview}
        searchQuery={search}
        onSearchChange={setSearch}
        jiraConnected={data?.jira?.status === "connected"}
        githubConnected={data?.github?.status === "connected"}
        gitConnected={data?.git?.status === "connected"}
        isLeftNavCollapsed={isLeftNavCollapsed}
        onToggleLeftNav={handleToggleLeftNav}
        isChatOpen={isChatOpen}
        onToggleChat={handleToggleChat}
        activeSectionTitle={sectionTitles[activeSection]}
      />

      <div className="flex-1 flex flex-row relative min-w-0">
        {/* Left-hand Navigation */}
        <LeftNav
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
          isCollapsed={isLeftNavCollapsed}
          onToggleCollapse={handleToggleLeftNav}
          actionItemsCount={actionItemsCount}
          leftOffCount={leftOffCount}
          jiraCount={jiraTotalCount}
          githubCount={githubTotalCount}
          gitCount={gitTotalCount}
          gitDirtyCount={dirtyRepos.length}
        />

        {/* Main Content Area: Reveals active page */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          {/* PAGE 1: Action Items (DEFAULT) */}
          {activeSection === "actionItems" && (
            <div className="max-w-6xl mx-auto space-y-8">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
                  Action Items & Focus
                </h2>
                <p className="text-xs text-neutral-500 mt-1">
                  Immediate tasks requiring your attention across pull request reviews, active tickets, and uncommitted code.
                </p>
              </div>

              <NeedsAttention
                reviewRequests={filteredGitHub.reviewRequests}
                inProgressJira={filteredJira.inProgress}
                dirtyRepos={dirtyRepos}
                isCollapsed={false}
                onToggle={() => {}}
              />

              {data?.git?.leftOffRepositories && data.git.leftOffRepositories.length > 0 && !search && (
                <WhereYouLeftOff
                  repos={data.git.leftOffRepositories}
                  isCollapsed={false}
                  onToggle={() => {}}
                />
              )}

              {actionItemsCount === 0 && (
                <div className="p-8 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center space-y-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    All caught up!
                  </h3>
                  <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                    You have no pending review requests, uncommitted local changes, or blocked items. Select Jira or GitHub from the sidebar to pick your next task.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => handleSelectSection("jira")}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 hover:opacity-90"
                    >
                      View Jira Tasks
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectSection("github")}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    >
                      View GitHub Activity
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PAGE 2: Where You Left Off */}
          {activeSection === "whereYouLeftOff" && (
            <div className="max-w-6xl mx-auto space-y-6">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
                  Where You Left Off
                </h2>
                <p className="text-xs text-neutral-500 mt-1">
                  Repositories with recent commit activity authored by you or in-progress work.
                </p>
              </div>

              {data?.git?.leftOffRepositories && data.git.leftOffRepositories.length > 0 ? (
                <WhereYouLeftOff
                  repos={data.git.leftOffRepositories}
                  isCollapsed={false}
                  onToggle={() => {}}
                />
              ) : (
                <div className="p-8 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center text-xs text-neutral-500">
                  No recent commit activity detected across local repositories.
                </div>
              )}
            </div>
          )}

          {/* PAGE 3: Jira Tasks */}
          {activeSection === "jira" && (
            <div className="max-w-6xl mx-auto space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <CheckSquare className="w-5 h-5 text-blue-600" />
                    Jira Tasks
                  </h2>
                  <p className="text-xs text-neutral-500 mt-1">
                    Your assigned sprint issues categorized by current workflow status.
                  </p>
                </div>
                <span className="text-xs text-neutral-500 font-mono">
                  {filteredJira.inProgress.length} In Progress • {filteredJira.toDo.length} To Do
                </span>
              </div>

              {data?.jira?.status === "error" && (
                <div className="p-3 text-xs rounded-xl bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400 border border-red-200 dark:border-red-900">
                  Jira connection error: {data.jira.error}
                </div>
              )}

              <div className="space-y-6">
                {/* In Progress */}
                {filteredJira.inProgress.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2.5">
                      In Progress ({filteredJira.inProgress.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredJira.inProgress.map((issue) => (
                        <IssueCard key={issue.id} issue={issue} />
                      ))}
                    </div>
                  </div>
                )}

                {/* To Do */}
                <div>
                  <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2.5">
                    To Do ({filteredJira.toDo.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filteredJira.toDo.map((issue) => (
                      <IssueCard key={issue.id} issue={issue} />
                    ))}
                  </div>
                </div>

                {/* Completed */}
                {filteredJira.recentlyCompleted.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2.5">
                      Completed This Week ({filteredJira.recentlyCompleted.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredJira.recentlyCompleted.map((issue) => (
                        <IssueCard key={issue.id} issue={issue} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PAGE 4: GitHub Activity */}
          {activeSection === "github" && (
            <div className="max-w-6xl mx-auto space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <GitPullRequest className="w-5 h-5 text-purple-600" />
                    GitHub Activity
                  </h2>
                  <p className="text-xs text-neutral-500 mt-1">
                    Your open pull requests, pending review requests from teammates, and assigned issues.
                  </p>
                </div>
                <span className="text-xs text-neutral-500 font-mono">
                  {filteredGitHub.myPullRequests.length} My PRs • {filteredGitHub.reviewRequests.length} Reviews
                </span>
              </div>

              {data?.github?.status === "error" && (
                <div className="p-3 text-xs rounded-xl bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400 border border-red-200 dark:border-red-900">
                  GitHub connection error: {data.github.error}
                </div>
              )}

              <div className="space-y-6">
                {/* Review Requests */}
                {filteredGitHub.reviewRequests.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2.5">
                      Review Requests ({filteredGitHub.reviewRequests.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredGitHub.reviewRequests.map((pr) => (
                        <PullRequestCard key={pr.id} pr={pr} />
                      ))}
                    </div>
                  </div>
                )}

                {/* My Pull Requests */}
                <div>
                  <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2.5">
                    My Pull Requests ({filteredGitHub.myPullRequests.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filteredGitHub.myPullRequests.map((pr) => (
                      <PullRequestCard key={pr.id} pr={pr} />
                    ))}
                  </div>
                </div>

                {/* Assigned Issues */}
                {filteredGitHub.assignedIssues.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2.5">
                      Assigned Issues ({filteredGitHub.assignedIssues.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredGitHub.assignedIssues.map((issue) => (
                        <div
                          key={issue.id}
                          className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-3.5 bg-white dark:bg-neutral-900 shadow-2xs"
                        >
                          <a
                            href={issue.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-xs sm:text-sm text-neutral-900 dark:text-neutral-100 hover:text-blue-600 block mb-1"
                          >
                            {issue.title}
                          </a>
                          <span className="text-xs text-neutral-500">{issue.repo} #{issue.number}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PAGE 5: Tracked Repositories */}
          {activeSection === "git" && (
            <div className="max-w-6xl mx-auto space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <FolderGit2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                    Tracked Repositories {data?.git?.source === "gita" ? "(Gita)" : "($REPO_DIR)"}
                  </h2>
                  <p className="text-xs text-neutral-500 font-mono mt-1">
                    {data?.git?.source === "gita"
                      ? `Discovered via ~/.config/gita • ${data.git.repositories?.length ?? 0} repos across ${Object.keys(groupedRepos).length} groups`
                      : data?.git?.configuredRepoDir
                      ? `Scanning: ${data.git.configuredRepoDir}`
                      : "Multi-repo local worktree monitoring"}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-neutral-500 font-mono">
                    {filteredGit.length} Repositories • {dirtyRepos.length} Dirty
                  </span>
                  {Object.keys(groupedRepos).length > 1 && (
                    <button
                      type="button"
                      onClick={toggleAllGroups}
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 transition-colors"
                    >
                      <ChevronsUpDown className="w-3.5 h-3.5" />
                      Toggle Groups
                    </button>
                  )}
                </div>
              </div>

              {data?.git?.status === "not_configured" && (
                <div className="p-4 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/50 text-xs text-neutral-600 dark:text-neutral-400">
                  No repositories tracked. Configure repositories in <code className="px-1.5 py-0.5 bg-neutral-200 dark:bg-neutral-800 rounded font-mono">gita</code> (~/.config/gita/repos.csv) or set <code className="px-1.5 py-0.5 bg-neutral-200 dark:bg-neutral-800 rounded font-mono">REPO_DIR=~/projects</code> in your environment.
                </div>
              )}

              {data?.git?.error && (
                <div className="p-3 text-xs rounded-xl bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400 border border-red-200 dark:border-red-900">
                  Git scanning error: {data.git.error}
                </div>
              )}

              {/* Grouped Accordions */}
              <div className="space-y-4">
                {Object.entries(groupedRepos).map(([groupName, repos]) => {
                  const isCollapsed = Boolean(collapsedGroups[groupName] && !search);
                  const groupDirtyCount = repos.filter((r) => !r.isClean || r.ahead > 0 || r.behind > 0).length;

                  return (
                    <div
                      key={groupName}
                      className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/40 dark:bg-neutral-900/30 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroup(groupName)}
                        className="w-full flex items-center justify-between p-3.5 bg-neutral-100/60 dark:bg-neutral-800/40 hover:bg-neutral-100 dark:hover:bg-neutral-800/70 transition-colors text-left"
                      >
                        <div className="flex items-center gap-2">
                          {isCollapsed ? (
                            <ChevronRight className="w-4 h-4 text-neutral-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-neutral-400" />
                          )}
                          <span className="font-semibold text-sm capitalize text-neutral-900 dark:text-neutral-100">
                            {groupName}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 font-medium">
                            {repos.length}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {groupDirtyCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300">
                              <AlertCircle className="w-3 h-3" />
                              {groupDirtyCount} need attention
                            </span>
                          )}
                        </div>
                      </button>

                      {!isCollapsed && (
                        <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 border-t border-neutral-200 dark:border-neutral-800">
                          {repos.map((repo) => (
                            <RepoCard key={repo.path} repo={repo} />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </main>

        {/* Right-hand Chat Window */}
        <GeminiChat
          isOpen={isChatOpen}
          onClose={() => setIsChatOpen(false)}
          contextSummary={contextSummary}
        />
      </div>
    </div>
  );
}
