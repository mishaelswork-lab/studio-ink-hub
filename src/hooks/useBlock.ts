import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

/** List of user ids the signed-in user has blocked (or who blocked them is not exposed). */
export const useBlockedUsers = () => {
  const { user } = useAuth();
  const [blocked, setBlocked] = useState<string[]>([]);

  useEffect(() => {
    if (!user) { setBlocked([]); return; }
    let cancelled = false;
    supabase.from("user_blocks").select("blocked_id").eq("blocker_id", user.id).then(({ data }) => {
      if (!cancelled) setBlocked((data || []).map(r => r.blocked_id));
    });
    return () => { cancelled = true; };
  }, [user]);

  return blocked;
};

/** Block / unblock an artist by its public artist id; the database resolves the private owner id. */
export const useBlock = (artistId?: string | null) => {
  const { user } = useAuth();
  const [isBlocked, setIsBlocked] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user || !artistId) { setIsBlocked(false); return; }
    let cancelled = false;
    supabase.rpc("is_artist_blocked", { p_artist_id: artistId })
      .then(({ data, error }) => { if (!cancelled && !error) setIsBlocked(data === true); });
    return () => { cancelled = true; };
  }, [user, artistId]);

  const toggle = useCallback(async () => {
    if (!user) { toast.error("Please sign in first"); return; }
    if (!artistId) return;
    setLoading(true);
    const { data, error } = await supabase.rpc("toggle_artist_block", { p_artist_id: artistId });
    if (error) toast.error(error.message || "Could not update block");
    else {
      setIsBlocked(data === true);
      toast.success(data ? "Blocked. You will no longer see their content or receive messages." : "Unblocked");
    }
    setLoading(false);
  }, [user, artistId]);

  return { isBlocked, toggle, loading };
};
