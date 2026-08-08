import type { FastifyRequest, FastifyReply } from 'fastify';
import type { RetryAdapterDeps } from './shared.js';

export interface FastifyInstance {
  decorate?(name: string, value: unknown): void;
}

/**
 * Fastify adapter. Wraps a route handler so it runs through a `RetryEngine`.
 *
 * ```ts
 * fastifyRetryPlugin({ engine })(app);  // decorate app with .retry()
 * app.get('/payments', app.retry(async (request, reply) => {
 *   return { ok: true };
 * }));
 * ```
 *
 * The wrapped handler must reject before the reply is sent — retrying a
 * handler that already sent a reply is unsafe.
 */
export function retryHandler<T>(
  deps: RetryAdapterDeps,
): (
  handler: (request: FastifyRequest, reply: FastifyReply) => T | Promise<T>,
) => (request: FastifyRequest, reply: FastifyReply) => Promise<T> {
  return (handler) => {
    return (request, reply) => deps.engine.run(() => handler(request, reply), deps.options);
  };
}

/**
 * Registers `fastify.retry(handler, options?)` as a decorator that wraps
 * route handlers.
 */
export function retryPlugin(deps: RetryAdapterDeps): (instance: FastifyInstance) => void {
  return (instance) => {
    if (typeof instance.decorate !== 'function') return;
    instance.decorate('retry', retryHandler(deps));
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
