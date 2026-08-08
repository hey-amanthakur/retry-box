import { from, lastValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import type { RetryAdapterDeps } from './shared.js';

export interface NestCallHandler {
  handle(): Observable<unknown>;
}

export interface NestExecutionContext {
  getType(): string;
  getClass(): unknown;
  getHandler(): unknown;
}

export interface NestInterceptor {
  intercept(
    context: NestExecutionContext,
    next: NestCallHandler,
  ): Observable<unknown> | Promise<Observable<unknown>>;
}

function runIntercepted(deps: RetryAdapterDeps, next: NestCallHandler): Observable<unknown> {
  return from(deps.engine.run(() => lastValueFrom(next.handle()), deps.options));
}

/**
 * NestJS adapter. Runs the downstream handler through a `RetryEngine`.
 *
 * ```ts
 * // class-bound
 * const app = await NestFactory.create(AppModule);
 * app.useGlobalInterceptors(new RetryInterceptor({ engine }));
 * // or per-route
 * @UseInterceptors(createRetryInterceptor({ engine }))
 * ```
 */
export function createRetryInterceptor(deps: RetryAdapterDeps): NestInterceptor {
  return {
    intercept(_context, next) {
      return runIntercepted(deps, next);
    },
  };
}

export class RetryInterceptor implements NestInterceptor {
  constructor(private readonly deps: RetryAdapterDeps) {}

  intercept(_context: NestExecutionContext, next: NestCallHandler): Observable<unknown> {
    return runIntercepted(this.deps, next);
  }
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
