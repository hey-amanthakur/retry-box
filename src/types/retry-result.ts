/**
 * Execution metadata returned by `RetryEngine.runWithResult()`.
 *
 * The basic `RetryEngine.run()` returns the operation value directly;
 * `runWithResult()` is the opt-in mode that also exposes what happened.
 */
export interface RetryResult<T> {
  readonly value: T;
  readonly attempts: number;
  readonly duration: number;
  readonly executionId: string;
  readonly totalDelay: number;
}
