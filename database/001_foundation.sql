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
create function public.save_tool(p_actor uuid,p_id text,p_name text,p_category text,p_policy text,p_active boolean,p_order integer,p_version integer)
returns public.tools language plpgsql security invoker set search_path = '' as $$
declare old_row public.tools; new_row public.tools;
begin
 if not exists(select 1 from public.admin_users where user_id=p_actor and active) or exists(select 1 from public.profiles where id=p_actor and suspended) then raise exception 'admin required' using errcode='42501'; end if;
 select * into old_row from public.tools where id=p_id for update;
 if not found then
  if p_version<>0 then raise exception 'version conflict' using errcode='40001'; end if;
  insert into public.tools(id,name,category_id,access_policy,active,sort_order) values(p_id,p_name,p_category,p_policy,p_active,p_order) returning * into new_row;
 else
  if old_row.version<>p_version then raise exception 'version conflict' using errcode='40001'; end if;
  update public.tools set name=p_name,category_id=p_category,access_policy=p_policy,active=p_active,sort_order=p_order,version=version+1,updated_at=now() where id=p_id returning * into new_row;
 end if;
 insert into public.audit_log(actor,action,entity_id,before_data,after_data) values(p_actor,'tool.save',p_id,to_jsonb(old_row),to_jsonb(new_row));
 return new_row;
end $$;
revoke all on function public.save_tool(uuid,text,text,text,text,boolean,integer,integer) from public,anon,authenticated;
grant execute on function public.save_tool(uuid,text,text,text,text,boolean,integer,integer) to service_role;
commit;
