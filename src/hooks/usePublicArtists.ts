import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

type PublicArtist = {
  id: string;
  status: string;
  og_state_rank: number | null;
  featured: boolean;
  featured_priority: number | null;
  name: string;
  specialty: string | null;
  studio_name: string | null;
  avatar_url: string | null;
  hourly_rate: number;
  rating: number;
  review_count: number;
  available: boolean;
  portfolio: string[];
  studioName: string;
  studioId: string;
  avatar: string;
  reviewCount: number;
};

export const isPublishedArtist = (artist: { status: string; available: boolean; portfolio: string[] }) =>
  artist.status === "active" &&
  artist.available === true &&
  new Set(artist.portfolio || []).size >= 2;

export function usePublicArtists() {
  return useQuery({
    queryKey: ["public-artists"],
    staleTime: 5_000,
    queryFn: async (): Promise<PublicArtist[]> => {
      const { data, error } = await supabase.functions.invoke("public-artist-discovery");
      if (error) throw error;
      return ((data?.artists || []) as Omit<PublicArtist, "studioName" | "studioId" | "avatar" | "reviewCount">[])
        .filter(isPublishedArtist)
        .map(a => ({
        ...a,
        studioName: a.studio_name || "Independent artist",
        studioId: a.studio_name || "Independent artist",
        avatar: a.avatar_url || "/placeholder.svg",
        reviewCount: a.review_count,
      }));
    },
  });
}

export function artistStudios(artists: NonNullable<ReturnType<typeof usePublicArtists>["data"]>) {
  return Array.from(new Set(artists.map(a => a.studioName))).map(name => {
    const members = artists.filter(a => a.studioName === name);
    return {
      id: name,
      name,
      location: "Bengaluru",
      image: members[0]?.portfolio[0] || "/placeholder.svg",
      rating: members.reduce((sum, artist) => sum + artist.rating * artist.review_count, 0) /
        Math.max(1, members.reduce((sum, artist) => sum + artist.review_count, 0)),
      reviewCount: members.reduce((sum, artist) => sum + artist.review_count, 0),
    };
  });
}
