# nodeporter

Terminal app for macOS to discover and manage active Node servers by port, tag, and runtime metrics.

## Features

- Real-time live dashboard for active Node servers.
- Main interactive menu (default in TTY) with quick actions.
- Arrow-key navigation in the main menu (`Up/Down + Enter`) like Mole-style TUI flows.
- List ports, uptime, CPU, RAM, start time, and command.
- Tag servers by PID or port.
- Smart kill one target (`pid|port|tag`) or kill all active servers (TERM with force fallback to KILL).
- Optional sudo-powered kill mode for protected/stubborn processes.
- Clean `npm` and `pnpm` cache/store.
- Recursively find `node_modules`, show folder size, and delete selected folders.
- Command aliases: `nodeporter`, `np`, `npt`.

## Requirements

- macOS
- Node.js 18+
- `lsof` and `ps` (usually preinstalled)

## Quick Start

Install with aliases included:

### Script installer

```bash
curl -fsSL https://raw.githubusercontent.com/abelgascia/nodeporter/main/install.sh | bash
```

Specific version:

```bash
curl -fsSL https://raw.githubusercontent.com/abelgascia/nodeporter/main/install.sh | bash -s -- -s 0.1.0
```

### npm

```bash
npm install -g nodeporter
```

### Homebrew (once tap/formula is published)

```bash
brew install abelgascia/tap/nodeporter
```

## Local Install

```bash
npm install
npm link
```

Then run:

```bash
nodeporter
np
npt
```

## Main Menu

`nodeporter` opens the interactive menu in TTY terminals:

1. List active ports (opens live dashboard)
2. Clean all active ports/servers
3. Clean npm/pnpm cache
4. Clean node_modules folders
5. Quit

Controls:

- `Up/Down`: move selection
- `Enter`: run selected option
- `1-5`: direct selection
- `q`: quit

## Commands

```bash
nodeporter --version
nodeporter -v
nodeporter menu
nodeporter live
nodeporter live --interval=2000
nodeporter list
nodeporter list 3000
nodeporter info api-dev
nodeporter tag 3000 api-dev
nodeporter untag api-dev
nodeporter tags
nodeporter tags --clean
nodeporter kill api-dev --yes
nodeporter kill api-dev --sudo --yes
nodeporter kill pid:12345 --signal=SIGTERM --force --timeout=2000 --yes
nodeporter kill-all --sudo --yes
nodeporter cache-clean --yes
nodeporter modules-clean ~/projects
nodeporter modules-clean ~/projects --path=~/projects
nodeporter modules-clean ~/projects --select=1,3-5 --yes
nodeporter modules-clean ~/projects --all --yes
```

## Live Dashboard Controls

- `Up/Down`: move selection
- `t`: add tag to selected PID
- `u`: remove tag from selected process
- `k`: kill selected process (with confirmation)
- `r`: manual refresh
- `a`: toggle auto-refresh
- `q`: quit live mode

## modules-clean Interactive Controls

- `Up/Down`: move selection cursor
- `Space`: toggle current folder
- `a`: select all / clear all
- `Enter`: confirm selected folders and continue
- `q` or `Esc`: cancel

## Notes

- Bare numeric target is interpreted as PID if active; otherwise as port.
- For explicit selection, use `pid:123` or `port:3000`.
- `kill` and `kill-all` default to smart mode (`SIGTERM` + automatic `SIGKILL` fallback if still alive).
- Add `--sudo` to run kill signals through sudo when permissions block normal kill.
- Tags are stored in `~/.nodeporter-tags.json`.
- `modules-clean` scans recursively for `node_modules` directories and lets you delete by selection (`all`, `1,3`, `2-5`) or flags (`--all`, `--select`).
- During scan and size calculation, `modules-clean` now shows inline progress indicators.
