/* eslint-disable @typescript-eslint/no-require-imports, unicorn/filename-case */
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const { build } = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf8'));

module.exports = {
  ...build,
  productName: 'LosslessCut ZKP 3.70 Test',
  appId: 'com.zkp.losslesscut.test370',
  extraMetadata: { productName: 'LosslessCut ZKP 3.70 Test', version: '3.70.2-zkp.upstream-test.1' },
  appx: { ...build.appx, applicationId: 'LosslessCutZKPTest370', identityName: 'zkp.losslesscut.zkp.test370' },
  win: { ...build.win, fileAssociations: [] },
  directories: { ...build.directories, output: '../diagnostic-370-build' },
  electronFuses: { ...build.electronFuses, enableNodeCliInspectArguments: true },
};
