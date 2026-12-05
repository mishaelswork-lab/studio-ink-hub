import { createClient } from "@supabase/supabase-js";
import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";

function userClient(ctx: ToolContext) {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export default defineTool({
  name: "create_booking",
  title: "Create booking",
  description: "Create a time-limited booking hold using the server-authoritative booking RPC, then initialize the configured Razorpay cover-charge order. The server calculates all prices and membership discounts.",
  inputSchema: {
    artist_id: z.string().uuid().describe("Artist to book with."),
    starts_at: z.string().datetime({ offset: true }).describe("Appointment start timestamp with timezone, e.g. 2027-01-12T15:00:00+05:30."),
    ends_at: z.string().datetime({ offset: true }).describe("Appointment end timestamp with timezone."),
    service_type: z.enum(["tattoo", "piercing"]),
    brief: z.string().min(10).max(4000).describe("Tattoo or piercing request details."),
    placement: z.string().max(120).optional(),
    size_description: z.string().max(80).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const sb = userClient(ctx);
    const { data, error } = await sb.rpc("create_booking_hold", {
      p_artist_id: input.artist_id,
      p_starts_at: input.starts_at,
      p_ends_at: input.ends_at,
      p_service_type: input.service_type,
      p_brief: input.brief,
      p_placement: input.placement ?? "",
      p_size_description: input.size_description ?? "",
      p_idempotency_key: crypto.randomUUID(),
    });
    const hold = Array.isArray(data) ? data[0] : null;
    if (error || !hold) return { content: [{ type: "text", text: error?.message ?? "Could not create booking hold" }], isError: true };

    let paymentIntent: unknown = null;
    let paymentNote: string | null = null;
    try {
      const { data: intent, error: paymentError } = await sb.functions.invoke("create-razorpay-order", {
        body: { booking_id: hold.booking_id, payment_type: "cover_charge" },
      });
      if (paymentError) paymentNote = paymentError.message;
      else paymentIntent = intent;
    } catch (e) {
      paymentNote = e instanceof Error ? e.message : "Payment order could not be initialized";
    }

    const summary = {
      booking_id: hold.booking_id,
      design_request_id: hold.design_request_id,
      status: hold.booking_status,
      hold_expires_at: hold.hold_expires_at,
      payment_intent: paymentIntent,
      payment_note: paymentNote,
      cover_charge_inr: typeof (paymentIntent as { amount?: unknown } | null)?.amount === "number"
        ? ((paymentIntent as { amount: number }).amount / 100)
        : null,
      complete_payment_url: `/booking?resume=${hold.booking_id}`,
    };
    return { content: [{ type: "text", text: JSON.stringify(summary) }], structuredContent: summary };
  },
});
