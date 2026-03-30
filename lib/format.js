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
  if (value == null || value === '') return '-';
  const s = String(value);
  if (s.length <= maxLength) return s;
  return `${s.slice(0, maxLength - 3)}...`;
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

module.exports = {
  style, clearScreen, padLeft, padRight, truncate,
  formatMb, formatSizeFromKb, table,
  printBrandHeader, printList, printInfo, printHelp
};
