import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

// Live RLS suites require explicit disposable test credentials. Never use production credentials in CI.
const integrationEnabled = process.env.SUPABASE_INTEGRATION_TESTS === "true" && Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);
const testUrl = import.meta.env.VITE_SUPABASE_URL || "http://127.0.0.1:54321";
const testKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "test-anon-key";

const anon = createClient(
  testUrl,
  testKey,
  { auth: { persistSession: false } },
);
const otherUser = "00000000-0000-0000-0000-000000000001";

describe.skipIf(!integrationEnabled)("Selected public access rules", () => {
  it("exposes exactly the five existing public setting groups", async () => {
    const { data, error } = await anon.from("platform_settings").select("key");
    expect(error).toBeNull();
    expect(data?.map((row) => row.key).sort()).toEqual(["contact", "content", "features", "limits", "pricing"]);
  });

  it("does not expose unverified certifications", async () => {
    const { data, error } = await anon.from("artist_certifications").select("id").eq("verified", false);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("only exposes reviews for published artists", async () => {
    const { data: artists, error: artistError } = await anon.from("artists")
      .select("id, status").eq("status", "active");
    const { data: reviews, error } = await anon.from("reviews").select("artist_id");
    expect(artistError).toBeNull();
    expect(error).toBeNull();
    const published = new Set(artists?.map((a) => a.id));
    for (const review of reviews ?? []) expect(published.has(review.artist_id)).toBe(true);
  });

  it("rejects otherwise valid performance submissions attributed to another user", async () => {
    const { error } = await anon.from("perf_metrics").insert({ event: "lcp", value: 100, user_id: otherUser });
    expect(error?.code).toBe("42501");
  });



  it("rejects invalid performance telemetry values", async () => {
    const { error: negative } = await anon.from("perf_metrics").insert({ event: "lcp", value: -1 });
    const { error: excessive } = await anon.from("perf_metrics").insert({ event: "lcp", value: 600001 });
    const { error: longEvent } = await anon.from("perf_metrics").insert({ event: "x".repeat(41), value: 1 });
    expect(negative).not.toBeNull();
    expect(excessive).not.toBeNull();
    expect(longEvent).not.toBeNull();
  });

  it.each([
    { category: "unknown", event: "generate-tattoo-designs", meta: {} },
    { category: "ai", event: "unrecognised", meta: {} },
    { category: "ai", event: "generate-tattoo-designs", meta: [] },
    { category: "ai", event: "generate-tattoo-designs", meta: { payload: "x".repeat(8193) } },
    { category: "ai", event: "generate-tattoo-designs", meta: {}, created_at: "2000-01-01T00:00:00Z" },
  ])("rejects invalid usage payload %j", async (row) => {
    const { error } = await anon.from("usage_events").insert(row);
    expect(error?.code).toBe("42501");
  });
});