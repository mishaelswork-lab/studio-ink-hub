import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { guardCors, isServiceRole } from "../_shared/guard.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...guardCors, "Content-Type": "application/json" },
  });

type RefundJob = {
  refund_request_id: string;
  payment_id: string;
  provider_payment_id: string;
  amount_minor: number;
  currency: string;
  idempotency_key: string;
  provider_refund_id: string | null;
  status: string;
  attempts: number;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: guardCors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!isServiceRole(req)) return json({ error: "Internal use only" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const keyId = Deno.env.get("RAZORPAY_KEY_ID");
  const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET");
  if (!supabaseUrl || !serviceKey || !keyId || !keySecret) {
    return json({ error: "Refund service is not configured" }, 503);
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const authHeader = { Authorization: "Basic " + btoa(`${keyId}:${keySecret}`) };
  const result = { expired_bookings: 0, submitted: 0, processed: 0, retry_queued: 0, manual_review: 0, errors: 0 };

  try {
    const { data: expired, error: expireError } = await admin.rpc("expire_unanswered_bookings", { p_limit: 100 });
    if (expireError) {
      console.error("Booking expiry failed", expireError.message);
      result.errors++;
    } else {
      result.expired_bookings = Number(expired ?? 0);
    }

    // Reconcile refunds already accepted by Razorpay. "submitted" is not the
    // same as "processed"; only the provider's final state marks completion.
    const { data: submitted, error: submittedError } = await admin
      .from("booking_refund_requests")
      .select("id, provider_payment_id, amount_minor, currency, provider_refund_id")
      .eq("status", "submitted")
      .not("provider_refund_id", "is", null)
      // Poll in bounded batches; updating updated_at below prevents one slow
      // provider refund from monopolizing every scheduled invocation.
      .lt("updated_at", new Date(Date.now() - 60_000).toISOString())
      .order("updated_at", { ascending: true })
      .limit(100);
    if (submittedError) throw submittedError;

    for (const row of submitted ?? []) {
      try {
        const response = await fetch(
          `https://api.razorpay.com/v1/refunds/${encodeURIComponent(row.provider_refund_id)}`,
          { headers: authHeader },
        );
        if (!response.ok) {
          const { error } = await admin.rpc("record_booking_refund_result", {
            p_refund_request_id: row.id,
            p_status: "submitted",
            p_provider_refund_id: row.provider_refund_id,
            p_error: `Razorpay refund status check returned ${response.status}`,
          });
          if (error) throw error;
          result.errors++;
          continue;
        }
        const refund = await response.json();
        if (refund.payment_id !== row.provider_payment_id ||
            Number(refund.amount) !== Number(row.amount_minor) ||
            refund.currency !== row.currency) {
          await admin.rpc("record_booking_refund_result", {
            p_refund_request_id: row.id,
            p_status: "manual_review",
            p_provider_refund_id: row.provider_refund_id,
            p_error: "Razorpay refund reconciliation attribution mismatch",
          });
          result.manual_review++;
          continue;
        }
        if (refund.status === "processed") {
          const { error } = await admin.rpc("record_booking_refund_result", {
            p_refund_request_id: row.id, p_status: "processed",
            p_provider_refund_id: refund.id,
          });
          if (error) throw error;
          result.processed++;
        } else if (refund.status === "pending") {
          const { error } = await admin.rpc("record_booking_refund_result", {
            p_refund_request_id: row.id, p_status: "submitted",
            p_provider_refund_id: refund.id,
          });
          if (error) throw error;
        } else if (refund.status === "failed") {
          const { error } = await admin.rpc("record_booking_refund_result", {
            p_refund_request_id: row.id, p_status: "manual_review",
            p_provider_refund_id: refund.id, p_error: "Razorpay reports refund failed",
          });
          if (error) throw error;
          result.manual_review++;
        } else {
          const { error } = await admin.rpc("record_booking_refund_result", {
            p_refund_request_id: row.id, p_status: "manual_review",
            p_provider_refund_id: refund.id,
            p_error: `Unexpected Razorpay refund status: ${String(refund.status)}`,
          });
          if (error) throw error;
          result.manual_review++;
        }
      } catch (error) {
        console.error("Refund status reconciliation failed", row.id, error);
        const { error: persistError } = await admin.rpc("record_booking_refund_result", {
          p_refund_request_id: row.id, p_status: "submitted",
          p_provider_refund_id: row.provider_refund_id,
          p_error: error instanceof Error ? error.message : "Refund status reconciliation failed",
        });
        if (persistError) console.error("Could not persist refund polling backoff", row.id, persistError);
        result.errors++;
      }
    }

    // Claim one row at a time using SKIP LOCKED and a lease. If the network
    // fails after Razorpay accepts a refund, the same persisted idempotency key
    // and exact amount are reused on the next attempt.
    for (let i = 0; i < 100; i++) {
      const { data: jobs, error: claimError } = await admin.rpc("claim_booking_refund");
      if (claimError) throw claimError;
      const job = (jobs?.[0] ?? null) as RefundJob | null;
      if (!job) break;
      try {
        const response = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(job.provider_payment_id)}/refund`,
          {
            method: "POST",
            headers: {
              ...authHeader,
              "Content-Type": "application/json",
              "X-Refund-Idempotency": job.idempotency_key,
            },
            body: JSON.stringify({
              amount: Number(job.amount_minor),
              receipt: job.idempotency_key,
              notes: { reason: "artist_unavailable" },
            }),
          },
        );
        const refund = await response.json().catch(() => ({}));
        if (!response.ok) {
          const retry = job.attempts < 12;
          const { error } = await admin.rpc("record_booking_refund_result", {
            p_refund_request_id: job.refund_request_id,
            p_status: retry ? "queued" : "manual_review",
            p_error: refund?.error?.description || `Razorpay refund API returned ${response.status}`,
          });
          if (error) throw error;
          if (retry) result.retry_queued++; else result.manual_review++;
          continue;
        }
        if (refund.payment_id !== job.provider_payment_id ||
            Number(refund.amount) !== Number(job.amount_minor) ||
            refund.currency !== job.currency ||
            !refund.id ||
            !["pending", "processed"].includes(refund.status)) {
          await admin.rpc("record_booking_refund_result", {
            p_refund_request_id: job.refund_request_id,
            p_status: "manual_review",
            p_error: "Razorpay refund response failed attribution or status validation",
          });
          result.manual_review++;
          continue;
        }
        const finalStatus = refund.status === "processed" ? "processed" : "submitted";
        const { error } = await admin.rpc("record_booking_refund_result", {
          p_refund_request_id: job.refund_request_id,
          p_status: finalStatus,
          p_provider_refund_id: refund.id,
        });
        if (error) throw error;
        if (finalStatus === "processed") result.processed++; else result.submitted++;
      } catch (error) {
        console.error("Refund submission failed", job.refund_request_id, error);
        result.errors++;
        // Leave the lease in place. After expiry the same job and idempotency
        // key can be safely reclaimed; do not generate a second refund key.
      }
    }
    return json({ success: true, ...result });
  } catch (error) {
    console.error("process-booking-refunds failed", error);
    return json({ error: "Unable to process booking refunds", ...result }, 500);
  }
});
