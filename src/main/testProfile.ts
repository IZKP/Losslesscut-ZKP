// eslint-disable-next-line import/no-extraneous-dependencies
import { app } from 'electron';
import { join } from 'node:path';

// eslint-disable-next-line import/prefer-default-export
export const isIntegrationTestBuild = app.getVersion().includes('-zkp.upstream-test.');
export const testProductName = 'LosslessCut ZKP 3.70 Test';

// Initialize before logger/config imports so the test build never writes to the installed profile.
if (isIntegrationTestBuild && !process.argv.some((arg) => arg.startsWith('--user-data-dir'))) {
  app.setPath('userData', join(app.getPath('appData'), testProductName));
}
