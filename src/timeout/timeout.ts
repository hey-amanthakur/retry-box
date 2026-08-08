import { AbortError, TimeoutError, abortErrorFromSignal } from '../errors/errors.js';

export type RetryOperation<T> = (signal: AbortSignal) => T | Promise<T>;

/**
 * Sleep for `ms` milliseconds. Rejects with an `AbortError` if `signal`
 * aborts before the timer fires. The timer and listener are always cleaned up.
 */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timerRef: { current?: ReturnType<typeof setTimeout> } = {};
    const cleanup = () => {
      if (timerRef.current !== undefined) clearTimeout(timerRef.current);
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    function onAbort(): void {
      if (settled) return;
      settled = true;
      cleanup();
      reject(abortErrorFromSignal(signal as AbortSignal));
    }
    const done = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    if (signal) {
      if (signal.aborted) {
        reject(abortErrorFromSignal(signal));
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    timerRef.current = setTimeout(done, ms);
  });
}

/**
 * Execute one operation attempt with an optional per-attempt timeout and an
 * optional outer cancellation signal.
 *
 * A fresh `AbortController` is created per attempt: it aborts when the user
 * signal aborts or when the timeout fires. The operation receives that signal
 * so it can cooperate with cancellation; if it does not, the promise race
 * still rejects. All timers and listeners are cleaned up in `finally`.
 */
export async function runWithTimeout<T>(
  operation: RetryOperation<T>,
  timeoutMs: number | undefined,
  attempt: number,
  signal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onUserAbort: (() => void) | undefined;

  if (signal) {
    if (signal.aborted) throw abortErrorFromSignal(signal);
    onUserAbort = () => controller.abort(signal.reason);
    signal.addEventListener('abort', onUserAbort, { once: true });
  }
  if (timeoutMs !== undefined && timeoutMs > 0) {
    timer = setTimeout(() => {
      controller.abort(
        new TimeoutError(`Operation timed out after ${timeoutMs}ms (attempt ${attempt})`, {
          timeoutMs,
          attempt,
        }),
      );
    }, timeoutMs);
  }

  let settled = false;
  let removeAbortListener: (() => void) | undefined;
  const abortRejection = new Promise<never>((_, reject) => {
    const onAbort = () => {
      if (settled) return;
      reject(abortErrorFromSignal(controller.signal));
    };
    controller.signal.addEventListener('abort', onAbort, { once: true });
    removeAbortListener = () => controller.signal.removeEventListener('abort', onAbort);
  });

  try {
    return await Promise.race([Promise.resolve().then(() => operation(controller.signal)), abortRejection]);
  } finally {
    settled = true;
    if (timer !== undefined) clearTimeout(timer);
    if (onUserAbort && signal) {
      signal.removeEventListener('abort', onUserAbort);
    }
    removeAbortListener?.();
  }
}

export { AbortError };
