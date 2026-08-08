import type { RetryEngine } from '../engine/retry-engine.js';
import type { RunOptions } from '../types/run-options.js';

export interface RetryAdapterDeps {
  engine: RetryEngine;
  options?: RunOptions;
}

/**
 * Framework adapters wrap a handler so it runs through a RetryEngine. A
 * handler is retryable only if it fails BEFORE sending a response — retrying
 * a handler that already wrote headers is unsafe. Adapters do not add retry
 * semantics of their own; the engine owns them.
 */
