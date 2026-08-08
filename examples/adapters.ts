import { RetryEngine, fixed, alwaysRetryClassifier } from '../src/index.js';
import { retryMiddleware as expressRetry } from '../src/adapters/express.js';
import { retryPlugin as fastifyRetryPlugin, retryHandler as fastifyRetry } from '../src/adapters/fastify.js';
import { retryMiddleware as koaRetry } from '../src/adapters/koa.js';
import { RetryInterceptor, createRetryInterceptor } from '../src/adapters/nest.js';

// One engine, reused across every framework. The engine owns all retry
// semantics; adapters only run the handler through it.

const engine = new RetryEngine({
  maxAttempts: 4,
  strategy: fixed({ delay: 20 }),
  classifier: alwaysRetryClassifier,
});

async function unreliableCall(): Promise<{ ok: true }> {
  if (Math.random() < 0.4) throw new Error('flaky');
  return { ok: true };
}

// Express
const { default: express } = await import('express');
const app = express();
app.get('/payments', expressRetry({ engine })(async (_req, res) => {
  res.json(await unreliableCall());
}));
void app; // boot in your own entrypoint

// Fastify — decorate the instance with `app.retry(handler)`.
const { default: fastify } = await import('fastify');
const fapp = await fastify();
fastifyRetryPlugin({ engine })(fapp);
fapp.get('/payments', fapp.retry(async () => unreliableCall()));
void fastifyRetry({ engine }); // or use retryHandler directly

// Koa
const { default: Koa } = await import('koa');
const kapp = new Koa();
kapp.use(koaRetry({ engine })(async (ctx) => {
  ctx.body = await unreliableCall();
}));

// NestJS — global interceptor or per-route @UseInterceptors(...)
new RetryInterceptor({ engine });
createRetryInterceptor({ engine });
