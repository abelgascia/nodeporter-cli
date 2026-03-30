# NodePorter — Modular Refactor & Publication-Ready Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split the 2330-line monolithic `bin/nodeporter.js` into focused modules under `lib/`, add a `node:test` suite, and fix six feature gaps to make nodeporter publication-ready.

**Architecture:** Extract code leaf-first (constants → shell → prompt → args → tags → format → processes → modules → commands → tui → cli). Tests are written for each pure/filesystem module immediately after extraction. The monolithic `bin/nodeporter.js` is replaced last, once all `lib/` modules are wired and verified.

**Tech Stack:** Node.js 18+ stdlib only — `node:test`, `node:assert`, `node:fs`, `node:path`, `node:readline`, `node:child_process`, `node:os`

---

## File Map

| File | Status | Responsibility |
|------|--------|----------------|
| `bin/nodeporter.js` | Replace | 3-line entry point |
| `lib/constants.js` | Create | ANSI, TAG_FILE, LOGO, PROJECT_NAME, VERSION, COMMAND_FALLBACKS |
| `lib/shell.js` | Create | canExecute, resolveCommand, run, runInherit |
| `lib/prompt.js` | Create | askLine, askConfirmation |
| `lib/args.js` | Create | parseKillOptions (unified), parseYesOnly, parseNodeModulesCleanOptions, parseLiveOptions |
| `lib/tags.js` | Create | loadTags, saveTags, isValidTag, tagsForProcess |
| `lib/format.js` | Create | style, clearScreen, pad*, truncate, format*, table, print* functions |
| `lib/processes.js` | Create | Process discovery, signal utilities, kill logic, target resolution |
| `lib/modules.js` | Create | node_modules scan, size, delete, interactive selector |
| `lib/commands.js` | Create | killAllServers, cleanPackageCaches, getOverview |
| `lib/tui.js` | Create | buildLiveTableLines, runLiveDashboard, runMainMenu |
| `lib/cli.js` | Create | main() — command router |
| `test/args.test.js` | Create | Tests for lib/args.js |
| `test/format.test.js` | Create | Tests for lib/format.js |
| `test/processes.test.js` | Create | Tests for pure functions in lib/processes.js |
| `test/tags.test.js` | Create | Tests for lib/tags.js |
| `test/modules.test.js` | Create | Tests for lib/modules.js |
| `package.json` | Modify | Add test/test:watch scripts |

**Dependency order (no cycles):**
```
constants ← shell ← processes ← commands ← tui ← cli
         ← prompt ←────────────←
         ← args   ←─────────────────────────←
         ← tags   ← format ←────←────────────←
         ← modules ←────────────←
```

---

### Task 1: Test infrastructure

**Files:**
- Modify: `package.json`
- Create: `test/` (empty dir placeholder)

- [ ] **Step 1: Add test scripts to package.json**

```json
{
  "name": "nodeporter",
  "version": "0.1.0",
  "description": "CLI to list and manage Node processes listening on ports on macOS",
  "bin": {
    "nodeporter": "./bin/nodeporter.js",
    "np": "./bin/nodeporter.js",
    "npt": "./bin/nodeporter.js"
  },
  "scripts": {
    "start": "node ./bin/nodeporter.js",
    "lint": "node --check ./bin/nodeporter.js",
    "test": "node --test 'test/**/*.test.js'",
    "test:watch": "node --test --watch 'test/**/*.test.js'"
  },
  "engines": {
    "node": ">=18"
  },
  "license": "MIT"
}
```

- [ ] **Step 2: Create test directory**

```bash
mkdir -p test
```

- [ ] **Step 3: Verify Node version supports node:test**

```bash
node --version
```
Expected: `v18.x.x` or higher.

- [ ] **Step 4: Commit**

```bash
git add package.json test/
git commit -m "chore: add test scripts and test directory"
```

---

### Task 2: Create lib/constants.js

**Files:**
- Create: `lib/constants.js`

- [ ] **Step 1: Create lib directory and constants module**

```bash
mkdir -p lib
```

Create `lib/constants.js`:

```js
'use strict';

const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const TAG_FILE = path.join(os.homedir(), '.nodeporter-tags.json');
const COMMAND_FALLBACKS = {
  lsof: ['/usr/sbin/lsof', '/usr/bin/lsof'],
  ps: ['/bin/ps', '/usr/bin/ps'],
  npm: ['/opt/homebrew/bin/npm', '/usr/local/bin/npm'],
  pnpm: ['/opt/homebrew/bin/pnpm', '/usr/local/bin/pnpm'],
  du: ['/usr/bin/du', '/bin/du'],
  sudo: ['/usr/bin/sudo', '/opt/homebrew/bin/sudo'],
  kill: ['/bin/kill', '/usr/bin/kill']
};
const PROJECT_NAME = 'NodePorter';
const PROJECT_TAGLINE = 'Manage Node servers, ports, and package caches on macOS.';
const PROJECT_VERSION = (() => {
  try {
    const packagePath = path.join(__dirname, '..', 'package.json');
    const packageData = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
    return packageData.version || 'dev';
  } catch (_error) {
    return 'dev';
  }
})();
const LOGO = [
  ' ██████   █████ ███████████ ',
  '░░██████ ░░███ ░░███░░░░░███',
  ' ░███░███ ░███  ░███    ░███',
  ' ░███░░███░███  ░██████████ ',
  ' ░███ ░░██████  ░███░░░░░░  ',
  ' ░███  ░░█████  ░███        ',
  ' █████  ░░█████ █████       ',
  '░░░░░    ░░░░░ ░░░░░        '
].join('\n');
const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  blue: '\x1b[34m'
};

module.exports = {
  TAG_FILE,
  COMMAND_FALLBACKS,
  PROJECT_NAME,
  PROJECT_TAGLINE,
  PROJECT_VERSION,
  LOGO,
  ANSI
};
```

- [ ] **Step 2: Verify it loads**

```bash
node -e "const c = require('./lib/constants'); console.log(c.PROJECT_NAME, c.PROJECT_VERSION);"
```
Expected: `NodePorter 0.1.0`

- [ ] **Step 3: Commit**

```bash
git add lib/constants.js
git commit -m "refactor: extract lib/constants.js"
```

---

### Task 3: Create lib/shell.js

**Files:**
- Create: `lib/shell.js`

- [ ] **Step 1: Create lib/shell.js**

```js
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { COMMAND_FALLBACKS } = require('./constants');

function canExecute(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch (_error) {
    return false;
  }
}

function resolveCommand(cmd) {
  if (cmd.includes('/')) {
    return cmd;
  }

  const candidates = [];
  const seen = new Set();

  const pushCandidate = (candidate) => {
    if (!candidate || seen.has(candidate)) return;
    seen.add(candidate);
    candidates.push(candidate);
  };

  for (const dir of String(process.env.PATH || '').split(':')) {
    if (!dir) continue;
    pushCandidate(path.join(dir, cmd));
  }

  for (const fallback of (COMMAND_FALLBACKS[cmd] || [])) {
    pushCandidate(fallback);
  }

  for (const candidate of candidates) {
    if (canExecute(candidate)) return candidate;
  }

  return cmd;
}

function run(cmd, args) {
  const resolvedCmd = resolveCommand(cmd);
  const result = spawnSync(resolvedCmd, args, { encoding: 'utf8' });
  return {
    ok: result.status === 0,
    code: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error || null
  };
}

function runInherit(cmd, args) {
  const resolvedCmd = resolveCommand(cmd);
  const result = spawnSync(resolvedCmd, args, { stdio: 'inherit' });
  return {
    ok: result.status === 0,
    code: result.status,
    error: result.error || null
  };
}

module.exports = { canExecute, resolveCommand, run, runInherit };
```

- [ ] **Step 2: Verify it loads**

```bash
node -e "const s = require('./lib/shell'); console.log(typeof s.run);"
```
Expected: `function`

- [ ] **Step 3: Commit**

```bash
git add lib/shell.js
git commit -m "refactor: extract lib/shell.js"
```

---

### Task 4: Create lib/prompt.js

**Files:**
- Create: `lib/prompt.js`

- [ ] **Step 1: Create lib/prompt.js**

```js
'use strict';

const readline = require('node:readline');

function askLine(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function askConfirmation(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(/^y(es)?$/i.test(answer.trim()));
    });
  });
}

module.exports = { askLine, askConfirmation };
```

- [ ] **Step 2: Verify it loads**

```bash
node -e "const p = require('./lib/prompt'); console.log(typeof p.askLine, typeof p.askConfirmation);"
```
Expected: `function function`

- [ ] **Step 3: Commit**

```bash
git add lib/prompt.js
git commit -m "refactor: extract lib/prompt.js"
```

---

### Task 5: Create lib/args.js + tests

**Files:**
- Create: `lib/args.js`
- Create: `test/args.test.js`

- [ ] **Step 1: Write failing test**

Create `test/args.test.js`:

```js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseKillOptions, parseYesOnly, parseNodeModulesCleanOptions, parseLiveOptions } = require('../lib/args');

test('parseKillOptions - defaults', () => {
  const opts = parseKillOptions([]);
  assert.equal(opts.signal, 'SIGTERM');
  assert.equal(opts.force, true);
  assert.equal(opts.sudo, false);
  assert.equal(opts.timeoutMs, 1300);
  assert.equal(opts.yes, false);
  assert.equal(opts.target, null);
});

test('parseKillOptions - --yes and -y', () => {
  assert.equal(parseKillOptions(['--yes']).yes, true);
  assert.equal(parseKillOptions(['-y']).yes, true);
});

test('parseKillOptions - --signal=', () => {
  assert.equal(parseKillOptions(['--signal=SIGKILL']).signal, 'SIGKILL');
});

test('parseKillOptions - --force and --no-force', () => {
  assert.equal(parseKillOptions(['--no-force']).force, false);
  assert.equal(parseKillOptions(['--force']).force, true);
});

test('parseKillOptions - --sudo', () => {
  assert.equal(parseKillOptions(['--sudo']).sudo, true);
});

test('parseKillOptions - --timeout=', () => {
  assert.equal(parseKillOptions(['--timeout=2000']).timeoutMs, 2000);
});

test('parseKillOptions - invalid timeout throws', () => {
  assert.throws(() => parseKillOptions(['--timeout=abc']), /Invalid timeout/);
  assert.throws(() => parseKillOptions(['--timeout=-1']), /Invalid timeout/);
  assert.throws(() => parseKillOptions(['--timeout=0']), /Invalid timeout/);
});

test('parseKillOptions - positional target (allowTarget=true default)', () => {
  assert.equal(parseKillOptions(['api-dev']).target, 'api-dev');
});

test('parseKillOptions - unknown arg throws', () => {
  assert.throws(() => parseKillOptions(['--unknown']), /Unknown argument/);
});

test('parseKillOptions - allowTarget=false rejects positional args', () => {
  assert.throws(() => parseKillOptions(['api-dev'], { allowTarget: false }), /Unknown argument/);
});

test('parseKillOptions - allowTarget=false accepts flags', () => {
  const opts = parseKillOptions(['--yes', '--sudo'], { allowTarget: false });
  assert.equal(opts.yes, true);
  assert.equal(opts.sudo, true);
});

test('parseYesOnly - default', () => {
  assert.equal(parseYesOnly([]).yes, false);
});

test('parseYesOnly - --yes', () => {
  assert.equal(parseYesOnly(['--yes']).yes, true);
});

test('parseYesOnly - unknown arg throws', () => {
  assert.throws(() => parseYesOnly(['--sudo']), /Unknown argument/);
});

test('parseNodeModulesCleanOptions - defaults', () => {
  const opts = parseNodeModulesCleanOptions([]);
  assert.equal(opts.yes, false);
  assert.equal(opts.all, false);
  assert.equal(opts.select, null);
});

test('parseNodeModulesCleanOptions - positional path', () => {
  const opts = parseNodeModulesCleanOptions(['/tmp/foo']);
  assert.equal(opts.rootDir, '/tmp/foo');
});

test('parseNodeModulesCleanOptions - --path=', () => {
  const opts = parseNodeModulesCleanOptions(['--path=/tmp/bar']);
  assert.equal(opts.rootDir, '/tmp/bar');
});

test('parseNodeModulesCleanOptions - --all', () => {
  assert.equal(parseNodeModulesCleanOptions(['--all']).all, true);
});

test('parseNodeModulesCleanOptions - --select=', () => {
  assert.equal(parseNodeModulesCleanOptions(['--select=1,3-5']).select, '1,3-5');
});

test('parseNodeModulesCleanOptions - --all and --select together throws', () => {
  assert.throws(
    () => parseNodeModulesCleanOptions(['--all', '--select=1']),
    /Use either --all or --select/
  );
});

test('parseNodeModulesCleanOptions - unknown arg throws', () => {
  assert.throws(() => parseNodeModulesCleanOptions(['--unknown']), /Unknown argument/);
});

test('parseLiveOptions - default interval', () => {
  assert.equal(parseLiveOptions([]).intervalMs, 1200);
});

test('parseLiveOptions - --interval=', () => {
  assert.equal(parseLiveOptions(['--interval=3000']).intervalMs, 3000);
});

test('parseLiveOptions - invalid interval throws', () => {
  assert.throws(() => parseLiveOptions(['--interval=abc']), /Invalid interval/);
  assert.throws(() => parseLiveOptions(['--interval=-1']), /Invalid interval/);
  assert.throws(() => parseLiveOptions(['--interval=0']), /Invalid interval/);
});

test('parseLiveOptions - unknown arg throws', () => {
  assert.throws(() => parseLiveOptions(['--unknown']), /Unknown argument/);
});
```

- [ ] **Step 2: Run test — expect failure (module not found)**

```bash
node --test test/args.test.js
```
Expected: error `Cannot find module '../lib/args'`

- [ ] **Step 3: Create lib/args.js**

```js
'use strict';

function parseKillOptions(args, { allowTarget = true } = {}) {
  const options = {
    signal: 'SIGTERM',
    force: true,
    sudo: false,
    timeoutMs: 1300,
    yes: false,
    target: null
  };

  for (const arg of args) {
    if (arg === '--yes' || arg === '-y') { options.yes = true; continue; }
    if (arg.startsWith('--signal=')) { options.signal = arg.slice(9).trim() || 'SIGTERM'; continue; }
    if (arg === '--force') { options.force = true; continue; }
    if (arg === '--no-force') { options.force = false; continue; }
    if (arg === '--sudo') { options.sudo = true; continue; }
    if (arg.startsWith('--timeout=')) {
      const value = Number(arg.slice(10));
      if (!Number.isFinite(value) || value <= 0) throw new Error(`Invalid timeout: ${arg}`);
      options.timeoutMs = value;
      continue;
    }
    if (allowTarget && !options.target && !arg.startsWith('-')) { options.target = arg; continue; }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function parseYesOnly(args) {
  const options = { yes: false };
  for (const arg of args) {
    if (arg === '--yes' || arg === '-y') { options.yes = true; continue; }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function parseNodeModulesCleanOptions(args) {
  const options = { rootDir: process.cwd(), yes: false, all: false, select: null };
  let hasRootDir = false;

  for (const arg of args) {
    if (arg === '--yes' || arg === '-y') { options.yes = true; continue; }
    if (arg === '--all') { options.all = true; continue; }
    if (arg.startsWith('--select=')) { options.select = arg.slice(9).trim(); continue; }
    if (arg.startsWith('--path=')) {
      options.rootDir = arg.slice(7).trim() || options.rootDir;
      hasRootDir = true;
      continue;
    }
    if (!arg.startsWith('-') && !hasRootDir) { options.rootDir = arg; hasRootDir = true; continue; }
    throw new Error(`Unknown argument: ${arg}`);
  }

  if (options.all && options.select) throw new Error('Use either --all or --select, not both.');
  return options;
}

function parseLiveOptions(args) {
  const options = { intervalMs: 1200 };
  for (const arg of args) {
    if (arg.startsWith('--interval=')) {
      const value = Number(arg.slice(11));
      if (!Number.isInteger(value) || value <= 0) throw new Error(`Invalid interval: ${arg}`);
      options.intervalMs = value;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

module.exports = { parseKillOptions, parseYesOnly, parseNodeModulesCleanOptions, parseLiveOptions };
```

- [ ] **Step 4: Run tests — expect all pass**

```bash
node --test test/args.test.js
```
Expected: `# pass 26` (all tests pass), `# fail 0`

- [ ] **Step 5: Commit**

```bash
git add lib/args.js test/args.test.js
git commit -m "refactor: extract lib/args.js with unified parseKillOptions; add tests"
```

---

### Task 6: Create lib/tags.js + tests

**Files:**
- Create: `lib/tags.js`
- Create: `test/tags.test.js`

- [ ] **Step 1: Write failing test**

Create `test/tags.test.js`:

```js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadTags, saveTags, isValidTag, tagsForProcess } = require('../lib/tags');

function makeTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'np-tags-test-'));
}

function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

test('loadTags - missing file returns empty', () => {
  const dir = makeTmp();
  try {
    const result = loadTags(path.join(dir, 'missing.json'));
    assert.deepEqual(result, { version: 1, tags: {} });
  } finally { cleanup(dir); }
});

test('loadTags - invalid JSON returns empty', () => {
  const dir = makeTmp();
  try {
    const file = path.join(dir, 'tags.json');
    fs.writeFileSync(file, 'not-json', 'utf8');
    const result = loadTags(file);
    assert.deepEqual(result, { version: 1, tags: {} });
  } finally { cleanup(dir); }
});

test('loadTags - missing tags property returns empty', () => {
  const dir = makeTmp();
  try {
    const file = path.join(dir, 'tags.json');
    fs.writeFileSync(file, JSON.stringify({ version: 1 }), 'utf8');
    const result = loadTags(file);
    assert.deepEqual(result, { version: 1, tags: {} });
  } finally { cleanup(dir); }
});

test('saveTags + loadTags - round-trip', () => {
  const dir = makeTmp();
  try {
    const file = path.join(dir, 'tags.json');
    const data = { version: 1, tags: { 'api-dev': { type: 'port', value: 3000, updatedAt: '2024-01-01T00:00:00.000Z' } } };
    saveTags(data, file);
    const result = loadTags(file);
    assert.deepEqual(result, data);
  } finally { cleanup(dir); }
});

test('isValidTag - valid names', () => {
  assert.equal(isValidTag('api-dev'), true);
  assert.equal(isValidTag('my.server'), true);
  assert.equal(isValidTag('server_1'), true);
  assert.equal(isValidTag('ABC123'), true);
});

test('isValidTag - invalid names', () => {
  assert.equal(isValidTag(''), false);
  assert.equal(isValidTag('has space'), false);
  assert.equal(isValidTag('has/slash'), false);
  assert.equal(isValidTag('has@at'), false);
});

test('tagsForProcess - match by PID', () => {
  const proc = { pid: 123, ports: [3000] };
  const tagMap = { 'api': { type: 'pid', value: 123 } };
  assert.deepEqual(tagsForProcess(proc, tagMap), ['api']);
});

test('tagsForProcess - match by port', () => {
  const proc = { pid: 456, ports: [8080] };
  const tagMap = { 'web': { type: 'port', value: 8080 } };
  assert.deepEqual(tagsForProcess(proc, tagMap), ['web']);
});

test('tagsForProcess - no match', () => {
  const proc = { pid: 999, ports: [9999] };
  const tagMap = { 'api': { type: 'pid', value: 123 } };
  assert.deepEqual(tagsForProcess(proc, tagMap), []);
});

test('tagsForProcess - multiple tags sorted', () => {
  const proc = { pid: 1, ports: [3000] };
  const tagMap = {
    'z-tag': { type: 'pid', value: 1 },
    'a-tag': { type: 'port', value: 3000 }
  };
  assert.deepEqual(tagsForProcess(proc, tagMap), ['a-tag', 'z-tag']);
});
```

- [ ] **Step 2: Run test — expect failure**

```bash
node --test test/tags.test.js
```
Expected: error `Cannot find module '../lib/tags'`

- [ ] **Step 3: Create lib/tags.js**

```js
'use strict';

const fs = require('node:fs');
const { TAG_FILE } = require('./constants');

function loadTags(filePath = TAG_FILE) {
  try {
    if (!fs.existsSync(filePath)) {
      return { version: 1, tags: {} };
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.tags || typeof parsed.tags !== 'object') {
      return { version: 1, tags: {} };
    }
    return parsed;
  } catch (_error) {
    return { version: 1, tags: {} };
  }
}

function saveTags(data, filePath = TAG_FILE) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function isValidTag(tag) {
  return /^[a-zA-Z0-9._-]+$/.test(tag);
}

function tagsForProcess(processInfo, tagMap) {
  const list = [];
  for (const [tag, target] of Object.entries(tagMap)) {
    if (!target || typeof target !== 'object') continue;
    if (target.type === 'pid' && Number(target.value) === processInfo.pid) { list.push(tag); continue; }
    if (target.type === 'port' && processInfo.ports.includes(Number(target.value))) { list.push(tag); }
  }
  return list.sort();
}

module.exports = { loadTags, saveTags, isValidTag, tagsForProcess };
```

- [ ] **Step 4: Run tests — expect all pass**

```bash
node --test test/tags.test.js
```
Expected: `# pass 11`, `# fail 0`

- [ ] **Step 5: Commit**

```bash
git add lib/tags.js test/tags.test.js
git commit -m "refactor: extract lib/tags.js; add tests"
```

---

### Task 7: Create lib/format.js + tests

**Files:**
- Create: `lib/format.js`
- Create: `test/format.test.js`

- [ ] **Step 1: Write failing test**

Create `test/format.test.js`:

```js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { formatMb, formatSizeFromKb, truncate, padLeft, padRight, table } = require('../lib/format');

test('formatMb - normal value', () => {
  assert.equal(formatMb(2048), '2.0');
});

test('formatMb - non-finite returns dash', () => {
  assert.equal(formatMb(Infinity), '-');
  assert.equal(formatMb(null), '-');
  assert.equal(formatMb(NaN), '-');
});

test('formatSizeFromKb - stays KB under 1024', () => {
  assert.equal(formatSizeFromKb(512), '512 KB');
});

test('formatSizeFromKb - converts to MB', () => {
  assert.equal(formatSizeFromKb(2048), '2.0 MB');
});

test('formatSizeFromKb - large value uses GB', () => {
  const result = formatSizeFromKb(1024 * 1024 * 2);
  assert.equal(result, '2.0 GB');
});

test('formatSizeFromKb - negative returns dash', () => {
  assert.equal(formatSizeFromKb(-1), '-');
});

test('formatSizeFromKb - non-finite returns dash', () => {
  assert.equal(formatSizeFromKb(NaN), '-');
});

test('truncate - short string unchanged', () => {
  assert.equal(truncate('hello', 10), 'hello');
});

test('truncate - long string gets ellipsis', () => {
  const result = truncate('hello world', 8);
  assert.equal(result, 'hello...');
  assert.equal(result.length, 8);
});

test('truncate - empty string returns dash', () => {
  assert.equal(truncate('', 10), '-');
});

test('truncate - null returns dash', () => {
  assert.equal(truncate(null, 10), '-');
});

test('padLeft - pads short value', () => {
  assert.equal(padLeft('x', 4), '   x');
});

test('padLeft - no padding when equal width', () => {
  assert.equal(padLeft('abcd', 4), 'abcd');
});

test('padLeft - longer than width returns as-is', () => {
  assert.equal(padLeft('abcde', 4), 'abcde');
});

test('padRight - pads short value', () => {
  assert.equal(padRight('x', 4), 'x   ');
});

test('padRight - no padding when equal width', () => {
  assert.equal(padRight('abcd', 4), 'abcd');
});

test('table - renders three lines for one row', () => {
  const rows = [{ name: 'foo', val: '42' }];
  const cols = [
    { key: 'name', title: 'NAME' },
    { key: 'val', title: 'VAL', align: 'right' }
  ];
  const lines = table(rows, cols).split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('NAME'));
  assert.ok(lines[0].includes('VAL'));
  assert.ok(lines[1].startsWith('-'));
  assert.ok(lines[2].includes('foo'));
  assert.ok(lines[2].includes('42'));
});

test('table - right-aligned column pads on left', () => {
  const rows = [{ n: '1' }];
  const cols = [{ key: 'n', title: 'NUM', align: 'right' }];
  const lines = table(rows, cols).split('\n');
  // '1' should be right-aligned under 'NUM' (width 3)
  assert.equal(lines[2], '  1');
});

test('table - column width is max of title and content', () => {
  const rows = [{ x: 'short' }];
  const cols = [{ key: 'x', title: 'A VERY LONG TITLE' }];
  const lines = table(rows, cols).split('\n');
  assert.ok(lines[0].length >= 'A VERY LONG TITLE'.length);
});
```

- [ ] **Step 2: Run test — expect failure**

```bash
node --test test/format.test.js
```
Expected: error `Cannot find module '../lib/format'`

- [ ] **Step 3: Create lib/format.js**

```js
'use strict';

const { ANSI, TAG_FILE, PROJECT_NAME, PROJECT_VERSION, PROJECT_TAGLINE, LOGO } = require('./constants');
const { tagsForProcess } = require('./tags');

function style(text, ...styles) {
  if (!process.stdout.isTTY) return text;
  return `${styles.join('')}${text}${ANSI.reset}`;
}

function clearScreen() {
  if (process.stdout.isTTY) process.stdout.write('\x1b[2J\x1b[H');
}

function padLeft(value, width) {
  const s = String(value);
  return s.length >= width ? s : `${' '.repeat(width - s.length)}${s}`;
}

function padRight(value, width) {
  const s = String(value);
  return s.length >= width ? s : `${s}${' '.repeat(width - s.length)}`;
}

function truncate(value, maxLength) {
  if (!value || value.length <= maxLength) return value || '-';
  return `${value.slice(0, maxLength - 3)}...`;
}

function formatMb(kb) {
  if (!Number.isFinite(kb)) return '-';
  return (kb / 1024).toFixed(1);
}

function formatSizeFromKb(kb) {
  if (!Number.isFinite(kb) || kb < 0) return '-';
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = kb;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) { value /= 1024; unitIndex += 1; }
  const precision = value >= 100 ? 0 : 1;
  return `${value.toFixed(precision)} ${units[unitIndex]}`;
}

function table(rows, columns) {
  const widths = columns.map((col) => {
    const maxCell = rows.reduce((max, row) => Math.max(max, String(row[col.key] ?? '').length), 0);
    return Math.max(col.title.length, maxCell);
  });

  const header = columns.map((col, i) => String(col.title).padEnd(widths[i], ' ')).join('  ');
  const divider = widths.map((w) => '-'.repeat(w)).join('  ');
  const body = rows.map((row) =>
    columns.map((col, i) => {
      const raw = String(row[col.key] ?? '');
      return col.align === 'right' ? raw.padStart(widths[i], ' ') : raw.padEnd(widths[i], ' ');
    }).join('  ')
  );

  return [header, divider, ...body].join('\n');
}

function printBrandHeader(extraLines = []) {
  console.log(style(LOGO, ANSI.green));
  console.log(style(`${PROJECT_NAME} v${PROJECT_VERSION}`, ANSI.bold, ANSI.cyan));
  console.log(style(PROJECT_TAGLINE, ANSI.dim));
  for (const line of extraLines) console.log(line);
}

function printList(processes, tags) {
  if (!processes.length) { console.log('No Node processes are currently listening on ports.'); return; }
  const rows = processes.map((p) => ({
    pid: p.pid,
    ports: p.ports.join(','),
    tags: tagsForProcess(p, tags).join(',') || '-',
    cpu: Number.isFinite(p.cpu) ? p.cpu.toFixed(1) : '-',
    ram: formatMb(p.rssKb),
    uptime: p.uptime,
    start: p.startedAt,
    command: truncate(p.command || p.name, 60)
  }));
  console.log(table(rows, [
    { key: 'pid', title: 'PID', align: 'right' },
    { key: 'ports', title: 'PORTS' },
    { key: 'tags', title: 'TAGS' },
    { key: 'cpu', title: 'CPU%' },
    { key: 'ram', title: 'RAM(MB)' },
    { key: 'uptime', title: 'UPTIME' },
    { key: 'start', title: 'STARTED AT' },
    { key: 'command', title: 'COMMAND' }
  ]));
}

function printInfo(processes, tags) {
  if (!processes.length) { console.log('No processes matched that target.'); return; }
  for (const p of processes) {
    const processTags = tagsForProcess(p, tags);
    console.log(`PID: ${p.pid}`);
    console.log(`Ports: ${p.ports.join(', ')}`);
    console.log(`Tags: ${processTags.length ? processTags.join(', ') : '-'}`);
    console.log(`CPU: ${Number.isFinite(p.cpu) ? `${p.cpu.toFixed(2)}%` : '-'}`);
    console.log(`RAM: ${formatMb(p.rssKb)} MB`);
    console.log(`Uptime: ${p.uptime}`);
    console.log(`Started: ${p.startedAt}`);
    console.log(`Command: ${p.command || p.name}`);
    console.log('');
  }
}

function printHelp(exitCode = 0) {
  console.log(`${PROJECT_NAME} v${PROJECT_VERSION}

Usage:
  nodeporter menu
  nodeporter live
  nodeporter list
  nodeporter list <pid|port|tag>
  nodeporter info <pid|port|tag>
  nodeporter tag <pid|port|pid:123|port:3000> <tag>
  nodeporter untag <tag>
  nodeporter tags
  nodeporter kill <pid|port|tag> [--signal=SIGTERM] [--force|--no-force] [--timeout=1300] [--sudo] [--yes]
  nodeporter kill-all [--signal=SIGTERM] [--force|--no-force] [--timeout=1300] [--sudo] [--yes]
  nodeporter cache-clean [--yes]
  nodeporter modules-clean [directory] [--all|--select=1,3-5] [--yes]
  nodeporter help

Notes:
  - Tags are stored in: ${TAG_FILE}
  - A bare number is treated as PID if present, otherwise as a port.
  - modules-clean scans recursively for node_modules in a directory tree.
  - modules-clean selector controls: Up/Down move, Space toggle, Enter confirm, q cancel.
  - Menu mode is the default when running in a TTY terminal.
  - In menu mode use Up/Down + Enter to navigate.
  - Kill defaults to smart mode (SIGTERM, then SIGKILL fallback if still alive).
  - Use --sudo to run kill via sudo for permission-protected processes.
`);
  process.exit(exitCode);
}

module.exports = {
  style, clearScreen, padLeft, padRight, truncate,
  formatMb, formatSizeFromKb, table,
  printBrandHeader, printList, printInfo, printHelp
};
```

- [ ] **Step 4: Run tests — expect all pass**

```bash
node --test test/format.test.js
```
Expected: `# pass 19`, `# fail 0`

- [ ] **Step 5: Commit**

```bash
git add lib/format.js test/format.test.js
git commit -m "refactor: extract lib/format.js; add tests"
```

---

### Task 8: Create lib/processes.js + tests

**Files:**
- Create: `lib/processes.js`
- Create: `test/processes.test.js`

- [ ] **Step 1: Write failing test**

Create `test/processes.test.js`:

```js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  signalToToken,
  formatKillMode,
  resolveNumericTarget,
  filterByTarget
} = require('../lib/processes');

test('signalToToken - strips SIG prefix', () => {
  assert.equal(signalToToken('SIGTERM'), 'TERM');
  assert.equal(signalToToken('SIGKILL'), 'KILL');
});

test('signalToToken - no prefix passes through', () => {
  assert.equal(signalToToken('TERM'), 'TERM');
});

test('signalToToken - falsy returns TERM', () => {
  assert.equal(signalToToken(null), 'TERM');
  assert.equal(signalToToken(''), 'TERM');
  assert.equal(signalToToken(undefined), 'TERM');
});

test('formatKillMode - signal only', () => {
  assert.equal(formatKillMode({ signal: 'SIGTERM', force: false, sudo: false }), 'SIGTERM');
});

test('formatKillMode - signal + force', () => {
  assert.equal(formatKillMode({ signal: 'SIGTERM', force: true, sudo: false }), 'SIGTERM + force');
});

test('formatKillMode - signal + sudo', () => {
  assert.equal(formatKillMode({ signal: 'SIGTERM', force: false, sudo: true }), 'SIGTERM + sudo');
});

test('formatKillMode - all three', () => {
  assert.equal(formatKillMode({ signal: 'SIGTERM', force: true, sudo: true }), 'SIGTERM + force + sudo');
});

const procs = [
  { pid: 100, ports: [3000, 3001] },
  { pid: 200, ports: [8080] }
];

test('resolveNumericTarget - explicit pid: prefix', () => {
  const result = resolveNumericTarget('pid:100', procs);
  assert.deepEqual(result, { type: 'pid', value: 100 });
});

test('resolveNumericTarget - explicit port: prefix', () => {
  const result = resolveNumericTarget('port:8080', procs);
  assert.deepEqual(result, { type: 'port', value: 8080 });
});

test('resolveNumericTarget - bare number prefers active PID', () => {
  const result = resolveNumericTarget('100', procs);
  assert.deepEqual(result, { type: 'pid', value: 100 });
});

test('resolveNumericTarget - bare number falls back to port', () => {
  const result = resolveNumericTarget('3000', procs);
  assert.deepEqual(result, { type: 'port', value: 3000 });
});

test('resolveNumericTarget - non-existent returns null', () => {
  assert.equal(resolveNumericTarget('9999', procs), null);
});

test('resolveNumericTarget - non-numeric returns null', () => {
  assert.equal(resolveNumericTarget('api-dev', procs), null);
});

test('resolveNumericTarget - empty returns null', () => {
  assert.equal(resolveNumericTarget('', procs), null);
});

test('filterByTarget - filter by pid', () => {
  const result = filterByTarget(procs, { type: 'pid', value: 100 });
  assert.equal(result.length, 1);
  assert.equal(result[0].pid, 100);
});

test('filterByTarget - filter by port', () => {
  const result = filterByTarget(procs, { type: 'port', value: 8080 });
  assert.equal(result.length, 1);
  assert.equal(result[0].pid, 200);
});

test('filterByTarget - no match returns empty', () => {
  const result = filterByTarget(procs, { type: 'pid', value: 999 });
  assert.equal(result.length, 0);
});
```

- [ ] **Step 2: Run test — expect failure**

```bash
node --test test/processes.test.js
```
Expected: error `Cannot find module '../lib/processes'`

- [ ] **Step 3: Create lib/processes.js**

```js
'use strict';

const { run, runInherit } = require('./shell');
const { loadTags } = require('./tags');

function signalToToken(signal) {
  if (!signal) return 'TERM';
  return signal.startsWith('SIG') ? signal.slice(3) : signal;
}

function formatKillMode(options) {
  const parts = [options.signal || 'SIGTERM'];
  if (options.force) parts.push('force');
  if (options.sudo) parts.push('sudo');
  return parts.join(' + ');
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error && error.code === 'ESRCH') return false;
    return true;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForProcessExit(pid, timeoutMs = 1300) {
  const pollingMs = 110;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) return true;
    await sleep(pollingMs);
  }
  return !isProcessAlive(pid);
}

function sendSignalToPid(pid, signal, useSudo) {
  if (!useSudo) {
    try {
      process.kill(pid, signal);
      return { ok: true, status: 'sent' };
    } catch (error) {
      if (error && error.code === 'ESRCH') return { ok: true, status: 'already-exited' };
      return { ok: false, error };
    }
  }
  const token = signalToToken(signal);
  const sudoResult = runInherit('sudo', ['kill', `-${token}`, String(pid)]);
  if (sudoResult.ok) return { ok: true, status: 'sent' };
  const baseMessage = sudoResult.error ? sudoResult.error.message : `sudo kill exited with code ${sudoResult.code}`;
  return { ok: false, error: new Error(baseMessage) };
}

async function stopProcess(pid, options = {}) {
  const signal = options.signal || 'SIGTERM';
  const force = options.force !== false;
  const sudo = Boolean(options.sudo);
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 1300;
  const attempts = [];

  const first = sendSignalToPid(pid, signal, sudo);
  if (!first.ok) return { pid, ok: false, status: `error: ${first.error.message}`, attempts };
  attempts.push({ signal, sudo });

  if (first.status === 'already-exited') return { pid, ok: true, status: 'already-exited', attempts };

  const exitedAfterPrimary = await waitForProcessExit(pid, timeoutMs);
  if (exitedAfterPrimary) return { pid, ok: true, status: 'stopped', attempts };

  if (!force || signal === 'SIGKILL') return { pid, ok: false, status: 'still-running', attempts };

  const fallback = sendSignalToPid(pid, 'SIGKILL', sudo);
  if (!fallback.ok) return { pid, ok: false, status: `error: ${fallback.error.message}`, attempts };
  attempts.push({ signal: 'SIGKILL', sudo });

  const exitedAfterForce = await waitForProcessExit(pid, timeoutMs);
  if (exitedAfterForce) return { pid, ok: true, status: 'forced-stop', attempts };
  return { pid, ok: false, status: 'still-running-after-force', attempts };
}

function getNodeListeners() {
  const result = run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN']);
  if (!result.ok && result.error) throw new Error(`Could not execute lsof: ${result.error.message}`);
  if (!result.ok && result.code !== 1) throw new Error(`lsof failed: ${result.stderr.trim() || 'unknown error'}`);

  const lines = result.stdout.split('\n').slice(1).filter(Boolean);
  const processMap = new Map();

  for (const line of lines) {
    const portMatch = line.match(/:(\d+)\s+\(LISTEN\)\s*$/);
    if (!portMatch) continue;
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) continue;
    const name = parts[0];
    const pid = Number(parts[1]);
    if (!Number.isInteger(pid) || !name.toLowerCase().includes('node')) continue;
    const port = Number(portMatch[1]);
    if (!Number.isInteger(port)) continue;
    if (!processMap.has(pid)) {
      processMap.set(pid, { pid, name, ports: new Set(), cpu: null, rssKb: null, uptime: '-', startedAt: '-', command: '' });
    }
    processMap.get(pid).ports.add(port);
  }

  return Array.from(processMap.values()).sort((a, b) => a.pid - b.pid);
}

function getPsInfo(pid) {
  const result = run('ps', ['-p', String(pid), '-o', '%cpu=,rss=,etime=,lstart=,command=']);
  if (!result.ok) return null;
  const line = result.stdout.trim();
  if (!line) return null;
  const parts = line.split(/\s+/);
  if (parts.length < 9) return null;
  const cpu = Number(parts[0]);
  const rssKb = Number(parts[1]);
  return {
    cpu: Number.isFinite(cpu) ? cpu : null,
    rssKb: Number.isFinite(rssKb) ? rssKb : null,
    uptime: parts[2] || '-',
    startedAt: parts.slice(3, 8).join(' '),
    command: parts.slice(8).join(' ')
  };
}

function collectProcesses() {
  const processes = getNodeListeners();
  for (const p of processes) {
    const info = getPsInfo(p.pid);
    if (!info) continue;
    p.cpu = info.cpu;
    p.rssKb = info.rssKb;
    p.uptime = info.uptime;
    p.startedAt = info.startedAt;
    p.command = info.command;
  }
  return processes.map((p) => ({ ...p, ports: Array.from(p.ports).sort((a, b) => a - b) }));
}

function resolveNumericTarget(input, processes) {
  const raw = String(input || '').trim();
  if (!raw) return null;

  let type, value;

  if (raw.startsWith('pid:')) {
    type = 'pid'; value = Number(raw.slice(4));
  } else if (raw.startsWith('port:')) {
    type = 'port'; value = Number(raw.slice(5));
  } else if (/^\d+$/.test(raw)) {
    value = Number(raw);
    type = processes.some((p) => p.pid === value) ? 'pid' : 'port';
  } else {
    return null;
  }

  if (!Number.isInteger(value) || value <= 0) return null;
  if (type === 'pid') return processes.some((p) => p.pid === value) ? { type, value } : null;
  return processes.some((p) => p.ports.includes(value)) ? { type, value } : null;
}

function filterByTarget(processes, target) {
  if (target.type === 'pid') return processes.filter((p) => p.pid === target.value);
  return processes.filter((p) => p.ports.includes(target.value));
}

function resolveTargetOrTag(input, processes, tags) {
  if (tags[input]) {
    const entry = tags[input];
    if (entry.type === 'pid') {
      return {
        source: `tag:${input}`,
        pids: processes.filter((p) => p.pid === Number(entry.value)).map((p) => p.pid),
        target: entry
      };
    }
    return {
      source: `tag:${input}`,
      pids: processes.filter((p) => p.ports.includes(Number(entry.value))).map((p) => p.pid),
      target: entry
    };
  }

  const target = resolveNumericTarget(input, processes);
  if (!target) return null;
  return {
    source: `${target.type}:${target.value}`,
    pids: filterByTarget(processes, target).map((p) => p.pid),
    target
  };
}

module.exports = {
  signalToToken, formatKillMode, isProcessAlive, sleep,
  waitForProcessExit, sendSignalToPid, stopProcess,
  getNodeListeners, getPsInfo, collectProcesses,
  resolveNumericTarget, filterByTarget, resolveTargetOrTag
};
```

- [ ] **Step 4: Run tests — expect all pass**

```bash
node --test test/processes.test.js
```
Expected: `# pass 19`, `# fail 0`

- [ ] **Step 5: Commit**

```bash
git add lib/processes.js test/processes.test.js
git commit -m "refactor: extract lib/processes.js; add tests"
```

---

### Task 9: Create lib/modules.js + tests

**Files:**
- Create: `lib/modules.js`
- Create: `test/modules.test.js`

- [ ] **Step 1: Write failing test**

Create `test/modules.test.js`:

```js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseNodeModulesSelection, scanNodeModulesDirectories, removeNodeModulesDirectories } = require('../lib/modules');

function makeTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'np-modules-test-'));
}
function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

// parseNodeModulesSelection tests
test('parseNodeModulesSelection - single index', () => {
  assert.deepEqual(parseNodeModulesSelection('2', 5), [1]);
});

test('parseNodeModulesSelection - range', () => {
  assert.deepEqual(parseNodeModulesSelection('1-3', 5), [0, 1, 2]);
});

test('parseNodeModulesSelection - mixed', () => {
  assert.deepEqual(parseNodeModulesSelection('1,3-4', 5), [0, 2, 3]);
});

test('parseNodeModulesSelection - all keyword', () => {
  assert.deepEqual(parseNodeModulesSelection('all', 3), [0, 1, 2]);
});

test('parseNodeModulesSelection - star keyword', () => {
  assert.deepEqual(parseNodeModulesSelection('*', 2), [0, 1]);
});

test('parseNodeModulesSelection - empty throws', () => {
  assert.throws(() => parseNodeModulesSelection('', 5), /empty/);
});

test('parseNodeModulesSelection - index out of range throws', () => {
  assert.throws(() => parseNodeModulesSelection('6', 5), /out of range/);
});

test('parseNodeModulesSelection - invalid range throws', () => {
  assert.throws(() => parseNodeModulesSelection('3-1', 5), /Invalid range/);
});

test('parseNodeModulesSelection - invalid token throws', () => {
  assert.throws(() => parseNodeModulesSelection('abc', 5), /Invalid token/);
});

test('parseNodeModulesSelection - deduplicates', () => {
  assert.deepEqual(parseNodeModulesSelection('1,1-2', 5), [0, 1]);
});

// scanNodeModulesDirectories tests
test('scanNodeModulesDirectories - finds node_modules', () => {
  const dir = makeTmp();
  try {
    const nmPath = path.join(dir, 'project', 'node_modules');
    fs.mkdirSync(nmPath, { recursive: true });
    const result = scanNodeModulesDirectories(dir);
    assert.equal(result.directories.length, 1);
    assert.equal(result.directories[0], nmPath);
  } finally { cleanup(dir); }
});

test('scanNodeModulesDirectories - does not recurse into node_modules', () => {
  const dir = makeTmp();
  try {
    const nested = path.join(dir, 'node_modules', 'pkg', 'node_modules');
    fs.mkdirSync(nested, { recursive: true });
    const result = scanNodeModulesDirectories(dir);
    // Should find only the top-level node_modules, not recurse into it
    assert.equal(result.directories.length, 1);
  } finally { cleanup(dir); }
});

test('scanNodeModulesDirectories - empty dir returns no results', () => {
  const dir = makeTmp();
  try {
    const result = scanNodeModulesDirectories(dir);
    assert.equal(result.directories.length, 0);
  } finally { cleanup(dir); }
});

// removeNodeModulesDirectories tests
test('removeNodeModulesDirectories - removes directory and reports ok', () => {
  const dir = makeTmp();
  try {
    const nmPath = path.join(dir, 'node_modules');
    fs.mkdirSync(nmPath);
    fs.writeFileSync(path.join(nmPath, 'pkg.js'), 'x');
    const entries = [{ path: nmPath, relativePath: 'node_modules', sizeKb: 0 }];
    const results = removeNodeModulesDirectories(entries);
    assert.equal(results.length, 1);
    assert.equal(results[0].ok, true);
    assert.equal(fs.existsSync(nmPath), false);
  } finally { cleanup(dir); }
});

test('removeNodeModulesDirectories - missing dir reports failure', () => {
  const entries = [{ path: '/nonexistent/path/node_modules', relativePath: 'node_modules', sizeKb: 0 }];
  const results = removeNodeModulesDirectories(entries);
  assert.equal(results.length, 1);
  assert.equal(results[0].ok, false);
});
```

- [ ] **Step 2: Run test — expect failure**

```bash
node --test test/modules.test.js
```
Expected: error `Cannot find module '../lib/modules'`

- [ ] **Step 3: Create lib/modules.js**

```js
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { run } = require('./shell');
const { style, formatSizeFromKb, truncate, padLeft, padRight } = require('./format');
const { ANSI } = require('./constants');
const { askConfirmation } = require('./prompt');

function createInlineProgressRenderer() {
  let longest = 0;
  return {
    update(message) {
      if (!process.stdout.isTTY) return;
      const text = String(message || '');
      if (text.length > longest) longest = text.length;
      process.stdout.write(`\r${style(text.padEnd(longest, ' '), ANSI.dim)}`);
    },
    complete(message) {
      if (!process.stdout.isTTY) { if (message) console.log(message); return; }
      this.update(message);
      process.stdout.write('\n');
      longest = 0;
    }
  };
}

function scanNodeModulesDirectories(rootDir, onProgress) {
  const directories = [];
  const skipped = [];
  const pending = [rootDir];
  let scannedCount = 0;
  let lastProgressAt = 0;

  while (pending.length) {
    const currentDir = pending.pop();
    scannedCount += 1;

    if (onProgress) {
      const now = Date.now();
      if (now - lastProgressAt >= 80) {
        onProgress({ scannedCount, foundCount: directories.length, queueCount: pending.length });
        lastProgressAt = now;
      }
    }

    let entries = [];
    try { entries = fs.readdirSync(currentDir, { withFileTypes: true }); }
    catch (error) { skipped.push({ path: currentDir, message: error.message }); continue; }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      const childPath = path.join(currentDir, entry.name);
      if (entry.name === 'node_modules') { directories.push(childPath); continue; }
      pending.push(childPath);
    }
  }

  if (onProgress) onProgress({ scannedCount, foundCount: directories.length, queueCount: 0 });
  return { directories, skipped, scannedCount };
}

function calculateDirectorySizeFallbackKb(rootDir) {
  let totalBytes = 0;
  const pending = [rootDir];

  while (pending.length) {
    const currentDir = pending.pop();
    let entries = [];
    try { entries = fs.readdirSync(currentDir, { withFileTypes: true }); } catch (_error) { continue; }
    for (const entry of entries) {
      const entryPath = path.join(currentDir, entry.name);
      let stats = null;
      try { stats = fs.lstatSync(entryPath); } catch (_error) { continue; }
      if (stats.isSymbolicLink()) continue;
      if (stats.isDirectory()) { pending.push(entryPath); continue; }
      totalBytes += stats.size;
    }
  }

  return Math.ceil(totalBytes / 1024);
}

function getDirectorySizeKb(directoryPath) {
  const result = run('du', ['-sk', directoryPath]);
  if (result.ok) {
    const firstLine = (result.stdout || '').trim().split('\n')[0] || '';
    const sizeKb = Number(firstLine.trim().split(/\s+/)[0]);
    if (Number.isFinite(sizeKb) && sizeKb >= 0) return sizeKb;
  }
  return calculateDirectorySizeFallbackKb(directoryPath);
}

function buildNodeModulesEntries(rootDir, directories, onProgress) {
  const entries = [];
  const total = directories.length;
  let lastProgressAt = 0;

  for (let i = 0; i < directories.length; i += 1) {
    const directoryPath = directories[i];
    entries.push({
      path: directoryPath,
      relativePath: path.relative(rootDir, directoryPath) || 'node_modules',
      sizeKb: getDirectorySizeKb(directoryPath)
    });
    if (onProgress) {
      const now = Date.now();
      if (now - lastProgressAt >= 80 || i === total - 1) {
        onProgress({ current: i + 1, total });
        lastProgressAt = now;
      }
    }
  }

  entries.sort((a, b) => b.sizeKb !== a.sizeKb ? b.sizeKb - a.sizeKb : a.relativePath.localeCompare(b.relativePath));
  return entries;
}

function parseNodeModulesSelection(input, maxIndex) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('Selection is empty.');
  if (/^(all|\*)$/i.test(raw)) return Array.from({ length: maxIndex }, (_, i) => i);

  const tokens = raw.split(',').map((t) => t.trim()).filter(Boolean);
  if (!tokens.length) throw new Error('Selection is empty.');

  const selected = new Set();

  for (const token of tokens) {
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > maxIndex) {
        throw new Error(`Invalid range: ${token}`);
      }
      for (let v = start; v <= end; v += 1) selected.add(v - 1);
      continue;
    }
    if (!/^\d+$/.test(token)) throw new Error(`Invalid token: ${token}`);
    const index = Number(token);
    if (!Number.isInteger(index) || index < 1 || index > maxIndex) throw new Error(`Index out of range: ${token}`);
    selected.add(index - 1);
  }

  return Array.from(selected).sort((a, b) => a - b);
}

function printNodeModulesEntries(rootDir, entries, skipped) {
  console.log(`Root: ${rootDir}`);
  console.log('');
  const rows = entries.map((entry, i) => ({ index: i + 1, size: formatSizeFromKb(entry.sizeKb), path: entry.relativePath }));
  console.log(require('./format').table(rows, [
    { key: 'index', title: '#', align: 'right' },
    { key: 'size', title: 'SIZE' },
    { key: 'path', title: 'NODE_MODULES PATH' }
  ]));
  const totalKb = entries.reduce((sum, e) => sum + e.sizeKb, 0);
  console.log('');
  console.log(style(`Found ${entries.length} folder(s) | Approx total: ${formatSizeFromKb(totalKb)}`, ANSI.yellow));
  if (skipped.length) console.log(style(`Skipped ${skipped.length} inaccessible folder(s) while scanning.`, ANSI.yellow));
}

function removeNodeModulesDirectories(entries) {
  const results = [];
  for (const entry of entries) {
    try {
      fs.rmSync(entry.path, { recursive: true, force: true, maxRetries: 2 });
      const removed = !fs.existsSync(entry.path);
      results.push(removed ? { ok: true, entry } : { ok: false, entry, error: new Error('Directory still exists after removal.') });
    } catch (error) {
      results.push({ ok: false, entry, error });
    }
  }
  return results;
}

async function resolveNodeModulesSelection(entries, options) {
  if (options.all) return { cancelled: false, indices: Array.from({ length: entries.length }, (_, i) => i) };
  if (typeof options.select === 'string') return { cancelled: false, indices: parseNodeModulesSelection(options.select, entries.length) };

  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Selection requires a TTY. Use --all or --select=1,3-5.');

  const rootDir = options.rootDir || process.cwd();
  const selected = new Set();
  let cursor = 0;
  let offset = 0;
  let closed = false;
  let resolveSelection = null;
  const totalKb = entries.reduce((sum, e) => sum + e.sizeKb, 0);
  const allIndices = Array.from({ length: entries.length }, (_, i) => i);
  const selectedKb = () => { let t = 0; for (const i of selected) t += entries[i].sizeKb; return t; };

  return new Promise((resolve) => {
    resolveSelection = resolve;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      process.stdin.off('keypress', onKeypress);
      process.stdout.write('\x1b[?25h');
      process.stdin.setRawMode(false);
      process.stdin.pause();
    };

    const done = (result) => { cleanup(); resolveSelection(result); };

    const render = () => {
      const width = process.stdout.columns || 120;
      const height = process.stdout.rows || 40;
      const listHeight = Math.max(6, height - 9);
      const maxIndexChars = String(entries.length).length;
      const sizeColumnWidth = 10;
      const pathWidth = Math.max(24, width - (maxIndexChars + sizeColumnWidth + 14));

      if (cursor < offset) offset = cursor;
      if (cursor >= offset + listHeight) offset = cursor - listHeight + 1;

      const end = Math.min(entries.length, offset + listHeight);
      const lines = [
        '\x1b[2J\x1b[H',
        style('NodePorter modules-clean selector', ANSI.bold, ANSI.cyan),
        style(`Root: ${truncate(rootDir, Math.max(30, width - 8))}`, ANSI.dim),
        style(`Selected ${selected.size}/${entries.length} | Selected size: ${formatSizeFromKb(selectedKb())} | Total: ${formatSizeFromKb(totalKb)}`, ANSI.yellow),
        style('Controls: Up/Down move | Space toggle | a all/none | Enter confirm | q cancel', ANSI.dim),
        ''
      ];

      for (let i = offset; i < end; i += 1) {
        const entry = entries[i];
        const marker = selected.has(i) ? '[x]' : '[ ]';
        const indexLabel = padLeft(i + 1, maxIndexChars);
        const sizeLabel = padLeft(formatSizeFromKb(entry.sizeKb), sizeColumnWidth);
        const rowText = `${marker} ${indexLabel}  ${sizeLabel}  ${truncate(entry.relativePath, pathWidth)}`;
        lines.push(i === cursor ? `\x1b[7m${padRight(rowText, width - 1)}\x1b[0m` : rowText);
      }

      lines.push('');
      lines.push(style(`Showing ${offset + 1}-${end} of ${entries.length}`, ANSI.dim));
      process.stdout.write(lines.join('\n'));
    };

    const onKeypress = (_str, key) => {
      if (!key) return;
      if ((key.ctrl && key.name === 'c') || key.name === 'q' || key.name === 'escape') { done({ cancelled: true, indices: [] }); return; }
      if (key.name === 'up' || key.name === 'k') { cursor = Math.max(0, cursor - 1); render(); return; }
      if (key.name === 'down' || key.name === 'j') { cursor = Math.min(entries.length - 1, cursor + 1); render(); return; }
      if (key.name === 'pageup') { cursor = Math.max(0, cursor - Math.max(1, Math.floor((process.stdout.rows || 40) / 2))); render(); return; }
      if (key.name === 'pagedown') { cursor = Math.min(entries.length - 1, cursor + Math.max(1, Math.floor((process.stdout.rows || 40) / 2))); render(); return; }
      if (key.name === 'space' || key.sequence === ' ') { if (selected.has(cursor)) selected.delete(cursor); else selected.add(cursor); render(); return; }
      if (key.name === 'a') {
        if (selected.size === entries.length) selected.clear();
        else { selected.clear(); for (const i of allIndices) selected.add(i); }
        render(); return;
      }
      if (key.name === 'return' || key.name === 'enter') done({ cancelled: false, indices: Array.from(selected).sort((a, b) => a - b) });
    };

    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKeypress);
    process.stdout.write('\x1b[?25l');
    render();
  });
}

async function cleanNodeModulesDirectories(options = {}) {
  const rootDir = path.resolve(options.rootDir || process.cwd());
  const yes = Boolean(options.yes);
  const interactiveSelection = !options.all && typeof options.select !== 'string';

  if (!fs.existsSync(rootDir)) throw new Error(`Directory not found: ${rootDir}`);
  if (!fs.statSync(rootDir).isDirectory()) throw new Error(`Path is not a directory: ${rootDir}`);

  console.log(style(`Scanning for node_modules under: ${rootDir}`, ANSI.yellow));
  const progress = createInlineProgressRenderer();
  const scan = scanNodeModulesDirectories(rootDir,
    process.stdout.isTTY ? (state) => progress.update(`Scanning folders... scanned: ${state.scannedCount} | found node_modules: ${state.foundCount}`) : null
  );
  if (process.stdout.isTTY) progress.complete(`Scanning complete. scanned: ${scan.scannedCount} | found node_modules: ${scan.directories.length}`);

  const entries = buildNodeModulesEntries(rootDir, scan.directories,
    process.stdout.isTTY ? (state) => progress.update(`Calculating sizes... ${state.current}/${state.total}`) : null
  );
  if (process.stdout.isTTY && entries.length) progress.complete(`Size calculation complete. ${entries.length}/${entries.length}`);

  if (!entries.length) {
    const message = 'No node_modules folders found.';
    console.log(style(message, ANSI.green));
    if (scan.skipped.length) console.log(style(`Skipped ${scan.skipped.length} inaccessible folder(s) while scanning.`, ANSI.yellow));
    return { ok: true, cancelled: false, message };
  }

  if (!interactiveSelection) printNodeModulesEntries(rootDir, entries, scan.skipped);

  const selection = await resolveNodeModulesSelection(entries, { ...options, rootDir });

  if (selection.cancelled) { console.log('Operation cancelled.'); return { ok: true, cancelled: true, message: 'node_modules cleanup cancelled.' }; }

  const selectedEntries = selection.indices.map((i) => entries[i]);
  if (!selectedEntries.length) { console.log(style('No node_modules folders selected.', ANSI.yellow)); return { ok: true, cancelled: true, message: 'No node_modules folders selected.' }; }

  const selectedKb = selectedEntries.reduce((sum, e) => sum + e.sizeKb, 0);
  console.log(style(`Selected ${selectedEntries.length} folder(s) | Approx size: ${formatSizeFromKb(selectedKb)}`, ANSI.yellow));

  if (!yes) {
    const confirmed = await askConfirmation('Delete selected node_modules folders? (y/N): ');
    if (!confirmed) { console.log('Operation cancelled.'); return { ok: true, cancelled: true, message: 'node_modules cleanup cancelled.' }; }
  }

  const results = removeNodeModulesDirectories(selectedEntries);
  let reclaimedKb = 0;

  for (const result of results) {
    if (result.ok) { reclaimedKb += result.entry.sizeKb; console.log(style(`Deleted: ${result.entry.relativePath} (${formatSizeFromKb(result.entry.sizeKb)})`, ANSI.green)); }
    else console.log(style(`Failed: ${result.entry.relativePath} (${result.error.message})`, ANSI.red));
  }

  const failures = results.filter((r) => !r.ok).length;
  const deletedCount = results.length - failures;
  const message = failures ? `Deleted ${deletedCount}/${results.length} node_modules folder(s).` : `Deleted ${deletedCount} node_modules folder(s), reclaimed about ${formatSizeFromKb(reclaimedKb)}.`;
  console.log(style(message, failures ? ANSI.yellow : ANSI.green));
  return { ok: failures === 0, cancelled: false, message };
}

module.exports = {
  scanNodeModulesDirectories,
  buildNodeModulesEntries,
  removeNodeModulesDirectories,
  parseNodeModulesSelection,
  cleanNodeModulesDirectories,
  getDirectorySizeKb
};
```

- [ ] **Step 4: Run tests — expect all pass**

```bash
node --test test/modules.test.js
```
Expected: `# pass 16`, `# fail 0`

- [ ] **Step 5: Commit**

```bash
git add lib/modules.js test/modules.test.js
git commit -m "refactor: extract lib/modules.js; add tests"
```

---

### Task 10: Create lib/commands.js

**Files:**
- Create: `lib/commands.js`

- [ ] **Step 1: Create lib/commands.js**

```js
'use strict';

const { run } = require('./shell');
const { collectProcesses, stopProcess, formatKillMode } = require('./processes');
const { loadTags, tagsForProcess } = require('./tags');
const { style, printList } = require('./format');
const { askConfirmation } = require('./prompt');
const { ANSI } = require('./constants');

function getOverview() {
  try {
    const processes = collectProcesses();
    const ports = new Set();
    for (const p of processes) for (const port of p.ports) ports.add(port);
    return { processCount: processes.length, portCount: ports.size, error: null };
  } catch (error) {
    return { processCount: 0, portCount: 0, error: error.message };
  }
}

async function killAllServers(options) {
  const signal = options.signal || 'SIGTERM';
  const force = options.force !== false;
  const sudo = Boolean(options.sudo);
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 1300;
  const yes = Boolean(options.yes);
  const processes = collectProcesses();
  const tags = loadTags().tags;

  if (!processes.length) { console.log('No active Node servers found.'); return { ok: true, cancelled: false, message: 'No active Node servers found.' }; }

  const pids = [...new Set(processes.map((p) => p.pid))];
  console.log(style(`Kill mode: ${formatKillMode({ signal, force, sudo })} | timeout=${timeoutMs}ms`, ANSI.yellow));
  printList(processes, tags);

  if (!yes) {
    const confirmed = await askConfirmation(`Kill ${pids.length} active server(s)? (y/N): `);
    if (!confirmed) { console.log('Operation cancelled.'); return { ok: true, cancelled: true, message: 'Operation cancelled.' }; }
  }

  const results = [];
  for (const pid of pids) results.push(await stopProcess(pid, { signal, force, sudo, timeoutMs }));

  for (const result of results) {
    if (result.ok) console.log(style(`PID ${result.pid}: ${result.status === 'forced-stop' ? 'ok (forced)' : 'ok'}`, ANSI.green));
    else console.log(style(`PID ${result.pid}: ${result.status}`, ANSI.red));
  }

  const failures = results.filter((r) => !r.ok).length;
  const successCount = results.length - failures;
  const message = failures ? `Stopped ${successCount}/${results.length} server(s).` : `Stopped ${results.length} server(s).`;
  console.log(failures ? style(message, ANSI.yellow) : style(message, ANSI.green));
  return { ok: failures === 0, cancelled: false, message };
}

async function cleanPackageCaches(options) {
  const yes = Boolean(options.yes);

  if (!yes) {
    const confirmed = await askConfirmation('Clean npm and pnpm caches? (y/N): ');
    if (!confirmed) { console.log('Operation cancelled.'); return { ok: true, cancelled: true, message: 'Operation cancelled.' }; }
  }

  const lines = [];
  let failed = false;

  const npmVersion = run('npm', ['--version']);
  if (npmVersion.error || npmVersion.code !== 0) { lines.push(style('npm: not found, skipped.', ANSI.yellow)); }
  else {
    const npmClean = run('npm', ['cache', 'clean', '--force']);
    if (npmClean.ok) lines.push(style('npm: cache cleaned.', ANSI.green));
    else { failed = true; lines.push(style(`npm: failed (${npmClean.stderr.trim() || npmClean.error?.message || 'unknown error'}).`, ANSI.red)); }
  }

  const pnpmVersion = run('pnpm', ['--version']);
  if (pnpmVersion.error || pnpmVersion.code !== 0) { lines.push(style('pnpm: not found, skipped.', ANSI.yellow)); }
  else {
    const pnpmPrune = run('pnpm', ['store', 'prune']);
    if (pnpmPrune.ok) lines.push(style('pnpm: store pruned.', ANSI.green));
    else { failed = true; lines.push(style(`pnpm: failed (${pnpmPrune.stderr.trim() || pnpmPrune.error?.message || 'unknown error'}).`, ANSI.red)); }
  }

  for (const line of lines) console.log(line);
  const message = failed ? 'Cache clean finished with errors.' : 'Cache clean completed.';
  console.log(failed ? style(message, ANSI.yellow) : style(message, ANSI.green));
  return { ok: !failed, cancelled: false, message };
}

module.exports = { getOverview, killAllServers, cleanPackageCaches };
```

- [ ] **Step 2: Verify it loads**

```bash
node -e "const c = require('./lib/commands'); console.log(typeof c.getOverview, typeof c.killAllServers);"
```
Expected: `function function`

- [ ] **Step 3: Commit**

```bash
git add lib/commands.js
git commit -m "refactor: extract lib/commands.js"
```

---

### Task 11: Create lib/tui.js

**Files:**
- Create: `lib/tui.js`

- [ ] **Step 1: Create lib/tui.js**

```js
'use strict';

const readline = require('node:readline');
const { ANSI, PROJECT_NAME } = require('./constants');
const { style, clearScreen, padLeft, padRight, formatMb, truncate, printBrandHeader } = require('./format');
const { collectProcesses, stopProcess, formatKillMode } = require('./processes');
const { loadTags, saveTags, tagsForProcess, isValidTag } = require('./tags');
const { killAllServers, cleanPackageCaches, getOverview } = require('./commands');
const { cleanNodeModulesDirectories } = require('./modules');
const { askLine } = require('./prompt');

function buildLiveTableLines(processes, tags, selectedIndex, width) {
  const minWidth = Math.max(width, 80);
  const header = ['SEL', 'PID', 'PORTS', 'TAGS', 'CPU%', 'RAM', 'UPTIME', 'COMMAND'];
  const colSizes = [3, 6, 12, 14, 6, 8, 10];
  const occupied = colSizes.reduce((sum, s) => sum + s, 0) + (header.length - 1);
  const commandWidth = Math.max(15, minWidth - occupied - 2);

  const lines = [];
  lines.push([
    padRight(header[0], colSizes[0]),
    padRight(header[1], colSizes[1]),
    padRight(header[2], colSizes[2]),
    padRight(header[3], colSizes[3]),
    padRight(header[4], colSizes[4]),
    padRight(header[5], colSizes[5]),
    padRight(header[6], colSizes[6]),
    padRight(header[7], commandWidth)
  ].join(' '));
  lines.push('-'.repeat(Math.min(minWidth, occupied + commandWidth + 2)));

  if (!processes.length) { lines.push('No Node processes are currently listening on ports.'); return lines; }

  for (let i = 0; i < processes.length; i += 1) {
    const p = processes[i];
    const isSelected = i === selectedIndex;
    const row = [
      padRight(isSelected ? '>' : ' ', colSizes[0]),
      padLeft(p.pid, colSizes[1]),
      padRight(p.ports.join(','), colSizes[2]),
      padRight(tagsForProcess(p, tags).join(',') || '-', colSizes[3]),
      padLeft(Number.isFinite(p.cpu) ? p.cpu.toFixed(1) : '-', colSizes[4]),
      padLeft(`${formatMb(p.rssKb)}M`, colSizes[5]),
      padRight(p.uptime, colSizes[6]),
      padRight(truncate(p.command || p.name, commandWidth), commandWidth)
    ].join(' ');
    lines.push(isSelected ? `\x1b[7m${row}\x1b[0m` : row);
  }

  return lines;
}

async function runLiveDashboard(options = {}) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Live mode requires a TTY terminal.');

  const exitOnEmpty = Boolean(options.exitOnEmpty);
  const intervalMs = Number.isFinite(options.intervalMs) && options.intervalMs > 0 ? options.intervalMs : 1200;
  const state = {
    processes: [], tags: loadTags().tags, selectedIndex: 0,
    autoRefresh: true, refreshing: false, prompting: false, busy: false, status: 'Initializing...'
  };

  const setStatus = (msg) => { state.status = msg; };

  const refreshData = () => {
    if (state.refreshing || state.prompting) return;
    state.refreshing = true;
    const selectedPid = state.processes[state.selectedIndex] ? state.processes[state.selectedIndex].pid : null;
    try {
      state.processes = collectProcesses();
      state.tags = loadTags().tags;
      if (!state.processes.length) { state.selectedIndex = 0; }
      else if (selectedPid) {
        const nextIndex = state.processes.findIndex((p) => p.pid === selectedPid);
        state.selectedIndex = nextIndex >= 0 ? nextIndex : Math.min(state.selectedIndex, state.processes.length - 1);
      } else {
        state.selectedIndex = Math.min(state.selectedIndex, state.processes.length - 1);
      }
    } finally { state.refreshing = false; }
  };

  const render = () => {
    const width = process.stdout.columns || 120;
    const now = new Date().toLocaleTimeString('en-US', { hour12: false });
    const lines = [
      '\x1b[2J\x1b[H',
      style(`${PROJECT_NAME} Live`, ANSI.bold, ANSI.cyan),
      style(`Time: ${now} | Auto refresh: ${state.autoRefresh ? 'ON' : 'OFF'} | Processes: ${state.processes.length}`, ANSI.dim),
      '',
      ...buildLiveTableLines(state.processes, state.tags, state.selectedIndex, width),
      '',
      `Status: ${state.status}`,
      style('Controls: Up/Down move | t tag | u untag | k smart/force/sudo kill | r refresh | a auto | q quit', ANSI.dim)
    ];
    process.stdout.write(lines.join('\n'));
  };

  const withPrompt = async (promptFn) => {
    state.prompting = true;
    process.stdout.write('\x1b[?25h');
    process.stdin.setRawMode(false);
    try { return await promptFn(); }
    finally {
      process.stdin.resume();
      process.stdin.setRawMode(true);
      process.stdout.write('\x1b[?25l');
      state.prompting = false;
      refreshData();
      render();
    }
  };

  let timer = null;
  let closed = false;
  let resolveExit = null;
  let exitReason = 'quit';

  const maybeExitOnEmpty = () => {
    if (!exitOnEmpty || closed || state.processes.length > 0) return false;
    setStatus('No active Node processes. Returning to menu...');
    render();
    cleanup('empty');
    return true;
  };

  const cleanup = (reason = 'quit') => {
    if (closed) return;
    exitReason = reason;
    closed = true;
    if (timer) clearInterval(timer);
    process.stdin.off('keypress', onKeypress);
    process.stdout.write('\x1b[?25h\n');
    process.stdin.setRawMode(false);
    process.stdin.pause();
    if (resolveExit) resolveExit(exitReason);
  };

  const tagSelected = async () => {
    const selected = state.processes[state.selectedIndex];
    if (!selected) { setStatus('No process selected.'); render(); return; }
    const tagName = await withPrompt(() => askLine(`\nNew tag for PID ${selected.pid} (empty cancels): `));
    if (!tagName) { setStatus('Tag cancelled.'); return; }
    if (!isValidTag(tagName)) { setStatus('Invalid tag. Use letters, numbers, period, dash, and underscore.'); return; }
    const tagsData = loadTags();
    tagsData.tags[tagName] = { type: 'pid', value: selected.pid, updatedAt: new Date().toISOString() };
    saveTags(tagsData);
    state.tags = tagsData.tags;
    setStatus(`Tag saved: ${tagName} -> pid:${selected.pid}`);
  };

  const untagSelected = async () => {
    const selected = state.processes[state.selectedIndex];
    if (!selected) { setStatus('No process selected.'); render(); return; }
    const availableTags = tagsForProcess(selected, state.tags);
    if (!availableTags.length) { setStatus('This process has no tags.'); render(); return; }
    const input = await withPrompt(() => askLine(`\nTag to delete [${availableTags.join(', ')}]: `));
    if (!input) { setStatus('Untag cancelled.'); return; }
    if (!availableTags.includes(input)) { setStatus(`Tag ${input} is not attached to this process.`); return; }
    const tagsData = loadTags();
    delete tagsData.tags[input];
    saveTags(tagsData);
    state.tags = tagsData.tags;
    setStatus(`Tag deleted: ${input}`);
  };

  const killSelected = async () => {
    const selected = state.processes[state.selectedIndex];
    if (!selected) { setStatus('No process selected.'); render(); return; }
    const mode = (await withPrompt(() => askLine(`\nKill PID ${selected.pid} mode [Enter]=smart | f=force | s=sudo smart | x=cancel: `))).toLowerCase();
    if (mode === 'x' || mode === 'q') { setStatus('Kill cancelled.'); return; }
    let killOptions = { signal: 'SIGTERM', force: true, sudo: false };
    if (mode === 'f') killOptions = { signal: 'SIGKILL', force: false, sudo: false };
    else if (mode === 's') killOptions = { signal: 'SIGTERM', force: true, sudo: true };
    state.busy = true;
    setStatus(`Stopping PID ${selected.pid} (${formatKillMode(killOptions)})...`);
    render();
    let result;
    try { result = await stopProcess(selected.pid, killOptions); }
    finally { state.busy = false; }
    if (closed) return;
    if (result.ok) { setStatus(`PID ${selected.pid} stopped${result.status === 'forced-stop' ? ' (forced)' : ''}.`); refreshData(); maybeExitOnEmpty(); return; }
    setStatus(`Failed to stop PID ${selected.pid}: ${result.status}`);
  };

  const onKeypress = async (_str, key) => {
    try {
      if (state.prompting || !key) return;
      if ((key.ctrl && key.name === 'c') || key.name === 'q') { cleanup(); return; }
      if (state.busy) return;
      if (key.name === 'up') { if (state.processes.length) state.selectedIndex = Math.max(0, state.selectedIndex - 1); render(); return; }
      if (key.name === 'down') { if (state.processes.length) state.selectedIndex = Math.min(state.processes.length - 1, state.selectedIndex + 1); render(); return; }
      if (key.name === 'r') { refreshData(); if (maybeExitOnEmpty()) return; setStatus('Manual refresh complete.'); render(); return; }
      if (key.name === 'a') { state.autoRefresh = !state.autoRefresh; setStatus(`Auto refresh ${state.autoRefresh ? 'enabled' : 'paused'}.`); render(); return; }
      if (key.name === 't') { await tagSelected(); render(); return; }
      if (key.name === 'u') { await untagSelected(); render(); return; }
      if (key.name === 'k') { await killSelected(); if (closed) return; render(); }
    } catch (error) { setStatus(`Error: ${error.message}`); render(); }
  };

  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('keypress', onKeypress);
  process.stdout.write('\x1b[?25l');
  const exitPromise = new Promise((resolve) => { resolveExit = resolve; });
  refreshData();
  if (maybeExitOnEmpty()) return await exitPromise;
  setStatus('Live mode active.');
  render();
  timer = setInterval(() => {
    if (!state.autoRefresh || state.prompting || state.busy) return;
    refreshData();
    if (maybeExitOnEmpty()) return;
    render();
  }, intervalMs);
  return await exitPromise;
}

async function runMainMenu() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Menu mode requires a TTY terminal.');

  let status = 'Ready.';

  while (true) {
    const overview = getOverview();
    const action = await chooseMainMenuAction(overview, status);

    if (action === 'list') {
      const liveExitReason = await runLiveDashboard({ exitOnEmpty: true });
      status = liveExitReason === 'empty' ? 'No active Node processes. Returned to menu.' : 'Returned from live dashboard.';
      continue;
    }
    if (action === 'clean-all') {
      clearScreen();
      printBrandHeader([style('\nAction: Clean all active ports/servers', ANSI.bold, ANSI.blue), '']);
      const mode = (await askLine('Mode: [Enter]=smart | f=force (SIGKILL) | s=sudo smart | x=cancel: ')).toLowerCase();
      if (mode === 'x' || mode === 'q') { status = 'Clean all cancelled.'; continue; }
      let killOptions = { signal: 'SIGTERM', force: true, sudo: false, yes: false };
      if (mode === 'f') killOptions = { signal: 'SIGKILL', force: false, sudo: false, yes: false };
      else if (mode === 's') killOptions = { signal: 'SIGTERM', force: true, sudo: true, yes: false };
      const result = await killAllServers(killOptions);
      status = result.message;
      await askLine('\nPress Enter to return to the menu...');
      continue;
    }
    if (action === 'cache-clean') {
      clearScreen();
      printBrandHeader([style('\nAction: Clean npm/pnpm cache', ANSI.bold, ANSI.blue), '']);
      const result = await cleanPackageCaches({ yes: false });
      status = result.message;
      await askLine('\nPress Enter to return to the menu...');
      continue;
    }
    if (action === 'modules-clean') {
      clearScreen();
      printBrandHeader([style('\nAction: Clean node_modules folders', ANSI.bold, ANSI.blue), '']);
      const defaultRoot = process.cwd();
      const rootDirInput = await askLine(`Root directory [${defaultRoot}]: `);
      const rootDir = rootDirInput || defaultRoot;
      try {
        const result = await cleanNodeModulesDirectories({ rootDir, yes: false });
        status = result.message;
      } catch (error) { status = `node_modules cleanup failed: ${error.message}`; }
      await askLine('\nPress Enter to return to the menu...');
      continue;
    }
    if (action === 'quit') { clearScreen(); printBrandHeader([style('\nGoodbye.', ANSI.dim)]); return; }
  }
}

async function chooseMainMenuAction(overview, status) {
  const menuItems = [
    { id: 'list', label: 'List active ports' },
    { id: 'clean-all', label: 'Clean all active ports/servers' },
    { id: 'cache-clean', label: 'Clean npm/pnpm cache' },
    { id: 'modules-clean', label: 'Clean node_modules folders' },
    { id: 'quit', label: 'Quit' }
  ];

  let selectedIndex = 0;
  let resolveSelection = null;
  let settled = false;
  const done = (result) => { if (settled) return; settled = true; resolveSelection(result); };

  return new Promise((resolve) => {
    resolveSelection = resolve;
    const cleanup = () => {
      process.stdin.off('keypress', onKeypress);
      process.stdout.write('\x1b[?25h');
      process.stdin.setRawMode(false);
      process.stdin.pause();
    };
    const render = () => {
      clearScreen();
      printBrandHeader();
      console.log('');
      if (overview.error) console.log(style(`Overview unavailable: ${overview.error}`, ANSI.red));
      else console.log(style(`Active servers: ${overview.processCount} | Active ports: ${overview.portCount}`, ANSI.yellow));
      console.log('');
      for (let i = 0; i < menuItems.length; i += 1) {
        const item = menuItems[i];
        const line = `${i + 1}. ${item.label}`;
        console.log(i === selectedIndex ? style(`> ${line}`, ANSI.bold) : `  ${line}`);
      }
      console.log('');
      console.log(`${style('Info', ANSI.bold)}: ${status}`);
      console.log(style(`Controls: Up/Down move | Enter select | 1-${menuItems.length} direct | q quit`, ANSI.dim));
    };
    const onKeypress = (_str, key) => {
      if (!key) return;
      if ((key.ctrl && key.name === 'c') || key.name === 'q') { cleanup(); done('quit'); return; }
      if (key.name === 'up' || key.name === 'k') { selectedIndex = (selectedIndex - 1 + menuItems.length) % menuItems.length; render(); return; }
      if (key.name === 'down' || key.name === 'j') { selectedIndex = (selectedIndex + 1) % menuItems.length; render(); return; }
      if (key.name === 'return' || key.name === 'enter') { cleanup(); done(menuItems[selectedIndex].id); return; }
      const number = Number(key.sequence);
      if (Number.isInteger(number) && number >= 1 && number <= menuItems.length) { cleanup(); done(menuItems[number - 1].id); }
    };
    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKeypress);
    process.stdout.write('\x1b[?25l');
    render();
  });
}

module.exports = { runLiveDashboard, runMainMenu };
```

- [ ] **Step 2: Verify it loads**

```bash
node -e "const t = require('./lib/tui'); console.log(typeof t.runLiveDashboard, typeof t.runMainMenu);"
```
Expected: `function function`

- [ ] **Step 3: Commit**

```bash
git add lib/tui.js
git commit -m "refactor: extract lib/tui.js"
```

---

### Task 12: Create lib/cli.js + replace bin/nodeporter.js

**Files:**
- Create: `lib/cli.js`
- Modify: `bin/nodeporter.js`

- [ ] **Step 1: Create lib/cli.js**

```js
'use strict';

const { collectProcesses, resolveTargetOrTag, resolveNumericTarget } = require('./processes');
const { loadTags, saveTags, isValidTag, tagsForProcess } = require('./tags');
const { printList, printInfo, printHelp, style, table } = require('./format');
const { parseKillOptions, parseYesOnly, parseNodeModulesCleanOptions, parseLiveOptions } = require('./args');
const { killAllServers, cleanPackageCaches } = require('./commands');
const { cleanNodeModulesDirectories } = require('./modules');
const { runMainMenu, runLiveDashboard } = require('./tui');
const { stopProcess, formatKillMode } = require('./processes');
const { askConfirmation } = require('./prompt');
const { PROJECT_NAME, PROJECT_VERSION, ANSI } = require('./constants');

async function main() {
  const explicitCommand = process.argv[2];
  const command = explicitCommand || (process.stdout.isTTY ? 'menu' : 'list');
  const args = process.argv.slice(3);

  if (command === '--version' || command === '-v') {
    console.log(`${PROJECT_NAME} ${PROJECT_VERSION}`);
    return;
  }

  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp(0);
  }

  if (command === 'menu') { await runMainMenu(); return; }

  if (command === 'live') {
    const liveOptions = parseLiveOptions(args);
    await runLiveDashboard(liveOptions);
    return;
  }

  if (command === 'list') {
    const processes = collectProcesses();
    const tags = loadTags().tags;
    if (!args[0]) { printList(processes, tags); return; }
    const resolved = resolveTargetOrTag(args[0], processes, tags);
    if (!resolved) throw new Error('Could not resolve that target/tag in active processes.');
    printList(processes.filter((p) => resolved.pids.includes(p.pid)), tags);
    return;
  }

  if (command === 'info') {
    const target = args[0];
    if (!target) throw new Error('Missing target: nodeporter info <pid|port|tag>');
    const processes = collectProcesses();
    const tags = loadTags().tags;
    const resolved = resolveTargetOrTag(target, processes, tags);
    if (!resolved) throw new Error('Could not resolve that target/tag in active processes.');
    printInfo(processes.filter((p) => resolved.pids.includes(p.pid)), tags);
    return;
  }

  if (command === 'tag') {
    const [targetInput, tagName] = args;
    if (!targetInput || !tagName) throw new Error('Usage: nodeporter tag <pid|port|pid:123|port:3000> <tag>');
    if (!isValidTag(tagName)) throw new Error('Invalid tag. Use only letters, numbers, period, dash, and underscore.');
    const processes = collectProcesses();
    const target = resolveNumericTarget(targetInput, processes);
    if (!target) throw new Error('Could not resolve that PID/port in active processes.');
    const tagsData = loadTags();
    tagsData.tags[tagName] = { type: target.type, value: target.value, updatedAt: new Date().toISOString() };
    saveTags(tagsData);
    console.log(`Tag saved: ${tagName} -> ${target.type}:${target.value}`);
    return;
  }

  if (command === 'untag') {
    const tagName = args[0];
    if (!tagName) throw new Error('Usage: nodeporter untag <tag>');
    const tagsData = loadTags();
    if (!tagsData.tags[tagName]) throw new Error(`Tag does not exist: ${tagName}`);
    delete tagsData.tags[tagName];
    saveTags(tagsData);
    console.log(`Tag deleted: ${tagName}`);
    return;
  }

  if (command === 'tags') {
    const clean = args.includes('--clean');
    const tags = loadTags().tags;
    const names = Object.keys(tags).sort();

    if (clean) {
      const processes = collectProcesses();
      let removed = 0;
      for (const name of names) {
        const target = tags[name];
        const isActive = target.type === 'pid'
          ? processes.some((p) => p.pid === Number(target.value))
          : processes.some((p) => p.ports.includes(Number(target.value)));
        if (!isActive) { delete tags[name]; removed += 1; }
      }
      const tagsData = loadTags();
      tagsData.tags = tags;
      saveTags(tagsData);
      console.log(removed > 0 ? style(`Removed ${removed} stale tag(s).`, ANSI.green) : style('No stale tags found.', ANSI.yellow));
      return;
    }

    if (!names.length) { console.log('No saved tags found.'); return; }
    const processes = collectProcesses();
    const rows = names.map((name) => {
      const target = tags[name];
      const activePids = target.type === 'pid'
        ? processes.filter((p) => p.pid === Number(target.value)).map((p) => p.pid)
        : processes.filter((p) => p.ports.includes(Number(target.value))).map((p) => p.pid);
      return { tag: name, target: `${target.type}:${target.value}`, active: activePids.length ? 'yes' : 'no', pids: activePids.join(',') || '-', updated: target.updatedAt || '-' };
    });
    console.log(table(rows, [
      { key: 'tag', title: 'TAG' },
      { key: 'target', title: 'TARGET' },
      { key: 'active', title: 'ACTIVE' },
      { key: 'pids', title: 'PIDS' },
      { key: 'updated', title: 'UPDATED AT' }
    ]));
    return;
  }

  if (command === 'kill') {
    const options = parseKillOptions(args);
    if (!options.target) throw new Error('Usage: nodeporter kill <pid|port|tag> [--signal=SIGTERM] [--force|--no-force] [--timeout=1300] [--sudo] [--yes]');
    const processes = collectProcesses();
    const tags = loadTags().tags;
    const resolved = resolveTargetOrTag(options.target, processes, tags);
    if (!resolved) throw new Error('Could not resolve that target/tag in active processes.');
    const targetProcesses = processes.filter((p) => resolved.pids.includes(p.pid));
    if (!targetProcesses.length) throw new Error('No active processes found for that target/tag.');
    console.log(`Kill mode: ${formatKillMode(options)} | timeout=${options.timeoutMs}ms`);
    printList(targetProcesses, tags);
    if (!options.yes) {
      const confirmed = await askConfirmation('Confirm kill? (y/N): ');
      if (!confirmed) { console.log('Operation cancelled.'); return; }
    }
    const results = [];
    for (const pid of resolved.pids) results.push(await stopProcess(pid, options));
    for (const result of results) {
      if (result.ok) console.log(`PID ${result.pid}: ${result.status === 'forced-stop' ? 'ok (forced)' : 'ok'}`);
      else console.log(`PID ${result.pid}: ${result.status}`);
    }
    return;
  }

  if (command === 'kill-all') {
    const options = parseKillOptions(args, { allowTarget: false });
    await killAllServers(options);
    return;
  }

  if (command === 'cache-clean') {
    const options = parseYesOnly(args);
    await cleanPackageCaches(options);
    return;
  }

  if (command === 'modules-clean') {
    const options = parseNodeModulesCleanOptions(args);
    await cleanNodeModulesDirectories(options);
    return;
  }

  printHelp(1);
}

module.exports = { main };
```

- [ ] **Step 2: Replace bin/nodeporter.js**

```js
#!/usr/bin/env node
'use strict';
require('../lib/cli').main().catch((err) => { console.error(`Error: ${err.message}`); process.exit(1); });
```

- [ ] **Step 3: Smoke test — verify basic commands work**

```bash
node bin/nodeporter.js --version
```
Expected: `NodePorter 0.1.0`

```bash
node bin/nodeporter.js list
```
Expected: either a list of Node processes or "No Node processes are currently listening on ports."

```bash
node bin/nodeporter.js help
```
Expected: usage text printed.

- [ ] **Step 4: Run full test suite**

```bash
node --test 'test/**/*.test.js'
```
Expected: all tests pass, `# fail 0`

- [ ] **Step 5: Commit**

```bash
git add lib/cli.js bin/nodeporter.js
git commit -m "refactor: extract lib/cli.js; replace bin/nodeporter.js with 3-line entry point"
```

---

### Task 13: Feature — yarn and bun support in cache-clean

**Files:**
- Modify: `lib/constants.js` (add yarn/bun fallbacks)
- Modify: `lib/commands.js` (add yarn/bun cache clean)

- [ ] **Step 1: Add yarn and bun to COMMAND_FALLBACKS in lib/constants.js**

In `lib/constants.js`, update `COMMAND_FALLBACKS`:

```js
const COMMAND_FALLBACKS = {
  lsof: ['/usr/sbin/lsof', '/usr/bin/lsof'],
  ps: ['/bin/ps', '/usr/bin/ps'],
  npm: ['/opt/homebrew/bin/npm', '/usr/local/bin/npm'],
  pnpm: ['/opt/homebrew/bin/pnpm', '/usr/local/bin/pnpm'],
  yarn: ['/opt/homebrew/bin/yarn', '/usr/local/bin/yarn'],
  bun: ['/opt/homebrew/bin/bun', '/usr/local/bin/bun'],
  du: ['/usr/bin/du', '/bin/du'],
  sudo: ['/usr/bin/sudo', '/opt/homebrew/bin/sudo'],
  kill: ['/bin/kill', '/usr/bin/kill']
};
```

- [ ] **Step 2: Update cleanPackageCaches in lib/commands.js**

Add after the pnpm block (before the final `for` loop that logs lines):

```js
  const yarnVersion = run('yarn', ['--version']);
  if (yarnVersion.error || yarnVersion.code !== 0) { lines.push(style('yarn: not found, skipped.', ANSI.yellow)); }
  else {
    const yarnClean = run('yarn', ['cache', 'clean']);
    if (yarnClean.ok) lines.push(style('yarn: cache cleaned.', ANSI.green));
    else { failed = true; lines.push(style(`yarn: failed (${yarnClean.stderr.trim() || yarnClean.error?.message || 'unknown error'}).`, ANSI.red)); }
  }

  const bunVersion = run('bun', ['--version']);
  if (bunVersion.error || bunVersion.code !== 0) { lines.push(style('bun: not found, skipped.', ANSI.yellow)); }
  else {
    const bunClean = run('bun', ['pm', 'cache', 'rm']);
    if (bunClean.ok) lines.push(style('bun: cache cleared.', ANSI.green));
    else { failed = true; lines.push(style(`bun: failed (${bunClean.stderr.trim() || bunClean.error?.message || 'unknown error'}).`, ANSI.red)); }
  }
```

Also update the confirmation message in `cleanPackageCaches` from:
```js
const confirmed = await askConfirmation('Clean npm and pnpm caches? (y/N): ');
```
to:
```js
const confirmed = await askConfirmation('Clean npm, pnpm, yarn, and bun caches? (y/N): ');
```

- [ ] **Step 3: Smoke test**

```bash
node bin/nodeporter.js cache-clean --yes
```
Expected: npm and pnpm lines appear; yarn and bun show "not found, skipped" if absent.

- [ ] **Step 4: Commit**

```bash
git add lib/constants.js lib/commands.js
git commit -m "feat: add yarn and bun support to cache-clean"
```

---

### Task 14: Feature — --version flag + update printHelp

**Files:**
- Modify: `lib/format.js` (update printHelp)

The `--version` flag is already handled in `lib/cli.js` (Task 12). This task updates `printHelp` to document it and the other new options.

- [ ] **Step 1: Update printHelp in lib/format.js**

Replace the `printHelp` function body with:

```js
function printHelp(exitCode = 0) {
  console.log(`${PROJECT_NAME} v${PROJECT_VERSION}

Usage:
  nodeporter menu
  nodeporter live [--interval=1200]
  nodeporter list
  nodeporter list <pid|port|tag>
  nodeporter info <pid|port|tag>
  nodeporter tag <pid|port|pid:123|port:3000> <tag>
  nodeporter untag <tag>
  nodeporter tags [--clean]
  nodeporter kill <pid|port|tag> [--signal=SIGTERM] [--force|--no-force] [--timeout=1300] [--sudo] [--yes]
  nodeporter kill-all [--signal=SIGTERM] [--force|--no-force] [--timeout=1300] [--sudo] [--yes]
  nodeporter cache-clean [--yes]
  nodeporter modules-clean [directory] [--path=<dir>] [--all|--select=1,3-5] [--yes]
  nodeporter --version
  nodeporter help

Notes:
  - Tags are stored in: ${TAG_FILE}
  - A bare number is treated as PID if present, otherwise as a port.
  - modules-clean scans recursively for node_modules in a directory tree.
  - Use --path=<dir> to specify the root directory for modules-clean.
  - Use tags --clean to remove stale tags pointing to inactive processes.
  - modules-clean selector controls: Up/Down move, Space toggle, Enter confirm, q cancel.
  - Menu mode is the default when running in a TTY terminal.
  - Kill defaults to smart mode (SIGTERM, then SIGKILL fallback if still alive).
  - Use --sudo to run kill via sudo for permission-protected processes.
  - live --interval=<ms> sets the auto-refresh interval (default: 1200ms).
`);
  process.exit(exitCode);
}
```

- [ ] **Step 2: Verify --version works**

```bash
node bin/nodeporter.js --version
node bin/nodeporter.js -v
```
Expected: `NodePorter 0.1.0`

- [ ] **Step 3: Verify help shows new options**

```bash
node bin/nodeporter.js help | grep -E "version|interval|clean|path"
```
Expected: lines showing `--version`, `--interval`, `--clean`, `--path=`

- [ ] **Step 4: Run full test suite to confirm no regressions**

```bash
node --test 'test/**/*.test.js'
```
Expected: `# fail 0`

- [ ] **Step 5: Commit**

```bash
git add lib/format.js
git commit -m "feat: add --version flag; document --interval, --path=, tags --clean in help"
```

---

### Task 15: Update README.md

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Add --version to Commands section in README.md**

In the `## Commands` section, add:

```bash
nodeporter --version
nodeporter -v
```

- [ ] **Step 2: Add --interval to live command**

Update the live line:

```bash
nodeporter live
nodeporter live --interval=2000
```

- [ ] **Step 3: Add --path= and tags --clean to Commands section**

```bash
nodeporter tags --clean
nodeporter modules-clean ~/projects --path=~/projects
```

- [ ] **Step 4: Add npm install option to Quick Start**

In the `## Quick Start` section, add after the curl installer block:

```markdown
### npm

```bash
npm install -g nodeporter
```
```

- [ ] **Step 5: Verify README renders correctly**

```bash
node -e "require('node:fs').readFileSync('README.md', 'utf8').split('\n').slice(0,5).forEach(l => console.log(l));"
```
Expected: first 5 lines of README printed without error.

- [ ] **Step 6: Commit**

```bash
git add README.md
git commit -m "docs: document --version, --interval, --path=, tags --clean, npm install"
```
