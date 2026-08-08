/**
 * Per-call options accepted by `RetryEngine.run()` and
 * `RetryEngine.runWithResult()`.
 *
 * - `timeout`: per-attempt operation timeout in ms. Overrides the engine's
 *   default. `undefined` or `<= 0` disables the per-attempt timeout.
 * - `signal`: `AbortSignal` used to cancel the whole execution — including
 *   pending retry delays.
 * - `metadata`: arbitrary user data attached to the execution's
 *   `RetryContext`, visible to classifiers, strategies and hooks.
 * - `executionId`: override the auto-generated id. Stable ids also make
 *   deterministic jitter reproducible.
 */
export interface RunOptions {
  readonly timeout?: number;
  readonly signal?: AbortSignal;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly executionId?: string;
}
