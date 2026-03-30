# NodePorter — Modular Refactor & Publication-Ready Design

**Date:** 2026-03-30
**Scope:** Full modular refactor, test suite, and feature gap fixes to prepare nodeporter for public npm/Homebrew release.

---

## 1. Context

nodeporter is a macOS CLI for discovering and managing active Node.js processes by port, tag, and runtime metrics. The current codebase is a single file (`bin/nodeporter.js`, ~2330 lines) with no tests and no external dependencies. The goal is to make it publication-ready: maintainable, testable, and complete for external users.

---

## 2. Module Structure

The single file is split into focused modules under `lib/`. Each module has one clear purpose and communicates through well-defined exports. No circular dependencies.

```
bin/
  nodeporter.js          ← 3-line entry point
lib/
  constants.js           ← ANSI codes, TAG_FILE path, LOGO, PROJECT_NAME, VERSION
  shell.js               ← resolveCommand, run, runInherit, canExecute
  processes.js           ← getNodeListeners, getPsInfo, collectProcesses,
                            isProcessAlive, waitForProcessExit,
                            sendSignalToPid, stopProcess,
                            signalToToken, formatKillMode
  tags.js                ← loadTags, saveTags, isValidTag, tagsForProcess,
                            resolveTargetOrTag, resolveNumericTarget, filterByTarget
  format.js              ← style, clearScreen, table, truncate, padLeft, padRight,
                            formatMb, formatSizeFromKb, buildLiveTableLines,
                            printList, printInfo, printHelp, printBrandHeader
  modules.js             ← scanNodeModulesDirectories, getDirectorySizeKb,
                            calculateDirectorySizeFallbackKb,
                            buildNodeModulesEntries, removeNodeModulesDirectories,
                            cleanNodeModulesDirectories, printNodeModulesEntries
  args.js                ← parseKillOptions (unified), parseYesOnly,
                            parseNodeModulesCleanOptions
  tui.js                 ← askLine, askConfirmation, createInlineProgressRenderer,
                            runMainMenu, runLiveDashboard, resolveNodeModulesSelection
  commands.js            ← killAllServers, cleanPackageCaches, getOverview
  cli.js                 ← main() — command router
test/
  args.test.js
  format.test.js
  modules.test.js
  processes.test.js
  tags.test.js
```

**Dependency graph (no cycles):**
```
constants ← shell ← processes ← commands ← cli
                  ← tags      ←
format    ←────────────────────←
args      ←────────────────────←
tui       ← processes, tags, commands, format
```

`bin/nodeporter.js` becomes:
```js
#!/usr/bin/env node
'use strict';
require('../lib/cli').main().catch((err) => { console.error(`Error: ${err.message}`); process.exit(1); });
```

---

## 3. Test Suite

**Framework:** `node:test` + `node:assert` — zero new dependencies, Node 18+ built-in.

**Scripts added to package.json:**
```json
"test": "node --test test/**/*.test.js",
"test:watch": "node --test --watch test/**/*.test.js"
```

### 3.1 `args.test.js` — pure functions, full coverage
- `parseKillOptions`: valid flags, unknown flag throws, invalid timeout throws, positional target
- `parseKillAllOptions` (now unified into `parseKillOptions` with `{ allowTarget }`): same coverage
- `parseNodeModulesCleanOptions`: `--all` + `--select` together throws, positional path, `--path=`

### 3.2 `format.test.js` — pure functions
- `formatMb`, `formatSizeFromKb`: normal values, zero, Infinity, negative
- `truncate`: short string unchanged, long string ends with `...`
- `table`: left/right alignment, column widths auto-sized to content
- `padLeft`, `padRight`: padding applied, no padding when value fills width

### 3.3 `tags.test.js` — filesystem via `fs.mkdtempSync`
- `loadTags`: missing file returns empty, invalid JSON returns empty, valid round-trip
- `saveTags` + `loadTags`: write then read produces same data
- `isValidTag`: valid chars (letters, numbers, `.`, `-`, `_`), invalid chars rejected
- `tagsForProcess`: match by PID, match by port, no match

### 3.4 `processes.test.js` — pure functions only
- `signalToToken`: `SIGTERM` → `TERM`, `TERM` → `TERM`, undefined → `TERM`
- `formatKillMode`: all combinations of signal/force/sudo
- `resolveNumericTarget`: `pid:123`, `port:3000`, bare number resolves to pid then port
- `filterByTarget`: filter by PID, filter by port

### 3.5 `modules.test.js` — filesystem via `fs.mkdtempSync`
- `parseNodeModulesSelection`: ranges, single indices, `all`, `*`, invalid throws
- `scanNodeModulesDirectories`: simple tree, inaccessible dirs skipped without throwing
- `removeNodeModulesDirectories`: deletes and reports result correctly

**Not tested:** TUI code (requires TTY), `run`/`runInherit` (thin wrappers over `spawnSync`), `main()`.

---

## 4. Feature Gaps

### 4.1 `--version` / `-v` flag
```bash
nodeporter --version   # NodePorter 0.1.0
nodeporter -v
```
Added to `cli.js` before command routing and to `printHelp`.

### 4.2 yarn and bun support in `cache-clean`
`cleanPackageCaches` in `commands.js` gains two new entries following the existing npm/pnpm pattern:
- `yarn cache clean`
- `bun pm cache rm`

Both are skipped gracefully if not installed.

### 4.3 `nodeporter tags --clean`
New sub-option for the `tags` command. Removes all tag entries whose target (PID or port) no longer has an active process. Prints how many were removed.

### 4.4 Document `--path=` in `modules-clean`
The flag exists in code but is absent from `printHelp` and README. Both are updated.

### 4.5 Unify `parseKillOptions` / `parseKillAllOptions`
Merged into a single `parseKillOptions(args, { allowTarget = true } = {})`. Removes ~50 lines of duplication.

### 4.6 Configurable auto-refresh interval in `live`
```bash
nodeporter live --interval=2000   # default: 1200ms
```
`parseKillOptions` and live command both updated. Validated: must be a positive integer.

---

## 5. Files Not Changed

- `install.sh` — no changes needed
- `README.md` — updated only to document `--path=` and `--version`
- `package.json` — only `scripts` updated (add `test`, `test:watch`)

---

## 6. Distribution Strategy

nodeporter será open source. Se distribuye por dos canales complementarios:

- **npm registry** — `npm install -g nodeporter` / `npx nodeporter`. Requiere publicar con `npm publish`. El `package.json` ya está configurado con `bin`.
- **Shell script installer** — `curl -fsSL .../install.sh | bash`. Ya existe en el repo. Útil para instalar directamente desde GitHub sin depender del registry.

Ambos canales coexisten. El README documenta los dos métodos.

---

## 7. Out of Scope

- Linux support (lsof/ps behavior differs; separate effort)
- Detecting bun/deno processes (would change the meaning of the tool)
- Config file / persistent defaults
- Any new commands beyond the gaps listed above
