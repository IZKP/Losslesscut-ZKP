// eslint-disable-next-line import/prefer-default-export
export async function withSoftwareDecodeFallback<T>({ args, run, onFallback }: {
  args: string[],
  run: (requestedArgs: string[]) => Promise<T>,
  onFallback: (error: unknown) => void,
}) {
  try {
    return await run(args);
  } catch (error) {
    const index = args.indexOf('-hwaccel');
    const aborted = error instanceof Error && error.name === 'AbortError';
    const canceled = error != null && typeof error === 'object' && (
      ('isCanceled' in error && error.isCanceled === true)
      || ('isTerminated' in error && error.isTerminated === true)
    );
    if (index === -1 || args[index + 1] === 'none' || aborted || canceled) throw error;
    onFallback(error);
    // Remove the input decoder request only. The selected encoder and output quality stay unchanged.
    const softwareArgs = args.filter((_arg, i) => i !== index && i !== index + 1);
    return run(softwareArgs);
  }
}
