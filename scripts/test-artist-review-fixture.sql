-- Minimal disposable schema for artist approval and portfolio moderation migrations.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE TABLE public.user_roles (
  user_id uuid NOT NULL,
  role text NOT NULL,
  PRIMARY KEY (user_id, role)
);
CREATE TABLE public.artists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  available boolean NOT NULL DEFAULT false,
  rejection_reason text,
  verified_at timestamptz
);
CREATE TABLE public.portfolio_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  artist_id uuid NOT NULL,
  media_url text,
  media_type text NOT NULL DEFAULT 'image',
  approved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-4000-8000-000000000011'),
  ('00000000-0000-4000-8000-000000000012'),
  ('00000000-0000-4000-8000-000000000013'),
  ('00000000-0000-4000-8000-000000000014');
INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-4000-8000-000000000011', 'admin');

INSERT INTO public.artists (id, user_id, name, status, available) VALUES
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000012', 'Pending artist', 'pending', false),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000013', 'Active artist', 'active', false),
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000014', 'Returned artist', 'pending', false);

INSERT INTO public.portfolio_items (artist_id, media_url, media_type, approved) VALUES
  ('10000000-0000-4000-8000-000000000001', 'private/duplicate.jpg', 'image', false),
  ('10000000-0000-4000-8000-000000000001', 'private/duplicate.jpg', 'image', false),
  ('10000000-0000-4000-8000-000000000001', 'private/video.mp4', 'video', false);
