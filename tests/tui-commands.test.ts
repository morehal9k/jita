import { describe, it, expect } from 'vitest';
import { parseK9sCommand } from '../src/tui/utils/commands';

describe('k9s Command Parser', () => {
  it('parses view switching commands', () => {
    expect(parseK9sCommand(':action')).toEqual({ type: 'switch_view', view: 'actionItems' });
    expect(parseK9sCommand(':actions')).toEqual({ type: 'switch_view', view: 'actionItems' });
    expect(parseK9sCommand(':focus')).toEqual({ type: 'switch_view', view: 'actionItems' });
    expect(parseK9sCommand(':1')).toEqual({ type: 'switch_view', view: 'actionItems' });

    expect(parseK9sCommand(':jira')).toEqual({ type: 'switch_view', view: 'jira' });
    expect(parseK9sCommand(':tasks')).toEqual({ type: 'switch_view', view: 'jira' });
    expect(parseK9sCommand(':2')).toEqual({ type: 'switch_view', view: 'jira' });

    expect(parseK9sCommand(':pr')).toEqual({ type: 'switch_view', view: 'github' });
    expect(parseK9sCommand(':prs')).toEqual({ type: 'switch_view', view: 'github' });
    expect(parseK9sCommand(':3')).toEqual({ type: 'switch_view', view: 'github' });

    expect(parseK9sCommand(':git')).toEqual({ type: 'switch_view', view: 'git' });
    expect(parseK9sCommand(':repos')).toEqual({ type: 'switch_view', view: 'git' });
    expect(parseK9sCommand(':4')).toEqual({ type: 'switch_view', view: 'git' });
  });

  it('parses chat commands with fullscreen flag', () => {
    expect(parseK9sCommand(':chat')).toEqual({ type: 'switch_view', view: 'chat', fullscreen: false });
    expect(parseK9sCommand(':gemini')).toEqual({ type: 'switch_view', view: 'chat', fullscreen: false });
    expect(parseK9sCommand(':chat -f')).toEqual({ type: 'switch_view', view: 'chat', fullscreen: true });
    expect(parseK9sCommand(':chat full')).toEqual({ type: 'switch_view', view: 'chat', fullscreen: true });
    expect(parseK9sCommand(':full')).toEqual({ type: 'chat_toggle', fullscreen: true });
    expect(parseK9sCommand(':zoom')).toEqual({ type: 'chat_toggle', fullscreen: true });
  });

  it('parses quit, refresh and help commands', () => {
    expect(parseK9sCommand(':q')).toEqual({ type: 'quit' });
    expect(parseK9sCommand(':quit')).toEqual({ type: 'quit' });
    expect(parseK9sCommand(':r')).toEqual({ type: 'refresh' });
    expect(parseK9sCommand(':help')).toEqual({ type: 'help' });
    expect(parseK9sCommand(':d')).toEqual({ type: 'describe' });
    expect(parseK9sCommand(':describe')).toEqual({ type: 'describe' });
  });

  it('handles unknown commands gracefully', () => {
    expect(parseK9sCommand(':unknowncmd')).toEqual({ type: 'unknown', command: ':unknowncmd' });
  });
});
