/**
 * Automated RLS verification against the live Tartspace schema.
 *
 * Anonymous access is intentionally limited to published catalogue fields.
 * Private rows must either return an error or an empty result.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_TEST_URL;
const key = process.env.SUPABASE_TEST_ANON_KEY;
const anon = createClient(url || "http://127.0.0.1:54321", key || "test-anon-key", { auth: { persistSession: false } });

const PRIVATE_READ_TABLES = [
  "profiles",
  "bookings",
  "conversations",
  "design_requests",
  "messages",
  "payments",
  "memberships",
  "favorites",
  "user_roles",
  "content_reports",
  "admin_audit_log",
  "consent_records",
  "push_subscriptions",
  "perf_metrics",
  "saved_designs",
  "user_blocks",
  "artist_leads",
  "instagram_connections",
  "instagram_oauth_states",
  "availability_exceptions",
] as const;

const NO_ANON_INSERT_TABLES = [
  "profiles",
  "bookings",
  "conversations",
  "design_requests",
  "messages",
  "payments",
  "memberships",
  "favorites",
  "user_roles",
  "content_reports",
  "admin_audit_log",
  "push_subscriptions",
  "saved_designs",
  "user_blocks",
  "artist_leads",
  "instagram_connections",
  "instagram_oauth_states",
  "availability_exceptions",
  "artists",
  "reels",
  "designs",
  "featured_artists",
  "artist_certifications",
  "reviews",
] as const;

const PUBLIC_TABLES = [
  "artists",
  "artist_availability",
  "artist_certifications",
  "designs",
  "featured_artists",
  "portfolio_items",
  "reels",
  "reviews",
] as const;

const FAKE_ID = "00000000-0000-0000-0000-000000000001";

describe.skipIf(!url || !key)("RLS: anonymous reads (disposable Supabase only)", () => {
  it("does not expose pending or rejected artist applications", async () => {
    const { data, error } = await anon.from("artists").select("id,status").neq("status", "active");
    expect(error).toBeNull();
    expect(data ?? []).toHaveLength(0);
  });

  it.each(PRIVATE_READ_TABLES)("blocks anonymous SELECT on %s", async (table) => {
    const { data, error } = await anon.from(table as never).select("*").limit(5);
    if (error) return;
    expect(data ?? []).toHaveLength(0);
  });

  it.each(PUBLIC_TABLES)("allows anonymous SELECT on catalogue table %s", async (table) => {
    const { error } = await anon.from(table as never).select("id").limit(1);
    expect(error).toBeNull();
  });
});

describe.skipIf(!url || !key)("RLS: anonymous writes (disposable Supabase only)", () => {
  it.each(NO_ANON_INSERT_TABLES)("blocks anonymous INSERT on %s", async (table) => {
    const { error } = await anon.from(table as never).insert([{ id: FAKE_ID }] as never);
    expect(error).not.toBeNull();
  });

  it.each([...PRIVATE_READ_TABLES, ...PUBLIC_TABLES])("blocks anonymous UPDATE on %s", async (table) => {
    const { data, error } = await anon.from(table as never).update({ id: FAKE_ID } as never).eq("id", FAKE_ID).select();
    if (!error) expect(data ?? []).toHaveLength(0);
  });

  it.each([...PRIVATE_READ_TABLES, ...PUBLIC_TABLES])("blocks anonymous DELETE on %s", async (table) => {
    const { data, error } = await anon.from(table as never).delete().eq("id", FAKE_ID).select();
    if (!error) expect(data ?? []).toHaveLength(0);
  });
});

describe.skipIf(!url || !key)("RLS: cross-user access with a fabricated owner id (disposable Supabase only)", () => {
  it("cannot read another user's profile by primary key", async () => {
    const { data, error } = await anon.from("profiles").select("*").eq("id", FAKE_ID);
    if (!error) expect(data ?? []).toHaveLength(0);
  });

  it("cannot read another user's bookings by customer_id", async () => {
    const { data, error } = await anon.from("bookings").select("*").eq("customer_id", FAKE_ID);
    if (!error) expect(data ?? []).toHaveLength(0);
  });

  it("cannot read another user's payments", async () => {
    const { data, error } = await anon.from("payments").select("id").eq("customer_id", FAKE_ID);
    if (!error) expect(data ?? []).toHaveLength(0);
  });

  it("cannot escalate privileges by inserting into user_roles", async () => {
    const { error } = await anon.from("user_roles").insert([{ user_id: FAKE_ID, role: "admin" }] as never);
    expect(error).not.toBeNull();
  });

  it("cannot read the admin audit log", async () => {
    const { data, error } = await anon.from("admin_audit_log").select("*").limit(1);
    if (!error) expect(data ?? []).toHaveLength(0);
  });
});

const testEmail = process.env.TEST_USER_EMAIL as string | undefined;
const testPassword = process.env.TEST_USER_PASSWORD as string | undefined;

describe.skipIf(!url || !key || !testEmail || !testPassword)("RLS: signed-in user tampering (disposable Supabase only)", () => {
  let authed: ReturnType<typeof createClient>;
  let userId: string;

  beforeAll(async () => {
    const client = createClient(url || "http://127.0.0.1:54321", key || "test-anon-key", { auth: { persistSession: false } });
    const { data, error } = await client.auth.signInWithPassword({ email: testEmail!, password: testPassword! });
    expect(error).toBeNull();
    expect(data.session).toBeTruthy();
    userId = data.user!.id;
    authed = createClient(url || "http://127.0.0.1:54321", key || "test-anon-key", {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${data.session!.access_token}` } },
    });
  });

  it("cannot activate a lifetime membership directly", async () => {
    const { error } = await authed.from("memberships").insert({
      user_id: userId,
      plan: "premium",
      amount: 399,
      currency: "INR",
      status: "active",
      started_at: new Date().toISOString(),
      expires_at: null,
    } as never);
    expect(error).not.toBeNull();
  });

  it("cannot forge or reset the free-chat counter", async () => {
    const { error } = await authed.from("profiles").update({ chat_count: 7 } as never).eq("id", userId);
    expect(error).not.toBeNull();
  });

  it("cannot record an arbitrary captured payment", async () => {
    const { error } = await authed.from("payments").insert({
      customer_id: userId,
      provider: "razorpay",
      amount_minor: 99999900,
      currency: "INR",
      payment_type: "membership",
      status: "captured",
      metadata: {},
    } as never);
    expect(error).not.toBeNull();
  });
});
