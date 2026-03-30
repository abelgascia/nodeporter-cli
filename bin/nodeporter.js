#!/usr/bin/env node
'use strict';
require('../lib/cli').main().catch((err) => { console.error(`Error: ${err.message}`); process.exit(1); });
