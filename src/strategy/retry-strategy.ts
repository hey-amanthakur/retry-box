import type { RetryContext } from '../types/retry-context.js';

/**
 * Computes the delay (ms) to wait before the next attempt.
 *
 * `context.attempt` is the 1-based number of the attempt that just failed, so
 * the first retry sees `attempt === 1`. Strategy implementations must be
 * pure and lightweight: they are invoked synchronously on every retry and must
 * never perform I/O.
 */
export interface RetryStrategy {
  getDelay(context: RetryContext): number;
}
