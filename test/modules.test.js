'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseNodeModulesSelection, scanNodeModulesDirectories, removeNodeModulesDirectories } = require('../lib/modules');

function makeTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'np-modules-test-'));
}
function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

// parseNodeModulesSelection tests
test('parseNodeModulesSelection - single index', () => {
  assert.deepEqual(parseNodeModulesSelection('2', 5), [1]);
});

test('parseNodeModulesSelection - range', () => {
  assert.deepEqual(parseNodeModulesSelection('1-3', 5), [0, 1, 2]);
});

test('parseNodeModulesSelection - mixed', () => {
  assert.deepEqual(parseNodeModulesSelection('1,3-4', 5), [0, 2, 3]);
});

test('parseNodeModulesSelection - all keyword', () => {
  assert.deepEqual(parseNodeModulesSelection('all', 3), [0, 1, 2]);
});

test('parseNodeModulesSelection - star keyword', () => {
  assert.deepEqual(parseNodeModulesSelection('*', 2), [0, 1]);
});

test('parseNodeModulesSelection - empty throws', () => {
  assert.throws(() => parseNodeModulesSelection('', 5), /empty/);
});

test('parseNodeModulesSelection - index out of range throws', () => {
  assert.throws(() => parseNodeModulesSelection('6', 5), /out of range/);
});

test('parseNodeModulesSelection - invalid range throws', () => {
  assert.throws(() => parseNodeModulesSelection('3-1', 5), /Invalid range/);
});

test('parseNodeModulesSelection - invalid token throws', () => {
  assert.throws(() => parseNodeModulesSelection('abc', 5), /Invalid token/);
});

test('parseNodeModulesSelection - deduplicates', () => {
  assert.deepEqual(parseNodeModulesSelection('1,1-2', 5), [0, 1]);
});

// scanNodeModulesDirectories tests
test('scanNodeModulesDirectories - finds node_modules', () => {
  const dir = makeTmp();
  try {
    const nmPath = path.join(dir, 'project', 'node_modules');
    fs.mkdirSync(nmPath, { recursive: true });
    const result = scanNodeModulesDirectories(dir);
    assert.equal(result.directories.length, 1);
    assert.equal(result.directories[0], nmPath);
  } finally { cleanup(dir); }
});

test('scanNodeModulesDirectories - does not recurse into node_modules', () => {
  const dir = makeTmp();
  try {
    const nested = path.join(dir, 'node_modules', 'pkg', 'node_modules');
    fs.mkdirSync(nested, { recursive: true });
    const result = scanNodeModulesDirectories(dir);
    // Should find only the top-level node_modules, not recurse into it
    assert.equal(result.directories.length, 1);
  } finally { cleanup(dir); }
});

test('scanNodeModulesDirectories - empty dir returns no results', () => {
  const dir = makeTmp();
  try {
    const result = scanNodeModulesDirectories(dir);
    assert.equal(result.directories.length, 0);
  } finally { cleanup(dir); }
});

test('scanNodeModulesDirectories - inaccessible dir skipped without throwing', () => {
  const dir = makeTmp();
  try {
    const restricted = path.join(dir, 'restricted');
    fs.mkdirSync(restricted);
    fs.chmodSync(restricted, 0o000);
    const result = scanNodeModulesDirectories(dir);
    // Should not throw; inaccessible dir goes into skipped
    assert.equal(result.directories.length, 0);
    assert.equal(result.skipped.length, 1);
    // Restore permissions so cleanup can delete it
    fs.chmodSync(restricted, 0o755);
  } finally { cleanup(dir); }
});

// removeNodeModulesDirectories tests
test('removeNodeModulesDirectories - removes directory and reports ok', () => {
  const dir = makeTmp();
  try {
    const nmPath = path.join(dir, 'node_modules');
    fs.mkdirSync(nmPath);
    fs.writeFileSync(path.join(nmPath, 'pkg.js'), 'x');
    const entries = [{ path: nmPath, relativePath: 'node_modules', sizeKb: 0 }];
    const results = removeNodeModulesDirectories(entries);
    assert.equal(results.length, 1);
    assert.equal(results[0].ok, true);
    assert.equal(fs.existsSync(nmPath), false);
  } finally { cleanup(dir); }
});

test('removeNodeModulesDirectories - missing dir reports failure', () => {
  const entries = [{ path: '/nonexistent/path/node_modules', relativePath: 'node_modules', sizeKb: 0 }];
  const results = removeNodeModulesDirectories(entries);
  assert.equal(results.length, 1);
  assert.equal(results[0].ok, false);
});
