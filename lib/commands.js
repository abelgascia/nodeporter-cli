'use strict';

const { run } = require('./shell');
const { collectProcesses, stopProcess, formatKillMode } = require('./processes');
const { loadTags } = require('./tags');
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

async function killAllServers(options = {}) {
  const signal = options.signal || 'SIGTERM';
  const force = options.force !== false;
  const sudo = Boolean(options.sudo);
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 1300;
  const yes = Boolean(options.yes);
  const processes = collectProcesses();

  if (!processes.length) { console.log('No active Node servers found.'); return { ok: true, cancelled: false, message: 'No active Node servers found.' }; }

  const tags = loadTags().tags;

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

async function cleanPackageCaches(options = {}) {
  const yes = Boolean(options.yes);

  if (!yes) {
    const confirmed = await askConfirmation('Clean npm, pnpm, yarn, and bun caches? (y/N): ');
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

  for (const line of lines) console.log(line);
  const message = failed ? 'Cache clean finished with errors.' : 'Cache clean completed.';
  console.log(failed ? style(message, ANSI.yellow) : style(message, ANSI.green));
  return { ok: !failed, cancelled: false, message };
}

module.exports = { getOverview, killAllServers, cleanPackageCaches };
