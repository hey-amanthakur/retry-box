import type { RetryClassifier } from './retry-classifier.js';
import { AbortError, CircuitOpenError, TimeoutError } from '../errors/errors.js';

/**
 * Well-known transient Node.js error codes. These are retried by the default
 * classifier and cover the classic network failures.
 */
export const TRANSIENT_ERROR_CODES: ReadonlySet<string> = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'EPIPE',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ENOTFOUND',
  'EMFILE',
  'EAGAIN',
  'EADDRINUSE',
  'EADDRNOTAVAIL',
]);

function isAbortError(error: unknown): boolean {
  return (
    error instanceof AbortError ||
    (typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError')
  );
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

/**
 * Conservative default: retries only well-known transient failures.
 * Cancellation and circuit-open errors are always treated as permanent, so
 * the engine never silently retries surprising failures. Use
 * `alwaysRetryClassifier` to retry everything.
 */
export const defaultClassifier: RetryClassifier = {
  classify(error) {
    if (isAbortError(error)) return { retry: false, reason: 'aborted' };
    if (error instanceof CircuitOpenError) return { retry: false, reason: 'circuit-open' };
    if (error instanceof TimeoutError || (error as { name?: unknown })?.name === 'TimeoutError') {
      return { retry: true, reason: 'timeout' };
    }
    const code = errorCode(error);
    if (code !== undefined && TRANSIENT_ERROR_CODES.has(code)) {
      return { retry: true, reason: `transient:${code}` };
    }
    return { retry: false, reason: 'unclassified' };
  },
};

/**
 * Retries every failure except cancellation.
 */
export const alwaysRetryClassifier: RetryClassifier = {
  classify(error) {
    if (isAbortError(error)) return { retry: false, reason: 'aborted' };
    return { retry: true };
  },
};
