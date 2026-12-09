-- Free local-Supabase migration smoke test. Runs only against the ephemeral CI database.
\set ON_ERROR_STOP on

do $$
declare
  v_function regprocedure;
begin
  if to_regclass('private.user_reference_map') is null then
    raise exception 'private.user_reference_map was not created';
  end if;
  if to_regclass('private.message_report_evidence') is null then
    raise exception 'private.message_report_evidence was not created';
  end if;

  v_function := to_regprocedure('public.prepare_account_deletion(uuid)');
  if v_function is null then
    raise exception 'prepare_account_deletion(uuid) is missing';
  end if;
  if not (select prosecdef from pg_proc where oid = v_function) then
    raise exception 'prepare_account_deletion must be SECURITY DEFINER';
  end if;
  if has_function_privilege('anon', v_function, 'EXECUTE')
     or has_function_privilege('authenticated', v_function, 'EXECUTE') then
    raise exception 'prepare_account_deletion is exposed beyond service_role';
  end if;
  if not has_function_privilege('service_role', v_function, 'EXECUTE') then
    raise exception 'service_role cannot execute prepare_account_deletion';
  end if;

  v_function := to_regprocedure('public.admin_get_message_report_evidence(uuid)');
  if v_function is null then
    raise exception 'admin_get_message_report_evidence(uuid) is missing';
  end if;
  if not (select prosecdef from pg_proc where oid = v_function) then
    raise exception 'admin_get_message_report_evidence must be SECURITY DEFINER';
  end if;
  if has_function_privilege('anon', v_function, 'EXECUTE') then
    raise exception 'anonymous users can execute admin evidence RPC';
  end if;
  if not has_function_privilege('authenticated', v_function, 'EXECUTE') then
    raise exception 'authenticated role cannot reach role-checked admin evidence RPC';
  end if;

  if exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private'
      and c.relname = 'message_report_evidence'
      and (has_table_privilege('anon', c.oid, 'SELECT')
        or has_table_privilege('authenticated', c.oid, 'SELECT'))
  ) then
    raise exception 'private message evidence is directly readable by client roles';
  end if;

  if (select attnotnull from pg_attribute
      where attrelid = 'public.content_reports'::regclass
        and attname = 'reporter_id' and not attisdropped) then
    raise exception 'content_reports.reporter_id must allow account deletion';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_capture_reported_message_evidence'
      and not tgisinternal
  ) then
    raise exception 'reported-message evidence capture trigger is missing';
  end if;
end
$$;

select 'account-deletion evidence schema smoke test passed' as result;
