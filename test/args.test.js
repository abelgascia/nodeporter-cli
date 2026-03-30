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
