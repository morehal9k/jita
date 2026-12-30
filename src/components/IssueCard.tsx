import React, { useState } from 'react';
import { JiraIssue } from '@/types/jira';
import { ExternalLink, Copy, Check } from 'lucide-react';

const getStatusBadgeStyle = (category?: string) => {
  switch (category) {
    case 'In Progress':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60';
    case 'Done':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60';
    case 'To Do':
    default:
      return 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60';
  }
};

export function IssueCard({ issue }: { issue: JiraIssue }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard.writeText(issue.key);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="group border border-neutral-200 dark:border-neutral-800 rounded-lg p-3 bg-white dark:bg-neutral-900 shadow-sm hover:border-blue-500 transition-colors">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <span className="font-semibold text-xs text-blue-600 dark:text-blue-400 shrink-0">{issue.key}</span>
          <button
            onClick={handleCopy}
            title="Copy ticket key"
            className="opacity-0 group-hover:opacity-100 p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-opacity"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          </button>
          {issue.status?.name && (
            <span
              className={`text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 ${getStatusBadgeStyle(
                issue.status.category
              )}`}
            >
              {issue.status.name}
            </span>
          )}
        </div>
        <span className="text-[11px] px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 font-medium shrink-0">
          {issue.issueType}
        </span>
      </div>
      <a
        href={issue.browseUrl}
        target="_blank"
        rel="noreferrer"
        className="block font-medium text-sm text-neutral-900 dark:text-neutral-100 hover:text-blue-600 dark:hover:text-blue-400 mb-2 line-clamp-2"
      >
        {issue.summary}
      </a>
      <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
        <span>{issue.priority}</span>
        <span className="flex items-center gap-1">
          {new Date(issue.updated).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
          <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100" />
        </span>
      </div>
    </div>
  );
}
