'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadTags, saveTags, isValidTag, tagsForProcess } = require('../lib/tags');

function makeTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'np-tags-test-'));
}

function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

test('loadTags - missing file returns empty', () => {
  const dir = makeTmp();
  try {
    const result = loadTags(path.join(dir, 'missing.json'));
    assert.deepEqual(result, { version: 1, tags: {} });
  } finally { cleanup(dir); }
});

test('loadTags - invalid JSON returns empty', () => {
  const dir = makeTmp();
  try {
    const file = path.join(dir, 'tags.json');
    fs.writeFileSync(file, 'not-json', 'utf8');
    const result = loadTags(file);
    assert.deepEqual(result, { version: 1, tags: {} });
  } finally { cleanup(dir); }
});

test('loadTags - missing tags property returns empty', () => {
  const dir = makeTmp();
  try {
    const file = path.join(dir, 'tags.json');
    fs.writeFileSync(file, JSON.stringify({ version: 1 }), 'utf8');
    const result = loadTags(file);
    assert.deepEqual(result, { version: 1, tags: {} });
  } finally { cleanup(dir); }
});

test('saveTags + loadTags - round-trip', () => {
  const dir = makeTmp();
  try {
    const file = path.join(dir, 'tags.json');
    const data = { version: 1, tags: { 'api-dev': { type: 'port', value: 3000, updatedAt: '2024-01-01T00:00:00.000Z' } } };
    saveTags(data, file);
    const result = loadTags(file);
    assert.deepEqual(result, data);
  } finally { cleanup(dir); }
});

test('isValidTag - valid names', () => {
  assert.equal(isValidTag('api-dev'), true);
  assert.equal(isValidTag('my.server'), true);
  assert.equal(isValidTag('server_1'), true);
  assert.equal(isValidTag('ABC123'), true);
});

test('isValidTag - invalid names', () => {
  assert.equal(isValidTag(''), false);
  assert.equal(isValidTag('has space'), false);
  assert.equal(isValidTag('has/slash'), false);
  assert.equal(isValidTag('has@at'), false);
});

test('tagsForProcess - match by PID', () => {
  const proc = { pid: 123, ports: [3000] };
  const tagMap = { 'api': { type: 'pid', value: 123 } };
  assert.deepEqual(tagsForProcess(proc, tagMap), ['api']);
});

test('tagsForProcess - match by port', () => {
  const proc = { pid: 456, ports: [8080] };
  const tagMap = { 'web': { type: 'port', value: 8080 } };
  assert.deepEqual(tagsForProcess(proc, tagMap), ['web']);
});

test('tagsForProcess - no match', () => {
  const proc = { pid: 999, ports: [9999] };
  const tagMap = { 'api': { type: 'pid', value: 123 } };
  assert.deepEqual(tagsForProcess(proc, tagMap), []);
});

test('tagsForProcess - multiple tags sorted', () => {
  const proc = { pid: 1, ports: [3000] };
  const tagMap = {
    'z-tag': { type: 'pid', value: 1 },
    'a-tag': { type: 'port', value: 3000 }
  };
  assert.deepEqual(tagsForProcess(proc, tagMap), ['a-tag', 'z-tag']);
});

test('saveTags - throws on unwritable path', () => {
  assert.throws(
    () => saveTags({ version: 1, tags: {} }, '/nonexistent-dir/tags.json'),
    /ENOENT/
  );
});
