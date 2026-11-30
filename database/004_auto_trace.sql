-- Run after 001_foundation.sql, 002_users.sql and 003_catalog.sql in NEW Lunar Supabase only.
begin;
insert into public.tools(id,name,category_id,access_policy,active,maintenance,maintenance_message,sort_order,version)
values ('auto-trace','Auto Trace','converter','guest',true,false,'',10,1)
on conflict(id) do nothing;
-- This is the sole bootstrap tool. Afterwards category, access and active state belong to Lunar Control.
commit;
