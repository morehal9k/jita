import React, { useState } from "react";
import { LocalRepoStatus } from "@/types/git";
import {
  Clock,
  GitBranch,
  Folder,
  ArrowUp,
  ArrowDown,
  Check,
  Copy,
  CheckCheck,
  GitCommit,
  Sparkles,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

const GROUP_COLORS: Record<string, string> = {
  apps: "bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300 border-blue-200 dark:border-blue-800",
  cicd: "bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-300 border-purple-200 dark:border-purple-800",
  infra: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
  enterprise: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800",
  foundation: "bg-teal-100 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300 border-teal-200 dark:border-teal-800",
  tfmod: "bg-cyan-100 text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800",
  workflow: "bg-violet-100 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300 border-violet-200 dark:border-violet-800",
  misc: "bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700",
};

export function WhereYouLeftOff({
  repos,
  isCollapsed: controlledCollapsed,
  onToggle: controlledOnToggle,
}: {
  repos: LocalRepoStatus[];
  isCollapsed?: boolean;
  onToggle?: () => void;
}) {
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;
  const onToggle = controlledOnToggle !== undefined ? controlledOnToggle : () => setInternalCollapsed((prev) => !prev);

  if (!repos || repos.length === 0) {
    return null;
  }

  // Display top 6 most active repositories
  const displayRepos = repos.slice(0, 6);

  const handleCopy = (pathStr: string) => {
    navigator.clipboard.writeText(pathStr);
    setCopiedPath(pathStr);
    setTimeout(() => setCopiedPath(null), 2000);
  };

  return (
    <section className="mb-10 rounded-2xl border border-indigo-200/70 dark:border-indigo-900/40 bg-gradient-to-br from-indigo-50/50 via-white to-white dark:from-indigo-950/20 dark:via-neutral-900 dark:to-neutral-900 shadow-sm overflow-hidden transition-all">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between p-5 text-left hover:bg-indigo-50/30 dark:hover:bg-indigo-950/10 transition-colors focus:outline-none"
        aria-expanded={!isCollapsed}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 dark:bg-indigo-500 flex items-center justify-center text-white shadow-sm shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-bold text-base text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              Where You Left Off
              <span className="text-xs font-normal px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-medium">
                {repos.length} active project{repos.length === 1 ? "" : "s"}
              </span>
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Recent commits, active feature branches, and in-progress changes from your last session
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-indigo-600 dark:text-indigo-400 font-medium shrink-0 ml-4">
          <span>{isCollapsed ? "Expand" : "Collapse"}</span>
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </div>
      </button>

      {!isCollapsed && (
        <div className="p-5 pt-0 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 border-t border-indigo-100/60 dark:border-indigo-950/40 mt-1 pt-4">
        {displayRepos.map((repo) => {
          const groupColor =
            (repo.group && GROUP_COLORS[repo.group.toLowerCase()]) ||
            "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700";

          const flags = [];
          if (repo.staged) flags.push({ label: "+staged", color: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400" });
          if (repo.unstaged) flags.push({ label: "*unstaged", color: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-400" });
          if (repo.untracked) flags.push({ label: "?untracked", color: "bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-400" });
          if (repo.stashed) flags.push({ label: `$stash(${repo.stashCount})`, color: "bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-400" });

          const isFeatureBranch = !["main", "master", "develop", "HEAD"].includes(repo.branch);
          const hasAhead = repo.ahead > 0;
          const hasBehind = repo.behind > 0;
          const isDirty = !repo.isClean || hasAhead || hasBehind;

          return (
            <div
              key={repo.path}
              className={`p-4 rounded-xl border bg-white dark:bg-neutral-900/90 transition-all hover:shadow-md flex flex-col justify-between ${
                isDirty
                  ? "border-amber-300/80 dark:border-amber-700/60 shadow-sm"
                  : "border-neutral-200 dark:border-neutral-800"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Folder className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 truncate">
                      {repo.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {repo.group && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${groupColor}`}>
                        {repo.group}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopy(repo.path)}
                      title="Copy repo path"
                      className="p-1 rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                    >
                      {copiedPath === repo.path ? (
                        <CheckCheck className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 mb-3">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded-md font-medium ${
                      isFeatureBranch
                        ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/50 dark:border-indigo-800/50"
                        : "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                    }`}
                  >
                    <GitBranch className="w-3 h-3 shrink-0" />
                    <span className="truncate max-w-[170px]">{repo.branch}</span>
                  </span>

                  <div className="flex items-center gap-1 ml-auto shrink-0">
                    {hasAhead && (
                      <span className="flex items-center text-[11px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300">
                        <ArrowUp className="w-2.5 h-2.5 mr-0.5" />
                        {repo.ahead}
                      </span>
                    )}
                    {hasBehind && (
                      <span className="flex items-center text-[11px] font-semibold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                        <ArrowDown className="w-2.5 h-2.5 mr-0.5" />
                        {repo.behind}
                      </span>
                    )}
                    {!isDirty && (
                      <span className="flex items-center text-[11px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                        <Check className="w-2.5 h-2.5 mr-0.5" />
                        Clean
                      </span>
                    )}
                  </div>
                </div>

                {flags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mb-3">
                    {flags.map((f) => (
                      <span
                        key={f.label}
                        className={`text-[10px] font-mono font-medium px-1.5 py-0.5 rounded ${f.color}`}
                      >
                        {f.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {repo.lastCommit && (
                <div className="mt-2 pt-2.5 border-t border-neutral-100 dark:border-neutral-800/80 text-xs">
                  <div className="flex items-start gap-1.5 text-neutral-700 dark:text-neutral-300">
                    <GitCommit className="w-3.5 h-3.5 text-neutral-400 mt-0.5 shrink-0" />
                    <span className="font-medium truncate leading-snug" title={repo.lastCommit.message}>
                      {repo.lastCommit.message}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 pl-5">
                    <span className="truncate">
                      {repo.isMyLastCommit ? (
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400">by you</span>
                      ) : (
                        `by ${repo.lastCommit.author}`
                      )}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-neutral-400">
                      {repo.lastCommit.relativeTime}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        </div>
      )}
    </section>
  );
}
