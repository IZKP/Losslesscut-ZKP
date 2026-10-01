/* eslint-disable @typescript-eslint/no-require-imports, unicorn/filename-case */
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const { build } = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf8'));

module.exports = {
  ...build,
  productName: 'LosslessCut ZKP Upstream Test',
  appId: 'com.zkp.losslesscut.upstreamtest',
  extraMetadata: { productName: 'LosslessCut ZKP Upstream Test', version: '3.69.0-zkp.upstream-test.1' },
  appx: { ...build.appx, applicationId: 'LosslessCutZKPUpstreamTest', identityName: 'zkp.losslesscut.zkp.upstreamtest' },
  directories: { ...build.directories, output: '../diagnostic-build' },
  electronFuses: { ...build.electronFuses, enableNodeCliInspectArguments: true },
};
