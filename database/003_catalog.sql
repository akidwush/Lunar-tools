begin;
alter table public.categories add column version integer not null default 1;
alter table public.tools add column maintenance boolean not null default false;
alter table public.tools add column maintenance_message text not null default '' check(char_length(maintenance_message)<=300);
create index tools_catalog_order on public.tools(category_id,sort_order,id);
create function public.save_category(p_actor uuid,p_id text,p_name text,p_active boolean,p_order integer,p_version integer)
returns public.categories language plpgsql security invoker set search_path='' as $$
declare old_row public.categories; new_row public.categories;
begin
 perform pg_catalog.pg_advisory_xact_lock(771122);
 if not exists(select 1 from public.admin_users where user_id=p_actor and active) or exists(select 1 from public.profiles where id=p_actor and suspended) then raise exception 'admin required' using errcode='42501'; end if;
 if p_id='all' then raise exception 'reserved category' using errcode='22023'; end if;
 select * into old_row from public.categories where id=p_id for update;
 if not found then
 if p_version<>0 then raise exception 'version conflict' using errcode='40001'; end if;
 insert into public.categories(id,name,active,sort_order) values(p_id,p_name,p_active,p_order) returning * into new_row;
 else
 if old_row.version<>p_version then raise exception 'version conflict' using errcode='40001'; end if;
 update public.categories set name=p_name,active=p_active,sort_order=p_order,version=version+1 where id=p_id returning * into new_row;
 end if;
 insert into public.audit_log(actor,action,entity_id,before_data,after_data) values(p_actor,'category.save',p_id,to_jsonb(old_row),to_jsonb(new_row));
 return new_row;
end $$;
revoke all on function public.save_category(uuid,text,text,boolean,integer,integer) from public,anon,authenticated;
grant execute on function public.save_category(uuid,text,text,boolean,integer,integer) to service_role;
create function public.save_tool_v2(p_actor uuid,p_id text,p_name text,p_category text,p_policy text,p_active boolean,p_order integer,p_version integer,p_maintenance boolean,p_message text)
returns public.tools language plpgsql security invoker set search_path='' as $$
declare old_row public.tools; new_row public.tools;
begin
 perform pg_catalog.pg_advisory_xact_lock(771122);
 if not exists(select 1 from public.admin_users where user_id=p_actor and active) or exists(select 1 from public.profiles where id=p_actor and suspended) then raise exception 'admin required' using errcode='42501'; end if;
 select * into old_row from public.tools where id=p_id for update;
 if not found then
 if p_version<>0 then raise exception 'version conflict' using errcode='40001'; end if;
 insert into public.tools(id,name,category_id,access_policy,active,sort_order,maintenance,maintenance_message) values(p_id,p_name,p_category,p_policy,p_active,p_order,p_maintenance,p_message) returning * into new_row;
 else
 if old_row.version<>p_version then raise exception 'version conflict' using errcode='40001'; end if;
 update public.tools set name=p_name,category_id=p_category,access_policy=p_policy,active=p_active,sort_order=p_order,maintenance=p_maintenance,maintenance_message=p_message,version=version+1,updated_at=now() where id=p_id returning * into new_row;
 end if;
 insert into public.audit_log(actor,action,entity_id,before_data,after_data) values(p_actor,'tool.save',p_id,to_jsonb(old_row),to_jsonb(new_row));
 return new_row;
end $$;
revoke all on function public.save_tool_v2(uuid,text,text,text,text,boolean,integer,integer,boolean,text) from public,anon,authenticated;
grant execute on function public.save_tool_v2(uuid,text,text,text,text,boolean,integer,integer,boolean,text) to service_role;
revoke execute on function public.save_tool(uuid,text,text,text,text,boolean,integer,integer) from service_role;
commit;
