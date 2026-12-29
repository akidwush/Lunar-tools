# Lunar Tools — setup / deployment checklist

> **Do not run these migrations until the separately approved final Supabase setup stage.** The project uses a **new, isolated Lunar Supabase project**, never the existing Nexora database.

## Components already present in source

- Web: React/Vite, mobile-first black-purple glass UI, categories loaded from the Lunar API and tool pages accessed from the dashboard.
- API: Node 22 service (default port 3000), secure session cookies, server-side catalog/role checks, admin controls at `/atmin112`, authenticated tools, and Auto Trace.
- Database migration files: `001_foundation.sql`, `002_users.sql`, `003_catalog.sql`.
- Initial catalog seed: categories in 001. Register missing tool rows through the [Catalog release workflow](./CATALOG_RELEASE_MOBILE.md), including for a new installation. After registration, the owner manages activation, access and display names in Lunar Control.
- Auto Trace engine: fixed provider endpoint behind the server. No local fallback or automatic provider re-submission.
- Docker Compose: Nginx web + internal Node API; loopback-only web port. The API is **not** directly published.
- Temporary Vercel preview uses the same shared Node handler via `api/[...path].ts`, with `server/**` included in Vercel Function. See `docs/VERCEL_TESTING.md`.

## Final-stage installation (not executed)

1. Create a new Supabase project under the intended Lunar account. Enable email/password signup and disable Confirm email in the Lunar Supabase Auth email provider settings. Public signup must return a session; never use an admin API to confirm an arbitrary existing account. Email ownership is not verified and self-service password recovery is intentionally unavailable.
2. Execute `database/001_foundation.sql`, `002_users.sql`, `003_catalog.sql` **in order** in that new project. Verify RLS and GRANTs, including no direct anon/authenticated browser table access.
3. Create the first trusted super admin using a Supabase Auth user and an authorized database-owner insert into `public.admin_users(user_id, authority)` with `authority='super_admin'`. Never promote users using browser profile metadata.
4. Copy `.env.example` to `.env` **on the VPS only**. Set real `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `APP_ORIGIN` with the exact HTTPS origin. Never commit `.env` or server secret keys. Optionally set `AUTO_TRACE_COLOR_PROVIDER_ENABLED=false` while testing.
5. Configure the outer trusted HTTPS proxy to forward traffic to `127.0.0.1:8080`. It must **overwrite** `X-Real-IP` with its trusted client address, e.g. `proxy_set_header X-Real-IP $remote_addr;` in outer Nginx. Never pass a client-controlled header unchanged. If using a CDN, configure the actual official trusted CIDRs first. Tighten the inner proxy's allowed upstream gateway CIDRs to match the deployment.
6. Run `docker compose config --quiet` then `docker compose up -d --build`. Secure `__Host-` session cookies deliberately require HTTPS.
7. Test `/api/health`, `/atmin112`, register/login/logout/refresh, user suspension, VVIP expiry, category maintenance, user roles, Auto Trace upload/preview/export, and actual proxy IP isolation.
8. Verify provider availability, SVG structure and visual fidelity against Nexora fixtures, mobile Chromium at 360/390/412px, desktop at 1440px, and 1000× zoom on a physical Android device **before announcing readiness**.

## Current source checks

```sh
npm install --no-audit --no-fund
node --experimental-strip-types --test server/*.test.ts
node --experimental-strip-types --test server/tools/auto-trace/*.test.ts
node --experimental-strip-types --test src/tools/svg-viewport.test.ts
npx tsc -p tsconfig.tools-server.json
npm run build
docker compose config --quiet
```

These checks do **not** verify a live Supabase database or outbound provider. Before final deployment, run the isolated E2E checks above.

## Access and provider policy

Guest/Member/VVIP access and maintenance are enforced on the Node API before real tracing execution. Suspending a user revokes access when the backend checks their profile. Admin tool/category changes use versioned RPCs and audit entries. A disabled provider returns an error; no substitute engine is used.

Sign-in from a tool's access screen carries its manifest ID in `/login?tool=<id>`. A successful sign-in opens the matching local tool route and runs its usual access check. Unknown or missing IDs land on the dashboard.

## Rate limiting

`TRUST_PROXY=true` is set **only** for the internal Docker API. It uses the normalized `X-Real-IP` header delivered by the internal Nginx container. Auth routes and Auto Trace routes have independent budgets. If running Node publicly outside this Compose topology, disable `TRUST_PROXY`. The in-memory limiters are not shared between multiple API replicas; use a centralized store before horizontal scaling.
