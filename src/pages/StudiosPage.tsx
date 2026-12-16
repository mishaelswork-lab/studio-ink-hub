import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MapPin, Star, Users, Sparkles } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { usePublicArtists, artistStudios } from "@/hooks/usePublicArtists";
import { Navbar } from "@/components/layout/Navbar";
import { supabase } from "@/integrations/supabase/client";
import { ArtistOgBadge } from "@/components/artist/ArtistOgBadge";
import { artistSortOptions, readArtistSort, sortArtists } from "@/lib/artistSort";

const StudiosPage = () => {
  const { data: artists = [] } = usePublicArtists();
  const [searchParams, setSearchParams] = useSearchParams();
  const sort = readArtistSort(searchParams.get("sort"));
  const sortedArtists = useMemo(() => sortArtists(artists, sort), [artists, sort]);
  const studios = artistStudios(artists);
  const { data: featured = [] } = useQuery({
    queryKey: ["featured_artists_studios", artists.map(a => a.id)],
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase
        .from("featured_artists")
        .select("id,priority,artists(id,name,avatar_url,specialty,studio_name,rating)")
        .eq("active", true)
        .order("priority", { ascending: false })
        .limit(6);
      return (data || []).filter((f: any) => f.artists && artists.some(a => a.id === f.artists.id));
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="pt-24 pb-16 px-4 max-w-7xl mx-auto">
        <div className="mb-10">
          <p className="text-gold text-sm tracking-[0.2em] uppercase mb-2">Bengaluru</p>
          <h1 className="font-heading text-3xl md:text-4xl font-bold text-foreground">Tattoo Studios</h1>
          <p className="text-muted-foreground mt-2">Discover premium tattoo studios across the city</p>
        </div>

        {featured.length > 0 && (
          <section className="mb-10">
            <div className="flex items-center gap-2 mb-4">
              <Sparkles className="w-4 h-4 text-gold" />
              <h2 className="font-heading text-lg font-semibold text-foreground">Featured Artists</h2>
            </div>
            <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-hide">
              {featured.map((f: any) => {
                const artistDetails = artists.find((artist) => artist.id === f.artists.id);
                return (
                <Link key={f.id} to={`/artist/${f.artists.id}`} className="flex-shrink-0 w-56 bg-gradient-to-br from-gold/10 to-card border border-gold/30 rounded-xl p-4 hover:border-gold/50 transition-colors">
                  <div className="flex items-center gap-3 mb-2">
                    <img src={f.artists.avatar_url || "https://via.placeholder.com/40"} alt={f.artists.name} className="w-10 h-10 rounded-full object-cover border border-gold/30" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0"><p className="text-foreground text-sm font-medium truncate">{f.artists.name}</p><ArtistOgBadge compact rank={artistDetails?.og_state_rank} /></div>
                      <p className="text-gold text-xs truncate">{f.artists.specialty}</p>
                    </div>
                  </div>
                  <span className="text-[10px] uppercase tracking-wider text-gold">Featured</span>
                </Link>
                );
              })}
            </div>
          </section>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-6">
          <label htmlFor="artist-sort" className="text-sm font-medium text-gold">Sort by</label>
          <select
            id="artist-sort"
            value={sort}
            aria-describedby="artist-sort-description"
            onChange={event => setSearchParams(previous => {
              const next = new URLSearchParams(previous);
              if (event.target.value === "recommended") next.delete("sort");
              else next.set("sort", event.target.value);
              return next;
            }, { replace: true })}
            className="h-10 rounded-md border border-gold/30 bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            {artistSortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <p id="artist-sort-description" className="text-xs text-muted-foreground">Artists within each studio</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {studios.map((studio) => {
            const studioArtists = sortedArtists.filter(a => a.studioId === studio.id);
            return (
              <div key={studio.id} className="bg-card rounded-lg overflow-hidden border border-border hover:border-gold/30 transition-all duration-300 group">
                <div className="aspect-video overflow-hidden">
                  <img src={studio.image} alt={studio.name} loading="lazy" decoding="async" width={800} height={450} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                </div>
                <div className="p-5">
                  <h3 className="font-heading text-xl font-semibold text-foreground mb-1">{studio.name}</h3>
                  <div className="flex items-center gap-1 text-muted-foreground text-sm mb-3">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{studio.location}</span>
                  </div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-1">
                      <Star className="w-4 h-4 fill-gold text-gold" />
                      <span className="text-foreground text-sm">{studio.rating}</span>
                      <span className="text-muted-foreground text-sm">({studio.reviewCount})</span>
                    </div>
                    <div className="flex items-center gap-1 text-muted-foreground text-sm">
                      <Users className="w-3.5 h-3.5" />
                      <span>{studioArtists.length} artists</span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-muted-foreground text-xs uppercase tracking-wider">Artists</p>
                    {studioArtists.map((artist) => (
                      <Link key={artist.id} to={`/artist/${artist.id}`} className="flex items-center gap-3 p-2 rounded-md hover:bg-surface-hover transition-colors">
                        <img src={artist.avatar} alt={artist.name} className="w-8 h-8 rounded-full object-cover border border-gold/20" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0"><p className="text-foreground text-sm font-medium truncate">{artist.name}</p><ArtistOgBadge compact rank={artist.og_state_rank} /></div>
                          <p className="text-gold text-xs">{artist.specialty}</p>
                        </div>
                        <span className={`w-2 h-2 rounded-full ${artist.available ? "bg-emerald-500" : "bg-muted-foreground"}`} />
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default StudiosPage;
