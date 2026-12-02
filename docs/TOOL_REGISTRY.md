# Universal Tool Registry v1.0

`server/tools/manifest.ts` is the single identity source. ToolId and ServerToolId are derived from it. Each definition specifies mode, positive integer contract version and inactive Member registration defaults with an existing category.

`src/tools/registry.ts` maps every ToolId to a lazy React page. `server/tools/registry.ts` requires adapters for online and hybrid tools; offline tools need no adapter. Adapters declare execution, configuration, payload limit and rate scope. Preserve original engine parameters, quality, provider, cancellation and output; never downgrade an engine to fit a contract.

`server/tools/registry-validator.ts` checks identity, metadata, registry completeness, orphans, defaults and adapter contracts. The release entry `scripts/catalog-sync.ts` binds the actual frontend registry to the catalog core, which validates against the actual manifest and server registry before inserting. The injectable core is not the production release entry. No caller-provided registry or error array is accepted by the release entry.

The release entry runs from source with development dependencies; it is not imported by the API runtime. The NodeNext server build excludes tests and frontend files. The Docker runtime installs only the XML parser dependency; Core CI checks compiled files and image isolation.

New tools must update the single manifest and applicable registries, document source/license and contract, and pass strict TypeScript, registry, engine parity, integration and browser tests. Do not add per-tool SQL.

The Supabase adapter is implemented. Pending: production apply authorization, concurrency verification against the actual database and controlled secure release workflow. No production writes are authorized by this foundation. Existing catalog settings must be preserved.

## Phase 02D — Registration resilience and security

Each insert has at most three attempts (two retries), a 10-second request timeout and a 35-second overall deadline including reconciliation and backoff. Backoff starts at 100 ms, doubles, adds 0–99 ms jitter and never waits more than 2 seconds. Retry-After is respected; stop rather than retry early if it exceeds the cap or remaining deadline. Serialization failure and rate limiting are retryable; foreign-key and authorization failures are permanent. Duplicate 23505 is reconciled by exact ID, not arbitrary HTTP 409. Ambiguous writes require reconciliation before retry; a confirmed existing row does not prove insert ownership. Unresolved outcomes are uncertain, not success.

Concurrent registration relies on the existing primary key, not a process mutex. Reports distinguish existing, inserted, concurrent, failed, uncertain and notAttempted. Stop on failure and rerun safely without overwriting existing configuration. Multi-row registration is not atomic. Mock tests cover independent adapters, conflicts and failure paths but do not prove live database behavior.

The production adapter blocks inserts before transport. Release authorization remains pending. Transport requires HTTPS and same-origin paths and rejects redirects; public HTTP errors use an allowlist. Docker excludes local environment variants. CI scans tracked source and frontend build markers using a synthetic credential sentinel; pattern checks are not a complete secret audit or proof about Git history or deployed environments.

## Phase 02E — Dry-run and production protection

Dry-run is the default. The injectable synchronizer requires literal boolean true for apply and rejects malformed or duplicate snapshot identities before registration. Read failures propagate without a registration write; re-read failures stop further registration. Existing, pending, orphaned and blockers are reported for valid snapshots. The read-only release planning entry `planCatalogRegistration()` binds the actual registry and production adapter without accepting an apply flag or injected store. The production adapter rejects every insert before transport. Mock apply remains fixture-only; no startup or HTTP registration entry is introduced. Preview and production both remain write-blocked through this adapter. Live environment selection and owner-authorized apply are deferred to controlled release. Snapshot validation is not a transactional database snapshot guarantee.

## Phase 02F/02G — Integration and acceptance

The release planning integration test exercises the actual manifest, frontend registry, server registry, validator, synchronizer and read-only Supabase adapter with intercepted fetch. Synthetic preview and production configurations use distinct origins; both must issue only GET requests and reject inserts. This verifies behavior under separate supplied configurations, not the actual deployment environment assignments. Both environments remain write-blocked; live credential/project separation and owner-approved apply are release-phase requirements.

The tracked-source security check restricts registration module references and named entry points to release modules and tests. It is a lexical regression check, not a complete semantic call graph or proof against obfuscated/dynamic imports. Frontend artifact checks remain mandatory. No registration is triggered by startup, HTTP requests or PR workflows. Final acceptance requires successful Core and Browser CI at the exact candidate SHA; mock concurrency does not establish live database concurrency.

## Phase 03 — Secure read-only CLI

Run from a clean Git checkout with Node 22 and installed dependencies:

```sh
node --experimental-strip-types scripts/catalog-release.ts --target preview
node --experimental-strip-types scripts/catalog-release.ts --target production --json
```

Set LUNAR_RELEASE_TARGET to the explicit target, SUPABASE_URL to its configured HTTPS origin, and LUNAR_PREVIEW_SUPABASE_URL and LUNAR_PRODUCTION_SUPABASE_URL to distinct approved origins. Supply the existing server credentials through environment configuration, never arguments. The CLI rejects mismatches, unknown or repeated flags and --apply. Exit 0 means a valid dry-run plan, 1 means blocked or unavailable plan, 2 means invalid arguments or dirty checkout. Output includes commit, target, per-tool contract versions, pending/existing/orphaned IDs, blockers and fingerprint. JSON also includes hashed origin and Git tree identity. No credentials are emitted.

The pure release validator compares fresh and saved plan identities, same-commit CI evidence, target, artifact identity, fingerprint and explicit owner approval bound to the fingerprint. It always denies apply even when all fixture evidence matches. Evidence booleans are not authenticated approval or live CI verification; Git tree identity is not a built artifact digest. Trusted CI evidence, authenticated owner approval, immutable artifact attestation and verified deployment environment bindings remain future release requirements. No release workflow or production write is enabled.

## Phase 04 — Artifact and trusted evidence

Build frontend and server first: `npm run build` and `npx tsc -p tsconfig.server-build.json`. The CLI now requires nonempty dist and build-server directories, hashes sorted relative paths and file bytes with SHA-256, rejects symlinks and checks the digest again after planning. Git tree remains supplementary metadata. Local digest is not proof of CI artifact provenance.

The trusted readiness helper queries GitHub Actions at its fixed API origin using a server-only LUNAR_CI_TOKEN, checks repository, exact commit, successful completion and both workflow paths. Owner evidence requires an Ed25519 signature over JSON array [domain "lunar-owner-approval-v1", repository, owner subject, commit, target, artifact digest, plan fingerprint, expiry in epoch milliseconds]. Configure LUNAR_OWNER_ID and LUNAR_OWNER_PUBLIC_KEY through a trusted owner-controlled environment. Missing configuration fails closed. The old boolean validator is fixture-only; neither helper authorizes writes. Actual owner key enrollment, authenticated CI artifact provenance, trusted environment configuration and fresh approval are external prerequisites. Production apply remains blocked.

## Integrating a new engine

1. Audit upstream license, commit, algorithms, parameters and resource limits. Choose offline, online or hybrid; preserve engine parity.
2. Add src/tools/<id>/ToolPage.tsx and required core, types, hooks and tests. Register a stable ID and contract version in server/tools/manifest.ts with existing category, inactive Member defaults.
3. Add a lazy page to src/tools/registry.ts. Offline needs no server adapter. Online/hybrid add server/tools/<id>/engine.ts and route.ts and register the adapter in server/tools/registry.ts with payload limits, rate scope, validation, cancellation and safe errors. Hybrid documents data transfers.
4. Run registry, engine parity, access, cancellation, error, integration and browser tests; build both artifacts. Document the tool in docs/tools/<id>.md.
5. Run the read-only CLI with explicit target and inspect pending/existing/orphaned/blockers. Never overwrite owner configuration or add per-tool SQL.
6. Controlled release requires exact-commit CI, fresh plan, artifact provenance and authenticated owner approval. Functional acceptance and engine integration readiness do not authorize production registration.

## Catalog visibility and registration on Vercel

Preview and production serve the catalog from their configured Supabase project. To appear publicly, a tool needs a matching manifest ID and an active database row in an active category. A manifest entry alone has no public card. The owner dashboard lists registered rows, including inactive tools, and saves changes to existing rows.

Run the read-only release planner against the Supabase project bound to the deployment being investigated. Its proposed registrations include the exact manifest-derived rows and are included in the approval fingerprint. Pending IDs have no row. Existing IDs may be inactive or assigned to an inactive category; inspect these settings in Lunar Control. Resolve any reported category or registry blockers first.

The release planner and its live adapter still block writes. An approved writer must use the existing catalog contract with the proposed inactive Member defaults, retain existing rows and require fresh, target-bound owner approval before production insertion. Registration does not authorize provider use or activate a tool. No per-tool SQL is required.
