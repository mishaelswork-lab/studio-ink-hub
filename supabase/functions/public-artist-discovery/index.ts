import "jsr:@supabase/functions-js/edge-runtime.d.ts";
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

  let artistQuery = admin
    .from("artists")
    .select("id,name,specialty,studio_name,avatar_url,hourly_rate,available,status,bio,experience_years,og_state_rank")
    .eq("status", "active")
    .eq("available", true)
    .order("created_at", { ascending: false })
    .limit(requestedArtistId ? 1 : 100);
  if (requestedArtistId) artistQuery = artistQuery.eq("id", requestedArtistId);
  const { data: artists, error: artistsError } = await artistQuery;

  if (artistsError) return json({ error: "Could not load artists" }, 500);

  const artistIds = (artists || []).map(a => a.id);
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
