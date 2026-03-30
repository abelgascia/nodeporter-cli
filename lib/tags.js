'use strict';

const fs = require('node:fs');
const { TAG_FILE } = require('./constants');

function loadTags(filePath = TAG_FILE) {
  try {
    if (!fs.existsSync(filePath)) {
      return { version: 1, tags: {} };
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.tags || typeof parsed.tags !== 'object') {
      return { version: 1, tags: {} };
    }
    return parsed;
  } catch (_error) {
    return { version: 1, tags: {} };
  }
}

function saveTags(data, filePath = TAG_FILE) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function isValidTag(tag) {
  if (typeof tag !== 'string') return false;
  return /^[a-zA-Z0-9._-]+$/.test(tag);
}

function tagsForProcess(processInfo, tagMap) {
  const list = [];
  for (const [tag, target] of Object.entries(tagMap)) {
    if (!target || typeof target !== 'object') continue;
    if (target.type === 'pid' && Number(target.value) === processInfo.pid) { list.push(tag); continue; }
    if (target.type === 'port' && processInfo.ports.includes(Number(target.value))) { list.push(tag); }
  }
  return list.sort();
}

module.exports = { loadTags, saveTags, isValidTag, tagsForProcess };
