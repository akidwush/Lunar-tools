# Lunar Tools — audit repository (30 November 2026)

Source audited: `main` at `833903fedf381fb27e4f87bba29f2a110aa0c4de`. This is a static source-code/config review plus GitHub Actions evidence, **not** a production VPS, live Supabase, payment, network provider, Android hardware or browser E2E audit. The following findings are source-grounded and should not be interpreted as incidents observed in production.

## Scope and state

- Frontend: React 19 + Vite 6 + TypeScript, Motion, dark-purple glass design; SPA public catalog, standalone hash-route tool pages.
- Server: Node 22 native HTTP, same-origin API, Supabase Auth and privileged REST/RPC, server-enforced tool access.
- Admin: `/atmin112`, account/admin checks, user role/suspend/VVIP, categories/tool order, maintenance, auditing through SQL functions.
- Converter: Auto Trace uses exactly one fixed upstream tracing provider; frontend preprocesses raster and sanitizes SVG; no fallback geometry engine.
- Deployment: two containers (Nginx + Node), web bind loopback and HTTPS reverse proxy expected, new independent Supabase account. No SQL migrations have been executed as part of this audit.
- CI on audited main was green: https://github.com/akidwush/Lunar-tools/actions/runs/46403072340 . However it only covered Node unit tests, syntax and frontend build.

## Prioritized findings

| Priority | Component | Finding | Action |
| --- | --- | --- | --- |
| P0 | `src/tools/vecto-preview.js` | Native SVG zoom viewer rebuilt provider output from `<path>` only, silently dropping groups, transforms, gradients, clip paths, and all other shapes; visual comparison could misrepresent accepted SVG. | Fixed on this audit branch: use Nexora sanitization and import full SVG DOM; add preservation fixture regression. |
| P0 | `server/index.mjs` | `req.socket.remoteAddress` was shared across visitors behind Nginx; a busy visitor could rate-limit others. Auth and tracing shared the same 20/min budget. | Fixed on this audit branch: separate auth/trace budgets and trust only normalized X-Real-IP from the internal proxy. |
| P0 | `package.json` | XML parser `@xmldom/xmldom@0.9.8` predates the security fixes published in 0.9.12. | Upgraded to 0.9.12; isolated parsing regression tests pass. Source: https://security.snyk.io/package/npm/%40xmldom%2Fxmldom . |
| P1 | npm resolution | A temporary npm registry mismatch attempted Rollup 4.69.1 and returned HTTP 404, breaking dependency installation. | Pinned transitive Rollup 4.69.0 through npm overrides; CI install/build now passes. |
| P1 | VPS trust chain | Accurate visitor IP requires an outer TLS proxy that overwrites X-Real-IP. If missing, all visitors may still appear as Docker gateway IP. | Document proxy contract and test on the actual VPS; do not enable TRUST_PROXY for publicly exposed Node servers. |
| P1 | `src/tools/AutoTrace.tsx` | A real source file can only be traced once Supabase migration and a live provider connection are available. CI fixtures do not prove a live provider response. | Keep merge/deploy blocked on live isolated environment verification. |
| P1 | `src/tools/vecto-preview.js` | The 1000× preview is implemented, but no physical Android GPU/resource test or screenshot comparison exists in Lunar CI. | Add Android Chromium 360/390/412px and desktop 1440px fixture checks. |
| P1 | `server/index.mjs` | `/api/auth/reset` accepts an access token; recovery-specific semantics and end-to-end expiry/one-time use were not verified. | Audit Supabase password recovery end-to-end before production; avoid changing Auth contracts blindly. |
| P1 | `database/001-004` | Migrations use RLS-denied browser access and server-side RPC, but have **not** been run against the intended new Supabase project or checked with live roles. | Apply only to a new Lunar Supabase project at the agreed final stage. Verify anon/member/admin/suspended and RPC grants there. |
| P1 | `server/index.mjs` | Auth and tool execution integration uses real Supabase requests that are not exercised by CI. | Add isolated API integration tests with a stubbed Supabase HTTP upstream. |
| P2 | `src/App.tsx` | VVIP header video customization is local component state and not a persisted admin-managed settings system. | A future audited Universal Settings Engine after core stability. |
| P2 | `docs/CORE_SETUP.md` | Setup document describes old catalog status and was not updated after public/catalog/Auto Trace merge. | Update setup guidance to match current code. |
| P2 | `server/rate-limit.mjs` | The new limiter is process-local; multiple API replicas would not share counters. | Keep one API replica for now, or use Redis/central storage if scaling out. |

## Changes in audit PR

1. The 1000× viewport retains the entire sanitized SVG tree. It does **not** replace or downgrade the tracing engine, and does **not** change the public Auto Trace card/name.
2. Per-client auth/trace budgets use different namespaces. The trace budget is checked before DB lookups.
3. Inner Nginx overwrites `X-Real-IP` after optionally resolving an address from a **trusted Docker/host gateway**. Node trusts that header only in Compose, where its port is not published.
4. Add unit tests for proxy isolation, header validation, window expiry, SVG vector fidelity, and Compose config validation.
5. Exercise the real Node HTTP routes against an in-process mock Supabase: guest/member authorization, suspension, maintenance, admin denial, and provider-disabled behavior. No live Supabase or provider requests are made.
6. Patch the XML DOM parser and constrain Rollup resolution so CI can reproduce the installation.

## Required trusted TLS proxy setup

The *outer* host HTTPS reverse proxy (in front of bound `127.0.0.1:8080`) must set its `X-Real-IP` from a **verified client connection address**, e.g. Nginx `proxy_set_header X-Real-IP $remote_addr;`. Never pass client-supplied `X-Real-IP` unchanged. When a CDN is in front, the outer proxy must explicitly trust **only official CDN IP ranges** before resolving client IP. The inner Nginx's trusted-gateway ranges should be tightened to the actual Docker network in production. If no outer trusted proxy exists, disable the forwarded-IP trust and rely on socket IP limits.

## What is NOT verified

Actual deployment, real-provider output/fidelity, SSL and reverse-proxy configuration, real Supabase roles and DB grants, dynamic security testing, touchscreen performance/60fps, and Chromium screenshot regressions are **not verified**. Successful GitHub Actions source tests cannot substitute for these checks.
