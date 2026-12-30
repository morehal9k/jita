#!/usr/bin/env node
import React from 'react';
import { render } from 'ink';
import { App } from './App';

// Enter alternate screen buffer and clear screen (k9s / ncurses style fullscreen)
if (process.stdout.isTTY) {
  process.stdout.write('\x1b[?1049h\x1b[H\x1b[2J');
}

let cleanedUp = false;
const cleanup = () => {
  if (cleanedUp) return;
  cleanedUp = true;
  if (process.stdout.isTTY) {
    // Restore normal screen buffer and show cursor
    process.stdout.write('\x1b[?1049l\x1b[?25h');
  }
};

process.on('exit', cleanup);
process.on('SIGINT', () => {
  cleanup();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(0);
});

const instance = render(React.createElement(App), {
  exitOnCtrlC: true,
});

instance.waitUntilExit().then(() => {
  cleanup();
});
