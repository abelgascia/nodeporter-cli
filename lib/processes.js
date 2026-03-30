'use strict';

const { run, runInherit } = require('./shell');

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
    if (!entry || typeof entry !== 'object') return null;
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
