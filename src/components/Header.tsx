'use client';

import React from 'react';
import { RefreshCw, Search, Sparkles, PanelLeft, PanelRight } from 'lucide-react';

export function Header({
  lastRefreshedAt,
  isRefreshing,
  onRefresh,
  searchQuery,
  onSearchChange,
  jiraConnected,
  githubConnected,
  gitConnected,
  isLeftNavCollapsed,
  onToggleLeftNav,
  isChatOpen,
  onToggleChat,
  activeSectionTitle,
}: {
  lastRefreshedAt: string;
  isRefreshing: boolean;
  onRefresh: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  jiraConnected: boolean;
  githubConnected: boolean;
  gitConnected?: boolean;
  isLeftNavCollapsed?: boolean;
  onToggleLeftNav?: () => void;
  isChatOpen?: boolean;
  onToggleChat?: () => void;
  activeSectionTitle?: string;
}) {
  return (
    <header className="border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 sticky top-0 z-10 px-4 sm:px-6 py-3">
      <div className="flex items-center justify-between gap-4">
        {/* Left: Branding & Nav toggle */}
        <div className="flex items-center gap-3">
          {onToggleLeftNav && (
            <button
              type="button"
              onClick={onToggleLeftNav}
              className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
              title={isLeftNavCollapsed ? 'Expand navigation' : 'Collapse navigation'}
              aria-label="Toggle navigation menu"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}

          <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-xs">
            J
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-sm sm:text-base text-neutral-900 dark:text-neutral-100 leading-tight">
                jita
              </h1>
              {activeSectionTitle && (
                <>
                  <span className="text-neutral-300 dark:text-neutral-700">/</span>
                  <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                    {activeSectionTitle}
                  </span>
                </>
              )}
            </div>
            <div className="hidden sm:flex items-center gap-2 text-[11px] text-neutral-500">
              <span className="flex items-center gap-1">
                <span className={`w-1.5 h-1.5 rounded-full ${jiraConnected ? 'bg-emerald-500' : 'bg-red-500'}`} />
                Jira
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <span className={`w-1.5 h-1.5 rounded-full ${githubConnected ? 'bg-emerald-500' : 'bg-red-500'}`} />
                GitHub
              </span>
              {gitConnected !== undefined && (
                <>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${gitConnected ? 'bg-emerald-500' : 'bg-neutral-400'}`} />
                    Git
                  </span>
                </>
              )}
              {lastRefreshedAt && (
                <>
                  <span>•</span>
                  <span>{new Date(lastRefreshedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Search, Refresh, Chat Toggle */}
        <div className="flex items-center gap-2.5">
          <div className="relative w-40 sm:w-60">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              placeholder="Search / filter..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full text-xs pl-8 pr-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-blue-500 placeholder:text-neutral-400"
            />
          </div>

          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 disabled:opacity-50 transition-colors"
            title="Refresh dashboard (r)"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">Refresh</span>
          </button>

          {onToggleChat && (
            <button
              onClick={onToggleChat}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors border ${
                isChatOpen
                  ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                  : 'bg-neutral-50 dark:bg-neutral-900/80 border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
              title={isChatOpen ? 'Collapse chat window' : 'Open Gemini Chat'}
              aria-label="Toggle chat window"
            >
              <Sparkles className={`w-3.5 h-3.5 ${isChatOpen ? 'text-white' : 'text-blue-600 dark:text-blue-400'}`} />
              <span className="hidden sm:inline">Gemini</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
