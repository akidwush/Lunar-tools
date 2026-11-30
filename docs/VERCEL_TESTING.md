# Lunar Tools — Vercel Testing and VPS Production

One repository, one backend handler (`server/handler.ts`), one tool registry, one engine. The two targets differ only in entrypoint and deployment infrastructure.

| Target | Entry point | Hosting | Intended purpose |
| --- | --- | --- | --- |
| Vercel Preview | `api/[...path].ts` → `server/handler.ts` | Vercel Functions + Vite | Temporary online testing |
| VPS | `server/index.ts` → `server/handler.ts` | Node 22 Docker container + Nginx | Production |

The Vercel function config **must include** `server/**` in `functions["api/[...path].ts"].includeFiles`. Without it, the deployed function imports `/var/task/server/handler.ts` but the file is missing and returns `FUNCTION_INVOCATION_FAILED` even when the frontend builds successfully. This was reproduced in the original PR #11 preview and fixed on the PR branch. Native TS import is used by the Vercel Node runtime; VPS compiles TS to JS during Docker build.

## Vercel preview setup

1. Import `akidwush/Lunar-tools` into Vercel, framework **Vite**, root directory `./`, command `npm run build`, output `dist`. Keep the connected repository on `main` for production and preview the separate feature branch; **do not promote a testing branch to production**.
2. In Vercel project environment variables (Preview), set **server-only**: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. A previously exposed secret key must be rotated. Do **not** add `VITE_` prefixes or hardcode credentials. `APP_ORIGIN` is optional in Vercel: if absent, the backend takes the Vercel-provided `VERCEL_URL`. For a stable production alias, explicitly set the HTTPS `APP_ORIGIN` for that environment.
3. Never enable `TRUST_PROXY=true` in Vercel. The backend allows CSRF origins only if they exactly match `APP_ORIGIN` or Vercel platform-provided deployment/branch/project URLs ending in `.vercel.app`; no arbitrary Host-header fallback.
4. Open the **preview deployment URL**, not `lunar-tools-coral.vercel.app` while changes remain in an unmerged branch. Preview deployments may require Vercel Authentication.
5. Verify `/api/health` returns HTTP 200 with `{"configured":true}`; this only confirms environment and a running API. Verify `/api/catalog` separately; it fails if Lunar database migrations are not installed.
6. After the database is installed on the **new isolated Lunar Supabase project** (not Nexora), sign in to `/atmin112` as the authorized project owner and manage the existing `auto-trace` catalog entry. Manual creation of new tools is not offered in the dashboard; do not create records or run migrations as part of the admin UI revision.
7. Check registration, login, roles, categories, maintenance, tool access, preview SVG and download. The Vercel response limit may prevent large SVG responses; do not silently compress, truncate, or downgrade output.

## VPS production setup

1. Configure exact HTTPS `APP_ORIGIN` and the same three Supabase server environment variables in a protected VPS `.env` file. Never commit them.
2. Set an external HTTPS reverse proxy that overwrites client-IP headers and forwards requests to the loopback-bound Nginx application. Review `nginx.conf` trust boundaries before exposing the service.
3. Verify `docker compose config --quiet`, then `docker compose up -d --build`. `server/Dockerfile` compiles TS with `tsconfig.server-build.json` and runs `server/index.js`. Backend executes exactly the shared `handleRequest`.
4. Check `/api/health`, `/api/catalog`, admin, auth, access policy and Auto Trace, including cancellation, timeout, provider errors and mobile browser tests.

## Diagnostics

- Vercel builds successfully, runtime `ERR_MODULE_NOT_FOUND`: check `vercel.json` `includeFiles`; inspect function runtime logs.
- `/api/health` 503 configured:false: a server-only variable or Vercel origin is missing.
- `/api/catalog` error `UPSTREAM_REJECTED`: inspect Supabase URL, access grants and whether migrations 001–003 were successfully applied; never assume the problem is the frontend.
- `main` website unchanged: test the feature-branch preview URL, or merge the reviewed PR and allow production to redeploy.
- Token/session error: verify HTTPS and cookie scope; Vercel and VPS hostnames have **separate** cookies.
- Vercel uses ephemeral instances, so the in-memory rate limiter is per instance. It is suitable for controlled preview only, **not** an assurance of distributed production rate limiting.
- Vercel `maxDuration:120` is the configured limit, not a guarantee of what the account and project actually support. Provider request timeout and platform limits remain separate.

No SQL migration, Supabase content, frontend UI, tracing algorithm or provider configuration is changed by this deployment adapter.
