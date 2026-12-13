import { useCallback, useEffect, useState } from 'react';

export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'error'; error: Error }
  | { status: 'ready'; data: T };

/**
 * Runs an async loader on mount and whenever `deps` change. `reload` re-runs it and
 * drops the cached responses first. Stale responses from superseded calls are ignored.
 */
export function useLoad<T>(
  loader: (signal: { cancelled: boolean }) => Promise<T>,
  deps: unknown[],
): LoadState<T> & { reload: () => void } {
  const [state, setState] = useState<LoadState<T>>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const signal = { cancelled: false };
    setState({ status: 'loading' });
    loader(signal).then(
      (data) => {
        if (!signal.cancelled) setState({ status: 'ready', data });
      },
      (err: unknown) => {
        if (!signal.cancelled) {
          setState({ status: 'error', error: err instanceof Error ? err : new Error(String(err)) });
        }
      },
    );
    return () => {
      signal.cancelled = true;
    };
    // The loader is intentionally keyed by deps and the reload nonce.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}
