export type TuiView = 'actionItems' | 'jira' | 'github' | 'git' | 'chat';

export type CommandResult =
  | { type: 'switch_view'; view: TuiView; fullscreen?: boolean }
  | { type: 'chat_toggle'; fullscreen?: boolean }
  | { type: 'describe' }
  | { type: 'refresh' }
  | { type: 'quit' }
  | { type: 'help' }
  | { type: 'unknown'; command: string };

/**
 * Parses k9s / vim-style ':' commands for navigation and actions.
 * Examples:
 *   :action, :actions, :focus, :1
 *   :jira, :tasks, :issues, :2
 *   :pr, :prs, :github, :reviews, :3
 *   :git, :repos, :4
 *   :chat, :gemini, :chat -f, :chat full, :5
 *   :full, :zoom, :z
 *   :q, :quit, :exit
 *   :r, :refresh
 *   :help
 */
export function parseK9sCommand(raw: string): CommandResult {
  const cmd = raw.trim().replace(/^:/, '').toLowerCase();
  if (!cmd) return { type: 'unknown', command: raw };

  const parts = cmd.split(/\s+/);
  const name = parts[0];
  const arg = parts[1];

  if (['action', 'actions', 'focus', '1'].includes(name)) {
    return { type: 'switch_view', view: 'actionItems' };
  }

  if (['jira', 'tasks', 'issues', '2'].includes(name)) {
    return { type: 'switch_view', view: 'jira' };
  }

  if (['pr', 'prs', 'github', 'reviews', 'pulls', '3'].includes(name)) {
    return { type: 'switch_view', view: 'github' };
  }

  if (['git', 'repos', 'repositories', 'worktrees', '4'].includes(name)) {
    return { type: 'switch_view', view: 'git' };
  }

  if (['chat', 'gemini', 'ai', '5'].includes(name)) {
    const fullscreen = arg === '-f' || arg === 'full' || arg === 'fullscreen';
    return { type: 'switch_view', view: 'chat', fullscreen };
  }

  if (['full', 'fullscreen', 'zoom', 'z'].includes(name)) {
    return { type: 'chat_toggle', fullscreen: true };
  }

  if (['d', 'describe', 'view', 'v'].includes(name)) {
    return { type: 'describe' };
  }

  if (['q', 'quit', 'exit'].includes(name)) {
    return { type: 'quit' };
  }

  if (['r', 'refresh', 'reload'].includes(name)) {
    return { type: 'refresh' };
  }

  if (['help', '?'].includes(name)) {
    return { type: 'help' };
  }

  return { type: 'unknown', command: raw };
}
