# Lunar Tools — Auto Trace (Converter)

Source reference: `akidwush/dika-nexora-ganteng` main, specifically `lib/auto-trace.js`, `assets/js/features/image-vectorizer.js`, and `docs/AUTO_TRACE_VECTOR_INK_ONLY.md`.

## True engine
Vector Ink Cloud Functions is the only raster-to-SVG tracing provider used by the referenced Nexora V1 tool. This is not the C# Vecto engine. Neither a local B&W fallback nor a second provider is present.

## Architecture
Mobile React page `src/tools/AutoTrace.tsx` -> same-origin `POST /api/tools/auto-trace/execute` -> server catalog + role + maintenance authorization -> `runAutoTrace` -> fixed Vector Ink endpoint. The browser never sends a provider URL. PNG/JPEG/WEBP are prepared client-side, with a 12MB input cap, 1600-side/2.2MP primary budget, 960-side/650k retry for browser preprocessing, and ~2MB compressed payload budget. No client-side tracing geometry.

A successful request yields provider SVG; output is validated on the server and sanitized again on the client before preview/export. A failed provider request leaves no SVG, no download, no fallback, and no automatic provider retry. Cancellation cannot guarantee upstream work stops. Each new submission is a fresh request.

**Important parity limitation:** the Luna frontend ports the preprocessing thresholds and provider options from Nexora; the advanced SVG sanitizer and transform-aware Ungroup are *not* exact copies of Nexora's implementation. Unsupported/complex SVGs may be rejected; do not claim pixel-perfect or complete feature parity until browser fixtures and side-by-side provider-output tests run. No production live provider checks have been performed in this repository.

## Catalog
Migration `database/004_auto_trace.sql` inserts `auto-trace` under `converter`, with guest policy and active=true if not already present. Existing rows remain untouched. Admin can change category, policy, active and maintenance after migration. To test on VPS, first configure an isolated Lunar Supabase instance and execute migrations 001–004 in order; this migration has NOT been applied.

## Deployment
Docker Compose API has the XML parser dependency in `server/Dockerfile`. `AUTO_TRACE_COLOR_PROVIDER_ENABLED=false` disables provider execution. Production requires outbound HTTPS from VPS to the fixed provider. No Vercel requirement.

## CI
Node contract tests use an injected provider fixture and do not send real requests. CI compiles React frontend but does not run an actual browser conversion.
