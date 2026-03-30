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
      if (!closed) {
        process.stdin.resume();
        process.stdin.setRawMode(true);
      }
      process.stdout.write('\x1b[?25l');
      state.prompting = false;
      if (!closed) { refreshData(); render(); }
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
      printBrandHeader([style('\nAction: Clean package manager caches', ANSI.bold, ANSI.blue), '']);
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
    { id: 'cache-clean', label: 'Clean package manager caches' },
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
