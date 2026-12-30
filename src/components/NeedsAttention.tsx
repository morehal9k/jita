import React, { useState } from 'react';
import { JiraIssue } from '@/types/jira';
import { GitHubPullRequest } from '@/types/github';
import { LocalRepoStatus } from '@/types/git';
import { AlertCircle, ArrowUpRight, ChevronDown, ChevronRight } from 'lucide-react';

export function NeedsAttention({
  reviewRequests,
  inProgressJira,
  dirtyRepos = [],
  isCollapsed: controlledCollapsed,
  onToggle: controlledOnToggle,
}: {
  reviewRequests: GitHubPullRequest[];
  inProgressJira: JiraIssue[];
  dirtyRepos?: LocalRepoStatus[];
  isCollapsed?: boolean;
  onToggle?: () => void;
}) {
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;
  const onToggle = controlledOnToggle !== undefined ? controlledOnToggle : () => setInternalCollapsed((prev) => !prev);

  const totalCount = reviewRequests.length + inProgressJira.length + dirtyRepos.length;
  if (totalCount === 0) return null;

  return (
    <section className="mb-6 rounded-xl border border-amber-200 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/20 overflow-hidden transition-all">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between p-4 text-left hover:bg-amber-100/40 dark:hover:bg-amber-900/20 transition-colors focus:outline-none"
        aria-expanded={!isCollapsed}
      >
        <div className="flex items-center gap-2">
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          )}
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <h2 className="font-semibold text-sm text-amber-900 dark:text-amber-200">
            Action Items & Focus
          </h2>
          <span className="text-xs px-2 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-medium">
            {totalCount}
          </span>
        </div>
        <span className="text-xs text-amber-700/80 dark:text-amber-300/80 font-medium">
          {isCollapsed ? 'Expand' : 'Collapse'}
        </span>
      </button>

      {!isCollapsed && (
        <div className="p-4 pt-0 grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-amber-200/40 dark:border-amber-900/30 mt-1 pt-3">
          {reviewRequests.map((pr) => (
            <a
              key={pr.id}
              href={pr.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-neutral-900 border border-amber-200/60 dark:border-amber-900/40 hover:border-amber-400 text-xs font-medium"
            >
              <div className="truncate pr-2">
                <span className="text-amber-700 dark:text-amber-400 mr-1.5 font-semibold">Review Request:</span>
                <span className="text-neutral-800 dark:text-neutral-200">{pr.title}</span>
              </div>
              <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
            </a>
          ))}
          {inProgressJira.map((issue) => (
            <a
              key={issue.id}
              href={issue.browseUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-neutral-900 border border-amber-200/60 dark:border-amber-900/40 hover:border-amber-400 text-xs font-medium"
            >
              <div className="flex items-center gap-1.5 truncate pr-2 min-w-0">
                <span className="text-blue-600 dark:text-blue-400 font-semibold shrink-0">{issue.key}:</span>
                {issue.status?.name && (
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 shrink-0">
                    {issue.status.name}
                  </span>
                )}
                <span className="text-neutral-800 dark:text-neutral-200 truncate">{issue.summary}</span>
              </div>
              <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
            </a>
          ))}
          {dirtyRepos.map((repo) => (
            <div
              key={repo.path}
              className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-neutral-900 border border-amber-200/60 dark:border-amber-900/40 hover:border-amber-400 text-xs font-medium"
            >
              <div className="truncate pr-2">
                <span className="text-amber-700 dark:text-amber-400 mr-1.5 font-semibold">Local Repo ({repo.branch}):</span>
                <span className="text-neutral-800 dark:text-neutral-200">{repo.name}</span>
              </div>
              <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400 shrink-0 font-semibold">
                {[
                  repo.staged && '+',
                  repo.unstaged && '*',
                  repo.untracked && '?',
                  repo.stashed && `$(${repo.stashCount})`,
                  repo.ahead > 0 && `↑${repo.ahead}`,
                  repo.behind > 0 && `↓${repo.behind}`,
                ].filter(Boolean).join('')}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
