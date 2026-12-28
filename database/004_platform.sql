begin;

create table public.website_settings (
 singleton boolean primary key default true check (singleton),
 config jsonb not null default '{}' check (jsonb_typeof(config)='object' and octet_length(config::text)<=40000),
 version integer not null default 1 check (version>0)
);
insert into public.website_settings default values;

create table public.announcements (
 id uuid primary key default gen_random_uuid(),
 title text not null check (char_length(title) between 1 and 120),
 body text not null check (char_length(body) between 1 and 3000),
 status text not null check (status in ('draft','active','archived')),
 starts_at timestamptz not null,
 ends_at timestamptz check (ends_at>starts_at),
 version integer not null default 1 check (version>0),
 updated_at timestamptz not null default now()
);
create index announcements_public_schedule on public.announcements(starts_at desc,id) where status='active';
create index announcements_admin_order on public.announcements(updated_at desc,id);
create index audit_log_action_id on public.audit_log(action,id desc);

create table public.feedback (
 id uuid primary key default gen_random_uuid(),
 kind text not null check (kind in ('feedback','bug')),
 message text not null check (char_length(message) between 10 and 2000),
 status text not null default 'new' check (status in ('new','reviewing','resolved')),
 version integer not null default 1 check (version>0),
 created_at timestamptz not null default now()
);
create index feedback_status_order on public.feedback(status,created_at desc,id);
create index feedback_created_order on public.feedback(created_at desc,id);
create table public.feedback_rate (
 client_key text primary key check (client_key ~ '^[a-f0-9]{64}$'),
 window_end timestamptz not null,
 submissions integer not null check (submissions between 1 and 5)
);
create index feedback_rate_expiry on public.feedback_rate(window_end);

alter table public.website_settings enable row level security;
alter table public.announcements enable row level security;
alter table public.feedback enable row level security;
alter table public.feedback_rate enable row level security;
revoke all on public.website_settings,public.announcements,public.feedback,public.feedback_rate from public,anon,authenticated;
grant select,update on public.website_settings,public.feedback to service_role;
grant select,insert,update on public.announcements to service_role;
grant insert on public.feedback to service_role;
grant select,insert,update,delete on public.feedback_rate to service_role;

grant usage on schema lunar_private to service_role;
create function lunar_private.platform_owner(p_actor uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select (select count(*)=1 and count(*) filter (where user_id=p_actor)=1
         from public.admin_users where active and authority='super_admin')
        and exists(select 1 from public.profiles where id=p_actor and not suspended);
$$;
revoke all on function lunar_private.platform_owner(uuid) from public,anon,authenticated;
grant execute on function lunar_private.platform_owner(uuid) to service_role;

create function public.platform_overview() returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
  'users',(select jsonb_build_object('total',count(*),'vipActive',count(*) filter(where not suspended and vvip_until>now()),
    'vipExpired',count(*) filter(where vvip_until<=now()),'suspended',count(*) filter(where suspended)) from public.profiles),
  'tools',(select jsonb_build_object('active',count(*) filter(where active and not maintenance),'inactive',count(*) filter(where not active),
    'maintenance',count(*) filter(where active and maintenance)) from public.tools),
  'categories',(select jsonb_build_object('active',count(*) filter(where active),'inactive',count(*) filter(where not active)) from public.categories)
 );
$$;

create function public.platform_save_settings(p_actor uuid,p_config jsonb,p_version integer) returns integer
language plpgsql security invoker set search_path='' as $$
declare next_version integer;
begin
 if not lunar_private.platform_owner(p_actor) then raise exception 'owner only' using errcode='42501'; end if;
 -- Settings clients from before favicon support omit the key. An explicit
 -- empty string clears the override, while omission preserves the saved icon.
 update public.website_settings set
  config=case when not (p_config ? 'favicon') and config ? 'favicon'
    then p_config || jsonb_build_object('favicon',config->'favicon') else p_config end,
  version=version+1 where singleton and version=p_version returning version into next_version;
 if not found then raise exception 'version conflict' using errcode='PT409'; end if;
 insert into public.audit_log(actor,action,entity_id) values(p_actor,'website.save','website');
 return next_version;
end;
$$;

create function public.platform_save_announcement(p_actor uuid,p_id uuid,p_version integer,p_title text,p_body text,p_status text,p_starts timestamptz,p_ends timestamptz)
returns uuid language plpgsql security invoker set search_path='' as $$
declare saved_id uuid;
begin
 if not lunar_private.platform_owner(p_actor) then raise exception 'owner only' using errcode='42501'; end if;
 if p_id is null and p_version=0 then
  insert into public.announcements(title,body,status,starts_at,ends_at) values(p_title,p_body,p_status,p_starts,p_ends) returning id into saved_id;
 else
  update public.announcements set title=p_title,body=p_body,status=p_status,starts_at=p_starts,ends_at=p_ends,version=version+1,updated_at=now()
   where id=p_id and version=p_version returning id into saved_id;
 end if;
 if saved_id is null then raise exception 'version conflict' using errcode='PT409'; end if;
 insert into public.audit_log(actor,action,entity_id) values(p_actor,'announcement.save',saved_id::text);
 return saved_id;
end;
$$;

create function public.platform_submit_feedback(p_key text,p_kind text,p_message text) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 delete from public.feedback_rate where window_end<=now();
 insert into public.feedback_rate as bucket(client_key,window_end,submissions) values(p_key,now()+interval '10 minutes',1)
 on conflict(client_key) do update set submissions=case when bucket.window_end<=now() then 1 else bucket.submissions+1 end,
 window_end=case when bucket.window_end<=now() then excluded.window_end else bucket.window_end end
 where bucket.window_end<=now() or bucket.submissions<5;
 if not found then return false; end if;
 insert into public.feedback(kind,message) values(p_kind,p_message);
 return true;
end;
$$;

create function public.platform_review_feedback(p_actor uuid,p_id uuid,p_version integer,p_status text) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if not lunar_private.platform_owner(p_actor) then raise exception 'owner only' using errcode='42501'; end if;
 update public.feedback set status=p_status,version=version+1 where id=p_id and version=p_version;
 if not found then raise exception 'version conflict' using errcode='PT409'; end if;
 insert into public.audit_log(actor,action,entity_id) values(p_actor,'feedback.review',p_id::text);
end;
$$;

revoke all on function public.platform_overview(),public.platform_save_settings(uuid,jsonb,integer),public.platform_save_announcement(uuid,uuid,integer,text,text,text,timestamptz,timestamptz),public.platform_submit_feedback(text,text,text),public.platform_review_feedback(uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.platform_overview(),public.platform_save_settings(uuid,jsonb,integer),public.platform_save_announcement(uuid,uuid,integer,text,text,text,timestamptz,timestamptz),public.platform_submit_feedback(text,text,text),public.platform_review_feedback(uuid,uuid,integer,text) to service_role;
commit;
