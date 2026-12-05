-- Recipients may mark a message as read, but must never edit another user's content.
CREATE OR REPLACE FUNCTION public.guard_message_read_receipt_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR OLD.sender_id IS NULL
     OR OLD.sender_id = auth.uid()
     OR OLD.read_at IS NOT NULL
     OR NEW.read_at IS NULL
     OR (to_jsonb(NEW) - 'read_at') IS DISTINCT FROM (to_jsonb(OLD) - 'read_at') THEN
    RAISE EXCEPTION 'Only the recipient may mark an unread message as read'
      USING ERRCODE = '42501';
  END IF;
  NEW.read_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS messages_guard_read_receipt_update ON public.messages;
CREATE TRIGGER messages_guard_read_receipt_update
BEFORE UPDATE ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.guard_message_read_receipt_update();

DROP POLICY IF EXISTS messages_recipient_read_receipt_update ON public.messages;
CREATE POLICY messages_recipient_read_receipt_update
ON public.messages
FOR UPDATE
TO authenticated
USING (
  sender_id IS DISTINCT FROM (SELECT auth.uid())
  AND sender_id IS NOT NULL
  AND read_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.conversations c
    LEFT JOIN public.artists a ON a.id = c.artist_id
    WHERE c.id = messages.conversation_id
      AND (c.customer_id = (SELECT auth.uid()) OR a.user_id = (SELECT auth.uid()))
      AND NOT private.users_blocked_between(c.customer_id, a.user_id)
  )
)
WITH CHECK (
  sender_id IS DISTINCT FROM (SELECT auth.uid())
  AND sender_id IS NOT NULL
  AND read_at IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.conversations c
    LEFT JOIN public.artists a ON a.id = c.artist_id
    WHERE c.id = messages.conversation_id
      AND (c.customer_id = (SELECT auth.uid()) OR a.user_id = (SELECT auth.uid()))
      AND NOT private.users_blocked_between(c.customer_id, a.user_id)
  )
);
