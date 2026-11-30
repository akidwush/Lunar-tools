begin;
alter table public.admin_users add column authority text not null default 'admin' check(authority in ('admin','super_admin'));
create schema if not exists lunar_private;
revoke all on schema lunar_private from public,anon,authenticated;
create function lunar_private.new_profile() returns trigger language plpgsql security definer set search_path='' as $$ begin insert into public.profiles(id) values(new.id) on conflict do nothing; return new; end $$;
revoke all on function lunar_private.new_profile() from public,anon,authenticated;
create trigger lunar_new_profile after insert on auth.users for each row execute function lunar_private.new_profile();
insert into public.profiles(id) select id from auth.users on conflict do nothing;
create function public.manage_user(p_actor uuid,p_target uuid,p_suspended boolean,p_vvip_until timestamptz,p_authority text)
returns void language plpgsql security invoker set search_path='' as $$
declare actor_role text; target_role text; old_profile public.profiles; new_profile public.profiles;
begin
 perform pg_catalog.pg_advisory_xact_lock(771122);
 select authority into actor_role from public.admin_users where user_id=p_actor and active;
 if actor_role is null or exists(select 1 from public.profiles where id=p_actor and suspended) or p_actor=p_target then raise exception 'forbidden' using errcode='42501'; end if;
 select authority into target_role from public.admin_users where user_id=p_target and active;
 if target_role='super_admin' or (actor_role<>'super_admin' and (target_role is not null or p_authority is not null)) then raise exception 'forbidden' using errcode='42501'; end if;
 if p_authority is not null and p_authority<>'admin' then raise exception 'forbidden' using errcode='42501'; end if;
 select * into old_profile from public.profiles where id=p_target for update;
 if not found then raise exception 'missing profile'; end if;
 update public.profiles set suspended=p_suspended,vvip_until=p_vvip_until where id=p_target returning * into new_profile;
 if actor_role='super_admin' then
 if p_authority='admin' then insert into public.admin_users(user_id,authority,active) values(p_target,'admin',true) on conflict(user_id) do update set authority='admin',active=true;
 else update public.admin_users set active=false where user_id=p_target; end if;
 end if;
 insert into public.audit_log(actor,action,entity_id,before_data,after_data) values(p_actor,'user.manage',p_target::text,jsonb_build_object('profile',to_jsonb(old_profile),'authority',target_role),jsonb_build_object('profile',to_jsonb(new_profile),'authority',p_authority));
end $$;
revoke all on function public.manage_user(uuid,uuid,boolean,timestamptz,text) from public,anon,authenticated;
grant execute on function public.manage_user(uuid,uuid,boolean,timestamptz,text) to service_role;
commit;
