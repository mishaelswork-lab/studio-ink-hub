import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export async function registerPush(userId: string): Promise<boolean> {
  // Browser PushManager subscriptions are not native APNs/FCM registrations.
  if (Capacitor.isNativePlatform()) return false;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return false;

  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user || user.id !== userId) return false;

    const { data: keyData, error: keyError } = await supabase.functions.invoke("get-vapid-key");
    const publicKey = typeof keyData?.publicKey === "string" ? keyData.publicKey : "";
    if (keyError || !publicKey) {
      console.warn("Web push is not configured: VAPID public key is unavailable.");
      return false;
    }

    const reg = await navigator.serviceWorker.register("/sw.js");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return false;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const json = sub.toJSON();
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!p256dh || !auth) throw new Error("Browser returned an incomplete push subscription.");

    const { error: saveError } = await supabase.from("push_subscriptions").upsert({
      user_id: user.id,
      endpoint: sub.endpoint,
      p256dh,
      auth,
      user_agent: navigator.userAgent,
    }, { onConflict: "endpoint" });
    if (saveError) throw saveError;
    return true;
  } catch (e) {
    console.warn("Push registration failed", e);
    return false;
  }
}

export function notify(title: string, body: string, url?: string) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, { body, icon: "/placeholder.svg", data: { url } });
  }
}
