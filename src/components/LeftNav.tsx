'use client';

import React from 'react';
import {
  AlertCircle,
  History,
  CheckSquare,
  GitPullRequest,
  FolderGit2,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

export type NavSection = 'actionItems' | 'whereYouLeftOff' | 'jira' | 'github' | 'git';

export interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number;
  badgeVariant?: 'red' | 'amber' | 'blue' | 'purple' | 'indigo' | 'neutral';
  shortcutKey: string;
}

interface LeftNavProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  actionItemsCount: number;
  leftOffCount: number;
  jiraCount: number;
  githubCount: number;
  gitCount: number;
  gitDirtyCount: number;
}

export function LeftNav({
  activeSection,
  onSelectSection,
  isCollapsed,
  onToggleCollapse,
  actionItemsCount,
  leftOffCount,
  jiraCount,
  githubCount,
  gitCount,
  gitDirtyCount,
}: LeftNavProps) {
  const navItems: NavItemConfig[] = [
    {
      id: 'actionItems',
      label: 'Action Items & Focus',
      icon: AlertCircle,
      count: actionItemsCount,
      badgeVariant: actionItemsCount > 0 ? 'red' : 'neutral',
      shortcutKey: '1',
    },
    {
      id: 'whereYouLeftOff',
      label: 'Where You Left Off',
      icon: History,
      count: leftOffCount,
      badgeVariant: 'amber',
      shortcutKey: '2',
    },
    {
      id: 'jira',
      label: 'Jira Tasks',
      icon: CheckSquare,
      count: jiraCount,
      badgeVariant: 'blue',
      shortcutKey: '3',
    },
    {
      id: 'github',
      label: 'GitHub Activity',
      icon: GitPullRequest,
      count: githubCount,
      badgeVariant: 'purple',
      shortcutKey: '4',
    },
    {
      id: 'git',
      label: 'Repositories',
      icon: FolderGit2,
      count: gitCount,
      badgeVariant: gitDirtyCount > 0 ? 'amber' : 'indigo',
      shortcutKey: '5',
    },
  ];

  const getBadgeClass = (variant: NavItemConfig['badgeVariant'], isActive: boolean) => {
    if (isActive) {
      return 'bg-blue-600 text-white';
    }
    switch (variant) {
      case 'red':
        return 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300';
      case 'amber':
        return 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300';
      case 'purple':
        return 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300';
      case 'indigo':
        return 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300';
      case 'blue':
        return 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300';
      default:
        return 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400';
    }
  };

  return (
    <aside
      className={`h-[calc(100vh-61px)] sticky top-[61px] shrink-0 border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 backdrop-blur-sm transition-all duration-200 flex flex-col justify-between ${
        isCollapsed ? 'w-16 p-2' : 'w-64 p-4'
      }`}
      aria-label="Sidebar Navigation"
    >
      <div className="space-y-1.5">
        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'justify-between'} mb-3 px-1`}>
          {!isCollapsed && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
              Views
            </span>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                title={`${item.label} (${item.shortcutKey})`}
                className={`w-full flex items-center rounded-xl text-left transition-colors relative group ${
                  isCollapsed
                    ? 'justify-center p-2.5'
                    : 'justify-between px-3 py-2.5'
                } ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60 hover:text-neutral-900 dark:hover:text-neutral-100'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isActive
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-neutral-400 group-hover:text-neutral-700 dark:group-hover:text-neutral-200'
                    }`}
                  />
                  {!isCollapsed && (
                    <span className="text-xs truncate">{item.label}</span>
                  )}
                </div>

                {isCollapsed ? (
                  item.count !== undefined && item.count > 0 ? (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-600" />
                  ) : null
                ) : (
                  item.count !== undefined && (
                    <span
                      className={`text-[11px] font-mono px-2 py-0.5 rounded-full shrink-0 ${getBadgeClass(
                        item.badgeVariant,
                        isActive
                      )}`}
                    >
                      {item.count}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {!isCollapsed && (
        <div className="pt-4 border-t border-neutral-200/70 dark:border-neutral-800/70 px-2 text-[11px] text-neutral-400 dark:text-neutral-500">
          <p className="flex items-center justify-between">
            <span>Switch view</span>
            <kbd className="px-1.5 py-0.5 bg-neutral-200/60 dark:bg-neutral-800 rounded font-mono text-[10px]">
              1 - 5
            </kbd>
          </p>
        </div>
      )}
    </aside>
  );
}
