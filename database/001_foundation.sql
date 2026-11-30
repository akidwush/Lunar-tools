-- Run only in a NEW Lunar Tools Supabase project.
begin;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 suspended boolean not null default false,
 vvip_until timestamptz,
 created_at timestamptz not null default now()
);
create table public.admin_users (
 user_id uuid primary key references auth.users(id) on delete cascade,
 active boolean not null default true
);
create table public.categories (
 id text primary key check (id ~ '^[a-z][a-z0-9_-]{0,63}$'),
 name text not null check (char_length(name) between 1 and 80),
 sort_order integer not null default 0,
 active boolean not null default true
);
create table public.tools (
 id text primary key check (id ~ '^[a-z][a-z0-9_-]{0,63}$'),
 name text not null check (char_length(name) between 1 and 80),
 category_id text not null references public.categories(id),
 access_policy text not null default 'member' check (access_policy in ('guest','member','vvip')),
 active boolean not null default false,
 sort_order integer not null default 0,
 version integer not null default 1,
 updated_at timestamptz not null default now()
);
create table public.audit_log (
 id bigint generated always as identity primary key,
 actor uuid references auth.users(id) on delete set null,
 action text not null,
 entity_id text not null,
 before_data jsonb,
 after_data jsonb,
 created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.categories enable row level security;
alter table public.tools enable row level security;
alter table public.audit_log enable row level security;
revoke all on public.profiles,public.admin_users,public.categories,public.tools,public.audit_log from public,anon,authenticated;
grant select,insert,update,delete on public.profiles,public.admin_users,public.categories,public.tools,public.audit_log to service_role;
grant usage,select on sequence public.audit_log_id_seq to service_role;
-- API-only access: no browser Data API grants or permissive policies.
insert into public.categories(id,name,sort_order) values
 ('tools','Tools',10),('converter','Converter',20),('download','Download',30),('eksternal','Eksternal',40);
commit;
