'use strict';

const path = require('node:path');
const {spawnSync} = require('node:child_process');

function runCommand(command, args, cwd, environment) {
  const result = spawnSync(command, args, {
    cwd, stdio: 'inherit', windowsHide: true, shell: false,
    env: {...process.env, ...environment},
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Falha no desenvolvimento do OLeaf: ' + args[0] + ' (exit ' + result.status + ').');
}

function startDevelopment(root, run = runCommand) {
  const desktop = path.join(root, 'apps/desktop');
  run(process.execPath, [path.join(root, 'scripts/build-oleaf-assets.cjs')], root);
  run(process.execPath, [
    path.join(desktop, 'node_modules/electron/cli.js'),
    path.join(desktop, 'preview.cjs'),
  ], desktop, {
    OLEAF_TEST_PROFILE: path.join(root, '.risk/vila-preview/desktop-profile'),
  });
}

if (require.main === module) {
  try {
    startDevelopment(path.resolve(__dirname, '..'));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {startDevelopment};
