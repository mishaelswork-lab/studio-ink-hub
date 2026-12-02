import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readArtistOgRank } from "@/lib/artistOg";

export const isPublishedArtist = (artist: { application_status: string; available: boolean | null; portfolio_images: string[] | null }) =>
  artist.application_status === "approved" && artist.available === true && new Set(artist.portfolio_images || []).size >= 2;

export function usePublicArtists() {
  return useQuery({
    queryKey: ["public-artists"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("artists")
        .select("id,name,specialty,studio_name,avatar_url,portfolio_images,hourly_rate,rating,available,application_status,og_state_rank")
        .eq("application_status", "approved").eq("available", true);
      if (error) throw error;
      return (data || []).filter(isPublishedArtist).map(a => ({
        id: a.id, name: a.name, specialty: a.specialty, studio_name: a.studio_name,
        avatar_url: a.avatar_url, portfolio_images: a.portfolio_images, hourly_rate: a.hourly_rate,
        rating: a.rating, available: a.available, application_status: a.application_status,
        og_state_rank: readArtistOgRank(a),
        studioName: a.studio_name || "Independent artist", studioId: a.studio_name || "Independent artist",
        avatar: a.avatar_url || "/placeholder.svg", portfolio: a.portfolio_images || [], hourlyRate: a.hourly_rate, reviewCount: 0,
      }));
    },
  });
}

export function artistStudios(artists: NonNullable<ReturnType<typeof usePublicArtists>["data"]>) {
  return Array.from(new Set(artists.map(a => a.studioName))).map(name => {
    const members = artists.filter(a => a.studioName === name);
    return { id: name, name, location: "Bengaluru", image: members[0]?.portfolio[0] || "/placeholder.svg", rating: members[0]?.rating || 0, reviewCount: 0 };
  });
}