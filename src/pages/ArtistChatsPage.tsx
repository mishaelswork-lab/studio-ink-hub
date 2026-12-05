import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MessageSquare, Loader2, RefreshCw } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { SEO } from "@/lib/seo";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import type { Database } from "@/integrations/supabase/types";

type DesignRequestRow = Database["public"]["Tables"]["design_requests"]["Row"];
type ConversationRow = Database["public"]["Tables"]["conversations"]["Row"];
type ArtistChat = Pick<ConversationRow, "id" | "artist_id" | "design_request_id" | "created_at"> & { design_requests: Pick<DesignRequestRow, "brief">; peer_name: string };

const PAGE = 15;

const ArtistChatsPage = () => {
  const { user } = useAuth();
  const [chats, setChats] = useState<ArtistChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const pageRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const fetchPage = useCallback(async (reset = false) => {
    if (!user) { setLoading(false); return; }
    const from = reset ? 0 : pageRef.current * PAGE;
    const to = from + PAGE - 1;
    if (reset) { setLoading(true); setError(null); pageRef.current = 0; }
    else setLoadingMore(true);

    try {
      const { data: artist, error: artistError } = await supabase
        .from("artists").select("id").eq("user_id", user.id).maybeSingle();
      if (artistError) throw artistError;
      if (!artist) throw new Error("Artist profile not found");

      const { data, error: queryError } = await supabase
        .from("conversations")
        .select("id, artist_id, design_request_id, created_at, design_requests(brief)")
        .eq("artist_id", artist.id)
        .order("created_at", { ascending: false })
        .range(from, to);
      if (queryError) throw queryError;

      const list = data ?? [];
      const peers = await Promise.all(list.map(async chat => {
        const { data: peer } = await supabase.rpc("conversation_peer", { p_conversation_id: chat.id });
        const row = Array.isArray(peer) ? peer[0] : peer;
        return { ...chat, peer_name: row?.peer_name || "Customer" };
      }));
      setChats(prev => reset ? peers : [...prev, ...peers]);
      setHasMore(list.length === PAGE);
      pageRef.current += 1;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chats");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [user]);

  useEffect(() => { void fetchPage(true); }, [fetchPage]);

  useEffect(() => {
    if (!sentinelRef.current || !hasMore || loading) return;
    const obs = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && !loadingMore) void fetchPage(false);
    }, { rootMargin: "200px" });
    obs.observe(sentinelRef.current);
    return () => obs.disconnect();
  }, [hasMore, loading, loadingMore, fetchPage]);

  return (
    <div className="min-h-screen bg-background pb-24">
      <SEO title="Artist Chats — Tart" description="Your customer conversations in one place." />
      <Navbar />
      <div className="pt-24 px-4 max-w-3xl mx-auto">
        <h1 className="font-heading text-3xl font-bold text-foreground mb-1">Customer Chats</h1>
        <p className="text-muted-foreground text-sm mb-6">All design conversations from customers.</p>
        <div className="flex items-center gap-2 mb-3"><MessageSquare className="w-4 h-4 text-gold" /><h2 className="font-heading text-lg font-semibold text-foreground">Conversations</h2></div>
        {loading ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="bg-card border border-border rounded-lg p-4 flex items-center gap-3"><Skeleton className="w-11 h-11 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-1/3" /><Skeleton className="h-3 w-2/3" /></div></div>)}</div>
        ) : error ? (
          <div className="bg-card border border-border rounded-xl p-6 text-center"><p className="text-muted-foreground text-sm mb-3">{error}</p><Button variant="gold-outline" size="sm" onClick={() => void fetchPage(true)}><RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry</Button></div>
        ) : chats.length === 0 ? (
          <div className="bg-card border border-border rounded-xl p-8 text-center"><p className="text-muted-foreground text-sm">No conversations yet.</p></div>
        ) : (
          <div className="space-y-2">
            {chats.map(chat => (
              <Link key={chat.id} to={`/consultation/${chat.id}`} className="bg-card border border-border rounded-lg p-4 flex items-center gap-3 hover:border-gold/30 transition-colors">
                <div className="w-11 h-11 rounded-full bg-gold/10 flex items-center justify-center text-gold font-semibold">{chat.peer_name.slice(0,1).toUpperCase()}</div>
                <div className="flex-1 min-w-0"><p className="text-foreground text-sm font-medium truncate">{chat.peer_name}</p><p className="text-muted-foreground text-xs truncate">{chat.design_requests?.brief || "Design conversation"}</p></div>
                <span className="text-muted-foreground text-[10px]">{new Date(chat.created_at).toLocaleDateString()}</span>
              </Link>
            ))}
            <div ref={sentinelRef} className="py-4 flex justify-center">{loadingMore && <Loader2 className="w-4 h-4 animate-spin text-gold" />}{!hasMore && chats.length > 0 && <span className="text-muted-foreground text-xs">— end —</span>}</div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ArtistChatsPage;
