'use strict';

const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const TAG_FILE = path.join(os.homedir(), '.nodeporter-tags.json');
const COMMAND_FALLBACKS = {
  lsof: ['/usr/sbin/lsof', '/usr/bin/lsof'],
  ps: ['/bin/ps', '/usr/bin/ps'],
  npm: ['/opt/homebrew/bin/npm', '/usr/local/bin/npm'],
  pnpm: ['/opt/homebrew/bin/pnpm', '/usr/local/bin/pnpm'],
  yarn: ['/opt/homebrew/bin/yarn', '/usr/local/bin/yarn'],
  bun: ['/opt/homebrew/bin/bun', '/usr/local/bin/bun'],
  du: ['/usr/bin/du', '/bin/du'],
  sudo: ['/usr/bin/sudo', '/opt/homebrew/bin/sudo'],
  kill: ['/bin/kill', '/usr/bin/kill']
};
const PROJECT_NAME = 'NodePorter';
const PROJECT_TAGLINE = 'Manage Node servers, ports, and package caches on macOS.';
const PROJECT_VERSION = (() => {
  try {
    const packagePath = path.join(__dirname, '..', 'package.json');
    const packageData = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
    return packageData.version || 'dev';
  } catch (_error) {
    return 'dev';
  }
})();
const LOGO = [
  ' ██████   █████ ███████████ ',
  '░░██████ ░░███ ░░███░░░░░███',
  ' ░███░███ ░███  ░███    ░███',
  ' ░███░░███░███  ░██████████ ',
  ' ░███ ░░██████  ░███░░░░░░  ',
  ' ░███  ░░█████  ░███        ',
  ' █████  ░░█████ █████       ',
  '░░░░░    ░░░░░ ░░░░░        '
].join('\n');
const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  blue: '\x1b[34m'
};

module.exports = {
  TAG_FILE,
  COMMAND_FALLBACKS,
  PROJECT_NAME,
  PROJECT_TAGLINE,
  PROJECT_VERSION,
  LOGO,
  ANSI
};
