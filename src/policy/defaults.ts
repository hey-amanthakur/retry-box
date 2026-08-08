import { exponential } from '../strategy/exponential.js';
import type { RetryStrategy } from '../strategy/retry-strategy.js';
import { defaultClassifier } from '../classifier/default-classifier.js';
import type { RetryClassifier } from '../classifier/retry-classifier.js';

export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_INITIAL_DELAY = 200;
export const DEFAULT_MULTIPLIER = 2;
export const DEFAULT_MAX_DELAY = 10_000;
export const DEFAULT_WRAP_FINAL_ERROR = false;

/**
 * Default strategy: exponential backoff with full jitter, which prevents
 * synchronized retry storms out of the box.
 */
export const defaultStrategy: RetryStrategy = exponential({
  initialDelay: DEFAULT_INITIAL_DELAY,
  multiplier: DEFAULT_MULTIPLIER,
  maxDelay: DEFAULT_MAX_DELAY,
  jitter: { type: 'full' },
});

export { defaultClassifier };
export type { RetryClassifier };
