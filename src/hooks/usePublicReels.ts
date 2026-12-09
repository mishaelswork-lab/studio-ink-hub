import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Reel } from "@/data/mockReels";

/** Only approved reels uploaded or imported by artists; no demo fallbacks. */
export const usePublicReels = () =>
  useQuery<Reel[]>({
    queryKey: ["public-reels"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("reels")
        .select("id, artist_id, video_url, thumbnail_url, caption, instagram_url, likes, views, created_at")
        .eq("moderation_status", "approved").order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      if (!data?.length) return [];
      const ids = [...new Set(data.map(r => r.artist_id))];
      const { data: artists } = await supabase.from("artists").select("id, name, studio_name, avatar_url").in("id", ids);
      const byId = new Map((artists || []).map(a => [a.id, a]));
      return data.filter(r => byId.has(r.artist_id)).map(r => {
        const a = byId.get(r.artist_id)!;
        return {
          id: r.id, artistId: r.artist_id, artistName: a.name, artistAvatar: a.avatar_url || "/placeholder.svg",
          studioName: a.studio_name || "", videoUrl: r.video_url, thumbnail: r.thumbnail_url || "",
          caption: r.caption || "", instagram_url: r.instagram_url || undefined,
          likes: r.likes, views: r.views, createdAt: r.created_at,
        };
      });
    },
  });
