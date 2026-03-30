#!/usr/bin/env node
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');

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
    if (!candidate || seen.has(candidate)) {
      return;
    }
    seen.add(candidate);
    candidates.push(candidate);
  };

  for (const dir of String(process.env.PATH || '').split(':')) {
    if (!dir) {
      continue;
    }

    pushCandidate(path.join(dir, cmd));
  }

  for (const fallback of (COMMAND_FALLBACKS[cmd] || [])) {
    pushCandidate(fallback);
  }

  for (const candidate of candidates) {
    if (canExecute(candidate)) {
      return candidate;
    }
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

function signalToToken(signal) {
  if (!signal) {
    return 'TERM';
  }

  return signal.startsWith('SIG') ? signal.slice(3) : signal;
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error && error.code === 'ESRCH') {
      return false;
    }
    return true;
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitForProcessExit(pid, timeoutMs = 1300) {
  const pollingMs = 110;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) {
      return true;
    }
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
      if (error && error.code === 'ESRCH') {
        return { ok: true, status: 'already-exited' };
      }
      return { ok: false, error };
    }
  }

  const token = signalToToken(signal);
  const sudoResult = runInherit('sudo', ['kill', `-${token}`, String(pid)]);

  if (sudoResult.ok) {
    return { ok: true, status: 'sent' };
  }

  const baseMessage = sudoResult.error
    ? sudoResult.error.message
    : `sudo kill exited with code ${sudoResult.code}`;

  return {
    ok: false,
    error: new Error(baseMessage)
  };
}

function formatKillMode(options) {
  const parts = [options.signal || 'SIGTERM'];
  if (options.force) {
    parts.push('force');
  }
  if (options.sudo) {
    parts.push('sudo');
  }

  return parts.join(' + ');
}

async function stopProcess(pid, options = {}) {
  const signal = options.signal || 'SIGTERM';
  const force = options.force !== false;
  const sudo = Boolean(options.sudo);
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 1300;
  const attempts = [];

  const first = sendSignalToPid(pid, signal, sudo);
  if (!first.ok) {
    return { pid, ok: false, status: `error: ${first.error.message}`, attempts };
  }
  attempts.push({ signal, sudo });

  if (first.status === 'already-exited') {
    return { pid, ok: true, status: 'already-exited', attempts };
  }

  const exitedAfterPrimary = await waitForProcessExit(pid, timeoutMs);
  if (exitedAfterPrimary) {
    return { pid, ok: true, status: 'stopped', attempts };
  }

  if (!force || signal === 'SIGKILL') {
    return { pid, ok: false, status: 'still-running', attempts };
  }

  const fallback = sendSignalToPid(pid, 'SIGKILL', sudo);
  if (!fallback.ok) {
    return { pid, ok: false, status: `error: ${fallback.error.message}`, attempts };
  }
  attempts.push({ signal: 'SIGKILL', sudo });

  const exitedAfterForce = await waitForProcessExit(pid, timeoutMs);
  if (exitedAfterForce) {
    return { pid, ok: true, status: 'forced-stop', attempts };
  }

  return { pid, ok: false, status: 'still-running-after-force', attempts };
}

function style(text, ...styles) {
  if (!process.stdout.isTTY) {
    return text;
  }

  return `${styles.join('')}${text}${ANSI.reset}`;
}

function clearScreen() {
  if (process.stdout.isTTY) {
    process.stdout.write('\x1b[2J\x1b[H');
  }
}

function loadTags() {
  try {
    if (!fs.existsSync(TAG_FILE)) {
      return { version: 1, tags: {} };
    }

    const raw = fs.readFileSync(TAG_FILE, 'utf8');
    const parsed = JSON.parse(raw);

    if (!parsed || typeof parsed !== 'object' || !parsed.tags || typeof parsed.tags !== 'object') {
      return { version: 1, tags: {} };
    }

    return parsed;
  } catch (_error) {
    return { version: 1, tags: {} };
  }
}

function saveTags(data) {
  fs.writeFileSync(TAG_FILE, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function getNodeListeners() {
  const result = run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN']);

  if (!result.ok && result.error) {
    throw new Error(`Could not execute lsof: ${result.error.message}`);
  }

  if (!result.ok && result.code !== 1) {
    throw new Error(`lsof failed: ${result.stderr.trim() || 'unknown error'}`);
  }

  const lines = result.stdout.split('\n').slice(1).filter(Boolean);
  const processMap = new Map();

  for (const line of lines) {
    const portMatch = line.match(/:(\d+)\s+\(LISTEN\)\s*$/);
    if (!portMatch) {
      continue;
    }

    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) {
      continue;
    }

    const name = parts[0];
    const pid = Number(parts[1]);

    if (!Number.isInteger(pid) || !name.toLowerCase().includes('node')) {
      continue;
    }

    const port = Number(portMatch[1]);
    if (!Number.isInteger(port)) {
      continue;
    }

    if (!processMap.has(pid)) {
      processMap.set(pid, {
        pid,
        name,
        ports: new Set(),
        cpu: null,
        rssKb: null,
        uptime: '-',
        startedAt: '-',
        command: ''
      });
    }

    processMap.get(pid).ports.add(port);
  }

  return Array.from(processMap.values()).sort((a, b) => a.pid - b.pid);
}

function getPsInfo(pid) {
  const result = run('ps', ['-p', String(pid), '-o', '%cpu=,rss=,etime=,lstart=,command=']);
  if (!result.ok) {
    return null;
  }

  const line = result.stdout.trim();
  if (!line) {
    return null;
  }

  const parts = line.split(/\s+/);
  if (parts.length < 9) {
    return null;
  }

  const cpu = Number(parts[0]);
  const rssKb = Number(parts[1]);
  const uptime = parts[2] || '-';
  const startedAt = parts.slice(3, 8).join(' ');
  const command = parts.slice(8).join(' ');

  return {
    cpu: Number.isFinite(cpu) ? cpu : null,
    rssKb: Number.isFinite(rssKb) ? rssKb : null,
    uptime,
    startedAt,
    command
  };
}

function collectProcesses() {
  const processes = getNodeListeners();

  for (const processInfo of processes) {
    const psInfo = getPsInfo(processInfo.pid);
    if (!psInfo) {
      continue;
    }

    processInfo.cpu = psInfo.cpu;
    processInfo.rssKb = psInfo.rssKb;
    processInfo.uptime = psInfo.uptime;
    processInfo.startedAt = psInfo.startedAt;
    processInfo.command = psInfo.command;
  }

  return processes.map((item) => ({
    ...item,
    ports: Array.from(item.ports).sort((a, b) => a - b)
  }));
}

function formatMb(kb) {
  if (!Number.isFinite(kb)) {
    return '-';
  }

  return (kb / 1024).toFixed(1);
}

function truncate(value, maxLength) {
  if (!value || value.length <= maxLength) {
    return value || '-';
  }

  return `${value.slice(0, maxLength - 3)}...`;
}

function isValidTag(tag) {
  return /^[a-zA-Z0-9._-]+$/.test(tag);
}

function tagsForProcess(processInfo, tagMap) {
  const list = [];

  for (const [tag, target] of Object.entries(tagMap)) {
    if (!target || typeof target !== 'object') {
      continue;
    }

    if (target.type === 'pid' && Number(target.value) === processInfo.pid) {
      list.push(tag);
      continue;
    }

    if (target.type === 'port' && processInfo.ports.includes(Number(target.value))) {
      list.push(tag);
    }
  }

  return list.sort();
}

function table(rows, columns) {
  const widths = columns.map((column) => {
    const values = rows.map((row) => String(row[column.key] ?? ''));
    const maxCell = values.reduce((max, value) => Math.max(max, value.length), 0);
    return Math.max(column.title.length, maxCell);
  });

  const header = columns
    .map((column, index) => String(column.title).padEnd(widths[index], ' '))
    .join('  ');

  const divider = widths.map((width) => '-'.repeat(width)).join('  ');

  const body = rows.map((row) => columns
    .map((column, index) => {
      const raw = String(row[column.key] ?? '');
      if (column.align === 'right') {
        return raw.padStart(widths[index], ' ');
      }

      return raw.padEnd(widths[index], ' ');
    })
    .join('  '));

  return [header, divider, ...body].join('\n');
}

function resolveNumericTarget(input, processes) {
  const raw = String(input || '').trim();
  if (!raw) {
    return null;
  }

  let type;
  let value;

  if (raw.startsWith('pid:')) {
    type = 'pid';
    value = Number(raw.slice(4));
  } else if (raw.startsWith('port:')) {
    type = 'port';
    value = Number(raw.slice(5));
  } else if (/^\d+$/.test(raw)) {
    value = Number(raw);
    const matchPid = processes.some((processInfo) => processInfo.pid === value);
    type = matchPid ? 'pid' : 'port';
  } else {
    return null;
  }

  if (!Number.isInteger(value) || value <= 0) {
    return null;
  }

  if (type === 'pid') {
    const exists = processes.some((processInfo) => processInfo.pid === value);
    return exists ? { type, value } : null;
  }

  const portExists = processes.some((processInfo) => processInfo.ports.includes(value));
  return portExists ? { type, value } : null;
}

function filterByTarget(processes, target) {
  if (target.type === 'pid') {
    return processes.filter((processInfo) => processInfo.pid === target.value);
  }

  return processes.filter((processInfo) => processInfo.ports.includes(target.value));
}

function resolveTargetOrTag(input, processes, tags) {
  if (tags[input]) {
    const entry = tags[input];
    if (entry.type === 'pid') {
      return {
        source: `tag:${input}`,
        pids: processes
          .filter((processInfo) => processInfo.pid === Number(entry.value))
          .map((processInfo) => processInfo.pid),
        target: entry
      };
    }

    return {
      source: `tag:${input}`,
      pids: processes
        .filter((processInfo) => processInfo.ports.includes(Number(entry.value)))
        .map((processInfo) => processInfo.pid),
      target: entry
    };
  }

  const target = resolveNumericTarget(input, processes);
  if (!target) {
    return null;
  }

  return {
    source: `${target.type}:${target.value}`,
    pids: filterByTarget(processes, target).map((processInfo) => processInfo.pid),
    target
  };
}

function printList(processes, tags) {
  if (!processes.length) {
    console.log('No Node processes are currently listening on ports.');
    return;
  }

  const rows = processes.map((processInfo) => ({
    pid: processInfo.pid,
    ports: processInfo.ports.join(','),
    tags: tagsForProcess(processInfo, tags).join(',') || '-',
    cpu: Number.isFinite(processInfo.cpu) ? processInfo.cpu.toFixed(1) : '-',
    ram: formatMb(processInfo.rssKb),
    uptime: processInfo.uptime,
    start: processInfo.startedAt,
    command: truncate(processInfo.command || processInfo.name, 60)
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
  if (!processes.length) {
    console.log('No processes matched that target.');
    return;
  }

  for (const processInfo of processes) {
    const processTags = tagsForProcess(processInfo, tags);
    console.log(`PID: ${processInfo.pid}`);
    console.log(`Ports: ${processInfo.ports.join(', ')}`);
    console.log(`Tags: ${processTags.length ? processTags.join(', ') : '-'}`);
    console.log(`CPU: ${Number.isFinite(processInfo.cpu) ? `${processInfo.cpu.toFixed(2)}%` : '-'}`);
    console.log(`RAM: ${formatMb(processInfo.rssKb)} MB`);
    console.log(`Uptime: ${processInfo.uptime}`);
    console.log(`Started: ${processInfo.startedAt}`);
    console.log(`Command: ${processInfo.command || processInfo.name}`);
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

function parseKillOptions(args) {
  const options = {
    signal: 'SIGTERM',
    force: true,
    sudo: false,
    timeoutMs: 1300,
    yes: false,
    target: null
  };

  for (const arg of args) {
    if (arg === '--yes' || arg === '-y') {
      options.yes = true;
      continue;
    }

    if (arg.startsWith('--signal=')) {
      options.signal = arg.slice('--signal='.length).trim() || 'SIGTERM';
      continue;
    }

    if (arg === '--force') {
      options.force = true;
      continue;
    }

    if (arg === '--no-force') {
      options.force = false;
      continue;
    }

    if (arg === '--sudo') {
      options.sudo = true;
      continue;
    }

    if (arg.startsWith('--timeout=')) {
      const value = Number(arg.slice('--timeout='.length));
      if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`Invalid timeout: ${arg}`);
      }
      options.timeoutMs = value;
      continue;
    }

    if (!options.target) {
      options.target = arg;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function parseKillAllOptions(args) {
  const options = {
    signal: 'SIGTERM',
    force: true,
    sudo: false,
    timeoutMs: 1300,
    yes: false
  };

  for (const arg of args) {
    if (arg === '--yes' || arg === '-y') {
      options.yes = true;
      continue;
    }

    if (arg.startsWith('--signal=')) {
      options.signal = arg.slice('--signal='.length).trim() || 'SIGTERM';
      continue;
    }

    if (arg === '--force') {
      options.force = true;
      continue;
    }

    if (arg === '--no-force') {
      options.force = false;
      continue;
    }

    if (arg === '--sudo') {
      options.sudo = true;
      continue;
    }

    if (arg.startsWith('--timeout=')) {
      const value = Number(arg.slice('--timeout='.length));
      if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`Invalid timeout: ${arg}`);
      }
      options.timeoutMs = value;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function parseYesOnly(args) {
  const options = { yes: false };

  for (const arg of args) {
    if (arg === '--yes' || arg === '-y') {
      options.yes = true;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function parseNodeModulesCleanOptions(args) {
  const options = {
    rootDir: process.cwd(),
    yes: false,
    all: false,
    select: null
  };

  let hasRootDir = false;

  for (const arg of args) {
    if (arg === '--yes' || arg === '-y') {
      options.yes = true;
      continue;
    }

    if (arg === '--all') {
      options.all = true;
      continue;
    }

    if (arg.startsWith('--select=')) {
      options.select = arg.slice('--select='.length).trim();
      continue;
    }

    if (arg.startsWith('--path=')) {
      options.rootDir = arg.slice('--path='.length).trim() || options.rootDir;
      hasRootDir = true;
      continue;
    }

    if (!arg.startsWith('-') && !hasRootDir) {
      options.rootDir = arg;
      hasRootDir = true;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  if (options.all && options.select) {
    throw new Error('Use either --all or --select, not both.');
  }

  return options;
}

function formatSizeFromKb(kb) {
  if (!Number.isFinite(kb) || kb < 0) {
    return '-';
  }

  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = kb;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const precision = value >= 100 ? 0 : 1;
  return `${value.toFixed(precision)} ${units[unitIndex]}`;
}

function createInlineProgressRenderer() {
  let longest = 0;

  return {
    update(message) {
      if (!process.stdout.isTTY) {
        return;
      }

      const text = String(message || '');
      if (text.length > longest) {
        longest = text.length;
      }

      process.stdout.write(`\r${style(text.padEnd(longest, ' '), ANSI.dim)}`);
    },
    complete(message) {
      if (!process.stdout.isTTY) {
        if (message) {
          console.log(message);
        }
        return;
      }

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
        onProgress({
          scannedCount,
          foundCount: directories.length,
          queueCount: pending.length
        });
        lastProgressAt = now;
      }
    }

    let entries = [];

    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch (error) {
      skipped.push({ path: currentDir, message: error.message });
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) {
        continue;
      }

      const childPath = path.join(currentDir, entry.name);
      if (entry.name === 'node_modules') {
        directories.push(childPath);
        continue;
      }

      pending.push(childPath);
    }
  }

  if (onProgress) {
    onProgress({
      scannedCount,
      foundCount: directories.length,
      queueCount: 0
    });
  }

  return { directories, skipped, scannedCount };
}

function calculateDirectorySizeFallbackKb(rootDir) {
  let totalBytes = 0;
  const pending = [rootDir];

  while (pending.length) {
    const currentDir = pending.pop();
    let entries = [];

    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch (_error) {
      continue;
    }

    for (const entry of entries) {
      const entryPath = path.join(currentDir, entry.name);
      let stats = null;

      try {
        stats = fs.lstatSync(entryPath);
      } catch (_error) {
        continue;
      }

      if (stats.isSymbolicLink()) {
        continue;
      }

      if (stats.isDirectory()) {
        pending.push(entryPath);
        continue;
      }

      totalBytes += stats.size;
    }
  }

  return Math.ceil(totalBytes / 1024);
}

function getDirectorySizeKb(directoryPath) {
  const result = run('du', ['-sk', directoryPath]);

  if (result.ok) {
    const firstLine = (result.stdout || '').trim().split('\n')[0] || '';
    const sizeToken = firstLine.trim().split(/\s+/)[0];
    const sizeKb = Number(sizeToken);

    if (Number.isFinite(sizeKb) && sizeKb >= 0) {
      return sizeKb;
    }
  }

  return calculateDirectorySizeFallbackKb(directoryPath);
}

function buildNodeModulesEntries(rootDir, directories, onProgress) {
  const entries = [];
  const total = directories.length;
  let lastProgressAt = 0;

  for (let index = 0; index < directories.length; index += 1) {
    const directoryPath = directories[index];
    entries.push({
      path: directoryPath,
      relativePath: path.relative(rootDir, directoryPath) || 'node_modules',
      sizeKb: getDirectorySizeKb(directoryPath)
    });

    if (onProgress) {
      const now = Date.now();
      if (now - lastProgressAt >= 80 || index === total - 1) {
        onProgress({
          current: index + 1,
          total
        });
        lastProgressAt = now;
      }
    }
  }

  entries.sort((a, b) => {
    if (b.sizeKb !== a.sizeKb) {
      return b.sizeKb - a.sizeKb;
    }
    return a.relativePath.localeCompare(b.relativePath);
  });

  return entries;
}

function printNodeModulesEntries(rootDir, entries, skipped) {
  console.log(`Root: ${rootDir}`);
  console.log('');

  const rows = entries.map((entry, index) => ({
    index: index + 1,
    size: formatSizeFromKb(entry.sizeKb),
    path: entry.relativePath
  }));

  console.log(table(rows, [
    { key: 'index', title: '#', align: 'right' },
    { key: 'size', title: 'SIZE' },
    { key: 'path', title: 'NODE_MODULES PATH' }
  ]));

  const totalKb = entries.reduce((sum, entry) => sum + entry.sizeKb, 0);
  console.log('');
  console.log(style(`Found ${entries.length} folder(s) | Approx total: ${formatSizeFromKb(totalKb)}`, ANSI.yellow));

  if (skipped.length) {
    console.log(style(`Skipped ${skipped.length} inaccessible folder(s) while scanning.`, ANSI.yellow));
  }
}

function parseNodeModulesSelection(input, maxIndex) {
  const raw = String(input || '').trim();
  if (!raw) {
    throw new Error('Selection is empty.');
  }

  if (/^(all|\*)$/i.test(raw)) {
    return Array.from({ length: maxIndex }, (_value, index) => index);
  }

  const tokens = raw.split(',').map((token) => token.trim()).filter(Boolean);
  if (!tokens.length) {
    throw new Error('Selection is empty.');
  }

  const selected = new Set();

  for (const token of tokens) {
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);

      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > maxIndex) {
        throw new Error(`Invalid range: ${token}`);
      }

      for (let value = start; value <= end; value += 1) {
        selected.add(value - 1);
      }
      continue;
    }

    if (!/^\d+$/.test(token)) {
      throw new Error(`Invalid token: ${token}`);
    }

    const index = Number(token);
    if (!Number.isInteger(index) || index < 1 || index > maxIndex) {
      throw new Error(`Index out of range: ${token}`);
    }

    selected.add(index - 1);
  }

  return Array.from(selected).sort((a, b) => a - b);
}

async function resolveNodeModulesSelection(entries, options) {
  if (options.all) {
    return {
      cancelled: false,
      indices: Array.from({ length: entries.length }, (_value, index) => index)
    };
  }

  if (typeof options.select === 'string') {
    return {
      cancelled: false,
      indices: parseNodeModulesSelection(options.select, entries.length)
    };
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Selection requires a TTY. Use --all or --select=1,3-5.');
  }

  const rootDir = options.rootDir || process.cwd();
  const selected = new Set();
  let cursor = 0;
  let offset = 0;
  let closed = false;
  let resolveSelection = null;

  const totalKb = entries.reduce((sum, entry) => sum + entry.sizeKb, 0);
  const allSelectedIndices = Array.from({ length: entries.length }, (_value, index) => index);

  const selectedKb = () => {
    let total = 0;
    for (const index of selected) {
      total += entries[index].sizeKb;
    }
    return total;
  };

  return new Promise((resolve) => {
    resolveSelection = resolve;

    const cleanup = () => {
      if (closed) {
        return;
      }
      closed = true;
      process.stdin.off('keypress', onKeypress);
      process.stdout.write('\x1b[?25h');
      process.stdin.setRawMode(false);
      process.stdin.pause();
    };

    const done = (result) => {
      cleanup();
      resolveSelection(result);
    };

    const render = () => {
      const width = process.stdout.columns || 120;
      const height = process.stdout.rows || 40;
      const listHeight = Math.max(6, height - 9);
      const maxIndexChars = String(entries.length).length;
      const sizeColumnWidth = 10;
      const pathWidth = Math.max(24, width - (maxIndexChars + sizeColumnWidth + 14));

      if (cursor < offset) {
        offset = cursor;
      }
      if (cursor >= offset + listHeight) {
        offset = cursor - listHeight + 1;
      }

      const end = Math.min(entries.length, offset + listHeight);
      const selectedCount = selected.size;
      const lines = [
        '\x1b[2J\x1b[H',
        style('NodePorter modules-clean selector', ANSI.bold, ANSI.cyan),
        style(`Root: ${truncate(rootDir, Math.max(30, width - 8))}`, ANSI.dim),
        style(`Selected ${selectedCount}/${entries.length} | Selected size: ${formatSizeFromKb(selectedKb())} | Total: ${formatSizeFromKb(totalKb)}`, ANSI.yellow),
        style('Controls: Up/Down move | Space toggle | a all/none | Enter confirm | q cancel', ANSI.dim),
        ''
      ];

      for (let index = offset; index < end; index += 1) {
        const entry = entries[index];
        const marker = selected.has(index) ? '[x]' : '[ ]';
        const indexLabel = padLeft(index + 1, maxIndexChars);
        const sizeLabel = padLeft(formatSizeFromKb(entry.sizeKb), sizeColumnWidth);
        const rowText = `${marker} ${indexLabel}  ${sizeLabel}  ${truncate(entry.relativePath, pathWidth)}`;

        if (index === cursor) {
          lines.push(`\x1b[7m${padRight(rowText, width - 1)}\x1b[0m`);
        } else {
          lines.push(rowText);
        }
      }

      lines.push('');
      lines.push(style(`Showing ${offset + 1}-${end} of ${entries.length}`, ANSI.dim));
      process.stdout.write(lines.join('\n'));
    };

    const onKeypress = (_str, key) => {
      if (!key) {
        return;
      }

      if ((key.ctrl && key.name === 'c') || key.name === 'q' || key.name === 'escape') {
        done({ cancelled: true, indices: [] });
        return;
      }

      if (key.name === 'up' || key.name === 'k') {
        cursor = Math.max(0, cursor - 1);
        render();
        return;
      }

      if (key.name === 'down' || key.name === 'j') {
        cursor = Math.min(entries.length - 1, cursor + 1);
        render();
        return;
      }

      if (key.name === 'pageup') {
        const jump = Math.max(1, Math.floor((process.stdout.rows || 40) / 2));
        cursor = Math.max(0, cursor - jump);
        render();
        return;
      }

      if (key.name === 'pagedown') {
        const jump = Math.max(1, Math.floor((process.stdout.rows || 40) / 2));
        cursor = Math.min(entries.length - 1, cursor + jump);
        render();
        return;
      }

      if (key.name === 'space' || key.sequence === ' ') {
        if (selected.has(cursor)) {
          selected.delete(cursor);
        } else {
          selected.add(cursor);
        }
        render();
        return;
      }

      if (key.name === 'a') {
        if (selected.size === entries.length) {
          selected.clear();
        } else {
          selected.clear();
          for (const index of allSelectedIndices) {
            selected.add(index);
          }
        }
        render();
        return;
      }

      if (key.name === 'return' || key.name === 'enter') {
        done({
          cancelled: false,
          indices: Array.from(selected).sort((a, b) => a - b)
        });
      }
    };

    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKeypress);
    process.stdout.write('\x1b[?25l');
    render();
  });
}

function removeNodeModulesDirectories(entries) {
  const results = [];

  for (const entry of entries) {
    try {
      fs.rmSync(entry.path, { recursive: true, force: true, maxRetries: 2 });
      const removed = !fs.existsSync(entry.path);

      if (removed) {
        results.push({ ok: true, entry });
      } else {
        results.push({ ok: false, entry, error: new Error('Directory still exists after removal.') });
      }
    } catch (error) {
      results.push({ ok: false, entry, error });
    }
  }

  return results;
}

async function cleanNodeModulesDirectories(options = {}) {
  const rootDir = path.resolve(options.rootDir || process.cwd());
  const yes = Boolean(options.yes);
  const interactiveSelection = !options.all && typeof options.select !== 'string';

  if (!fs.existsSync(rootDir)) {
    throw new Error(`Directory not found: ${rootDir}`);
  }

  const rootStat = fs.statSync(rootDir);
  if (!rootStat.isDirectory()) {
    throw new Error(`Path is not a directory: ${rootDir}`);
  }

  console.log(style(`Scanning for node_modules under: ${rootDir}`, ANSI.yellow));
  const progress = createInlineProgressRenderer();
  const scan = scanNodeModulesDirectories(
    rootDir,
    process.stdout.isTTY
      ? (state) => {
        progress.update(`Scanning folders... scanned: ${state.scannedCount} | found node_modules: ${state.foundCount}`);
      }
      : null
  );

  if (process.stdout.isTTY) {
    progress.complete(`Scanning complete. scanned: ${scan.scannedCount} | found node_modules: ${scan.directories.length}`);
  }

  const entries = buildNodeModulesEntries(
    rootDir,
    scan.directories,
    process.stdout.isTTY
      ? (state) => {
        progress.update(`Calculating sizes... ${state.current}/${state.total}`);
      }
      : null
  );

  if (process.stdout.isTTY && entries.length) {
    progress.complete(`Size calculation complete. ${entries.length}/${entries.length}`);
  }

  if (!entries.length) {
    const message = 'No node_modules folders found.';
    console.log(style(message, ANSI.green));
    if (scan.skipped.length) {
      console.log(style(`Skipped ${scan.skipped.length} inaccessible folder(s) while scanning.`, ANSI.yellow));
    }
    return { ok: true, cancelled: false, message };
  }

  if (!interactiveSelection) {
    printNodeModulesEntries(rootDir, entries, scan.skipped);
  }

  const selection = await resolveNodeModulesSelection(entries, { ...options, rootDir });

  if (selection.cancelled) {
    const message = 'node_modules cleanup cancelled.';
    console.log('Operation cancelled.');
    return { ok: true, cancelled: true, message };
  }

  const selectedEntries = selection.indices.map((index) => entries[index]);
  if (!selectedEntries.length) {
    const message = 'No node_modules folders selected.';
    console.log(style(message, ANSI.yellow));
    return { ok: true, cancelled: true, message };
  }

  const selectedKb = selectedEntries.reduce((sum, entry) => sum + entry.sizeKb, 0);
  console.log(style(`Selected ${selectedEntries.length} folder(s) | Approx size: ${formatSizeFromKb(selectedKb)}`, ANSI.yellow));

  if (!yes) {
    const confirmed = await askConfirmation('Delete selected node_modules folders? (y/N): ');
    if (!confirmed) {
      const message = 'node_modules cleanup cancelled.';
      console.log('Operation cancelled.');
      return { ok: true, cancelled: true, message };
    }
  }

  const results = removeNodeModulesDirectories(selectedEntries);
  let reclaimedKb = 0;

  for (const result of results) {
    if (result.ok) {
      reclaimedKb += result.entry.sizeKb;
      console.log(style(`Deleted: ${result.entry.relativePath} (${formatSizeFromKb(result.entry.sizeKb)})`, ANSI.green));
    } else {
      console.log(style(`Failed: ${result.entry.relativePath} (${result.error.message})`, ANSI.red));
    }
  }

  const failures = results.filter((result) => !result.ok).length;
  const deletedCount = results.length - failures;
  const message = failures
    ? `Deleted ${deletedCount}/${results.length} node_modules folder(s).`
    : `Deleted ${deletedCount} node_modules folder(s), reclaimed about ${formatSizeFromKb(reclaimedKb)}.`;

  console.log(style(message, failures ? ANSI.yellow : ANSI.green));

  return {
    ok: failures === 0,
    cancelled: false,
    message
  };
}

function getOverview() {
  try {
    const processes = collectProcesses();
    const ports = new Set();
    for (const processInfo of processes) {
      for (const port of processInfo.ports) {
        ports.add(port);
      }
    }

    return {
      processCount: processes.length,
      portCount: ports.size,
      error: null
    };
  } catch (error) {
    return {
      processCount: 0,
      portCount: 0,
      error: error.message
    };
  }
}

function printBrandHeader(extraLines = []) {
  console.log(style(LOGO, ANSI.green));
  console.log(style(`${PROJECT_NAME} v${PROJECT_VERSION}`, ANSI.bold, ANSI.cyan));
  console.log(style(PROJECT_TAGLINE, ANSI.dim));
  for (const line of extraLines) {
    console.log(line);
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

  if (!processes.length) {
    console.log('No active Node servers found.');
    return { ok: true, cancelled: false, message: 'No active Node servers found.' };
  }

  const pids = [...new Set(processes.map((processInfo) => processInfo.pid))];

  console.log(style(`Kill mode: ${formatKillMode({ signal, force, sudo })} | timeout=${timeoutMs}ms`, ANSI.yellow));
  printList(processes, tags);

  if (!yes) {
    const confirmed = await askConfirmation(`Kill ${pids.length} active server(s)? (y/N): `);
    if (!confirmed) {
      console.log('Operation cancelled.');
      return { ok: true, cancelled: true, message: 'Operation cancelled.' };
    }
  }

  const results = [];

  for (const pid of pids) {
    // Kill each process with smart escalation when configured.
    const result = await stopProcess(pid, { signal, force, sudo, timeoutMs });
    results.push(result);
  }

  for (const result of results) {
    if (result.ok) {
      const label = result.status === 'forced-stop' ? 'ok (forced)' : 'ok';
      console.log(style(`PID ${result.pid}: ${label}`, ANSI.green));
    } else {
      console.log(style(`PID ${result.pid}: ${result.status}`, ANSI.red));
    }
  }

  const failures = results.filter((result) => !result.ok).length;
  const successCount = results.length - failures;
  const message = failures
    ? `Stopped ${successCount}/${results.length} server(s).`
    : `Stopped ${results.length} server(s).`;

  console.log(failures ? style(message, ANSI.yellow) : style(message, ANSI.green));

  return {
    ok: failures === 0,
    cancelled: false,
    message
  };
}

async function cleanPackageCaches(options) {
  const yes = Boolean(options.yes);

  if (!yes) {
    const confirmed = await askConfirmation('Clean npm and pnpm caches? (y/N): ');
    if (!confirmed) {
      console.log('Operation cancelled.');
      return { ok: true, cancelled: true, message: 'Operation cancelled.' };
    }
  }

  const lines = [];
  let failed = false;

  const npmVersion = run('npm', ['--version']);
  if (npmVersion.error || npmVersion.code !== 0) {
    lines.push(style('npm: not found, skipped.', ANSI.yellow));
  } else {
    const npmClean = run('npm', ['cache', 'clean', '--force']);
    if (npmClean.ok) {
      lines.push(style('npm: cache cleaned.', ANSI.green));
    } else {
      failed = true;
      lines.push(style(`npm: failed (${npmClean.stderr.trim() || npmClean.error?.message || 'unknown error'}).`, ANSI.red));
    }
  }

  const pnpmVersion = run('pnpm', ['--version']);
  if (pnpmVersion.error || pnpmVersion.code !== 0) {
    lines.push(style('pnpm: not found, skipped.', ANSI.yellow));
  } else {
    const pnpmPrune = run('pnpm', ['store', 'prune']);
    if (pnpmPrune.ok) {
      lines.push(style('pnpm: store pruned.', ANSI.green));
    } else {
      failed = true;
      lines.push(style(`pnpm: failed (${pnpmPrune.stderr.trim() || pnpmPrune.error?.message || 'unknown error'}).`, ANSI.red));
    }
  }

  for (const line of lines) {
    console.log(line);
  }

  const message = failed ? 'Cache clean finished with errors.' : 'Cache clean completed.';
  console.log(failed ? style(message, ANSI.yellow) : style(message, ANSI.green));

  return {
    ok: !failed,
    cancelled: false,
    message
  };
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

  const done = (result) => {
    if (settled) {
      return;
    }
    settled = true;
    resolveSelection(result);
  };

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
      if (overview.error) {
        console.log(style(`Overview unavailable: ${overview.error}`, ANSI.red));
      } else {
        console.log(style(`Active servers: ${overview.processCount} | Active ports: ${overview.portCount}`, ANSI.yellow));
      }
      console.log('');

      for (let index = 0; index < menuItems.length; index += 1) {
        const item = menuItems[index];
        const numeric = `${index + 1}.`;
        const line = `${numeric} ${item.label}`;
        if (index === selectedIndex) {
          console.log(style(`> ${line}`, ANSI.bold));
        } else {
          console.log(`  ${line}`);
        }
      }

      console.log('');
      console.log(`${style('Info', ANSI.bold)}: ${status}`);
      console.log(style(`Controls: Up/Down move | Enter select | 1-${menuItems.length} direct | q quit`, ANSI.dim));
    };

    const onKeypress = (_str, key) => {
      if (!key) {
        return;
      }

      if ((key.ctrl && key.name === 'c') || key.name === 'q') {
        cleanup();
        done('quit');
        return;
      }

      if (key.name === 'up' || key.name === 'k') {
        selectedIndex = (selectedIndex - 1 + menuItems.length) % menuItems.length;
        render();
        return;
      }

      if (key.name === 'down' || key.name === 'j') {
        selectedIndex = (selectedIndex + 1) % menuItems.length;
        render();
        return;
      }

      if (key.name === 'return' || key.name === 'enter') {
        cleanup();
        done(menuItems[selectedIndex].id);
        return;
      }

      const number = Number(key.sequence);
      if (Number.isInteger(number) && number >= 1 && number <= menuItems.length) {
        cleanup();
        done(menuItems[number - 1].id);
      }
    };

    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKeypress);
    process.stdout.write('\x1b[?25l');
    render();
  });
}

async function runMainMenu() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Menu mode requires a TTY terminal.');
  }

  let status = 'Ready.';

  while (true) {
    const overview = getOverview();
    const action = await chooseMainMenuAction(overview, status);

    if (action === 'list') {
      const liveExitReason = await runLiveDashboard({ exitOnEmpty: true });
      status = liveExitReason === 'empty'
        ? 'No active Node processes. Returned to menu.'
        : 'Returned from live dashboard.';
      continue;
    }

    if (action === 'clean-all') {
      clearScreen();
      printBrandHeader([style('\nAction: Clean all active ports/servers', ANSI.bold, ANSI.blue), '']);
      const mode = (await askLine('Mode: [Enter]=smart | f=force (SIGKILL) | s=sudo smart | x=cancel: ')).toLowerCase();
      if (mode === 'x' || mode === 'q') {
        status = 'Clean all cancelled.';
        continue;
      }

      let options = { signal: 'SIGTERM', force: true, sudo: false, yes: false };
      if (mode === 'f') {
        options = { signal: 'SIGKILL', force: false, sudo: false, yes: false };
      } else if (mode === 's') {
        options = { signal: 'SIGTERM', force: true, sudo: true, yes: false };
      }

      const result = await killAllServers(options);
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
      } catch (error) {
        status = `node_modules cleanup failed: ${error.message}`;
      }
      await askLine('\nPress Enter to return to the menu...');
      continue;
    }

    if (action === 'quit') {
      clearScreen();
      printBrandHeader([style('\nGoodbye.', ANSI.dim)]);
      return;
    }
  }
}

function padLeft(value, width) {
  const stringValue = String(value);
  if (stringValue.length >= width) {
    return stringValue;
  }

  return `${' '.repeat(width - stringValue.length)}${stringValue}`;
}

function padRight(value, width) {
  const stringValue = String(value);
  if (stringValue.length >= width) {
    return stringValue;
  }

  return `${stringValue}${' '.repeat(width - stringValue.length)}`;
}

function buildLiveTableLines(processes, tags, selectedIndex, width) {
  const minWidth = Math.max(width, 80);
  const header = ['SEL', 'PID', 'PORTS', 'TAGS', 'CPU%', 'RAM', 'UPTIME', 'COMMAND'];
  const colSizes = [3, 6, 12, 14, 6, 8, 10];
  const occupied = colSizes.reduce((sum, size) => sum + size, 0) + (header.length - 1);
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

  if (!processes.length) {
    lines.push('No Node processes are currently listening on ports.');
    return lines;
  }

  for (let index = 0; index < processes.length; index += 1) {
    const processInfo = processes[index];
    const isSelected = index === selectedIndex;
    const processTags = tagsForProcess(processInfo, tags).join(',') || '-';
    const row = [
      padRight(isSelected ? '>' : ' ', colSizes[0]),
      padLeft(processInfo.pid, colSizes[1]),
      padRight(processInfo.ports.join(','), colSizes[2]),
      padRight(processTags, colSizes[3]),
      padLeft(Number.isFinite(processInfo.cpu) ? processInfo.cpu.toFixed(1) : '-', colSizes[4]),
      padLeft(`${formatMb(processInfo.rssKb)}M`, colSizes[5]),
      padRight(processInfo.uptime, colSizes[6]),
      padRight(truncate(processInfo.command || processInfo.name, commandWidth), commandWidth)
    ].join(' ');

    if (isSelected) {
      lines.push(`\x1b[7m${row}\x1b[0m`);
    } else {
      lines.push(row);
    }
  }

  return lines;
}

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

async function runLiveDashboard(options = {}) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Live mode requires a TTY terminal.');
  }

  const exitOnEmpty = Boolean(options.exitOnEmpty);
  const state = {
    processes: [],
    tags: loadTags().tags,
    selectedIndex: 0,
    autoRefresh: true,
    refreshing: false,
    prompting: false,
    busy: false,
    status: 'Initializing...'
  };

  const setStatus = (message) => {
    state.status = message;
  };

  const refreshData = () => {
    if (state.refreshing || state.prompting) {
      return;
    }

    state.refreshing = true;
    const selectedPid = state.processes[state.selectedIndex] ? state.processes[state.selectedIndex].pid : null;

    try {
      state.processes = collectProcesses();
      state.tags = loadTags().tags;

      if (!state.processes.length) {
        state.selectedIndex = 0;
      } else if (selectedPid) {
        const nextIndex = state.processes.findIndex((item) => item.pid === selectedPid);
        state.selectedIndex = nextIndex >= 0 ? nextIndex : Math.min(state.selectedIndex, state.processes.length - 1);
      } else {
        state.selectedIndex = Math.min(state.selectedIndex, state.processes.length - 1);
      }
    } finally {
      state.refreshing = false;
    }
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

    try {
      return await promptFn();
    } finally {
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
    if (!exitOnEmpty || closed || state.processes.length > 0) {
      return false;
    }

    setStatus('No active Node processes. Returning to menu...');
    render();
    cleanup('empty');
    return true;
  };

  const cleanup = (reason = 'quit') => {
    if (closed) {
      return;
    }

    exitReason = reason;
    closed = true;
    if (timer) {
      clearInterval(timer);
    }
    process.stdin.off('keypress', onKeypress);
    process.stdout.write('\x1b[?25h\n');
    process.stdin.setRawMode(false);
    process.stdin.pause();

    if (resolveExit) {
      resolveExit(exitReason);
    }
  };

  const tagSelected = async () => {
    const selected = state.processes[state.selectedIndex];
    if (!selected) {
      setStatus('No process selected.');
      render();
      return;
    }

    const tagName = await withPrompt(() => askLine(`\nNew tag for PID ${selected.pid} (empty cancels): `));
    if (!tagName) {
      setStatus('Tag cancelled.');
      return;
    }

    if (!isValidTag(tagName)) {
      setStatus('Invalid tag. Use letters, numbers, period, dash, and underscore.');
      return;
    }

    const tagsData = loadTags();
    tagsData.tags[tagName] = {
      type: 'pid',
      value: selected.pid,
      updatedAt: new Date().toISOString()
    };
    saveTags(tagsData);
    state.tags = tagsData.tags;
    setStatus(`Tag saved: ${tagName} -> pid:${selected.pid}`);
  };

  const untagSelected = async () => {
    const selected = state.processes[state.selectedIndex];
    if (!selected) {
      setStatus('No process selected.');
      render();
      return;
    }

    const availableTags = tagsForProcess(selected, state.tags);
    if (!availableTags.length) {
      setStatus('This process has no tags.');
      render();
      return;
    }

    const input = await withPrompt(() => askLine(`\nTag to delete [${availableTags.join(', ')}]: `));
    if (!input) {
      setStatus('Untag cancelled.');
      return;
    }

    if (!availableTags.includes(input)) {
      setStatus(`Tag ${input} is not attached to this process.`);
      return;
    }

    const tagsData = loadTags();
    delete tagsData.tags[input];
    saveTags(tagsData);
    state.tags = tagsData.tags;
    setStatus(`Tag deleted: ${input}`);
  };

  const killSelected = async () => {
    const selected = state.processes[state.selectedIndex];
    if (!selected) {
      setStatus('No process selected.');
      render();
      return;
    }

    const mode = (await withPrompt(() => askLine(
      `\nKill PID ${selected.pid} mode [Enter]=smart | f=force | s=sudo smart | x=cancel: `
    ))).toLowerCase();

    if (mode === 'x' || mode === 'q') {
      setStatus('Kill cancelled.');
      return;
    }

    let options = { signal: 'SIGTERM', force: true, sudo: false };
    if (mode === 'f') {
      options = { signal: 'SIGKILL', force: false, sudo: false };
    } else if (mode === 's') {
      options = { signal: 'SIGTERM', force: true, sudo: true };
    }

    state.busy = true;
    setStatus(`Stopping PID ${selected.pid} (${formatKillMode(options)})...`);
    render();

    let result;
    try {
      result = await stopProcess(selected.pid, options);
    } finally {
      state.busy = false;
    }

    if (closed) {
      return;
    }

    if (result.ok) {
      const forcedSuffix = result.status === 'forced-stop' ? ' (forced)' : '';
      setStatus(`PID ${selected.pid} stopped${forcedSuffix}.`);
      refreshData();
      maybeExitOnEmpty();
      return;
    }

    setStatus(`Failed to stop PID ${selected.pid}: ${result.status}`);
  };

  const onKeypress = async (_str, key) => {
    try {
      if (state.prompting || !key) {
        return;
      }

      if ((key.ctrl && key.name === 'c') || key.name === 'q') {
        cleanup();
        return;
      }

      if (state.busy) {
        return;
      }

      if (key.name === 'up') {
        if (state.processes.length) {
          state.selectedIndex = Math.max(0, state.selectedIndex - 1);
        }
        render();
        return;
      }

      if (key.name === 'down') {
        if (state.processes.length) {
          state.selectedIndex = Math.min(state.processes.length - 1, state.selectedIndex + 1);
        }
        render();
        return;
      }

      if (key.name === 'r') {
        refreshData();
        if (maybeExitOnEmpty()) {
          return;
        }
        setStatus('Manual refresh complete.');
        render();
        return;
      }

      if (key.name === 'a') {
        state.autoRefresh = !state.autoRefresh;
        setStatus(`Auto refresh ${state.autoRefresh ? 'enabled' : 'paused'}.`);
        render();
        return;
      }

      if (key.name === 't') {
        await tagSelected();
        render();
        return;
      }

      if (key.name === 'u') {
        await untagSelected();
        render();
        return;
      }

      if (key.name === 'k') {
        await killSelected();
        if (closed) {
          return;
        }
        render();
      }
    } catch (error) {
      setStatus(`Error: ${error.message}`);
      render();
    }
  };

  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('keypress', onKeypress);
  process.stdout.write('\x1b[?25l');
  const exitPromise = new Promise((resolve) => {
    resolveExit = resolve;
  });

  refreshData();
  if (maybeExitOnEmpty()) {
    return await exitPromise;
  }
  setStatus('Live mode active.');
  render();

  timer = setInterval(() => {
    if (!state.autoRefresh || state.prompting || state.busy) {
      return;
    }

    refreshData();
    if (maybeExitOnEmpty()) {
      return;
    }
    render();
  }, 1200);

  return await exitPromise;
}

async function main() {
  const explicitCommand = process.argv[2];
  const command = explicitCommand || (process.stdout.isTTY ? 'menu' : 'list');
  const args = process.argv.slice(3);

  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp(0);
  }

  if (command === 'menu') {
    await runMainMenu();
    return;
  }

  if (command === 'live') {
    await runLiveDashboard();
    return;
  }

  if (command === 'list') {
    const processes = collectProcesses();
    const tags = loadTags().tags;

    if (!args[0]) {
      printList(processes, tags);
      return;
    }

    const resolved = resolveTargetOrTag(args[0], processes, tags);
    if (!resolved) {
      throw new Error('Could not resolve that target/tag in active processes.');
    }

    const filtered = processes.filter((processInfo) => resolved.pids.includes(processInfo.pid));
    printList(filtered, tags);
    return;
  }

  if (command === 'info') {
    const target = args[0];
    if (!target) {
      throw new Error('Missing target: nodeporter info <pid|port|tag>');
    }

    const processes = collectProcesses();
    const tags = loadTags().tags;
    const resolved = resolveTargetOrTag(target, processes, tags);

    if (!resolved) {
      throw new Error('Could not resolve that target/tag in active processes.');
    }

    const filtered = processes.filter((processInfo) => resolved.pids.includes(processInfo.pid));
    printInfo(filtered, tags);
    return;
  }

  if (command === 'tag') {
    const targetInput = args[0];
    const tagName = args[1];

    if (!targetInput || !tagName) {
      throw new Error('Usage: nodeporter tag <pid|port|pid:123|port:3000> <tag>');
    }

    if (!isValidTag(tagName)) {
      throw new Error('Invalid tag. Use only letters, numbers, period, dash, and underscore.');
    }

    const processes = collectProcesses();
    const target = resolveNumericTarget(targetInput, processes);

    if (!target) {
      throw new Error('Could not resolve that PID/port in active processes.');
    }

    const tagsData = loadTags();
    tagsData.tags[tagName] = {
      type: target.type,
      value: target.value,
      updatedAt: new Date().toISOString()
    };

    saveTags(tagsData);
    console.log(`Tag saved: ${tagName} -> ${target.type}:${target.value}`);
    return;
  }

  if (command === 'untag') {
    const tagName = args[0];
    if (!tagName) {
      throw new Error('Usage: nodeporter untag <tag>');
    }

    const tagsData = loadTags();
    if (!tagsData.tags[tagName]) {
      throw new Error(`Tag does not exist: ${tagName}`);
    }

    delete tagsData.tags[tagName];
    saveTags(tagsData);
    console.log(`Tag deleted: ${tagName}`);
    return;
  }

  if (command === 'tags') {
    const tags = loadTags().tags;
    const names = Object.keys(tags).sort();

    if (!names.length) {
      console.log('No saved tags found.');
      return;
    }

    const processes = collectProcesses();

    const rows = names.map((name) => {
      const target = tags[name];
      const activePids = target.type === 'pid'
        ? processes.filter((processInfo) => processInfo.pid === Number(target.value)).map((processInfo) => processInfo.pid)
        : processes.filter((processInfo) => processInfo.ports.includes(Number(target.value))).map((processInfo) => processInfo.pid);

      return {
        tag: name,
        target: `${target.type}:${target.value}`,
        active: activePids.length ? 'yes' : 'no',
        pids: activePids.join(',') || '-',
        updated: target.updatedAt || '-'
      };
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

    if (!options.target) {
      throw new Error('Usage: nodeporter kill <pid|port|tag> [--signal=SIGTERM] [--force|--no-force] [--timeout=1300] [--sudo] [--yes]');
    }

    const processes = collectProcesses();
    const tags = loadTags().tags;
    const resolved = resolveTargetOrTag(options.target, processes, tags);

    if (!resolved) {
      throw new Error('Could not resolve that target/tag in active processes.');
    }

    const targetProcesses = processes.filter((processInfo) => resolved.pids.includes(processInfo.pid));
    if (!targetProcesses.length) {
      throw new Error('No active processes found for that target/tag.');
    }

    console.log(`Kill mode: ${formatKillMode(options)} | timeout=${options.timeoutMs}ms`);
    printList(targetProcesses, tags);

    if (!options.yes) {
      const confirmed = await askConfirmation('Confirm kill? (y/N): ');
      if (!confirmed) {
        console.log('Operation cancelled.');
        return;
      }
    }

    const results = [];

    for (const pid of resolved.pids) {
      const result = await stopProcess(pid, options);
      results.push(result);
    }

    for (const result of results) {
      if (result.ok) {
        const label = result.status === 'forced-stop' ? 'ok (forced)' : 'ok';
        console.log(`PID ${result.pid}: ${label}`);
      } else {
        console.log(`PID ${result.pid}: ${result.status}`);
      }
    }

    return;
  }

  if (command === 'kill-all') {
    const options = parseKillAllOptions(args);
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

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exit(1);
});
