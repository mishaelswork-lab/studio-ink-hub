import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\\s+/i, "").trim();
    if (!token) return json({ error: "Not authenticated" }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) {
      console.error("Account deletion environment is incomplete.");
      return json({ error: "Account deletion is temporarily unavailable." }, 503);
    }

    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return json({ error: "Not authenticated" }, 401);

    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const userId = userData.user.id;

    // This database transaction anonymises ordinary profile data, preserves
    // bookings/payments under permanent ArtSpace reference codes, and retains
    // complete conversations containing reported messages under evidence hold.
    const { data: prepared, error: prepareError } = await admin.rpc(
      "prepare_account_deletion",
      { p_user_id: userId },
    );
    if (prepareError) {
      const message = prepareError.message || "";
      if (message.includes("OPEN_CUSTOMER_BOOKINGS")) {
        return json({ error: "Please cancel or complete your active bookings before deleting your account." }, 409);
      }
      if (message.includes("OPEN_ARTIST_BOOKINGS")) {
        return json({ error: "Please settle or cancel active client bookings before deleting your account." }, 409);
      }
      if (message.includes("LAST_ADMIN_ACCOUNT")) {
        return json({ error: "Transfer administrator access before deleting this account." }, 409);
      }
      console.error("Account deletion preparation failed:", prepareError);
      return json({ error: "Account deletion could not be prepared. Please contact support." }, 500);
    }

    // Only remove the Auth identity after the database transaction commits.
    // The permanent reference map deliberately has no auth.users cascade.
    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError) {
      console.error("Auth identity deletion failed after preparation:", deleteError);
      return json({
        error: "Your profile has been deactivated, but final account closure needs support assistance.",
        prepared: true,
      }, 500);
    }

    return json({
      success: true,
      preservedReportedConversations: prepared?.preserved_reported_conversations ?? 0,
    });
  } catch (error) {
    console.error("Unexpected account deletion failure:", error);
    return json({ error: "Account deletion failed. Please contact support." }, 500);
  }
});
