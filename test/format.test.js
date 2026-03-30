'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { formatMb, formatSizeFromKb, truncate, padLeft, padRight, table } = require('../lib/format');

test('formatMb - normal value', () => {
  assert.equal(formatMb(2048), '2.0');
});

test('formatMb - non-finite returns dash', () => {
  assert.equal(formatMb(Infinity), '-');
  assert.equal(formatMb(null), '-');
  assert.equal(formatMb(NaN), '-');
});

test('formatSizeFromKb - stays KB under 1024', () => {
  assert.equal(formatSizeFromKb(512), '512 KB');
});

test('formatSizeFromKb - converts to MB', () => {
  assert.equal(formatSizeFromKb(2048), '2.0 MB');
});

test('formatSizeFromKb - large value uses GB', () => {
  const result = formatSizeFromKb(1024 * 1024 * 2);
  assert.equal(result, '2.0 GB');
});

test('formatSizeFromKb - negative returns dash', () => {
  assert.equal(formatSizeFromKb(-1), '-');
});

test('formatSizeFromKb - non-finite returns dash', () => {
  assert.equal(formatSizeFromKb(NaN), '-');
});

test('truncate - short string unchanged', () => {
  assert.equal(truncate('hello', 10), 'hello');
});

test('truncate - long string gets ellipsis', () => {
  const result = truncate('hello world', 8);
  assert.equal(result, 'hello...');
  assert.equal(result.length, 8);
});

test('truncate - empty string returns dash', () => {
  assert.equal(truncate('', 10), '-');
});

test('truncate - null returns dash', () => {
  assert.equal(truncate(null, 10), '-');
});

test('padLeft - pads short value', () => {
  assert.equal(padLeft('x', 4), '   x');
});

test('padLeft - no padding when equal width', () => {
  assert.equal(padLeft('abcd', 4), 'abcd');
});

test('padLeft - longer than width returns as-is', () => {
  assert.equal(padLeft('abcde', 4), 'abcde');
});

test('padRight - pads short value', () => {
  assert.equal(padRight('x', 4), 'x   ');
});

test('padRight - no padding when equal width', () => {
  assert.equal(padRight('abcd', 4), 'abcd');
});

test('table - renders three lines for one row', () => {
  const rows = [{ name: 'foo', val: '42' }];
  const cols = [
    { key: 'name', title: 'NAME' },
    { key: 'val', title: 'VAL', align: 'right' }
  ];
  const lines = table(rows, cols).split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('NAME'));
  assert.ok(lines[0].includes('VAL'));
  assert.ok(lines[1].startsWith('-'));
  assert.ok(lines[2].includes('foo'));
  assert.ok(lines[2].includes('42'));
});

test('table - right-aligned column pads on left', () => {
  const rows = [{ n: '1' }];
  const cols = [{ key: 'n', title: 'NUM', align: 'right' }];
  const lines = table(rows, cols).split('\n');
  // '1' should be right-aligned under 'NUM' (width 3)
  assert.equal(lines[2], '  1');
});

test('table - column width is max of title and content', () => {
  const rows = [{ x: 'short' }];
  const cols = [{ key: 'x', title: 'A VERY LONG TITLE' }];
  const lines = table(rows, cols).split('\n');
  assert.ok(lines[0].length >= 'A VERY LONG TITLE'.length);
});

test('formatSizeFromKb - zero returns 0.0 KB', () => {
  assert.equal(formatSizeFromKb(0), '0.0 KB');
});

test('formatSizeFromKb - exactly 1024 converts to MB', () => {
  assert.equal(formatSizeFromKb(1024), '1.0 MB');
});

test('padRight - longer than width returns as-is', () => {
  assert.equal(padRight('abcde', 4), 'abcde');
});

test('table - empty rows returns header and divider only', () => {
  const cols = [{ key: 'x', title: 'X' }];
  const lines = table([], cols).split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('X'));
  assert.ok(lines[1].startsWith('-'));
});
