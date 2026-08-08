import type { RequestHandler } from 'express';
import type { RetryAdapterDeps } from './shared.js';

/**
 * Express adapter. Wraps a route handler so it runs through a `RetryEngine`.
 *
 * ```ts
 * app.get('/payments', retryMiddleware({ engine })(async (req, res) => {
 *   const result = await unreliableCall();
 *   res.json(result);
 * }));
 * ```
 *
 * The wrapped handler must reject before sending a response — retrying a
 * handler that already wrote headers is unsafe.
 */
export function retryMiddleware(deps: RetryAdapterDeps): (handler: RequestHandler) => RequestHandler {
  return (handler) => {
    return (req, res, next) => {
      void deps.engine.run(() => handler(req, res, next), deps.options).catch(next);
    };
  };
}

export { RetryEngine } from '../engine/retry-engine.js';
export { RetryBudget } from '../budget/retry-budget.js';
export { CircuitBreaker } from '../circuit-breaker/circuit-breaker.js';
export { exponential, fixed, linear } from '../strategy/index.js';
export { defaultClassifier, alwaysRetryClassifier } from '../classifier/default-classifier.js';
export type { RetryStrategy } from '../strategy/retry-strategy.js';
export type { RetryClassifier } from '../classifier/retry-classifier.js';
export type { RetryContext } from '../types/retry-context.js';
export type { RetryDecision } from '../types/retry-decision.js';
export type { RetryResult } from '../types/retry-result.js';
export type { RunOptions } from '../types/run-options.js';
export type { RetryHooks } from '../events/events.js';
