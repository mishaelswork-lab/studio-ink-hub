-- Secure artist consultations and participant-only messaging.
-- Additive migration: does not modify existing booking/payment records.

CREATE TABLE IF NOT EXISTS public.consultations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  artist_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  design_description text NOT NULL CHECK (length(btrim(design_description)) BETWEEN 1 AND 5000),
  reference_images text[] NOT NULL DEFAULT '{}'::text[],
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT consultations_distinct_parties CHECK (customer_id <> artist_id)
);

CREATE INDEX IF NOT EXISTS consultations_customer_updated_idx
  ON public.consultations (customer_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS consultations_artist_updated_idx
  ON public.consultations (artist_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.consultation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  consultation_id uuid NOT NULL REFERENCES public.consultations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message text,
  image_url text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT consultation_messages_have_content CHECK (
    nullif(btrim(coalesce(message, '')), '') IS NOT NULL OR
    nullif(btrim(coalesce(image_url, '')), '') IS NOT NULL
  ),
  CONSTRAINT consultation_messages_text_limit CHECK (message IS NULL OR length(message) <= 5000)
);

CREATE INDEX IF NOT EXISTS consultation_messages_thread_created_idx
  ON public.consultation_messages (consultation_id, created_at ASC);

CREATE OR REPLACE FUNCTION public.consultation_user_is_blocked(p_other_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NULL OR p_other_user_id IS NULL OR EXISTS (
    SELECT 1
    FROM public.user_blocks b
    WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p_other_user_id)
       OR (b.blocker_id = p_other_user_id AND b.blocked_id = auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.consultation_user_is_blocked(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consultation_user_is_blocked(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_consultation_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS consultations_set_updated_at ON public.consultations;
CREATE TRIGGER consultations_set_updated_at
  BEFORE UPDATE ON public.consultations
  FOR EACH ROW EXECUTE FUNCTION public.set_consultation_updated_at();

-- Messages are immutable after send; recipients may only set read_at once.
CREATE OR REPLACE FUNCTION public.guard_consultation_message_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() = OLD.sender_id
     OR OLD.read_at IS NOT NULL OR NEW.read_at IS NULL
     OR (to_jsonb(NEW) - 'read_at') IS DISTINCT FROM (to_jsonb(OLD) - 'read_at') THEN
    RAISE EXCEPTION 'Only the recipient may mark an unread message as read';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS consultation_messages_guard_update ON public.consultation_messages;
CREATE TRIGGER consultation_messages_guard_update
  BEFORE UPDATE ON public.consultation_messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_consultation_message_update();

ALTER TABLE public.consultations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consultation_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS consultations_participant_read ON public.consultations;
CREATE POLICY consultations_participant_read ON public.consultations
  FOR SELECT TO authenticated
  USING (auth.uid() = customer_id OR auth.uid() = artist_id);

-- Consultation creation is server-authoritative: enforce free-chat limits atomically.
CREATE OR REPLACE FUNCTION public.create_artist_consultation(
  p_artist_user_id uuid,
  p_description text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $
DECLARE
  v_customer_id uuid := auth.uid();
  v_chat_count integer;
  v_is_member boolean;
  v_consultation_id uuid;
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_artist_user_id IS NULL OR p_artist_user_id = v_customer_id THEN
    RAISE EXCEPTION 'Invalid artist';
  END IF;
  IF p_description IS NULL OR length(btrim(p_description)) NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'Design description must be between 1 and 5000 characters';
  END IF;

  SELECT chat_count INTO v_chat_count
  FROM public.profiles
  WHERE user_id = v_customer_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer profile not found';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = v_customer_id
      AND m.status = 'active'
      AND (m.expires_at IS NULL OR m.expires_at >= now())
  ) INTO v_is_member;

  IF NOT v_is_member AND v_chat_count >= 3 THEN
    RAISE EXCEPTION 'Free consultation limit reached';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.artists a
    WHERE a.user_id = p_artist_user_id
      AND a.status = 'active'
      AND a.available = true
  ) THEN
    RAISE EXCEPTION 'Artist is not available for consultations';
  END IF;

  IF public.consultation_user_is_blocked(p_artist_user_id) THEN
    RAISE EXCEPTION 'Messaging is unavailable for this user';
  END IF;

  INSERT INTO public.consultations (customer_id, artist_id, design_description)
  VALUES (v_customer_id, p_artist_user_id, btrim(p_description))
  RETURNING id INTO v_consultation_id;

  IF NOT v_is_member THEN
    UPDATE public.profiles
    SET chat_count = chat_count + 1
    WHERE user_id = v_customer_id;
  END IF;

  RETURN v_consultation_id;
END;
$;

REVOKE ALL ON FUNCTION public.create_artist_consultation(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_artist_consultation(uuid, text) TO authenticated;

DROP POLICY IF EXISTS consultations_customer_create ON public.consultations;
-- Inserts are available only through create_artist_consultation(), which applies
-- the membership quota under a profile-row lock.

DROP POLICY IF EXISTS consultation_messages_participant_read ON public.consultation_messages;
CREATE POLICY consultation_messages_participant_read ON public.consultation_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.consultations c
      WHERE c.id = consultation_id
        AND (c.customer_id = auth.uid() OR c.artist_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS consultation_messages_participant_send ON public.consultation_messages;
CREATE POLICY consultation_messages_participant_send ON public.consultation_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.consultations c
      WHERE c.id = consultation_id
        AND (c.customer_id = auth.uid() OR c.artist_id = auth.uid())
        AND NOT public.consultation_user_is_blocked(
          CASE WHEN c.customer_id = auth.uid() THEN c.artist_id ELSE c.customer_id END
        )
    )
  );

DROP POLICY IF EXISTS consultation_messages_recipient_read_receipt ON public.consultation_messages;
CREATE POLICY consultation_messages_recipient_read_receipt ON public.consultation_messages
  FOR UPDATE TO authenticated
  USING (
    sender_id <> auth.uid()
    AND read_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.consultations c
      WHERE c.id = consultation_id
        AND (c.customer_id = auth.uid() OR c.artist_id = auth.uid())
    )
  )
  WITH CHECK (
    sender_id <> auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.consultations c
      WHERE c.id = consultation_id
        AND (c.customer_id = auth.uid() OR c.artist_id = auth.uid())
    )
  );

REVOKE ALL ON public.consultations, public.consultation_messages FROM anon, authenticated;
GRANT SELECT ON public.consultations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.consultation_messages TO authenticated;

-- Keep reference images private and scoped to the two participants in a consultation.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('consultation-media', 'consultation-media', false, 5242880,
        ARRAY['image/jpeg','image/png','image/webp','image/gif'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif'];

DROP POLICY IF EXISTS consultation_media_participant_read ON storage.objects;
CREATE POLICY consultation_media_participant_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'consultation-media'
    AND CASE
      WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN EXISTS (
        SELECT 1 FROM public.consultations c
        WHERE c.id = ((storage.foldername(name))[1])::uuid
          AND (c.customer_id = auth.uid() OR c.artist_id = auth.uid())
      )
      ELSE false
    END
  );

DROP POLICY IF EXISTS consultation_media_participant_upload ON storage.objects;
CREATE POLICY consultation_media_participant_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'consultation-media'
    AND CASE
      WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN EXISTS (
        SELECT 1 FROM public.consultations c
        WHERE c.id = ((storage.foldername(name))[1])::uuid
          AND (c.customer_id = auth.uid() OR c.artist_id = auth.uid())
          AND NOT public.consultation_user_is_blocked(
            CASE WHEN c.customer_id = auth.uid() THEN c.artist_id ELSE c.customer_id END
          )
      )
      ELSE false
    END
  );

DROP POLICY IF EXISTS consultation_media_participant_delete ON storage.objects;
CREATE POLICY consultation_media_participant_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'consultation-media'
    AND owner_id = auth.uid()
    AND CASE
      WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN EXISTS (
        SELECT 1 FROM public.consultations c
        WHERE c.id = ((storage.foldername(name))[1])::uuid
          AND (c.customer_id = auth.uid() OR c.artist_id = auth.uid())
      )
      ELSE false
    END
  );

-- Enable realtime only if the publication exists and these tables are not already members.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'consultation_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.consultation_messages;
    END IF;
  END IF;
END;
$$;
 THEN EXISTS (
      SELECT 1 FROM public.consultations c
      WHERE c.id = ((storage.foldername(name))[1])::uuid
        AND (c.customer_id = auth.uid() OR c.artist_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS consultation_media_participant_upload ON storage.objects;
CREATE POLICY consultation_media_participant_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'consultation-media'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.consultations c
      WHERE c.id = ((storage.foldername(name))[1])::uuid
        AND (c.customer_id = auth.uid() OR c.artist_id = auth.uid())
        AND NOT public.consultation_user_is_blocked(
          CASE WHEN c.customer_id = auth.uid() THEN c.artist_id ELSE c.customer_id END
        )
    )
  );

DROP POLICY IF EXISTS consultation_media_participant_delete ON storage.objects;
CREATE POLICY consultation_media_participant_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'consultation-media'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.consultations c
      WHERE c.id = ((storage.foldername(name))[1])::uuid
        AND (c.customer_id = auth.uid() OR c.artist_id = auth.uid())
    )
  );

-- Enable realtime only if the publication exists and these tables are not already members.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'consultation_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.consultation_messages;
    END IF;
  END IF;
END;
$$;
