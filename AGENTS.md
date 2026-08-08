# AGENTS.md

## Project: @hey-amanthakur/retry-box

Production-grade, framework-agnostic retry and resilience engine for Node.js.
Zero runtime dependencies.

## Commands

- **Lint:** `npm run lint`
- **Typecheck:** `npm run typecheck`
- **Test:** `npm test`
- **Test with coverage:** `npm run test:coverage`
- **Build:** `npm run build`
- **All checks:** `npm run verify` (lint + typecheck + test + build)

## Architecture

- Core (`src/engine`, `src/strategy`, `src/classifier`, `src/budget`,
  `src/circuit-breaker`, `src/timeout`, `src/events`, `src/errors`) is fully
  framework-agnostic and has zero runtime dependencies.
- `RetryEngine` owns retry and resilience semantics only. Persistence,
  queues, databases and distributed coordination are intentionally out of
  scope.
- Framework adapters live in `src/adapters/` (Express, Fastify, Koa, NestJS)
  and are exposed as optional subpath exports (`retry-box/express`, etc.).
- All framework packages are optional peer dependencies — never import them
  at the core level.

## Style

- 2-space indent, semicolons, single quotes, trailing commas in multi-line.
- Use `import type` for type-only imports.
- Relative imports use `.js` extensions (ESM).
- No comments unless explaining non-obvious *why*.
