import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IssueCard } from '@/components/IssueCard';
import { NeedsAttention } from '@/components/NeedsAttention';
import { WhereYouLeftOff } from '@/components/WhereYouLeftOff';
import { LeftNav } from '@/components/LeftNav';
import { Header } from '@/components/Header';
import { JiraIssue } from '@/types/jira';
import { LocalRepoStatus } from '@/types/git';

const mockIssue: JiraIssue = {
  id: '101',
  key: 'JITA-101',
  summary: 'Implement collapsible panels on developer dashboard',
  issueType: 'Story',
  priority: 'High',
  status: {
    name: 'In Progress',
    category: 'In Progress',
    color: 'yellow',
  },
  browseUrl: 'https://jira.example.com/browse/JITA-101',
  updated: '2026-12-22T12:00:00.000Z',
  created: '2026-12-20T10:00:00.000Z',
};

const mockRepo: LocalRepoStatus = {
  name: 'jita',
  path: '/repos/jita',
  branch: 'feature/collapsible-panels',
  isClean: false,
  staged: true,
  unstaged: false,
  untracked: false,
  stashed: false,
  stashCount: 0,
  ahead: 1,
  behind: 0,
  lastCommit: {
    hash: 'a1b2c3d4e5f6',
    shortHash: 'a1b2c3d',
    message: 'Add status chips to Jira cards',
    author: 'Steve Melo',
    email: 'momelod@gmail.com',
    relativeTime: '10m ago',
    timestamp: 1700000000,
  },
  isMyLastCommit: true,
};

describe('IssueCard', () => {
  it('renders Jira ticket key and task status chip', () => {
    const html = renderToStaticMarkup(<IssueCard issue={mockIssue} />);
    expect(html).toContain('JITA-101');
    expect(html).toContain('In Progress');
    expect(html).toContain('Story');
    expect(html).toContain('Implement collapsible panels on developer dashboard');
  });

  it('handles Done status category with emerald styling', () => {
    const doneIssue: JiraIssue = {
      ...mockIssue,
      status: {
        name: 'Done',
        category: 'Done',
        color: 'green',
      },
    };
    const html = renderToStaticMarkup(<IssueCard issue={doneIssue} />);
    expect(html).toContain('Done');
    expect(html).toContain('bg-emerald-100');
  });

  it('handles To Do status category with blue styling', () => {
    const todoIssue: JiraIssue = {
      ...mockIssue,
      status: {
        name: 'To Do',
        category: 'To Do',
        color: 'blue-gray',
      },
    };
    const html = renderToStaticMarkup(<IssueCard issue={todoIssue} />);
    expect(html).toContain('To Do');
    expect(html).toContain('bg-blue-100');
  });
});

describe('NeedsAttention', () => {
  it('renders expanded by default or when isCollapsed=false', () => {
    const html = renderToStaticMarkup(
      <NeedsAttention
        reviewRequests={[]}
        inProgressJira={[mockIssue]}
        dirtyRepos={[]}
        isCollapsed={false}
      />
    );
    expect(html).toContain('Action Items &amp; Focus');
    expect(html).toContain('JITA-101');
    expect(html).toContain('In Progress');
    expect(html).toContain('Collapse');
  });

  it('hides item grid when isCollapsed=true', () => {
    const html = renderToStaticMarkup(
      <NeedsAttention
        reviewRequests={[]}
        inProgressJira={[mockIssue]}
        dirtyRepos={[]}
        isCollapsed={true}
      />
    );
    expect(html).toContain('Action Items &amp; Focus');
    expect(html).toContain('Expand');
    expect(html).not.toContain('Implement collapsible panels on developer dashboard');
  });

  it('returns null when totalCount is 0', () => {
    const html = renderToStaticMarkup(
      <NeedsAttention reviewRequests={[]} inProgressJira={[]} dirtyRepos={[]} />
    );
    expect(html).toBe('');
  });
});

describe('WhereYouLeftOff', () => {
  it('renders expanded with repo details when isCollapsed=false', () => {
    const html = renderToStaticMarkup(
      <WhereYouLeftOff repos={[mockRepo]} isCollapsed={false} />
    );
    expect(html).toContain('Where You Left Off');
    expect(html).toContain('feature/collapsible-panels');
    expect(html).toContain('Collapse');
  });

  it('hides repo details when isCollapsed=true', () => {
    const html = renderToStaticMarkup(
      <WhereYouLeftOff repos={[mockRepo]} isCollapsed={true} />
    );
    expect(html).toContain('Where You Left Off');
    expect(html).toContain('Expand');
    expect(html).not.toContain('feature/collapsible-panels');
  });

  it('returns null when repos list is empty', () => {
    const html = renderToStaticMarkup(<WhereYouLeftOff repos={[]} />);
    expect(html).toBe('');
  });
});

describe('LeftNav', () => {
  it('renders all primary navigation sections and badge counts', () => {
    const html = renderToStaticMarkup(
      <LeftNav
        activeSection="actionItems"
        onSelectSection={() => {}}
        isCollapsed={false}
        onToggleCollapse={() => {}}
        actionItemsCount={5}
        leftOffCount={2}
        jiraCount={8}
        githubCount={4}
        gitCount={12}
        gitDirtyCount={3}
      />
    );

    expect(html).toContain('Action Items &amp; Focus');
    expect(html).toContain('Where You Left Off');
    expect(html).toContain('Jira Tasks');
    expect(html).toContain('GitHub Activity');
    expect(html).toContain('Repositories');
    expect(html).toContain('5');
    expect(html).toContain('8');
    expect(html).toContain('12');
  });

  it('renders in collapsed mode without text labels', () => {
    const html = renderToStaticMarkup(
      <LeftNav
        activeSection="jira"
        onSelectSection={() => {}}
        isCollapsed={true}
        onToggleCollapse={() => {}}
        actionItemsCount={0}
        leftOffCount={0}
        jiraCount={3}
        githubCount={0}
        gitCount={5}
        gitDirtyCount={0}
      />
    );

    expect(html).toContain('w-16');
    expect(html).not.toContain('Action Items &amp; Focus</span>');
  });
});

describe('Header', () => {
  it('renders active section breadcrumb and toggles', () => {
    const html = renderToStaticMarkup(
      <Header
        lastRefreshedAt="2026-12-23T12:00:00.000Z"
        isRefreshing={false}
        onRefresh={() => {}}
        searchQuery=""
        onSearchChange={() => {}}
        jiraConnected={true}
        githubConnected={true}
        gitConnected={true}
        isLeftNavCollapsed={false}
        onToggleLeftNav={() => {}}
        isChatOpen={false}
        onToggleChat={() => {}}
        activeSectionTitle="Action Items & Focus"
      />
    );

    expect(html).toContain('jita');
    expect(html).toContain('Action Items &amp; Focus');
    expect(html).toContain('Gemini');
  });
});

