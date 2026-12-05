import { adminClient, guardCors, requireUser } from "../_shared/guard.ts";
import * as webpush from "https://esm.sh/web-push@3.6.7";

const corsHeaders = guardCors;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = await requireUser(req);
  if (auth.response) return auth.response;

  try {
    const body = await req.json();
    const conversationId = typeof body?.conversationId === "string" ? body.conversationId : "";
    const preview = typeof body?.preview === "string" ? body.preview.slice(0, 140) : "You have a new reply";
    if (!conversationId) return json({ error: "Missing conversationId" }, 400);

    const admin = adminClient();
    const { data: conversation, error } = await admin
      .from("conversations")
      .select("customer_id, artist_id, artists!inner(user_id)")
      .eq("id", conversationId)
      .maybeSingle();
    if (error) throw error;
    if (!conversation) return json({ ok: true, skipped: "no-conversation" });

    const artistRow = Array.isArray(conversation.artists) ? conversation.artists[0] : conversation.artists;
    const artistUserId = artistRow?.user_id;
    const senderId = auth.user.id;
    if (conversation.customer_id !== senderId && artistUserId !== senderId) {
      return json({ error: "Forbidden" }, 403);
    }
    const recipientId = conversation.customer_id === senderId ? artistUserId : conversation.customer_id;
    if (!recipientId) return json({ ok: true, skipped: "no-recipient" });

    const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
    const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!vapidPublic || !vapidPrivate) return json({ ok: true, skipped: "push-not-configured" });

    webpush.setVapidDetails(
      Deno.env.get("VAPID_SUBJECT") || "mailto:hello@tart.app",
      vapidPublic,
      vapidPrivate,
    );
    const { data: subscriptions, error: subscriptionsError } = await admin
      .from("push_subscriptions")
      .select("endpoint,p256dh,auth")
      .eq("user_id", recipientId);
    if (subscriptionsError) throw subscriptionsError;

    let sent = 0;
    const payload = JSON.stringify({
      title: "New message on Tart",
      body: preview,
      url: `/consultation/${conversationId}`,
      tag: `chat-${conversationId}`,
    });
    for (const subscription of subscriptions || []) {
      try {
        await webpush.sendNotification(
          { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
          payload,
        );
        sent++;
      } catch (error) {
        const status = (error as { statusCode?: number })?.statusCode;
        if (status === 410 || status === 404) {
          await admin.from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
        }
      }
    }
    return json({ ok: true, sent });
  } catch (error) {
    console.error("notify-new-message error", error);
    return json({ error: "Unable to send notification" }, 500);
  }
});
