import type { RetryStrategy } from './retry-strategy.js';
import type { JitterOption } from './jitter.js';
import { applyJitter } from './jitter.js';

export interface FixedStrategyOptions {
  readonly delay: number;
  readonly jitter?: JitterOption;
}

/**
 * Constant delay between attempts: `[d, d, d, d]`.
 */
export function fixed(options: FixedStrategyOptions): RetryStrategy {
  const { delay, jitter } = options;
  if (!Number.isFinite(delay) || delay < 0) {
    throw new RangeError(`fixed: delay must be a non-negative finite number, got ${delay}`);
  }
  return {
    getDelay: (context) => applyJitter(delay, context, jitter, delay),
  };
}
