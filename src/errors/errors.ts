import type { CircuitState } from '../circuit-breaker/states.js';

/**
 * Standard cancellation error. `name` is `'AbortError'` so the standard
 * `err.name === 'AbortError'` check works for every consumer.
 */
export class AbortError extends Error {
  override readonly name = 'AbortError';

  constructor(message = 'The operation was aborted') {
    super(message);
  }
}

/**
 * A single operation attempt exceeded its per-attempt timeout.
 */
export class TimeoutError extends Error {
  override readonly name = 'TimeoutError';
  readonly timeoutMs: number;
  readonly attempt: number;

  constructor(message: string, options: { timeoutMs: number; attempt: number }) {
    super(message);
    this.timeoutMs = options.timeoutMs;
    this.attempt = options.attempt;
  }
}

/**
 * A circuit breaker rejected the attempt before it started.
 */
export class CircuitOpenError extends Error {
  override readonly name = 'CircuitOpenError';
  readonly state: CircuitState;

  constructor(state: CircuitState, message = `Circuit breaker is ${state} and rejecting calls`) {
    super(message);
    this.state = state;
  }
}

export type ExhaustionReason =
  | 'permanent'
  | 'max-attempts'
  | 'budget-max-attempts'
  | 'budget-max-duration'
  | 'budget-max-total-delay'
  | 'circuit-open'
  | 'classifier-error'
  | 'strategy-error';

export interface RetryExhaustedErrorOptions {
  executionId: string;
  attempts: number;
  lastError: unknown;
  elapsedTime: number;
  totalDelay: number;
  reason: ExhaustionReason;
}

/**
 * Optional wrapper thrown when the engine gives up. Only produced when
 * `wrapFinalError: true`; by default the original last error is thrown so
 * existing catch blocks keep working.
 */
export class RetryExhaustedError extends Error {
  override readonly name = 'RetryExhaustedError';
  readonly executionId: string;
  readonly attempts: number;
  readonly lastError: unknown;
  readonly elapsedTime: number;
  readonly totalDelay: number;
  readonly reason: ExhaustionReason;

  constructor(message: string, options: RetryExhaustedErrorOptions) {
    super(message, { cause: options.lastError });
    this.executionId = options.executionId;
    this.attempts = options.attempts;
    this.lastError = options.lastError;
    this.elapsedTime = options.elapsedTime;
    this.totalDelay = options.totalDelay;
    this.reason = options.reason;
  }
}

/**
 * Extract the throwable equivalent of an aborted signal. If the caller aborted
 * with a reason that is an `Error`, that reason is preserved; otherwise a
 * standard `AbortError` is produced.
 */
export function abortErrorFromSignal(signal: AbortSignal): Error {
  const reason = signal.reason;
  if (reason instanceof Error) return reason;
  return new AbortError();
}

/**
 * True for any cancellation error, whether it is this package's `AbortError`,
 * a `DOMException`, or a plain error carrying the standard `'AbortError'` name.
 */
export function isAbortError(error: unknown): boolean {
  return (
    error instanceof AbortError ||
    (typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError')
  );
}
