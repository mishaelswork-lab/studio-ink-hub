import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = req.headers.get("Authorization");
  if (!url || !anonKey || !serviceKey || !authorization) return json({ error: "Unauthorized" }, 401);

  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: userData, error: userError } = await caller.auth.getUser();
  if (userError || !userData.user) return json({ error: "Unauthorized" }, 401);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: role, error: roleError } = await admin.from("user_roles")
    .select("role").eq("user_id", userData.user.id).eq("role", "admin").maybeSingle();
  if (roleError || !role) return json({ error: "Admin access required" }, 403);

  let body: { artist_ids?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const artistIds = Array.isArray(body.artist_ids)
    ? [...new Set(body.artist_ids.filter((id): id is string => typeof id === "string" && id.length <= 64))].slice(0, 100)
    : [];
  if (!artistIds.length) return json({ portfolios: {} });

  const { data: artists, error: artistsError } = await admin.from("artists")
    .select("id,status").in("id", artistIds).in("status", ["pending", "suspended", "active"]);
  if (artistsError) return json({ error: "Could not load applications" }, 500);
  const allowedIds = (artists || []).map(a => a.id);
  const statusByArtist = new Map((artists || []).map(a => [a.id, a.status]));
  if (!allowedIds.length) return json({ portfolios: {} });

  const { data: items, error: itemsError } = await admin.from("portfolio_items")
    .select("id,artist_id,media_url,approved,caption,moderation_status,created_at")
    .in("artist_id", allowedIds).order("created_at", { ascending: true });
  if (itemsError) return json({ error: "Could not load application media" }, 500);

  const portfolios: Record<string, Array<{ id: string; url: string; approved: boolean; caption: string | null }>> = {};
  for (const item of items || []) {
    if (statusByArtist.get(item.artist_id) === "active" && (item.moderation_status !== "pending" || item.approved === true)) continue;
    let mediaUrl = item.media_url;
    if (!/^https:\/\//i.test(mediaUrl)) {
      const { data, error } = await admin.storage.from("portfolio-private").createSignedUrl(mediaUrl, 60 * 15);
      if (error || !data?.signedUrl) continue;
      mediaUrl = data.signedUrl;
    }
    (portfolios[item.artist_id] ||= []).push({ id: item.id, url: mediaUrl, approved: item.approved === true, caption: item.caption });
  }
  return json({ portfolios });
});
