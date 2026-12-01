# Universal Tool Registry v1.0

`server/tools/manifest.ts` is the single identity source. ToolId and ServerToolId are derived from it. Each definition specifies mode, positive integer contract version and inactive Member registration defaults with an existing category.

`src/tools/registry.ts` maps every ToolId to a lazy React page. `server/tools/registry.ts` requires adapters for online and hybrid tools; offline tools need no adapter. Adapters declare execution, configuration, payload limit and rate scope. Preserve original engine parameters, quality, provider, cancellation and output; never downgrade an engine to fit a contract.

`server/tools/registry-validator.ts` checks identity, metadata, registry completeness, orphans, defaults and adapter contracts. The release entry `scripts/catalog-sync.ts` binds the actual frontend registry to the catalog core, which validates against the actual manifest and server registry before inserting. The injectable core is not the production release entry. No caller-provided registry or error array is accepted by the release entry.

The release entry runs from source with development dependencies; it is not imported by the API runtime. The NodeNext server build excludes tests and frontend files. The Docker runtime installs only the XML parser dependency; Core CI checks compiled files and image isolation.

New tools must update the single manifest and applicable registries, document source/license and contract, and pass strict TypeScript, registry, engine parity, integration and browser tests. Do not add per-tool SQL.

Pending Phase 02: real Supabase adapter, production apply authorization, concurrency verification against the actual database and controlled secure release workflow. No production writes are authorized by this foundation. Existing catalog settings must be preserved.
