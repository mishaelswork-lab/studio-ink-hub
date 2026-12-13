import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Reel } from "@/data/mockReels";

/** Database RLS is authoritative: public rows are approved reels of active artists. */
export const usePublicReels = () =>
  useQuery<Reel[]>({
    queryKey: ["public-reels"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reels")
        .select("id, artist_id, video_url, thumbnail_url, caption, instagram_url, likes, views, created_at")
        .eq("moderation_status", "approved")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      if (!data?.length) return [];

      const artistIds = [...new Set(data.map((reel) => reel.artist_id))];
      const { data: artists, error: artistsError } = await supabase
        .from("artists")
        .select("id, name, studio_name, avatar_url")
        .in("id", artistIds);
      if (artistsError) throw artistsError;

      const artistsById = new Map((artists || []).map((artist) => [artist.id, artist]));
      return data.flatMap((reel) => {
        const artist = artistsById.get(reel.artist_id);
        if (!artist) return [];
        return [{
          id: reel.id,
          artistId: reel.artist_id,
          artistName: artist.name || "Artist",
          artistAvatar: artist.avatar_url || "/placeholder.svg",
          studioName: artist.studio_name || "",
          videoUrl: reel.video_url,
          thumbnail: reel.thumbnail_url || "",
          caption: reel.caption || "",
          instagram_url: reel.instagram_url || undefined,
          likes: reel.likes,
          views: reel.views,
          createdAt: reel.created_at,
        }];
      });
    },
  });
