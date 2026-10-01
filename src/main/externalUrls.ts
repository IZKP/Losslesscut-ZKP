// eslint-disable-next-line import/prefer-default-export
export function isAllowedExternalUrl(value: string) {
  try {
    const url = new URL(value);
    return ['https:', 'http:', 'mailto:'].includes(url.protocol);
  } catch {
    return false;
  }
}
