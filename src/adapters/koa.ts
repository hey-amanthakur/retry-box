import type { Middleware } from 'koa';
import type { RetryAdapterDeps } from './shared.js';

/**
 * Koa adapter. Wraps a handler so it runs through a `RetryEngine`.
 *
 * ```ts
 * app.use(retryMiddleware({ engine })(async (ctx, next) => {
 *   ctx.body = await unreliableCall();
 * }));
 * ```
 *
 * The wrapped handler must reject before the response is sent — retrying a
 * handler that already wrote the response is unsafe.
 */
export function retryMiddleware(deps: RetryAdapterDeps): (handler: Middleware) => Middleware {
  return (handler) => {
    return async (ctx, next) => {
      await deps.engine.run(() => handler(ctx, next), deps.options);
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
