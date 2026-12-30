# Lunar Tools — Agent instructions

Seluruh agent wajib membaca dan mematuhi [ANTI_GIMMICK.md](./ANTI_GIMMICK.md) sebelum mengubah Lunar Tools.
Before implementing, modifying, moving, or integrating any tool, read and follow [Agentools.md](./Agentools.md) in full. Its architecture, TypeScript, security, performance, testing, and Git requirements are mandatory. Inspect the actual repository before making changes. Do not merge, deploy, or execute live database migrations without explicit approval.

Before creating or modifying any UI, UX, CSS, icon, layout, or animation, read and follow [AgentUI.md](./AgentUI.md) in full. Both documents apply to tool interfaces. The mandatory section 0 of AgentUI.md applies to EVERY existing and new tool: public-dashboard-derived colors only, no purple UI, no decorative borders, and filled controls. A violation blocks release. Preserve approved Lunar branding and user instructions; do not silently redesign unrelated components.

## Absolute development protocol

Applies to every revision, tool, feature, UI, engine, backend, database and deployment task.

1. Understand the user's complete prompt, scope, constraints and intended outcome. Identify ambiguity and confirm with the user before implementation. Do not assume consequential requirements or add unsolicited features.
2. Before editing, thoroughly audit supplied code and the actual repository: structure, dependencies, frontend, backend, authentication, sessions, authorization, security, database, SQL, engines, algorithms, regressions, duplication, conflicts, dead code and Vercel/VPS compatibility. Inspect actual code, not merely filenames. Disclose inaccessible or unverified areas.
3. Read and understand AGENTS.md, AgentUI.md, Agentools.md, README.md, docs/ and applicable engine/feature documentation before implementation. Follow all applicable instructions.
4. Keep the existing Supabase project and database. SQL must be minimal, clean, centralized and universal. No per-tool SQL, duplicate structures, new database, table or migration without demonstrated need and explicit approval. Membership is Member or VIP only; administrative access belongs exclusively to the project owner. No additional role system.
5. Keep the repository modular and TypeScript-based. Preserve engine algorithms and functionality, avoid duplicate engines/backends and overengineering, maintain Vercel/VPS compatibility, obey UI and anti-AI-slop rules, and avoid unrelated changes.
6. Validate with TypeScript checks, build, relevant tests, regression checks and actual functional testing. For UI changes verify mobile and desktop. Never claim unperformed tests passed.
7. Deliver a Markdown report for every task containing: (A) understood requirements and scope; (B) audit findings, causes, impacts and solutions; (C) added, modified and deleted files with reasons; (D) repository tree, modularity, cleanliness and duplication findings; (E) database/SQL changes or explicit confirmation of none; (F) passed, failed and unperformed tests; (G) actual website screenshots on mobile and desktop where applicable, never mockups as implementation evidence; (H) branch, commits, PR, CI/CD status, blockers and merge readiness. If screenshots cannot be captured, explicitly disclose why. Distinguish uploaded code, passed tests and verified readiness.
8. Never fabricate audits, tests or screenshots, assume ambiguous requirements, add unnecessary complexity, or merge without explicit user approval. Existing restrictions on deployment and live migrations remain mandatory.

Required sequence: understand → clarify ambiguity → read documentation → audit → implement → test → capture actual screenshots where applicable → Markdown report.

## Public catalog visibility — mandatory

All active implemented tools in active categories must be visible to guests, Members and VIP users. Membership controls opening and execution, never catalog visibility. Do not filter tool cards by allowed, role or access_policy. Keep server-side execution authorization and owner-controlled activation intact. Regression tests must verify identical visible tool IDs across membership states.
