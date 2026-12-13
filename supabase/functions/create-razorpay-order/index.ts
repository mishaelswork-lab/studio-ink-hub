import { requireUser, guardCors } from "../_shared/guard.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...guardCors, "Content-Type": "application/json" },
  });

type RazorpayOrder = {
  id?: string;
  amount?: number;
  currency?: string;
  receipt?: string;
  notes?: Record<string, unknown>;
};

const stableAttemptId = async (value: string): Promise<string> => {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: guardCors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = await requireUser(req);
  if (auth.response) return auth.response;
  const user = auth.user;

  try {
    const body = await req.json().catch(() => ({}));
    const paymentType = typeof body.payment_type === "string" ? body.payment_type : "";
    const bookingId = typeof body.booking_id === "string" ? body.booking_id : null;
    const artistId = typeof body.artist_id === "string" ? body.artist_id : null;
    const requestKey = typeof body.idempotency_key === "string" ? body.idempotency_key.trim() : "";
    if (!["cover_charge", "membership", "featured_boost"].includes(paymentType)) {
      return json({ error: "Invalid payment type" }, 400);
    }
    if (!requestKey || requestKey.length > 128) {
      return json({ error: "A valid payment attempt key is required" }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const keyId = Deno.env.get("RAZORPAY_KEY_ID");
    const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET");
    if (!supabaseUrl || !serviceKey || !keyId || !keySecret) {
      return json({ error: "Payment service is not configured" }, 503);
    }
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const { data: pricingRow, error: pricingError } = await admin
      .from("platform_settings").select("value").eq("key", "pricing").maybeSingle();
    if (pricingError || !pricingRow?.value) return json({ error: "Pricing configuration unavailable" }, 503);
    const pricing = pricingRow.value as Record<string, unknown>;

    const metadata: Record<string, unknown> = { payment_type: paymentType };
    let amountRupees = 0;
    let linkedArtistId: string | null = null;

    if (paymentType === "cover_charge") {
      if (!bookingId) return json({ error: "Booking is required" }, 400);
      const { data: booking, error } = await admin.from("bookings")
        .select("id, customer_id, status, hold_expires_at, cover_charge_paid, artist_id")
        .eq("id", bookingId).maybeSingle();
      if (error || !booking) return json({ error: "Booking not found" }, 404);
      if (booking.customer_id !== user.id) return json({ error: "Booking does not belong to this account" }, 403);
      if (booking.cover_charge_paid || !["held", "awaiting_payment"].includes(booking.status)) {
        return json({ error: "Booking is not awaiting payment" }, 409);
      }
      if (!booking.hold_expires_at || new Date(booking.hold_expires_at).getTime() <= Date.now()) {
        return json({ error: "Appointment hold expired. Please select another slot." }, 409);
      }
      const base = Number(pricing.cover_charge);
      if (!Number.isFinite(base) || base <= 0) return json({ error: "Invalid cover charge configuration" }, 503);
      amountRupees = base;
      const { data: membership } = await admin.from("memberships").select("id")
        .eq("user_id", user.id).eq("status", "active")
        .or(`expires_at.is.null,expires_at.gte.${new Date().toISOString()}`).limit(1).maybeSingle();
      if (membership) {
        const discount = Number(pricing.member_cover_charge_discount_percent ?? 0);
        if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
          return json({ error: "Invalid member discount configuration" }, 503);
        }
        amountRupees = Math.round(base * (100 - discount)) / 100;
        metadata.member_discount_percent = discount;
      }
      metadata.booking_id = bookingId;
      linkedArtistId = booking.artist_id ?? null;
    } else if (paymentType === "membership") {
      const price = Number(pricing.membership_price);
      if (!Number.isFinite(price) || price <= 0 || pricing.membership_duration !== "lifetime") {
        return json({ error: "Lifetime membership pricing is not configured correctly" }, 503);
      }
      amountRupees = price;
    } else {
      if (!artistId) return json({ error: "Artist is required" }, 400);
      const { data: artist } = await admin.from("artists").select("id")
        .eq("id", artistId).eq("user_id", user.id)
        .eq("status", "active").eq("available", true).maybeSingle();
      if (!artist) return json({ error: "Only your active, available artist profile can be boosted" }, 403);
      const price = Number(pricing.featured_boost_price);
      const days = Number(pricing.featured_boost_days);
      if (!Number.isFinite(price) || price <= 0 || !Number.isInteger(days) || days < 1 || days > 365) {
        return json({ error: "Featured boost pricing is not configured correctly" }, 503);
      }
      amountRupees = price;
      linkedArtistId = artistId;
      metadata.boost_days = days;
    }

    const amountMinor = Math.round(amountRupees * 100);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return json({ error: "Invalid payment amount" }, 400);

    // Deterministic primary key makes retries/concurrent calls for the same
    // authenticated purchase intent converge on one durable payment row.
    const paymentId = await stableAttemptId(`tart-payment-v1|${user.id}|${paymentType}|${requestKey}`);
    const receipt = `tart_${paymentId.replaceAll("-", "")}`; // 37 chars; Razorpay limit is 40.
    const attemptMetadata = {
      ...metadata,
      request_idempotency_key: requestKey,
      provider_receipt: receipt,
    };

    const { error: insertError } = await admin.from("payments").upsert({
      id: paymentId,
      booking_id: bookingId,
      customer_id: user.id,
      artist_id: linkedArtistId,
      provider: "razorpay",
      provider_order_id: null,
      amount_minor: amountMinor,
      currency: "INR",
      payment_type: paymentType,
      status: "created",
      metadata: attemptMetadata,
    }, { onConflict: "id", ignoreDuplicates: true });
    if (insertError) {
      console.error("Payment attempt persistence failed", insertError.message);
      return json({ error: "Could not safely record payment attempt. No checkout was opened." }, 503);
    }

    const { data: paymentRow, error: attemptLookupError } = await admin.from("payments")
      .select("id, customer_id, artist_id, booking_id, amount_minor, currency, payment_type, status, provider_order_id, metadata")
      .eq("id", paymentId).eq("provider", "razorpay").maybeSingle();
    if (attemptLookupError || !paymentRow) return json({ error: "Could not load payment attempt. Retry the same attempt." }, 503);

    const storedMetadata = (paymentRow.metadata ?? {}) as Record<string, unknown>;
    const intentMatches = paymentRow.customer_id === user.id &&
      paymentRow.artist_id === linkedArtistId &&
      paymentRow.booking_id === bookingId &&
      Number(paymentRow.amount_minor) === amountMinor &&
      paymentRow.currency === "INR" &&
      paymentRow.payment_type === paymentType &&
      storedMetadata.request_idempotency_key === requestKey &&
      storedMetadata.provider_receipt === receipt &&
      storedMetadata.payment_type === paymentType &&
      storedMetadata.booking_id === (bookingId ?? undefined);
    if (!intentMatches || !["created", "pending"].includes(paymentRow.status ?? "")) {
      return json({ error: "This payment attempt key is already bound to a different or completed purchase." }, 409);
    }

    const authHeader = "Basic " + btoa(`${keyId}:${keySecret}`);
    const lookupOrderByReceipt = async (): Promise<RazorpayOrder | null> => {
      const response = await fetch(
        `https://api.razorpay.com/v1/orders?receipt=${encodeURIComponent(receipt)}&count=100`,
        { headers: { Authorization: authHeader } },
      );
      if (!response.ok) throw new Error("Could not reconcile payment order with Razorpay");
      const payload = await response.json();
      const matches = Array.isArray(payload.items)
        ? payload.items.filter((item: RazorpayOrder) => item.receipt === receipt)
        : [];
      if (matches.length > 1) throw new Error("Multiple provider orders found for one payment receipt; manual review required");
      return matches[0] ?? null;
    };

    const validProviderOrder = (order: RazorpayOrder | null): order is RazorpayOrder & { id: string } =>
      !!order && !!order.id &&
      order.receipt === receipt &&
      Number(order.amount) === amountMinor &&
      order.currency === "INR" &&
      order.notes?.user_id === user.id &&
      order.notes?.payment_attempt_id === paymentId &&
      order.notes?.payment_type === paymentType;

    let order: RazorpayOrder | null = null;
    if (paymentRow.provider_order_id) {
      const response = await fetch(
        `https://api.razorpay.com/v1/orders/${encodeURIComponent(paymentRow.provider_order_id)}`,
        { headers: { Authorization: authHeader } },
      );
      if (!response.ok) return json({ error: "Recorded provider order could not be verified. Contact support before retrying." }, 503);
      order = await response.json();
      if (!validProviderOrder(order)) return json({ error: "Recorded provider order does not match this payment attempt." }, 409);
    } else {
      try {
        order = await lookupOrderByReceipt();
        if (!order) {
          const createResponse = await fetch("https://api.razorpay.com/v1/orders", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: authHeader },
            body: JSON.stringify({
              amount: amountMinor,
              currency: "INR",
              receipt,
              notes: { user_id: user.id, payment_attempt_id: paymentId, ...metadata },
            }),
          });
          const created = await createResponse.json();
          if (createResponse.ok) {
            order = created;
          } else {
            // A concurrent request may have created the same unique receipt.
            // Reconcile instead of creating a second order.
            order = await lookupOrderByReceipt();
            if (!order) {
              console.error("Razorpay order creation failed", created.error?.description ?? createResponse.status);
              return json({ error: "Payment order could not be confirmed. Retry this same payment attempt; do not start a new one." }, 503);
            }
          }
        }
      } catch (error) {
        console.error("Razorpay order recovery failed", error);
        return json({ error: "Payment order status is uncertain. Retry this same payment attempt or contact support." }, 503);
      }
    }

    if (!validProviderOrder(order)) {
      return json({ error: "Razorpay returned an order that does not match this payment attempt." }, 502);
    }

    const { error: linkError } = await admin.from("payments")
      .update({ provider_order_id: order.id })
      .eq("id", paymentId)
      .is("provider_order_id", null);
    if (linkError) {
      // The durable attempt and provider receipt already exist. A retry will
      // recover the same provider order by receipt and complete this link.
      console.error("Provider order link persistence failed", linkError.message);
      return json({ error: "Payment order exists but its record is being reconciled. Retry the same payment attempt; do not create a new one." }, 503);
    }

    const { data: linkedRow, error: linkedLookupError } = await admin.from("payments")
      .select("provider_order_id").eq("id", paymentId).single();
    if (linkedLookupError || linkedRow.provider_order_id !== order.id) {
      return json({ error: "Payment order link is not confirmed. Retry the same payment attempt; do not create a new one." }, 503);
    }

    return json({
      payment_id: paymentId,
      order_id: order.id,
      amount: amountMinor,
      currency: "INR",
      key_id: keyId,
    });
  } catch (error) {
    console.error("create-razorpay-order failed", error);
    return json({ error: "Unable to create payment order" }, 500);
  }
});
