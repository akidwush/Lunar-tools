# Lunar Core setup
This branch targets a NEW Supabase project only. Do not run SQL against Nexora.
1. Create a new Supabase project under the intended account.
2. Run database/001_foundation.sql then database/002_users.sql in its SQL editor. Verify RLS and grants; no browser direct table access is intended.
3. Create the first admin user in Supabase Auth, then as database owner insert its UUID into public.admin_users(user_id,authority) with authority = 'super_admin'. Never promote users from user metadata.
4. Copy .env.example to .env on VPS and fill project URL, publishable key and secret key. Never commit secrets.
5. docker compose up -d --build. Put HTTPS reverse proxy in front of localhost:8080 and set APP_ORIGIN to exact HTTPS origin. Secure cookies intentionally require HTTPS.
6. Open /atmin112 and sign in. Access cookies expire within one hour; refresh cookies expire after seven days. Configure email confirmation, SMTP and allowed redirect URL /reset-password. Recovery uses the implicit email link flow.
7. Run node --test server/policy.test.mjs. Verify guest/member/vvip and expired/suspended accounts against the new database before production.
Catalog has no tools seeded. Categories are seeded; category CRUD is next. The public dashboard remains unchanged and is not yet wired to the API. Every future engine must enforce canUse server-side before execution; catalog access checks alone do not protect an engine.

## Catalog V1
After 001 and 002, run database/003_catalog.sql before deploying this branch. Categories may be created, renamed, reordered and disabled (not hard-deleted). Tools support maintenance independently of visibility. Maintenance denies access for every tier. Public UI integration is deferred. Run node --test server/*.test.mjs.
