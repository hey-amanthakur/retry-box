import type { RetryContext } from '../types/retry-context.js';

/**
 * Jitter algorithms, following the canonical AWS "Exponential Backoff And
 * Jitter" patterns:
 *
 * - `full`:      `random(0, base)` — lowest latency, noisier.
 * - `equal`:     `random(base/2, base)` — keeps a minimum delay, still
 *   de-synchronizes retry storms.
 * - `decorrelated`: grows from the previous delay instead of the attempt
 *   index, which avoids the classic retry-thundering-herd wave.
 */
export type JitterType = 'full' | 'equal' | 'decorrelated';

export interface JitterConfig {
  readonly type?: JitterType;
  /**
   * When `true`, delays are derived from a seed (defaults to the execution id)
   * so the same execution id always produces the same delay sequence. Random
   * jitter is never claimed to be deterministic.
   */
  readonly deterministic?: boolean;
  readonly seed?: string;
}

export type JitterOption = boolean | JitterConfig | null | undefined;

interface NormalizedJitter {
  type: JitterType;
  deterministic: boolean;
  seed?: string;
}

function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tiny seeded PRNG. Deterministic for a given seed. */
export function seededRandom(seed: string): () => number {
  const hasher = xmur3(seed);
  return mulberry32(hasher());
}

export function normalizeJitter(jitter: JitterOption): NormalizedJitter | null {
  if (jitter === false || jitter === undefined || jitter === null) return null;
  if (jitter === true) return { type: 'full', deterministic: false };
  const normalized: NormalizedJitter = {
    type: jitter.type ?? 'full',
    deterministic: jitter.deterministic ?? false,
  };
  if (jitter.seed !== undefined) {
    normalized.seed = jitter.seed;
  }
  return normalized;
}

function decorrelated(base: number, cap: number, lastDelay: number, rng: () => number): number {
  const lower = lastDelay > 0 ? lastDelay : base;
  const upper = Math.max(lower, Math.min(cap, lower * 3));
  const span = upper - lower;
  return span > 0 ? lower + rng() * span : lower;
}

/**
 * Apply jitter to a strategy's base delay. Returns the base delay unchanged
 * when jitter is disabled. The result is clamped to `[0, cap]` and rounded to
 * a whole millisecond.
 */
export function applyJitter(
  base: number,
  context: RetryContext,
  jitter: JitterOption,
  cap = base,
): number {
  const normalized = normalizeJitter(jitter);
  if (normalized === null) return base;

  const rng = normalized.deterministic
    ? seededRandom(`${normalized.seed ?? context.executionId}:${context.attempt}`)
    : Math.random;

  let value: number;
  switch (normalized.type) {
    case 'equal':
      value = base / 2 + rng() * (base / 2);
      break;
    case 'decorrelated':
      value = decorrelated(base, cap, context.lastDelay, rng);
      break;
    default:
      value = rng() * base;
  }

  const rounded = Math.round(value);
  return Math.max(0, Math.min(rounded, cap));
}
