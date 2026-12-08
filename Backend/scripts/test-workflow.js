// Compatibility entry point; the CE3 suite asserts failures and uses a temporary database.
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const files = fs
  .readdirSync(path.resolve(__dirname, '../tests'))
  .filter((f) => f.endsWith('.test.js'))
  .map((f) => path.resolve(__dirname, '../tests', f));
process.exitCode =
  spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' }).status ?? 1;
