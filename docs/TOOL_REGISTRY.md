# Universal Tool Registry v1.0

`server/tools/manifest.ts` is the single identity source. ToolId and ServerToolId are derived from it. Each definition specifies mode, positive integer contract version and inactive Member registration defaults with an existing category.

`src/tools/registry.ts` maps every ToolId to a lazy React page. `server/tools/registry.ts` requires adapters for online and hybrid tools; offline tools need no adapter. Adapters declare execution, configuration, payload limit and rate scope. Preserve original engine parameters, quality, provider, cancellation and output; never downgrade an engine to fit a contract.

`server/tools/registry-validator.ts` checks identity, metadata, registry completeness, orphans, defaults and adapter contracts. The release entry `scripts/catalog-sync.ts` binds the actual frontend registry to the catalog core, which validates against the actual manifest and server registry before inserting. The injectable core is not the production release entry. No caller-provided registry or error array is accepted by the release entry.

The release entry runs from source with development dependencies; it is not imported by the API runtime. The NodeNext server build excludes tests and frontend files. The Docker runtime installs only the XML parser dependency; Core CI checks compiled files and image isolation.

New tools must update the single manifest and applicable registries, document source/license and contract, and pass strict TypeScript, registry, engine parity, integration and browser tests. Do not add per-tool SQL.

Pending Phase 02: real Supabase adapter, production apply authorization, concurrency verification against the actual database and controlled secure release workflow. No production writes are authorized by this foundation. Existing catalog settings must be preserved.

## Phase 02D — Registration resilience and security

Each insert has at most three attempts (two retries), a 10-second request timeout and a 35-second overall deadline including reconciliation and backoff. Backoff starts at 100 ms, doubles, adds 0–99 ms jitter and never waits more than 2 seconds. Retry-After is respected; stop rather than retry early if it exceeds the cap or remaining deadline. Serialization failure and rate limiting are retryable; foreign-key and authorization failures are permanent. Duplicate 23505 is reconciled by exact ID, not arbitrary HTTP 409. Ambiguous writes require reconciliation before retry; a confirmed existing row does not prove insert ownership. Unresolved outcomes are uncertain, not success.

Concurrent registration relies on the existing primary key, not a process mutex. Reports distinguish existing, inserted, concurrent, failed, uncertain and notAttempted. Stop on failure and rerun safely without overwriting existing configuration. Multi-row registration is not atomic. Mock tests cover independent adapters, conflicts and failure paths but do not prove live database behavior.

The production adapter blocks inserts before transport. Release authorization remains pending. Transport requires HTTPS and same-origin paths and rejects redirects; public HTTP errors use an allowlist. Docker excludes local environment variants. CI scans tracked source and frontend build markers using a synthetic credential sentinel; pattern checks are not a complete secret audit or proof about Git history or deployed environments.
