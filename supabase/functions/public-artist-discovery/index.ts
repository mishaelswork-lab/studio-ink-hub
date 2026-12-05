import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Server configuration unavailable" }, 500);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let requestedArtistId: string | null = null;
  if (req.method === "POST") {
    try {
      const body = await req.json();
      requestedArtistId = typeof body?.artist_id === "string" ? body.artist_id : null;
    } catch {
      return json({ error: "Invalid request body" }, 400);
    }
  } else {
    requestedArtistId = new URL(req.url).searchParams.get("artist_id");
  }

  const now = new Date().toISOString();
  let featuredQuery = admin.from("featured_artists")
    .select("artist_id,priority,expires_at")
    .eq("active", true)
    .gt("expires_at", now)
    .order("priority", { ascending: false })
    .limit(100);
  if (requestedArtistId) featuredQuery = featuredQuery.eq("artist_id", requestedArtistId);
  const { data: featuredRows, error: featuredError } = await featuredQuery;
  if (featuredError) return json({ error: "Could not load featured artist placements" }, 500);

  const featuredPriorityByArtist = new Map(
    (featuredRows || []).map(row => [row.artist_id, row.priority]),
  );

  type ArtistDiscoveryRow = {
    id: string;
    name: string | null;
    specialty: string | null;
    studio_name: string | null;
    avatar_url: string | null;
    hourly_rate: number | null;
    available: boolean;
    status: string;
    bio: string | null;
    experience_years: number | null;
    og_state_rank: number | null;
    created_at: string;
  };
  let artists: ArtistDiscoveryRow[] = [];

  const artistSelection = "id,name,specialty,studio_name,avatar_url,hourly_rate,available,status,bio,experience_years,og_state_rank,created_at";
  if (requestedArtistId) {
    const { data, error } = await admin.from("artists")
      .select(artistSelection)
      .eq("id", requestedArtistId)
      .eq("status", "active")
      .eq("available", true)
      .limit(1);
    if (error) return json({ error: "Could not load artists" }, 500);
    artists = (data || []) as ArtistDiscoveryRow[];
  } else {
    const { data, error } = await admin.from("artists")
      .select(artistSelection)
      .eq("status", "active")
      .eq("available", true)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return json({ error: "Could not load artists" }, 500);
    artists = (data || []) as ArtistDiscoveryRow[];

    const missingFeaturedIds = (featuredRows || [])
      .map(row => row.artist_id)
      .filter(id => !artists.some(artist => artist.id === id));
    if (missingFeaturedIds.length) {
      const { data: featuredArtists, error: featuredArtistsError } = await admin.from("artists")
        .select(artistSelection)
        .in("id", missingFeaturedIds)
        .eq("status", "active")
        .eq("available", true);
      if (featuredArtistsError) return json({ error: "Could not load featured artists" }, 500);
      artists = [...((featuredArtists || []) as ArtistDiscoveryRow[]), ...artists];
    }

    artists.sort((a, b) => {
      const priorityA = featuredPriorityByArtist.get(a.id);
      const priorityB = featuredPriorityByArtist.get(b.id);
      if (priorityA !== undefined && priorityB !== undefined) return priorityB - priorityA;
      if (priorityA !== undefined) return -1;
      if (priorityB !== undefined) return 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }

  const artistIds = artists.map(artist => artist.id);
  if (!artistIds.length) return json({ artists: [] });

  // Aggregate only approved reviews on the server. Never trust a client-supplied
  // artist rating or expose unapproved review content through public discovery.
  const { data: approvedReviews, error: reviewsError } = await admin
    .from("reviews")
    .select("artist_id,rating")
    .in("artist_id", artistIds)
    .eq("status", "approved");
  if (reviewsError) return json({ error: "Could not load approved artist ratings" }, 500);

  const ratingTotals = new Map<string, { sum: number; count: number }>();
  for (const review of approvedReviews || []) {
    const current = ratingTotals.get(review.artist_id) || { sum: 0, count: 0 };
    current.sum += Number(review.rating) || 0;
    current.count += 1;
    ratingTotals.set(review.artist_id, current);
  }

  const { data: items, error: itemsError } = await admin
    .from("portfolio_items")
    .select("artist_id,media_url")
    .in("artist_id", artistIds)
    .eq("approved", true)
    .order("created_at", { ascending: true });

  if (itemsError) return json({ error: "Could not load approved portfolios" }, 500);

  const itemsByArtist = new Map<string, string[]>();
  const seenMediaByArtist = new Map<string, Set<string>>();
  for (const item of items || []) {
    const seen = seenMediaByArtist.get(item.artist_id) || new Set<string>();
    if (seen.has(item.media_url)) continue;
    seen.add(item.media_url);
    seenMediaByArtist.set(item.artist_id, seen);
    const list = itemsByArtist.get(item.artist_id) || [];
    let mediaUrl = item.media_url;
    if (!/^https:\/\//i.test(mediaUrl)) {
      const { data, error } = await admin.storage.from("portfolio-private").createSignedUrl(mediaUrl, 60 * 30);
      if (error || !data?.signedUrl) continue;
      mediaUrl = data.signedUrl;
    }
    list.push(mediaUrl);
    itemsByArtist.set(item.artist_id, list);
  }

  const result = [];
  for (const artist of artists || []) {
    const portfolio = itemsByArtist.get(artist.id) || [];
    if (portfolio.length < 2) continue;
    let avatarUrl = artist.avatar_url;
    if (avatarUrl && !/^https:\/\//i.test(avatarUrl)) {
      const { data, error } = await admin.storage.from("portfolio-private").createSignedUrl(avatarUrl, 60 * 30);
      avatarUrl = !error && data?.signedUrl ? data.signedUrl : null;
    }
    const rating = ratingTotals.get(artist.id) || { sum: 0, count: 0 };
    result.push({
      id: artist.id,
      featured: featuredPriorityByArtist.has(artist.id),
      featured_priority: featuredPriorityByArtist.get(artist.id) ?? null,
      status: artist.status || "active",
      og_state_rank: artist.og_state_rank ?? null,
      name: artist.name || "Artist",
      specialty: artist.specialty,
      studio_name: artist.studio_name,
      avatar_url: avatarUrl,
      hourly_rate: artist.hourly_rate,
      bio: artist.bio,
      experience_years: artist.experience_years,
      rating: rating.count ? Math.round((rating.sum / rating.count) * 10) / 10 : 0,
      review_count: rating.count,
      available: artist.available,
      portfolio,
    });
  }

  return json({ artists: result });
});
