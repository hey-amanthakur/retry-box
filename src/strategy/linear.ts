import type { RetryStrategy } from './retry-strategy.js';
import type { JitterOption } from './jitter.js';
import { applyJitter } from './jitter.js';

export interface LinearStrategyOptions {
  readonly initialDelay: number;
  readonly increment?: number;
  readonly maxDelay?: number;
  readonly jitter?: JitterOption;
}

/**
 * Delay grows linearly with the retry count. With the default `increment`
 * equal to `initialDelay` the sequence is `[d, 2d, 3d, 4d]`.
 */
export function linear(options: LinearStrategyOptions): RetryStrategy {
  const { initialDelay, jitter } = options;
  const increment = options.increment ?? initialDelay;
  const maxDelay = options.maxDelay ?? Number.MAX_SAFE_INTEGER;

  if (!Number.isFinite(initialDelay) || initialDelay < 0) {
    throw new RangeError(
      `linear: initialDelay must be a non-negative finite number, got ${initialDelay}`,
    );
  }
  if (!Number.isFinite(increment) || increment < 0) {
    throw new RangeError(`linear: increment must be a non-negative finite number, got ${increment}`);
  }
  if (maxDelay !== Number.MAX_SAFE_INTEGER && (!Number.isFinite(maxDelay) || maxDelay < 0)) {
    throw new RangeError(`linear: maxDelay must be a non-negative finite number, got ${maxDelay}`);
  }

  return {
    getDelay: (context) => {
      const base = Math.min(initialDelay + increment * (context.attempt - 1), maxDelay);
      return applyJitter(base, context, jitter, maxDelay);
    },
  };
}
