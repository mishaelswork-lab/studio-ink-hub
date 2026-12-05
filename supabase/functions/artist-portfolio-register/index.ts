import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { adminClient, guardCors, requireUser } from "../_shared/guard.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...guardCors, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: guardCors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = await requireUser(req);
  if (auth.response) return auth.response;
  const user = auth.user;
  if (!user) return json({ error: "Sign in required" }, 401);

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ error: "Invalid request body" }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  const mediaUrl = typeof body.media_url === "string" ? body.media_url.trim() : "";
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  if (!mediaUrl || mediaUrl.length > 2048 || caption.length > 2000) {
    return json({ error: "Invalid portfolio media details" }, 400);
  }
  if (body.media_type !== "image") return json({ error: "Only image portfolio items are supported" }, 400);

  const admin = adminClient();
  const { data: artist, error: artistError } = await admin
    .from("artists")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (artistError) return json({ error: "Could not load artist profile" }, 500);
  if (!artist) return json({ error: "Artist profile not found" }, 404);

  let sourceUrl: string | null = null;
  if (mediaUrl.startsWith("https://")) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(mediaUrl);
    } catch {
      return json({ error: "Invalid Instagram URL" }, 400);
    }
    const isInstagramHost = parsedUrl.hostname === "instagram.com" || parsedUrl.hostname === "www.instagram.com";
    const isInstagramPost = /^\/(p|reel|reels)\/[A-Za-z0-9_-]+\/?$/.test(parsedUrl.pathname);
    if (!isInstagramHost || !isInstagramPost || parsedUrl.username || parsedUrl.password) {
      return json({ error: "Only Instagram post and reel URLs can be imported" }, 400);
    }
    sourceUrl = parsedUrl.toString();
  } else {
    const prefix = `${user.id}/${artist.id}/`;
    const filename = mediaUrl.startsWith(prefix) ? mediaUrl.slice(prefix.length) : "";
    if (!/^\d{10,13}-[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(filename)) {
      return json({ error: "Portfolio upload path is not owned by this artist" }, 403);
    }
    const { data: signed, error: signError } = await admin.storage
      .from("portfolio-private")
      .createSignedUrl(mediaUrl, 60);
    if (signError || !signed?.signedUrl) return json({ error: "Private portfolio upload was not found" }, 404);
  }

  const { data: item, error: insertError } = await admin.from("portfolio_items").insert({
    artist_id: artist.id,
    media_url: mediaUrl,
    media_type: "image",
    caption: caption || null,
    source_url: sourceUrl,
    approved: false,
  }).select("id").single();

  if (insertError || !item) {
    console.error("Portfolio registration failed", insertError?.message);
    return json({ error: "Could not register portfolio item" }, 500);
  }

  return json({ item: { id: item.id, path: mediaUrl, approved: false } }, 201);
});
