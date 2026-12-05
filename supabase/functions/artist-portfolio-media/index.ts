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
  if (!url || !anonKey || !serviceKey || !authorization) return json({ error: "Authentication required" }, 401);

  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await caller.auth.getUser();
  if (userError || !userData.user) return json({ error: "Authentication required" }, 401);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: artist, error: artistError } = await admin.from("artists")
    .select("id,avatar_url").eq("user_id", userData.user.id).maybeSingle();
  if (artistError) return json({ error: "Could not load artist profile" }, 500);
  if (!artist) return json({ error: "Artist profile not found" }, 404);

  const { data: items, error: itemsError } = await admin.from("portfolio_items")
    .select("id,media_url,approved,moderation_status").eq("artist_id", artist.id).order("created_at", { ascending: true });
  if (itemsError) return json({ error: "Could not load portfolio" }, 500);

  const portfolio = [];
  for (const item of items || []) {
    let signedUrl = item.media_url;
    if (!/^https:\/\//i.test(signedUrl)) {
      const { data, error } = await admin.storage.from("portfolio-private").createSignedUrl(signedUrl, 60 * 60);
      if (error || !data?.signedUrl) continue;
      signedUrl = data.signedUrl;
    }
    portfolio.push({ id: item.id, path: item.media_url, url: signedUrl, approved: item.approved === true, moderation_status: item.approved === true ? "approved" : item.moderation_status });
  }

  let avatarUrl = artist.avatar_url;
  if (avatarUrl && !/^https:\/\//i.test(avatarUrl)) {
    const { data, error } = await admin.storage.from("portfolio-private").createSignedUrl(avatarUrl, 60 * 60);
    avatarUrl = !error && data?.signedUrl ? data.signedUrl : null;
  }

  return json({ portfolio, avatar_url: avatarUrl });
});
