import type { CircuitState } from './states.js';
import { CircuitOpenError } from '../errors/errors.js';

export interface CircuitTransitionInfo {
  readonly state: CircuitState;
  readonly failureCount: number;
  readonly timestamp: number;
}

export interface CircuitBreakerHooks {
  onOpen?: (info: CircuitTransitionInfo) => void;
  onHalfOpen?: (info: CircuitTransitionInfo) => void;
  onClose?: (info: CircuitTransitionInfo) => void;
  onReject?: (info: CircuitTransitionInfo) => void;
}

export interface CircuitBreakerConfig {
  /** Consecutive failures before the breaker opens. Default `5`. */
  readonly failureThreshold?: number;
  /** ms until an open breaker allows trial attempts. Default `30000`. */
  readonly resetTimeout?: number;
  /** Trial attempts allowed while half-open. Default `1`. */
  readonly halfOpenMaxAttempts?: number;
  readonly hooks?: CircuitBreakerHooks;
}

function assertPositiveInt(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`circuit breaker ${name} must be an integer >= 1, got ${value}`);
  }
}

/**
 * Independent circuit breaker. It can be used on its own via `execute()` or
 * plugged into a `RetryEngine` through the `circuitBreaker` option.
 *
 * State machine:
 * - `closed`: calls flow normally; failures accumulate.
 * - `open`: calls are rejected; after `resetTimeout` the breaker moves to
 *   `half-open` lazily on the next attempt.
 * - `half-open`: a limited number of trial attempts are allowed; one success
 *   closes the circuit, one failure reopens it.
 *
 * State transitions are synchronous and atomic, so concurrent executions are
 * safe: only `halfOpenMaxAttempts` trials can be in flight at once.
 */
export class CircuitBreaker {
  private currentState: CircuitState = 'closed';
  private failures = 0;
  private openedAt = 0;
  private halfOpenUsed = 0;

  private readonly failureThreshold: number;
  private readonly resetTimeout: number;
  private readonly halfOpenMaxAttempts: number;
  private readonly hooks: CircuitBreakerHooks;

  constructor(config: CircuitBreakerConfig = {}) {
    this.failureThreshold = config.failureThreshold ?? 5;
    this.resetTimeout = config.resetTimeout ?? 30_000;
    this.halfOpenMaxAttempts = config.halfOpenMaxAttempts ?? 1;
    this.hooks = config.hooks ?? {};
    assertPositiveInt('failureThreshold', this.failureThreshold);
    assertPositiveInt('halfOpenMaxAttempts', this.halfOpenMaxAttempts);
    if (!Number.isFinite(this.resetTimeout) || this.resetTimeout < 0) {
      throw new RangeError(
        `circuit breaker resetTimeout must be a non-negative finite number, got ${this.resetTimeout}`,
      );
    }
  }

  getState(): CircuitState {
    if (this.currentState === 'open' && Date.now() - this.openedAt >= this.resetTimeout) {
      this.toHalfOpen();
    }
    return this.currentState;
  }

  get state(): CircuitState {
    return this.getState();
  }

  get failureCount(): number {
    return this.failures;
  }

  isOpen(): boolean {
    return this.getState() === 'open';
  }

  /**
   * Synchronously reserve permission to start one attempt. Returns `false`
   * when the circuit is open or every half-open trial slot is taken.
   */
  allowAttempt(): boolean {
    const state = this.getState();
    if (state === 'closed') return true;
    if (state === 'open') {
      this.hooks.onReject?.(this.info());
      return false;
    }
    if (this.halfOpenUsed < this.halfOpenMaxAttempts) {
      this.halfOpenUsed++;
      return true;
    }
    this.hooks.onReject?.(this.info());
    return false;
  }

  recordSuccess(): void {
    if (this.currentState === 'half-open') {
      this.toClosed();
    } else if (this.currentState === 'closed') {
      this.failures = 0;
    }
  }

  recordFailure(): void {
    if (this.currentState === 'half-open') {
      this.toOpen();
      return;
    }
    if (this.currentState === 'closed') {
      this.failures++;
      if (this.failures >= this.failureThreshold) {
        this.toOpen();
      }
    }
  }

  reset(): void {
    this.toClosed();
  }

  /**
   * Standalone usage: run one operation through the breaker.
   */
  async execute<T>(fn: () => T | Promise<T>): Promise<T> {
    if (!this.allowAttempt()) throw new CircuitOpenError(this.state);
    try {
      const value = await fn();
      this.recordSuccess();
      return value;
    } catch (err) {
      this.recordFailure();
      throw err;
    }
  }

  private toOpen(): void {
    this.currentState = 'open';
    this.openedAt = Date.now();
    this.failures = 0;
    this.halfOpenUsed = 0;
    this.hooks.onOpen?.(this.info());
  }

  private toHalfOpen(): void {
    this.currentState = 'half-open';
    this.halfOpenUsed = 0;
    this.hooks.onHalfOpen?.(this.info());
  }

  private toClosed(): void {
    this.currentState = 'closed';
    this.failures = 0;
    this.halfOpenUsed = 0;
    this.hooks.onClose?.(this.info());
  }

  private info(): CircuitTransitionInfo {
    return {
      state: this.state,
      failureCount: this.failures,
      timestamp: Date.now(),
    };
  }
}
