-- Restrict customer report creation to reporter-controlled fields only.
-- Moderator status and review metadata remain server/admin controlled.
begin;

revoke insert on table public.content_reports from public, anon, authenticated;
grant insert (
  reporter_id,
  content_type,
  content_id,
  reason,
  details
) on table public.content_reports to authenticated;

-- Preserve the existing RLS policy as the row-level ownership/status guard.
-- This migration intentionally does not grant UPDATE or DELETE.
commit;
