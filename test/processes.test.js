'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  signalToToken,
  formatKillMode,
  resolveNumericTarget,
  filterByTarget
} = require('../lib/processes');

test('signalToToken - strips SIG prefix', () => {
  assert.equal(signalToToken('SIGTERM'), 'TERM');
  assert.equal(signalToToken('SIGKILL'), 'KILL');
});

test('signalToToken - no prefix passes through', () => {
  assert.equal(signalToToken('TERM'), 'TERM');
});

test('signalToToken - falsy returns TERM', () => {
  assert.equal(signalToToken(null), 'TERM');
  assert.equal(signalToToken(''), 'TERM');
  assert.equal(signalToToken(undefined), 'TERM');
});

test('formatKillMode - signal only', () => {
  assert.equal(formatKillMode({ signal: 'SIGTERM', force: false, sudo: false }), 'SIGTERM');
});

test('formatKillMode - signal + force', () => {
  assert.equal(formatKillMode({ signal: 'SIGTERM', force: true, sudo: false }), 'SIGTERM + force');
});

test('formatKillMode - signal + sudo', () => {
  assert.equal(formatKillMode({ signal: 'SIGTERM', force: false, sudo: true }), 'SIGTERM + sudo');
});

test('formatKillMode - all three', () => {
  assert.equal(formatKillMode({ signal: 'SIGTERM', force: true, sudo: true }), 'SIGTERM + force + sudo');
});

const procs = [
  { pid: 100, ports: [3000, 3001] },
  { pid: 200, ports: [8080] }
];

test('resolveNumericTarget - explicit pid: prefix', () => {
  const result = resolveNumericTarget('pid:100', procs);
  assert.deepEqual(result, { type: 'pid', value: 100 });
});

test('resolveNumericTarget - explicit port: prefix', () => {
  const result = resolveNumericTarget('port:8080', procs);
  assert.deepEqual(result, { type: 'port', value: 8080 });
});

test('resolveNumericTarget - bare number prefers active PID', () => {
  const result = resolveNumericTarget('100', procs);
  assert.deepEqual(result, { type: 'pid', value: 100 });
});

test('resolveNumericTarget - bare number falls back to port', () => {
  const result = resolveNumericTarget('3000', procs);
  assert.deepEqual(result, { type: 'port', value: 3000 });
});

test('resolveNumericTarget - non-existent returns null', () => {
  assert.equal(resolveNumericTarget('9999', procs), null);
});

test('resolveNumericTarget - non-numeric returns null', () => {
  assert.equal(resolveNumericTarget('api-dev', procs), null);
});

test('resolveNumericTarget - empty returns null', () => {
  assert.equal(resolveNumericTarget('', procs), null);
});

test('filterByTarget - filter by pid', () => {
  const result = filterByTarget(procs, { type: 'pid', value: 100 });
  assert.equal(result.length, 1);
  assert.equal(result[0].pid, 100);
});

test('filterByTarget - filter by port', () => {
  const result = filterByTarget(procs, { type: 'port', value: 8080 });
  assert.equal(result.length, 1);
  assert.equal(result[0].pid, 200);
});

test('filterByTarget - no match returns empty', () => {
  const result = filterByTarget(procs, { type: 'pid', value: 999 });
  assert.equal(result.length, 0);
});
