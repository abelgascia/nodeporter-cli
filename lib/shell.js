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
