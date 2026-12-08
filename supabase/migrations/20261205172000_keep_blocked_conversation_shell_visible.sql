-- Keep a participant's conversation shell visible after either side blocks.
-- Message SELECT/INSERT policies still enforce the reciprocal block check, so no
-- message content is exposed and no new messages can be sent while blocked.
DROP POLICY IF EXISTS conversations_participant_select ON public.conversations;

CREATE POLICY conversations_participant_select
ON public.conversations
FOR SELECT
TO authenticated
USING (
  customer_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1
    FROM public.artists a
    WHERE a.id = conversations.artist_id
      AND a.user_id = (SELECT auth.uid())
  )
);
