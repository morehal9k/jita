import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import { resolveJiraCredentials } from '../lib/auth/jira-auth';
import { resolveGitHubToken } from '../lib/auth/github-auth';
import { fetchJiraOverview } from '../lib/jira/client';
import { fetchGitHubOverview } from '../lib/github/client';
import { fetchLocalReposOverview } from '../lib/git/status';
import { askLocalGemini, GeminiModelStats, formatTokenCount } from '../lib/gemini/client';
import { parseK9sCommand, TuiView } from './utils/commands';
import { JiraCategorizedIssues, JiraIssue } from '../types/jira';
import { GitHubOverview, GitHubPullRequest } from '../types/github';
import { GitOverview, LocalRepoStatus } from '../types/git';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { Panel } from './components/Panel';
import { DescribeModal, DescribeItem } from './components/DescribeModal';
import { openInBrowser, openInEditor } from './utils/browser';
import { copyToClipboard } from './utils/clipboard';

interface ActionListItem {
  id: string;
  category: 'review' | 'jira' | 'git' | 'leftoff';
  label: string;
  badge: string;
  badgeColor: string;
  detail: string;
  targetUrl: string;
  copyValue: string;
  isEditorTarget?: boolean;
}

interface ChatHistoryEntry {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  stats?: GeminiModelStats;
}

function getVisibleSlice<T>(items: T[], selectedIndex: number, maxVisible: number): { slice: T[]; startIndex: number } {
  if (items.length <= maxVisible) {
    return { slice: items, startIndex: 0 };
  }
  let startIndex = Math.max(0, selectedIndex - Math.floor(maxVisible / 2));
  if (startIndex + maxVisible > items.length) {
    startIndex = Math.max(0, items.length - maxVisible);
  }
  return {
    slice: items.slice(startIndex, startIndex + maxVisible),
    startIndex,
  };
}

export function App() {
  const { exit } = useApp();
  const [loading, setLoading] = useState(true);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string>('');

  // Terminal dimensions tracking (k9s full-screen resize)
  const [dimensions, setDimensions] = useState({
    columns: process.stdout.columns || 100,
    rows: process.stdout.rows || 30,
  });

  useEffect(() => {
    const onResize = () => {
      setDimensions({
        columns: process.stdout.columns || 100,
        rows: process.stdout.rows || 30,
      });
    };

    process.stdout.on('resize', onResize);
    return () => {
      process.stdout.off('resize', onResize);
    };
  }, []);

  const [jiraData, setJiraData] = useState<JiraCategorizedIssues | null>(null);
  const [jiraUser, setJiraUser] = useState<string>('');
  const [jiraError, setJiraError] = useState<string | null>(null);

  const [githubData, setGithubData] = useState<GitHubOverview | null>(null);
  const [githubError, setGithubError] = useState<string | null>(null);

  const [gitData, setGitData] = useState<GitOverview | null>(null);
  const [gitError, setGitError] = useState<string | null>(null);

  // View & Layout state
  const [activePage, setActivePage] = useState<TuiView>('actionItems');
  const [chatMode, setChatMode] = useState<'closed' | 'split' | 'fullscreen'>('closed');
  const [isDescribeOpen, setIsDescribeOpen] = useState(false);

  // Input modes (Vim / k9s style)
  const [commandMode, setCommandMode] = useState(false);
  const [commandInput, setCommandInput] = useState('');

  const [filterMode, setFilterMode] = useState(false);
  const [filterInput, setFilterInput] = useState('');
  const [activeFilter, setActiveFilter] = useState('');

  // Selection indexes
  const [actionIndex, setActionIndex] = useState(0);
  const [jiraIndex, setJiraIndex] = useState(0);
  const [githubIndex, setGithubIndex] = useState(0);
  const [gitIndex, setGitIndex] = useState(0);

  // Chat state
  const [chatMessages, setChatMessages] = useState<ChatHistoryEntry[]>([
    {
      role: 'assistant',
      content: 'Hi! I am your local Gemini assistant. Press [i] or [:chat] to ask a question.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isChatInputActive, setIsChatInputActive] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatSessionId, setChatSessionId] = useState<string>('');
  const [latestStats, setLatestStats] = useState<GeminiModelStats | null>(null);
  const [showActivityDetail, setShowActivityDetail] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 2500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setToastMessage('Refreshing...');

    try {
      const [jiraCreds, ghAuth] = await Promise.all([
        resolveJiraCredentials(),
        resolveGitHubToken(),
      ]);

      const tasks: Promise<void>[] = [];

      if (jiraCreds) {
        setJiraUser(jiraCreds.username);
        tasks.push(
          fetchJiraOverview(jiraCreds)
            .then((issues) => {
              setJiraData(issues);
              setJiraError(null);
            })
            .catch((err: any) => {
              setJiraError(err.message);
            })
        );
      } else {
        setJiraError('Jira credentials not found in env or MCP');
      }

      if (ghAuth) {
        tasks.push(
          fetchGitHubOverview(ghAuth.token)
            .then((overview) => {
              setGithubData(overview);
              setGithubError(null);
            })
            .catch((err: any) => {
              setGithubError(err.message);
            })
        );
      } else {
        setGithubError('GitHub token not found');
      }

      tasks.push(
        fetchLocalReposOverview()
          .then((overview) => {
            setGitData(overview);
            setGitError(overview.error || null);
          })
          .catch((err: any) => {
            setGitError(err.message);
          })
      );

      await Promise.allSettled(tasks);
      setLastRefreshedAt(new Date().toISOString());
      setToastMessage('');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [loadData]);

  // Raw counts before filter
  const rawJiraList = useMemo(() => {
    if (!jiraData) return [];
    return [
      ...jiraData.inProgress,
      ...jiraData.toDo,
      ...jiraData.recentlyCompleted,
    ];
  }, [jiraData]);

  const rawGithubList = useMemo(() => {
    if (!githubData) return [];
    return [
      ...githubData.reviewRequests.map((pr) => ({ pr, category: 'review' as const })),
      ...githubData.myPullRequests.map((pr) => ({ pr, category: 'authored' as const })),
    ];
  }, [githubData]);

  const rawGitList = useMemo(() => {
    if (!gitData) return [];
    return gitData.repositories;
  }, [gitData]);

  const dirtyRepos = useMemo(() => {
    return (gitData?.repositories || []).filter((r) => !r.isClean || r.ahead > 0 || r.behind > 0);
  }, [gitData?.repositories]);

  // Raw action items before filter
  const rawActionList = useMemo(() => {
    const list: ActionListItem[] = [];

    // 1. Review requests
    if (githubData?.reviewRequests) {
      for (const pr of githubData.reviewRequests) {
        list.push({
          id: `pr-${pr.id}`,
          category: 'review',
          label: `${pr.repo} #${pr.number}`,
          badge: 'Review Request',
          badgeColor: 'magenta',
          detail: pr.title,
          targetUrl: pr.url,
          copyValue: pr.url,
        });
      }
    }

    // 2. In-progress Jira issues
    if (jiraData?.inProgress) {
      for (const issue of jiraData.inProgress) {
        list.push({
          id: `jira-${issue.id}`,
          category: 'jira',
          label: issue.key,
          badge: issue.status?.name || 'In Progress',
          badgeColor: 'cyan',
          detail: issue.summary,
          targetUrl: issue.browseUrl,
          copyValue: issue.key,
        });
      }
    }

    // 3. Dirty repos
    for (const repo of dirtyRepos) {
      const flags = [
        repo.staged && '+staged',
        repo.unstaged && '*unstaged',
        repo.untracked && '?untracked',
        repo.stashed && `$stash(${repo.stashCount})`,
        repo.ahead > 0 && `↑${repo.ahead}`,
        repo.behind > 0 && `↓${repo.behind}`,
      ]
        .filter(Boolean)
        .join(' ');

      list.push({
        id: `git-${repo.path}`,
        category: 'git',
        label: `${repo.group ? `[${repo.group}] ` : ''}${repo.name}`,
        badge: repo.branch,
        badgeColor: 'red',
        detail: flags || 'uncommitted changes',
        targetUrl: repo.path,
        copyValue: repo.path,
        isEditorTarget: true,
      });
    }

    // 4. Where you left off
    if (gitData?.leftOffRepositories && dirtyRepos.length === 0) {
      for (const repo of gitData.leftOffRepositories.slice(0, 5)) {
        list.push({
          id: `leftoff-${repo.path}`,
          category: 'leftoff',
          label: `${repo.group ? `[${repo.group}] ` : ''}${repo.name}`,
          badge: repo.branch,
          badgeColor: 'yellow',
          detail: repo.lastCommit?.message || 'recent commit',
          targetUrl: repo.path,
          copyValue: repo.path,
          isEditorTarget: true,
        });
      }
    }

    return list;
  }, [githubData?.reviewRequests, jiraData?.inProgress, dirtyRepos, gitData?.leftOffRepositories]);

  // Filtered lists (Live search-as-you-type)
  const allActionItems = useMemo(() => {
    if (!activeFilter) return rawActionList;
    const q = activeFilter.toLowerCase();
    return rawActionList.filter((i) => i.label.toLowerCase().includes(q) || i.detail.toLowerCase().includes(q));
  }, [rawActionList, activeFilter]);

  const allJiraItems = useMemo(() => {
    if (!activeFilter) return rawJiraList;
    const q = activeFilter.toLowerCase();
    return rawJiraList.filter((i) => i.key.toLowerCase().includes(q) || i.summary.toLowerCase().includes(q));
  }, [rawJiraList, activeFilter]);

  const allGithubItems = useMemo(() => {
    if (!activeFilter) return rawGithubList;
    const q = activeFilter.toLowerCase();
    return rawGithubList.filter(({ pr }) => pr.title.toLowerCase().includes(q) || pr.repo.toLowerCase().includes(q));
  }, [rawGithubList, activeFilter]);

  const allGitItems = useMemo(() => {
    if (!activeFilter) return rawGitList;
    const q = activeFilter.toLowerCase();
    return rawGitList.filter((r) => r.name.toLowerCase().includes(q) || r.branch.toLowerCase().includes(q) || (r.group && r.group.toLowerCase().includes(q)));
  }, [rawGitList, activeFilter]);

  // Active item for Describe Modal
  const currentDescribeItem: DescribeItem | null = useMemo(() => {
    if (activePage === 'actionItems' && allActionItems[actionIndex]) {
      const it = allActionItems[actionIndex];
      return {
        title: it.label,
        fields: [
          { label: 'Type', value: it.badge, color: it.badgeColor },
          { label: 'Identifier', value: it.label },
          { label: 'Details', value: it.detail },
          { label: 'Target URL', value: it.targetUrl },
          { label: 'Copy Value', value: it.copyValue },
          { label: 'Target Mode', value: it.isEditorTarget ? '$EDITOR' : 'Browser' },
        ],
      };
    }
    if (activePage === 'jira' && allJiraItems[jiraIndex]) {
      const it = allJiraItems[jiraIndex];
      return {
        title: `${it.key}: ${it.summary}`,
        fields: [
          { label: 'Key', value: it.key, color: 'cyan' },
          { label: 'Summary', value: it.summary },
          { label: 'Status', value: it.status?.name, color: 'yellow' },
          { label: 'Category', value: it.status?.category },
          { label: 'Priority', value: it.priority },
          { label: 'Issue Type', value: it.issueType },
          { label: 'Updated', value: it.updated },
          { label: 'Created', value: it.created },
          { label: 'Browse URL', value: it.browseUrl },
        ],
      };
    }
    if (activePage === 'github' && allGithubItems[githubIndex]) {
      const { pr, category } = allGithubItems[githubIndex];
      return {
        title: `${pr.repo} #${pr.number}`,
        fields: [
          { label: 'Repo', value: pr.repo, color: 'magenta' },
          { label: 'Number', value: `#${pr.number}` },
          { label: 'Category', value: category },
          { label: 'Title', value: pr.title },
          { label: 'Author', value: pr.author },
          { label: 'State', value: pr.state, color: pr.state === 'open' ? 'green' : 'gray' },
          { label: 'Branch', value: pr.branch },
          { label: 'Review Request', value: pr.isReviewRequest ? 'Yes' : 'No' },
          { label: 'URL', value: pr.url },
        ],
      };
    }
    if (activePage === 'git' && allGitItems[gitIndex]) {
      const repo = allGitItems[gitIndex];
      return {
        title: repo.name,
        fields: [
          { label: 'Repository', value: repo.name, color: 'green' },
          { label: 'Group', value: repo.group || 'ungrouped' },
          { label: 'Branch', value: repo.branch, color: 'cyan' },
          { label: 'Path', value: repo.path },
          { label: 'Clean', value: repo.isClean ? 'Yes' : 'No (Dirty)' },
          { label: 'Ahead / Behind', value: `+${repo.ahead} / -${repo.behind}` },
          { label: 'Staged', value: repo.staged ? 'Yes' : 'No' },
          { label: 'Unstaged', value: repo.unstaged ? 'Yes' : 'No' },
          { label: 'Untracked', value: repo.untracked ? 'Yes' : 'No' },
          { label: 'Stash Count', value: repo.stashCount },
          { label: 'Last Commit', value: repo.lastCommit?.message },
          { label: 'Last Author', value: `${repo.lastCommit?.author || ''} <${repo.lastCommit?.email || ''}>` },
          { label: 'Commit Hash', value: repo.lastCommit?.hash },
          { label: 'Commit Time', value: repo.lastCommit?.relativeTime },
        ],
      };
    }
    return null;
  }, [activePage, allActionItems, actionIndex, allJiraItems, jiraIndex, allGithubItems, githubIndex, allGitItems, gitIndex]);

  const contextSummary = useMemo(() => {
    const parts: string[] = [];
    if (jiraData?.inProgress?.length) {
      parts.push(
        `Jira in-progress: ` + jiraData.inProgress.map((t) => `${t.key} (${t.summary})`).join(', ')
      );
    }
    if (githubData?.reviewRequests?.length) {
      parts.push(
        `GitHub reviews: ` + githubData.reviewRequests.map((p) => `#${p.number} in ${p.repo}`).join(', ')
      );
    }
    if (dirtyRepos.length) {
      parts.push(
        `Dirty repos: ` + dirtyRepos.map((r) => `${r.name} (${r.branch})`).join(', ')
      );
    }
    return parts.join('\n');
  }, [jiraData?.inProgress, githubData?.reviewRequests, dirtyRepos]);

  const handleSendChat = async (promptToSend: string) => {
    if (!promptToSend.trim() || chatLoading) return;

    const userEntry: ChatHistoryEntry = {
      role: 'user',
      content: promptToSend.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, userEntry]);
    setChatInput('');
    setChatLoading(true);

    try {
      const res = await askLocalGemini({
        prompt: promptToSend.trim(),
        sessionId: chatSessionId || undefined,
        contextSummary,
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
          role: 'assistant',
          content: res.response || res.error || 'No response returned.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          stats: res.stats,
        },
      ]);
    } catch (err: any) {
      setChatMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Error: ${err?.message || 'Failed to connect with local Gemini'}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  useInput((input, key) => {
    // Describe Modal view active
    if (isDescribeOpen) {
      if (key.escape || input === 'd' || input === 'D' || input === 'q') {
        setIsDescribeOpen(false);
        return;
      }
      return;
    }

    // 1. Command Mode (k9s ':' command bar)
    if (commandMode) {
      if (key.escape) {
        setCommandMode(false);
        setCommandInput('');
        return;
      }

      if (key.return) {
        const cmd = commandInput;
        setCommandMode(false);
        setCommandInput('');

        const res = parseK9sCommand(cmd);
        if (res.type === 'switch_view') {
          setActivePage(res.view);
          if (res.view === 'chat') {
            setChatMode(res.fullscreen ? 'fullscreen' : 'split');
          }
          showToast(`Switched to :${res.view}`);
        } else if (res.type === 'chat_toggle') {
          setChatMode((curr) => (curr === 'fullscreen' ? 'split' : 'fullscreen'));
        } else if (res.type === 'describe') {
          setIsDescribeOpen(true);
        } else if (res.type === 'refresh') {
          loadData();
        } else if (res.type === 'quit') {
          exit();
        } else if (res.type === 'help') {
          showToast('Commands: :action :jira :pr :git :chat [-f] :full :describe :r :q');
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

    // 2. Live Filter Mode (k9s '/' search-as-you-type)
    if (filterMode) {
      if (key.escape) {
        setFilterMode(false);
        setFilterInput('');
        setActiveFilter('');
        showToast('Filter cleared');
        return;
      }

      if (key.return) {
        setFilterMode(false);
        showToast(activeFilter ? `Filter applied: [${activeFilter}]` : 'Filter cleared');
        return;
      }

      if (key.backspace || key.delete) {
        const next = filterInput.slice(0, -1);
        setFilterInput(next);
        setActiveFilter(next); // filter live as you type
        return;
      }

      if (input && !key.ctrl && !key.meta) {
        const next = filterInput + input;
        setFilterInput(next);
        setActiveFilter(next); // filter live as you type
        return;
      }

      return;
    }

    // 3. Chat prompt input mode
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

    // 4. Normal Navigation Mode (Vim / k9s style)

    // Open command bar with ':'
    if (input === ':') {
      setCommandMode(true);
      setCommandInput('');
      return;
    }

    // Open live filter bar with '/'
    if (input === '/') {
      setFilterMode(true);
      return;
    }

    // Esc clears active filter or unzooms chat
    if (key.escape) {
      if (activeFilter) {
        setActiveFilter('');
        setFilterInput('');
        showToast('Filter cleared');
        return;
      }
      if (chatMode === 'fullscreen') {
        setChatMode('split');
        return;
      }
      if (chatMode === 'split') {
        setChatMode('closed');
        return;
      }
    }

    // Describe / inspect selected item with 'd' or 'v'
    if (input === 'd' || input === 'D' || input === 'v' || input === 'V') {
      if (currentDescribeItem) {
        setIsDescribeOpen(true);
      }
      return;
    }

    // Quit with 'q'
    if (input === 'q') {
      exit();
      return;
    }

    // Refresh with 'r'
    if (input === 'r') {
      loadData();
      return;
    }

    // Direct view switches: 1-5
    if (input === '1') {
      setActivePage('actionItems');
      return;
    }
    if (input === '2') {
      setActivePage('jira');
      return;
    }
    if (input === '3') {
      setActivePage('github');
      return;
    }
    if (input === '4') {
      setActivePage('git');
      return;
    }
    if (input === '5') {
      setActivePage('chat');
      setChatMode('fullscreen');
      return;
    }

    // Toggle agent activity details with 'a'
    if (input === 'a' || input === 'A') {
      setShowActivityDetail((v) => {
        const next = !v;
        showToast(next ? 'Agent activity expanded' : 'Agent activity collapsed');
        return next;
      });
      return;
    }

    // Toggle chat drawer with 'g'
    if (input === 'g') {
      setChatMode((curr) => (curr === 'closed' ? 'split' : 'closed'));
      return;
    }

    // Toggle fullscreen zoom with 'z' / 'Z' (k9s style)
    if (input === 'z' || input === 'Z') {
      setChatMode((curr) => (curr === 'fullscreen' ? 'split' : 'fullscreen'));
      return;
    }

    // Activate chat input with 'i' (if chat is open)
    if ((input === 'i' || input === 'I') && chatMode !== 'closed') {
      setIsChatInputActive(true);
      return;
    }

    // Vim tab navigation: 'h' (left tab), 'l' (right tab), Tab
    if (input === 'l' || key.tab || key.rightArrow) {
      setActivePage((curr) => {
        if (curr === 'actionItems') return 'jira';
        if (curr === 'jira') return 'github';
        if (curr === 'github') return 'git';
        if (curr === 'git') return 'chat';
        return 'actionItems';
      });
      return;
    }

    if (input === 'h' || key.leftArrow) {
      setActivePage((curr) => {
        if (curr === 'actionItems') return 'chat';
        if (curr === 'chat') return 'git';
        if (curr === 'git') return 'github';
        if (curr === 'github') return 'jira';
        return 'actionItems';
      });
      return;
    }

    // Vim item navigation: 'j' (down), 'k' (up)
    if (key.upArrow || input === 'k') {
      if (activePage === 'actionItems') {
        setActionIndex((curr) => Math.max(0, curr - 1));
      } else if (activePage === 'jira') {
        setJiraIndex((curr) => Math.max(0, curr - 1));
      } else if (activePage === 'github') {
        setGithubIndex((curr) => Math.max(0, curr - 1));
      } else if (activePage === 'git') {
        setGitIndex((curr) => Math.max(0, curr - 1));
      }
      return;
    }

    if (key.downArrow || input === 'j') {
      if (activePage === 'actionItems') {
        setActionIndex((curr) => Math.min(Math.max(0, allActionItems.length - 1), curr + 1));
      } else if (activePage === 'jira') {
        setJiraIndex((curr) => Math.min(Math.max(0, allJiraItems.length - 1), curr + 1));
      } else if (activePage === 'github') {
        setGithubIndex((curr) => Math.min(Math.max(0, allGithubItems.length - 1), curr + 1));
      } else if (activePage === 'git') {
        setGitIndex((curr) => Math.min(Math.max(0, allGitItems.length - 1), curr + 1));
      }
      return;
    }

    // Vim jump to top: 'g' / Home
    if (input === 'G') {
      if (activePage === 'actionItems') setActionIndex(Math.max(0, allActionItems.length - 1));
      if (activePage === 'jira') setJiraIndex(Math.max(0, allJiraItems.length - 1));
      if (activePage === 'github') setGithubIndex(Math.max(0, allGithubItems.length - 1));
      if (activePage === 'git') setGitIndex(Math.max(0, allGitItems.length - 1));
      return;
    }

    // Enter: open target
    if (key.return) {
      if (activePage === 'actionItems' && allActionItems[actionIndex]) {
        const item = allActionItems[actionIndex];
        if (item.isEditorTarget) {
          openInEditor(item.targetUrl);
          showToast(`Opened ${item.label} in $EDITOR`);
        } else {
          openInBrowser(item.targetUrl);
          showToast(`Opened ${item.label} in browser`);
        }
      } else if (activePage === 'jira' && allJiraItems[jiraIndex]) {
        openInBrowser(allJiraItems[jiraIndex].browseUrl);
        showToast(`Opened ${allJiraItems[jiraIndex].key} in browser`);
      } else if (activePage === 'github' && allGithubItems[githubIndex]) {
        openInBrowser(allGithubItems[githubIndex].pr.url);
        showToast(`Opened PR #${allGithubItems[githubIndex].pr.number} in browser`);
      } else if (activePage === 'git' && allGitItems[gitIndex]) {
        openInEditor(allGitItems[gitIndex].path);
        showToast(`Opened ${allGitItems[gitIndex].name} in $EDITOR`);
      } else if (activePage === 'chat') {
        setIsChatInputActive(true);
      }
      return;
    }

    // Copy action: 'c'
    if (input === 'c') {
      if (activePage === 'actionItems' && allActionItems[actionIndex]) {
        copyToClipboard(allActionItems[actionIndex].copyValue);
        showToast(`Copied ${allActionItems[actionIndex].label}!`);
      } else if (activePage === 'jira' && allJiraItems[jiraIndex]) {
        copyToClipboard(allJiraItems[jiraIndex].key);
        showToast(`Copied ${allJiraItems[jiraIndex].key}!`);
      } else if (activePage === 'github' && allGithubItems[githubIndex]) {
        copyToClipboard(allGithubItems[githubIndex].pr.url);
        showToast(`Copied PR #${allGithubItems[githubIndex].pr.number} URL!`);
      } else if (activePage === 'git' && allGitItems[gitIndex]) {
        copyToClipboard(allGitItems[gitIndex].path);
        showToast(`Copied ${allGitItems[gitIndex].path}!`);
      }
      return;
    }
  }, { isActive: Boolean(process.stdin.isTTY) });

  // Calculate usable viewport height (k9s full-screen scaling)
  const isChatSplit = chatMode === 'split' && activePage !== 'chat';
  const isChatFull = chatMode === 'fullscreen' || activePage === 'chat';

  const usableRows = isChatSplit
    ? Math.max(4, Math.floor((dimensions.rows - 16) * 0.6))
    : Math.max(5, dimensions.rows - 11);

  const visibleActionItems = useMemo(() => {
    return getVisibleSlice(allActionItems, actionIndex, usableRows);
  }, [allActionItems, actionIndex, usableRows]);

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
    return (
      <Box
        flexDirection="column"
        width={dimensions.columns}
        height={dimensions.rows}
        alignItems="center"
        justifyContent="center"
      >
        <Text color="cyan">
          Loading Developer Dashboard tasks...
        </Text>
      </Box>
    );
  }

  return (
    <Box
      flexDirection="column"
      width={dimensions.columns}
      height={dimensions.rows}
      paddingX={1}
      paddingY={0}
      overflow="hidden"
    >
      <Header
        jiraConnected={!jiraError}
        githubConnected={!githubError}
        gitConnected={!gitError}
        jiraUser={jiraUser}
        lastRefreshedAt={lastRefreshedAt}
        toastMessage={toastMessage}
        activePage={isChatFull ? 'chat' : activePage}
        actionCount={allActionItems.length}
        actionTotal={rawActionList.length}
        jiraCount={allJiraItems.length}
        jiraTotal={rawJiraList.length}
        githubCount={allGithubItems.length}
        githubTotal={rawGithubList.length}
        gitCount={allGitItems.length}
        gitTotal={rawGitList.length}
        chatMode={chatMode}
        activeFilter={activeFilter}
      />

      {/* Main View Area (Full Width Table or Describe Modal) */}
      <Box flexDirection="column" flexGrow={1} overflow="hidden">
        {/* Describe Modal (k9s 'd' key) */}
        {isDescribeOpen && currentDescribeItem ? (
          <DescribeModal
            item={currentDescribeItem}
            onClose={() => setIsDescribeOpen(false)}
          />
        ) : isChatFull ? (
          /* Fullscreen Chat View */
          <Panel title="Gemini Assistant (Full-Screen View)" count={chatMessages.length} isActive={true}>
            <Box flexDirection="column" gap={1} flexGrow={1} overflow="hidden">
              <Box justifyContent="space-between">
                <Text color="gray">
                  Auth passthrough via local Gemini CLI • Press [z] to unzoom, [Esc] to exit
                </Text>
                {chatLoading ? (
                  <Text color="yellow">[Gemini: Thinking...]</Text>
                ) : (
                  <Text color="green">[Ready]</Text>
                )}
              </Box>

              <Box flexDirection="column" flexGrow={1} gap={1} overflow="hidden">
                {chatMessages.slice(-Math.max(3, Math.floor(dimensions.rows / 4))).map((msg, i) => (
                  <Box key={i} flexDirection="column">
                    <Text bold color={msg.role === 'user' ? 'yellow' : 'cyan'}>
                      {msg.role === 'user' ? 'You' : 'Gemini'} [{msg.timestamp}]:
                    </Text>
                    {msg.stats && (
                      <Box flexDirection="column" marginY={0}>
                        <Text color="yellow">
                          ⚡ [Activity: {formatTokenCount(msg.stats.thoughtTokens)} thoughts • {msg.stats.totalTools} tools • {(msg.stats.totalLatencyMs / 1000).toFixed(1)}s • Feedback: Auto-approved] {showActivityDetail ? '▲' : '▼ (press a)'}
                        </Text>
                        {showActivityDetail && Object.keys(msg.stats.toolsBreakdown).length > 0 && (
                          <Box gap={1} paddingLeft={2}>
                            {Object.entries(msg.stats.toolsBreakdown).map(([tool, info]) => (
                              <Text key={tool} color="gray">
                                {tool} ({info.count})
                              </Text>
                            ))}
                          </Box>
                        )}
                      </Box>
                    )}
                    <Text color="white">{msg.content}</Text>
                  </Box>
                ))}
              </Box>

              <Box
                borderStyle="single"
                borderColor={isChatInputActive ? 'cyan' : 'gray'}
                paddingX={1}
              >
                {isChatInputActive ? (
                  <Text color="white">
                    &gt; {chatInput}
                    <Text color="cyan">▋</Text>
                  </Text>
                ) : (
                  <Text color="gray" italic>
                    Press [i] or [Enter] to type prompt...
                  </Text>
                )}
              </Box>
            </Box>
          </Panel>
        ) : (
          <>
            {/* PAGE 1: Action Items Table (DEFAULT) */}
            {activePage === 'actionItems' && (
              <Panel
                title={`Action Items & Focus [${allActionItems.length}${activeFilter ? `/${rawActionList.length}` : ''}]`}
                count={allActionItems.length}
                isActive={true}
              >
                {/* Column Headers (k9s Table Style) */}
                <Box borderStyle="single" borderColor="gray" paddingX={1} marginBottom={0}>
                  <Box width={18}>
                    <Text bold color="yellow">
                      TYPE
                    </Text>
                  </Box>
                  <Box width={26}>
                    <Text bold color="yellow">
                      IDENTIFIER
                    </Text>
                  </Box>
                  <Box flexGrow={1}>
                    <Text bold color="yellow">
                      DETAILS
                    </Text>
                  </Box>
                </Box>

                {allActionItems.length === 0 ? (
                  <Box paddingY={1} paddingX={1}>
                    <Text color="green">
                      ✔ {activeFilter ? `No items matching '/${activeFilter}'` : 'All caught up! No review requests or uncommitted repos.'}
                    </Text>
                  </Box>
                ) : (
                  <Box flexDirection="column" gap={0} flexGrow={1}>
                    {visibleActionItems.slice.map((item, idx) => {
                      const actualIdx = visibleActionItems.startIndex + idx;
                      const isSelected = actualIdx === actionIndex;
                      return (
                        <Box
                          key={item.id}
                          paddingX={1}
                          backgroundColor={isSelected ? 'cyan' : undefined}
                        >
                          <Box width={18}>
                            <Text bold color={isSelected ? 'black' : (item.badgeColor as any)}>
                              {isSelected ? '▶ ' : '  '}[{item.badge}]
                            </Text>
                          </Box>
                          <Box width={26}>
                            <Text bold color={isSelected ? 'black' : 'white'} wrap="truncate">
                              {item.label}
                            </Text>
                          </Box>
                          <Box flexGrow={1}>
                            <Text color={isSelected ? 'black' : 'gray'} wrap="truncate">
                              {item.detail}
                            </Text>
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                )}
              </Panel>
            )}

            {/* PAGE 2: Jira Tasks Table */}
            {activePage === 'jira' && (
              <Panel
                title={`Jira Tasks [${allJiraItems.length}${activeFilter ? `/${rawJiraList.length}` : ''}]`}
                count={allJiraItems.length}
                isActive={true}
              >
                {/* Column Headers */}
                <Box borderStyle="single" borderColor="gray" paddingX={1} marginBottom={0}>
                  <Box width={14}>
                    <Text bold color="blue">
                      KEY
                    </Text>
                  </Box>
                  <Box width={18}>
                    <Text bold color="blue">
                      STATUS
                    </Text>
                  </Box>
                  <Box width={12}>
                    <Text bold color="blue">
                      PRIORITY
                    </Text>
                  </Box>
                  <Box flexGrow={1}>
                    <Text bold color="blue">
                      SUMMARY
                    </Text>
                  </Box>
                </Box>

                {jiraError ? (
                  <Box paddingX={1}><Text color="red">Error: {jiraError}</Text></Box>
                ) : allJiraItems.length === 0 ? (
                  <Box paddingX={1}><Text color="gray">No matching Jira issues found.</Text></Box>
                ) : (
                  <Box flexDirection="column" gap={0} flexGrow={1}>
                    {visibleJiraItems.slice.map((issue, idx) => {
                      const actualIdx = visibleJiraItems.startIndex + idx;
                      const isSelected = actualIdx === jiraIndex;
                      return (
                        <Box
                          key={issue.id}
                          paddingX={1}
                          backgroundColor={isSelected ? 'cyan' : undefined}
                        >
                          <Box width={14}>
                            <Text bold color={isSelected ? 'black' : 'cyan'}>
                              {isSelected ? '▶ ' : '  '}{issue.key}
                            </Text>
                          </Box>
                          <Box width={18}>
                            <Text bold color={isSelected ? 'black' : 'yellow'}>
                              [{issue.status?.name || 'Open'}]
                            </Text>
                          </Box>
                          <Box width={12}>
                            <Text color={isSelected ? 'black' : 'gray'}>
                              {issue.priority}
                            </Text>
                          </Box>
                          <Box flexGrow={1}>
                            <Text color={isSelected ? 'black' : 'white'} wrap="truncate">
                              {issue.summary}
                            </Text>
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                )}
              </Panel>
            )}

            {/* PAGE 3: GitHub PRs & Reviews Table */}
            {activePage === 'github' && (
              <Panel
                title={`GitHub Pull Requests & Reviews [${allGithubItems.length}${activeFilter ? `/${rawGithubList.length}` : ''}]`}
                count={allGithubItems.length}
                isActive={true}
              >
                {/* Column Headers */}
                <Box borderStyle="single" borderColor="gray" paddingX={1} marginBottom={0}>
                  <Box width={22}>
                    <Text bold color="magenta">
                      REPOSITORY
                    </Text>
                  </Box>
                  <Box width={8}>
                    <Text bold color="magenta">
                      PR#
                    </Text>
                  </Box>
                  <Box width={16}>
                    <Text bold color="magenta">
                      CATEGORY
                    </Text>
                  </Box>
                  <Box width={14}>
                    <Text bold color="magenta">
                      AUTHOR
                    </Text>
                  </Box>
                  <Box flexGrow={1}>
                    <Text bold color="magenta">
                      TITLE
                    </Text>
                  </Box>
                </Box>

                {githubError ? (
                  <Box paddingX={1}><Text color="red">Error: {githubError}</Text></Box>
                ) : allGithubItems.length === 0 ? (
                  <Box paddingX={1}><Text color="gray">No matching GitHub pull requests found.</Text></Box>
                ) : (
                  <Box flexDirection="column" gap={0} flexGrow={1}>
                    {visibleGithubItems.slice.map(({ pr, category }, idx) => {
                      const actualIdx = visibleGithubItems.startIndex + idx;
                      const isSelected = actualIdx === githubIndex;
                      return (
                        <Box
                          key={pr.id}
                          paddingX={1}
                          backgroundColor={isSelected ? 'cyan' : undefined}
                        >
                          <Box width={22}>
                            <Text bold color={isSelected ? 'black' : 'magenta'}>
                              {isSelected ? '▶ ' : '  '}{pr.repo}
                            </Text>
                          </Box>
                          <Box width={8}>
                            <Text bold color={isSelected ? 'black' : 'white'}>
                              #{pr.number}
                            </Text>
                          </Box>
                          <Box width={16}>
                            <Text color={isSelected ? 'black' : category === 'review' ? 'yellow' : 'gray'}>
                              [{category === 'review' ? 'Review Req' : 'Mine'}]
                            </Text>
                          </Box>
                          <Box width={14}>
                            <Text color={isSelected ? 'black' : 'gray'} wrap="truncate">
                              {pr.author}
                            </Text>
                          </Box>
                          <Box flexGrow={1}>
                            <Text color={isSelected ? 'black' : 'white'} wrap="truncate">
                              {pr.title}
                            </Text>
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                )}
              </Panel>
            )}

            {/* PAGE 4: Local Repositories Table */}
            {activePage === 'git' && (
              <Panel
                title={`Tracked Repositories [${allGitItems.length}${activeFilter ? `/${rawGitList.length}` : ''}]`}
                count={allGitItems.length}
                isActive={true}
              >
                {/* Column Headers */}
                <Box borderStyle="single" borderColor="gray" paddingX={1} marginBottom={0}>
                  <Box width={14}>
                    <Text bold color="green">
                      GROUP
                    </Text>
                  </Box>
                  <Box width={22}>
                    <Text bold color="green">
                      REPOSITORY
                    </Text>
                  </Box>
                  <Box width={20}>
                    <Text bold color="green">
                      BRANCH
                    </Text>
                  </Box>
                  <Box width={14}>
                    <Text bold color="green">
                      STATUS
                    </Text>
                  </Box>
                  <Box flexGrow={1}>
                    <Text bold color="green">
                      LAST COMMIT
                    </Text>
                  </Box>
                </Box>

                {gitError ? (
                  <Box paddingX={1}><Text color="red">Error: {gitError}</Text></Box>
                ) : allGitItems.length === 0 ? (
                  <Box paddingX={1}><Text color="gray">No matching git repositories found.</Text></Box>
                ) : (
                  <Box flexDirection="column" gap={0} flexGrow={1}>
                    {visibleGitItems.slice.map((repo, idx) => {
                      const actualIdx = visibleGitItems.startIndex + idx;
                      const isSelected = actualIdx === gitIndex;
                      const flags = [
                        repo.staged && '+',
                        repo.unstaged && '*',
                        repo.untracked && '?',
                        repo.stashed && '$',
                        repo.ahead > 0 && `↑${repo.ahead}`,
                        repo.behind > 0 && `↓${repo.behind}`,
                      ].filter(Boolean).join(' ') || 'clean';

                      return (
                        <Box
                          key={repo.path}
                          paddingX={1}
                          backgroundColor={isSelected ? 'cyan' : undefined}
                        >
                          <Box width={14}>
                            <Text color={isSelected ? 'black' : 'gray'}>
                              {isSelected ? '▶ ' : '  '}[{repo.group || 'default'}]
                            </Text>
                          </Box>
                          <Box width={22}>
                            <Text bold color={isSelected ? 'black' : 'white'} wrap="truncate">
                              {repo.name}
                            </Text>
                          </Box>
                          <Box width={20}>
                            <Text color={isSelected ? 'black' : 'cyan'} wrap="truncate">
                              {repo.branch}
                            </Text>
                          </Box>
                          <Box width={14}>
                            <Text bold color={isSelected ? 'black' : repo.isClean ? 'green' : 'red'}>
                              {flags}
                            </Text>
                          </Box>
                          <Box flexGrow={1}>
                            <Text color={isSelected ? 'black' : 'gray'} wrap="truncate">
                              {repo.lastCommit?.message || '—'}
                            </Text>
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                )}
              </Panel>
            )}

            {/* Bottom Split Chat Drawer */}
            {isChatSplit && (
              <Box
                flexDirection="column"
                borderStyle="double"
                borderColor="cyan"
                paddingX={1}
                marginTop={1}
                minHeight={6}
              >
                <Box justifyContent="space-between">
                  <Box gap={1}>
                    <Text bold color="cyan">
                      ◆ Gemini Assistant
                    </Text>
                    <Text color="gray">[z: fullscreen • g: close]</Text>
                  </Box>
                  {chatLoading ? (
                    <Text color="yellow">[Thinking...]</Text>
                  ) : (
                    <Text color="green">[Ready]</Text>
                  )}
                </Box>

                <Box flexDirection="column" gap={0} marginY={1}>
                  {chatMessages.slice(-2).map((msg, idx) => (
                    <Box key={idx} flexDirection="column">
                      <Box gap={1}>
                        <Text bold color={msg.role === 'user' ? 'yellow' : 'cyan'}>
                          {msg.role === 'user' ? 'You:' : 'Gemini:'}
                        </Text>
                        <Text color="white" wrap="truncate">
                          {msg.content}
                        </Text>
                      </Box>
                      {msg.stats && (
                        <Text color="yellow">
                          ⚡ [{formatTokenCount(msg.stats.thoughtTokens)} thoughts • {msg.stats.totalTools} tools • {(msg.stats.totalLatencyMs / 1000).toFixed(1)}s]
                        </Text>
                      )}
                    </Box>
                  ))}
                </Box>

                <Box
                  borderStyle="single"
                  borderColor={isChatInputActive ? 'cyan' : 'gray'}
                  paddingX={1}
                >
                  {isChatInputActive ? (
                    <Text color="white">
                      &gt; {chatInput}
                      <Text color="cyan">▋</Text>
                    </Text>
                  ) : (
                    <Text color="gray" italic>
                      Press [i] to type prompt...
                    </Text>
                  )}
                </Box>
              </Box>
            )}
          </>
        )}
      </Box>

      <Footer
        chatMode={chatMode}
        commandMode={commandMode}
        commandInput={commandInput}
        filterMode={filterMode}
        filterInput={filterInput}
        isChatInputActive={isChatInputActive}
        chatInput={chatInput}
        activeFilter={activeFilter}
        quotaInfo={
          latestStats
            ? `Quota: ${formatTokenCount(latestStats.totalTokens)} tok | ${latestStats.totalRequests} req`
            : undefined
        }
      />
    </Box>
  );
}
