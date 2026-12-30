# AGENTS Guide for `polodev-strapi`

## Project Overview & Architecture
- Strapi v5 TypeScript backend with PostgreSQL default (`config/database.ts`).
- Server TypeScript compiles to CommonJS (`tsconfig.json`); `src/admin/` is excluded from server compilation.
- Schema-first API modules live in `src/api/<name>/` (`routes` -> `controllers` -> `services`, plus `content-types/<name>/schema.json`). Current APIs are primarily core factories; `article` uses i18n-localized fields (`src/api/article/content-types/article/schema.json`).
- Key config boundaries:
  - `config/server.ts` (`HOST`, `PORT`, `APP_KEYS`)
  - `config/api.ts` (`defaultLimit: 25`, `maxLimit: 100`)
  - `config/admin.ts` (`ADMIN_JWT_SECRET`, `ADMIN_REFRESH_TOKEN_LIFESPAN`, `ADMIN_MAX_SESSION_LIFESPAN`, `API_TOKEN_SALT`, `TRANSFER_TOKEN_SALT`, `ENCRYPTION_KEY`)
  - `config/middlewares.ts` (env-driven CORS/CSP via `ALLOWED_CORS_DOMAINS`, `AWS_BUCKET`, `AWS_REGION`, `CDN_URL`; query limits `arrayLimit: 50`, `depth: 10`; custom `global::rate-limit`)
  - `src/middlewares/rate-limit.ts` (`koa2-ratelimit` using its default in-memory store; configured via `RATE_LIMIT_INTERVAL_IN_MINUTES`, `RATE_LIMIT_THRESHOLD`)
  - `config/plugins.ts` (AWS S3 upload provider via `AWS_ACCESS_KEY_ID`, `AWS_ACCESS_SECRET`, `AWS_BUCKET`, `AWS_REGION`, `CDN_URL`)
- Production container (`Dockerfile`): multi-stage `node:22-alpine`. Installs production dependencies into `/opt/node_modules` via `npm install --only=production`, copies the app into `/opt/app`, and runs `npm run build`.

## Dependency Upgrades & CVE Remediation Rules
- Pin all `@strapi/*` packages to the **exact same version**. Do not mix exact pins (e.g., `5.68.0`) with caret ranges (e.g., `^5.68.0`).
- **Never force major-version upgrades or `overrides` that violate `@strapi/*` `peerDependencies`** (specifically `react`, `react-dom`, `react-router-dom`, and `styled-components`). Treat any `[WARN] Declared version of <pkg> is not compatible with the version required by Strapi` warning during `npm run build` as a **blocking failure** unless explicitly approved by a maintainer.
- **Audit every transitive `override` before adding it**:
  - Run `npm explain <pkg>` to list all consumers and their declared semver ranges.
  - Do not jump multiple major versions via `overrides` without verifying CJS/ESM compatibility, API compatibility, and whether the package is actually loaded at runtime (for example, `mongoose`/`mongodb` are pulled only by devDependency `@types/koa2-ratelimit`; `koa2-ratelimit` uses the in-memory store in `src/middlewares/rate-limit.ts`).
  - Prefer upgrading parent packages over pinning exact versions in `overrides` — exact pins block future patch updates and create drift on subsequent Strapi upgrades.
- **Keep Node runtime targets synchronized**: When upgrading Strapi or dependencies, verify `engines.node` in `package.json`, the `Dockerfile` base image (`node:22-alpine`), and `@types/node` match the highest required Node engine in `package-lock.json` (for example, Strapi 5.68+ and `tar@8` require Node `>=22`).
- Never pass `--legacy-peer-deps` when updating `package-lock.json`, as it can rewrite lockfile metadata in a way that breaks `npm ci`.

## Secret Scanning & Artifact Hygiene
- Never commit `.gitleaksignore` entries pointing to Vite content-hashed filenames inside gitignored build outputs (`dist/`, `.strapi/`, `build/`). Those hashes change on every build.
- Remove generated build artifacts (`rm -rf dist .strapi`) before running working-tree secret scans (such as `gitleaks detect --no-git`) instead of adding brittle ignore entries or weakening allowlists.

## Mandatory Verification Checklist Before Opening a PR
1. **Clean install & typecheck**:
   ```bash
   npm ci && npx tsc --noEmit
   ```
2. **Build with zero peer-dep warnings**:
   ```bash
   npm run build
   ```
   Confirm both TS compilation and the admin panel build succeed with **no Strapi peer-dependency compatibility warnings**.
3. **Production / Docker install parity**:
   Verify a production-only install (`NODE_ENV=production npm install --omit=dev` or `--only=production`) followed by `npm run build` succeeds, matching `Dockerfile`.
4. **Runtime server smoke test** (mandatory for Strapi, config, middleware, or runtime dependency upgrades):
   Boot `npm run start` against an isolated PostgreSQL instance with required `.env.example` variables plus `ADMIN_REFRESH_TOKEN_LIFESPAN` and `ADMIN_MAX_SESSION_LIFESPAN`, and verify:
   - Internal migrations complete and `Strapi started successfully` is logged.
   - `GET /_health` returns `204`.
   - `GET /admin/init` and `GET /admin/project-type` return `200`.
   - `GET /admin` returns `200` HTML.
   - `GET /api/articles` responds as expected (e.g., `403` when unauthenticated) and includes `X-RateLimit-*` headers from `global::rate-limit`.
5. **Admin UI browser smoke test** (mandatory when changing Strapi, React, Vite, `styled-components`, or `react-router-dom`):
   Load `/admin` in a headless browser, register/log in, and navigate through Content Manager, Settings, and Media Library (set a high `RATE_LIMIT_THRESHOLD` during automated browsing). Verify **0 uncaught JS exceptions** and **no new router or hydration console errors**.
6. **Clean working tree check**:
   Delete temporary build outputs (`rm -rf dist .strapi`) and run `git status` to ensure only intended files are modified.

## Code & Repo Conventions
- When adding custom API behavior, update all 3 files in the same `src/api/<name>/` module (`routes`, `controllers`, `services`) to keep Strapi wiring consistent.
- Keep content-type schema changes aligned with generated types in `types/generated/contentTypes.d.ts`.
- Keep `config/*.ts` environment-driven rather than hardcoding environment-specific values.
- Respect query parser limits configured in `config/middlewares.ts` (`arrayLimit: 50`, `depth: 10`).
- There is currently no `test` script in `package.json`; rely on the build, runtime, and browser smoke checks above.
