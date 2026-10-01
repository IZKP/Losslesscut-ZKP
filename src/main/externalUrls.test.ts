// eslint-disable-next-line import/no-extraneous-dependencies
import { expect, it } from 'vitest';
import { isAllowedExternalUrl } from './externalUrls.js';

it('permits ordinary documentation/contact links but not executable or local navigation', () => {
  expect(isAllowedExternalUrl('https://losslesscut.app/')).toBe(true);
  expect(isAllowedExternalUrl('mailto:example@example.com')).toBe(true);
  // eslint-disable-next-line no-script-url
  expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
  expect(isAllowedExternalUrl('file:///C:/untrusted.html')).toBe(false);
  expect(isAllowedExternalUrl('data:text/html,<script/>')).toBe(false);
  expect(isAllowedExternalUrl('invalid')).toBe(false);
});
