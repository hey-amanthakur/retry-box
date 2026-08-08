/**
 * Read-only snapshot of a single retry execution. Each `run()` call owns an
 * isolated context; nothing here is shared across executions.
 *
 * `attempt` is 1-based. Its meaning depends on the callback that received the
 * context:
 * - `onAttempt`: the attempt that is about to run.
 * - `classify`, `getDelay`, `onRetry`, `onFailure`, `onExhausted`: the attempt
 *   that just failed.
 * - `onSuccess`: the attempt that succeeded.
 *
 * Delays are in milliseconds.
 */
export interface RetryContext {
  readonly executionId: string;
  readonly attempt: number;
  readonly maxAttempts: number;
  readonly startedAt: number;
  readonly elapsedTime: number;
  readonly totalDelay: number;
  readonly lastDelay: number;
  readonly lastError: unknown;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly timestamp: number;
}
