import { RetryEngine } from '../src/index.js';

// The default engine retries transient failures 3 times with exponential
// backoff and full jitter. No configuration required.
const retry = new RetryEngine();

async function flakyCall(): Promise<string> {
  if (Math.random() < 0.6) {
    const err = new Error('ECONNRESET') as NodeJS.ErrnoException;
    err.code = 'ECONNRESET';
    throw err;
  }
  return 'payload';
}

try {
  const value = await retry.run(flakyCall);
  console.log('succeeded:', value);
} catch (error) {
  console.error('gave up:', error);
}
