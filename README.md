# jita

**jita** is a zero-config developer dashboard and TUI consolidating **Atlassian Jira** sprint issues, **GitHub** pull requests & reviews, local **git worktrees** (via `gita` or `$REPO_DIR`), and embedded **Local Gemini AI Chat** into a unified, high-performance terminal interface.

Written in **Go** and powered by [`rivo/tview`](https://github.com/rivo/tview) and [`tcell`](https://github.com/gdamore/tcell) (the architecture behind `k9s`), Jita compiles to a single, standalone binary with zero Node runtime dependencies.

```text
┌─ Context ────────────────────┐┌─ Menu ─────────────────────────────────────────┐┌─ Jita ──────────────────┐
│ Context:  jita/local         ││ <Enter> Inspect Ticket Details <o> Open in Jira││   _  ___  _____   _    │
│ Jira:     ● Connected (user) ││ <c>     Copy Ticket Key        <Tab> Mark Item ││  | ||_ _||_   _| /_\   │
│ GitHub:   ● Connected (user) ││ </>     Filter Tasks           <j/k> Select    ││ _| | | |   | |  / _ \  │
│ Git:      92 Repos           ││ <?>     Help / Themes                          ││|___/|___|  |_| /_/ \_\ │
│ View:     Jira Tasks • Ready ││                                                ││                        │
└──────────────────────────────┘└────────────────────────────────────────────────┘└─────────────────────────┘
┌──────────────────────────────────────── jira(assigned)[11] ──────────────────────────────────────────────┐
│ M KEY        STATUS      TYPE      PRIORITY  SUMMARY                                                     │
│   ATBVE-1457 In Progress Story     High      [CI/CD Security] Implement live TruffleHog scanning...      │
│   ATBVE-1355 In Review   Task      Medium    [atbv-airflow] Migrate to Platform 2.0 GitOps Pipeline      │
│   ATBVE-1353 In Review   Task      Medium    [atbv-hub] Migrate to Platform 2.0 GitOps Pipeline          │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## Features & Highlights

- **k9s Architecture & Header Layout**:
  - **Balanced 3-Box Header**: Top-Left `Context` status, Top-Middle `Menu` with column-aligned shortcuts, Top-Right ASCII `Jita` logo.
  - **Centered Body Pane Titles**: Displays `<resource>(<scope>)[<count>]` (e.g. `actions(focus)[5]`, `jira(assigned)[11]`, `repos(worktrees)[18]`), with live filter and selection counters.
  - **Resource Hierarchy Drill-Down**: Press `Enter` on any row to drill down into a full-screen **Resource Detail View**; press `Esc` to return to your exact position in the list.
  - **Multi-Item Selection & Bulk Actions**: Press `Tab` on any row to toggle selection (`*`). Marking 2+ items switches the menu to bulk actions (`<Enter> Open All (N)`, `<c> Copy All (N)`).
  - **Real-Time Live Filtering**: Typing `/` opens the filter prompt, filtering table rows live as you type.
  - **Native Mouse Selection**: Terminal mouse capture is disabled so you can click and drag to highlight and copy text directly in your terminal emulator (iTerm2, Alacritty, Kitty, Ghostty), identical to `k9s`.
  - **Path Shortening**: Automatically collapses `$HOME` directory paths to `~/...` across tables, detail views, and clipboard copies.

- **Drop-In k9s Theming Engine & Live Switcher (`?` or `h`)**:
  - **k9s YAML Compatible**: Directly reads skin files from `~/.config/k9s/skins/*.yml` (e.g. `monokai`, `dracula`, `nord`, `gruvbox-light`, `solarized_light`, `transparent`).
  - **4 Background Modes**:
    - `transparent` (Default): Uses terminal background—no opaque black or grey boxes.
    - `native`: Uses the skin's exact `bgColor` (e.g. Dracula's `#282a36`, Gruvbox Light's `#fbf1c7`).
    - `black`: Pure `#000000` pitch-black OLED background.
    - `light`: Warm paper `#fbf1c7` background for light terminal emulators.
  - **In-App Switcher**: Press `?` or `h` anywhere to browse themes with live real-time preview, press `b` to cycle background mode, and press `Enter` to save. Preferences persist in `~/.config/jita/config.json`.
  - **Command Bar**: Quick-switch anytime with `:skin <name>` or `:bg <mode>`.

- **Embedded Local Gemini Chat (`:chat` / `<5>`)**:
  - **Permanent Bottom Input Fixture**: Always open and focused when switching to `:chat`. No need to press `i` to unhide.
  - **Persistent Agent Client Protocol (ACP) Daemon**: Holds an open JSON-RPC channel with `gemini --acp`. Turn 1 bootstraps once; follow-up turns stream back in **~2.4 seconds**.
  - **Real-Time Token Streaming**: Streams token deltas live into the conversation view.
  - **Pi Harness Look & Feel**: Signature `❯ prompt` styling, `⚡ Gemini` assistant headers with model latency metrics, and bottom-anchored upward scrolling.
  - **Code Assist Licensing**: Operates natively against your authentic `~/.gemini/` environment, preserving your assigned Code Assist license.

- **Zero-Config Credential Auto-Discovery**:
  - **Jira**: Resolves host, username, and token across `JIRA_URL` / `JIRA_USERNAME` / `JIRA_API_TOKEN` environment variables, `~/.gemini/secrets.env`, and `~/.gemini/config/mcp_config.json`. Queries Atlassian's current `POST /rest/api/3/search/jql` endpoint.
  - **GitHub**: Auto-detects credentials from `gh auth token` (macOS Keychain) or `GITHUB_TOKEN` / `GITHUB_PERSONAL_ACCESS_TOKEN`.
  - **Local Git**: Reads repository paths and colon-separated groups from `~/.config/gita/repos.csv` and `~/.config/gita/groups.csv`, or scans directories in `$REPO_DIR`.

---

## Prerequisites & Dependencies

### Build Dependencies
- **Go**: `v1.22+` (tested on Go `1.27+ darwin/arm64`)
- **Make**: Standard build tool

### Runtime Dependencies
- **Git**: Installed and available on `$PATH`.
- **System Clipboard**:
  - **macOS**: `pbcopy` (built-in)
  - **Linux**: `xclip` or `wl-copy`
  - **Windows**: `clip`

### Optional Integrations
- **GitHub CLI** (`gh`): Run `gh auth login` for zero-config GitHub token discovery.
- **Gita** (`gita`): Configured via `~/.config/gita/repos.csv` and `groups.csv`. Alternatively, set `REPO_DIR=~/projects:~/work`.
- **Gemini CLI** (`gemini`): Installed via npm/nvm (`@google/gemini-cli`) and authenticated with your Code Assist or Google account.

---

## Installation & Setup

### 1. Build from Source

```bash
git clone https://github.com/morehal9k/jita.git
cd jita
make build
```

This compiles a standalone `bin/jita` binary (~11 MB).

### 2. Run

```bash
./bin/jita

# Or launch via helper script:
./scripts/tui.sh
```

### 3. Global Installation (Optional)

```bash
go install ./cmd/jita
```

---

## Configuration & Credentials

Jita discovers credentials automatically without requiring manual configuration files.

### Jira Setup
Jita automatically searches the following locations (in priority order):
1. **Environment Variables**:
   - `JIRA_HOST` or `JIRA_URL` (e.g. `https://yourcompany.atlassian.net`)
   - `JIRA_EMAIL` or `JIRA_USERNAME`
   - `JIRA_API_TOKEN` (Atlassian API token from [id.atlassian.com](https://id.atlassian.com/manage-profile/security/api-tokens))
2. **Secrets File**: `~/.gemini/secrets.env` (e.g. `export JIRA_API_TOKEN=...`)
3. **Atlassian MCP Server Config**: `~/.gemini/config/mcp_config.json` under `.mcpServers["mcp-atlassian"].env`

### GitHub Setup
1. **GitHub CLI (Recommended)**: Run `gh auth login`. Jita reads the token directly from `gh auth token`.
2. **Environment Variables**: Set `GITHUB_TOKEN` or `GITHUB_PERSONAL_ACCESS_TOKEN`.

### Git Repositories Setup
1. **Gita**: If `~/.config/gita/repos.csv` exists, Jita reads all registered repositories and groups (`~/.config/gita/groups.csv`).
2. **`REPO_DIR`**: If Gita is not installed, set:
   ```bash
   export REPO_DIR="~/REPOS/github.com:~/REPOS/gitlab.com"
   ```

### User Theme Preferences
Your theme and background mode preferences are saved in:
```text
~/.config/jita/config.json
```
```json
{
  "skinName": "monokai",
  "bgMode": "transparent"
}
```

---

## Keyboard Shortcuts & Commands

### Global Commands (`:`)
Type `:` anywhere to open the collapsible command bar:

| Command | Action |
|---|---|
| `:action`, `:focus`, `:1` | Switch to Action Items & Focus view |
| `:jira`, `:tasks`, `:2` | Switch to Jira Sprint Issues view |
| `:pr`, `:prs`, `:3` | Switch to GitHub PRs & Reviews view |
| `:git`, `:repos`, `:4` | Switch to Tracked Repositories view |
| `:chat`, `:gemini`, `:5` | Switch to Gemini AI Chat view |
| `:skin <name>` | Switch k9s theme live (e.g. `:skin dracula`, `:skin nord`) |
| `:bg <mode>` | Switch background mode (`transparent`, `native`, `black`, `light`) |
| `:r`, `:refresh` | Refresh all background data immediately |
| `:help`, `:?` | Open Help & Live Theme Switcher modal |
| `:q`, `:quit` | Exit Jita |

### Global Hotkeys
| Key | Action |
|---|---|
| `<1>` – `<5>` | Switch views (`<1>` Actions, `<2>` Jira, `<3>` PRs, `<4>` Repos, `<5>` Chat) |
| `h` / `l` or `Tab` | Cycle through view tabs |
| `j` / `k` or `↓` / `↑` | Move row cursor |
| `g` / `G` | Jump to top / bottom of table |
| `/` | Open live filter bar (filters in real-time as you type; `Esc` clears) |
| `:` | Open command prompt bar |
| `?` or `h` | Open In-App Help & Live Theme Switcher |
| `r` | Refresh all data immediately |
| `q` | Quit Jita |

### View-Specific Actions
- **In Action Items / Jira / GitHub / Repos**:
  - `Enter`: Drill down into full-screen **Resource Detail View**.
  - `o`: Open target directly in default browser or `$EDITOR`.
  - `c`: Copy item key, URL, or shortened repo path to clipboard.
  - `Tab`: Mark item for multi-selection (`*`).
- **In Resource Detail View**:
  - `Esc` or `q`: Return up the hierarchy to list view.
  - `o`: Open target externally.
  - `c`: Copy identifier, browse URL, or path.
  - `j` / `k`: Scroll detail text.
- **In Bulk Selection Mode (2+ items marked)**:
  - `Enter`: Open all marked items simultaneously.
  - `c`: Copy all marked items to clipboard (one per line).
  - `Esc`: Deselect all items.
- **In Gemini Chat (`:chat`)**:
  - `Enter`: Send question from bottom input box.
  - `Esc` (while typing): Defocus input box and focus conversation text.
  - `i` or `Enter` (while focused on chat text): Focus bottom input box.
  - `c`: Copy latest assistant response to clipboard.
  - `a`: Toggle Pi harness agent activity details (token breakdown).
  - `j` / `k`: Scroll chat conversation history.

---

## Project Structure

```text
jita/
├── bin/jita                # Compiled standalone Go binary
├── cmd/jita/main.go        # Main entrypoint with version flag and lifecycle defer
├── internal/
│   ├── auth/               # Jira, GitHub, and Git author auto-discovery
│   ├── gemini/             # ACP persistent daemon client, streaming parser, stats
│   ├── git/                # Gita CSV parser, porcelain v2 parser, left-off ranking
│   ├── github/             # GitHub Search API client (reviews, authored PRs)
│   ├── jira/               # Jira REST API client (POST /rest/api/3/search/jql)
│   ├── theme/              # k9s YAML skin parser, user preferences, color engine
│   ├── tui/                # tview application, Monokai layout, shortcuts, pages
│   └── types/              # Domain models and data structures
├── scripts/
│   └── tui.sh              # Build & launch script
└── Makefile                # Targets: build, test, run, clean
```

---

## Testing

Run the full Go test suite:

```bash
make test
```

Unit tests verify:
- Atlassian Jira `POST /rest/api/3/search/jql` resolution and credential parsing.
- Gita colon-separated groups and comma-separated repository paths.
- `git status --porcelain=v2` and `git log -1` commit inspection.
- Persistent Gemini ACP daemon communication and streaming token deltas.
- System clipboard execution via `pbcopy`.
- `k9s` body pane header titles and column-aligned contextual shortcuts.
