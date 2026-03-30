'use strict';

const { collectProcesses, resolveTargetOrTag, resolveNumericTarget, stopProcess, formatKillMode } = require('./processes');
const { loadTags, saveTags, isValidTag } = require('./tags');
const { printList, printInfo, printHelp, style, table } = require('./format');
const { parseKillOptions, parseYesOnly, parseNodeModulesCleanOptions, parseLiveOptions } = require('./args');
const { killAllServers, cleanPackageCaches } = require('./commands');
const { cleanNodeModulesDirectories } = require('./modules');
const { runMainMenu, runLiveDashboard } = require('./tui');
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
    return; // printHelp exits, but explicit return documents intent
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
    const tagsData = loadTags();
    const tags = tagsData.tags;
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
