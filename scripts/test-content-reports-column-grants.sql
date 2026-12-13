-- Run after the content_reports column-permission migration in isolated PostgreSQL CI.
-- Verifies least-privilege INSERT grants and retains the row-level policy guard.
do $test$
declare
  v_insert_policy text;
begin
  if has_table_privilege('authenticated', 'public.content_reports', 'INSERT') then
    raise exception 'authenticated unexpectedly retains table-level INSERT';
  end if;

  if not has_column_privilege('authenticated', 'public.content_reports', 'reporter_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.content_reports', 'content_type', 'INSERT')
     or not has_column_privilege('authenticated', 'public.content_reports', 'content_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.content_reports', 'reason', 'INSERT')
     or not has_column_privilege('authenticated', 'public.content_reports', 'details', 'INSERT') then
    raise exception 'authenticated is missing an allowed report INSERT column grant';
  end if;

  if has_column_privilege('authenticated', 'public.content_reports', 'status', 'INSERT')
     or has_column_privilege('authenticated', 'public.content_reports', 'admin_notes', 'INSERT')
     or has_column_privilege('authenticated', 'public.content_reports', 'reviewed_by', 'INSERT')
     or has_column_privilege('authenticated', 'public.content_reports', 'reviewed_at', 'INSERT')
     or has_column_privilege('authenticated', 'public.content_reports', 'created_at', 'INSERT')
     or has_column_privilege('authenticated', 'public.content_reports', 'id', 'INSERT') then
    raise exception 'authenticated can insert a server/moderator-controlled report field';
  end if;

  select with_check into v_insert_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'content_reports'
    and policyname = 'content_reports_insert_own'
    and cmd = 'INSERT';

  if v_insert_policy is null
     or position('reporter_id' in v_insert_policy) = 0
     or position('reviewed_by' in v_insert_policy) = 0
     or position('pending' in v_insert_policy) = 0 then
    raise exception 'Expected reporter-owned pending-only INSERT RLS policy is missing or changed';
  end if;
end
$test$;

select 'content_reports insert column grants and RLS guard passed' as result;
