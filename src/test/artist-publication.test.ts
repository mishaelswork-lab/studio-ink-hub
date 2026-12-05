import { describe, expect, it } from "vitest";
import { isPublishedArtist } from "@/hooks/usePublicArtists";

describe("artist publication", () => {
  const artist = { status: "active", available: true, portfolio: ["https://art/1.jpg", "https://art/2.jpg"] };

  it("requires an active artist status", () => {
    expect(isPublishedArtist({ ...artist, status: "pending" })).toBe(false);
    expect(isPublishedArtist({ ...artist, status: "suspended" })).toBe(false);
    expect(isPublishedArtist(artist)).toBe(true);
  });

  it("requires two distinct approved portfolio images", () => {
    expect(isPublishedArtist({ ...artist, portfolio: ["https://art/1.jpg"] })).toBe(false);
    expect(isPublishedArtist({ ...artist, portfolio: ["https://art/1.jpg", "https://art/1.jpg"] })).toBe(false);
    expect(isPublishedArtist(artist)).toBe(true);
  });

  it("keeps unavailable profiles out of public lists", () => {
    expect(isPublishedArtist({ ...artist, available: false })).toBe(false);
  });
});
