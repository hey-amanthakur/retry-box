import type { RetryContext } from '../types/retry-context.js';
import type { RetryDecision } from '../types/retry-decision.js';

/**
 * Decides whether a failed attempt may be retried. Classification is
 * deliberately separate from delay calculation: a strategy never decides
 * whether to retry, it only computes how long to wait.
 */
export interface RetryClassifier {
  classify(error: unknown, context: RetryContext): RetryDecision;
}
