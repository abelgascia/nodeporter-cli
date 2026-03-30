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
      if (!fs.existsSync(entry.path)) {
        results.push({ ok: false, entry, error: new Error('Directory does not exist.') });
        continue;
      }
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
