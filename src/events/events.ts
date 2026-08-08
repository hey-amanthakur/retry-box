import type { RetryContext } from '../types/retry-context.js';

export interface RetryInfo {
  readonly attempt: number;
  readonly delay: number;
  readonly reason?: string;
  readonly retryAfter?: number;
}

export interface ExhaustedInfo {
  readonly reason: string;
}

/**
 * Lifecycle hooks. Hook exceptions are isolated: a throwing hook never breaks
 * the retry loop or hides the operation's own error. Hooks are optional and
 * require no logging or telemetry framework.
 */
export interface RetryHooks<T = unknown> {
  onAttempt?: (context: RetryContext) => void;
  onRetry?: (context: RetryContext, info: RetryInfo) => void;
  onSuccess?: (context: RetryContext, value: T) => void;
  onFailure?: (context: RetryContext, error: unknown) => void;
  onExhausted?: (context: RetryContext, error: unknown, info: ExhaustedInfo) => void;
}
