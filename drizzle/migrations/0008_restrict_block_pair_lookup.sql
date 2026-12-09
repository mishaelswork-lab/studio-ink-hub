REVOKE EXECUTE ON FUNCTION public.is_blocked_pair(uuid, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_blocked_pair(uuid, uuid) TO service_role;