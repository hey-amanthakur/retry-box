import type { RetryStrategy } from './retry-strategy.js';
import type { JitterOption } from './jitter.js';
import { applyJitter } from './jitter.js';

export interface ExponentialStrategyOptions {
  readonly initialDelay?: number;
  readonly multiplier?: number;
  readonly maxDelay?: number;
  readonly jitter?: JitterOption;
}

const DEFAULT_INITIAL_DELAY = 200;
const DEFAULT_MULTIPLIER = 2;
const DEFAULT_MAX_DELAY = 10_000;

/**
 * Delay grows exponentially: `[d, d*m, d*m^2, ...]`, capped at `maxDelay`.
 */
export function exponential(options: ExponentialStrategyOptions = {}): RetryStrategy {
  const initialDelay = options.initialDelay ?? DEFAULT_INITIAL_DELAY;
  const multiplier = options.multiplier ?? DEFAULT_MULTIPLIER;
  const maxDelay = options.maxDelay ?? DEFAULT_MAX_DELAY;
  const { jitter } = options;

  if (!Number.isFinite(initialDelay) || initialDelay < 0) {
    throw new RangeError(
      `exponential: initialDelay must be a non-negative finite number, got ${initialDelay}`,
    );
  }
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    throw new RangeError(`exponential: multiplier must be a finite number > 0, got ${multiplier}`);
  }
  if (!Number.isFinite(maxDelay) || maxDelay < 0) {
    throw new RangeError(`exponential: maxDelay must be a non-negative finite number, got ${maxDelay}`);
  }

  return {
    getDelay: (context) => {
      const exponent = multiplier ** (context.attempt - 1);
      const base = Math.min(initialDelay * exponent, maxDelay);
      return applyJitter(base, context, jitter, maxDelay);
    },
  };
}
