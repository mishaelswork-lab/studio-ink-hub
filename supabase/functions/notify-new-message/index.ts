import { adminClient, guardCors, requireUser } from "../_shared/guard.ts";
import * as webpush from "https://esm.sh/web-push@3.6.7";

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
  const senderId = auth.user!.id;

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

  const conversationId = typeof body.conversationId === "string" ? body.conversationId : "";
  const previewText = typeof body.preview === "string" ? body.preview : "You have a new reply";
  const preview = Array.from(previewText)
    .filter(character => character.charCodeAt(0) >= 32 || character === "\t")
    .slice(0, 140)
    .join("");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(conversationId)) {
    return json({ error: "Invalid conversation" }, 400);
  }

  const admin = adminClient();
  const { data: conversation, error: conversationError } = await admin
    .from("conversations")
    .select("id,customer_id,artist_id")
    .eq("id", conversationId)
    .maybeSingle();
  if (conversationError) return json({ error: "Could not load conversation" }, 500);
  if (!conversation) return json({ ok: true, skipped: "conversation-not-found" });

  const { data: artist, error: artistError } = await admin
    .from("artists")
    .select("user_id")
    .eq("id", conversation.artist_id)
    .maybeSingle();
  if (artistError) return json({ error: "Could not load artist recipient" }, 500);
  const artistUserId = artist?.user_id;
  const customerId = conversation.customer_id;
  if (!customerId || !artistUserId || (senderId !== customerId && senderId !== artistUserId)) {
    return json({ error: "Not a conversation participant" }, 403);
  }

  const recipientId = senderId === customerId ? artistUserId : customerId;

  // A notification can only be sent for a message actually created by this user recently.
  const recentSince = new Date(Date.now() - 90_000).toISOString();
  const { data: recentMessage, error: messageError } = await admin
    .from("messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("sender_id", senderId)
    .gt("created_at", recentSince)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (messageError) return json({ error: "Could not verify message" }, 500);
  if (!recentMessage) return json({ error: "No recent message from this sender" }, 403);

  // Respect either party's block before notifying the other user.
  const [blockedBySender, blockedByRecipient] = await Promise.all([
    admin.from("user_blocks").select("blocker_id").eq("blocker_id", senderId).eq("blocked_id", recipientId).limit(1),
    admin.from("user_blocks").select("blocker_id").eq("blocker_id", recipientId).eq("blocked_id", senderId).limit(1),
  ]);
  if (blockedBySender.error || blockedByRecipient.error) {
    return json({ error: "Could not verify messaging permissions" }, 500);
  }
  if (blockedBySender.data?.length || blockedByRecipient.data?.length) {
    return json({ ok: true, skipped: "blocked" });
  }

  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!vapidPublic || !vapidPrivate) return json({ ok: true, skipped: "push-not-configured" });

  const { data: subscriptions, error: subscriptionsError } = await admin
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth")
    .eq("user_id", recipientId);
  if (subscriptionsError) return json({ error: "Could not load push subscriptions" }, 500);
  if (!subscriptions?.length) return json({ ok: true, sent: 0 });

  webpush.setVapidDetails(
    Deno.env.get("VAPID_SUBJECT") || "mailto:hello@tart.app",
    vapidPublic,
    vapidPrivate,
  );

  const payload = JSON.stringify({
    title: "New message on Tart",
    body: preview,
    url: `/consultation/${conversationId}`,
    tag: `conversation-${conversationId}`,
  });

  let sent = 0;
  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        payload,
      );
      sent += 1;
    } catch (error) {
      const statusCode = typeof error === "object" && error !== null && "statusCode" in error
        ? Number((error as { statusCode?: unknown }).statusCode)
        : 0;
      if (statusCode === 410 || statusCode === 404) {
        await admin.from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
      }
    }
  }

  return json({ ok: true, sent });
});
