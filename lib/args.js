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
