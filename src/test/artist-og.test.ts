import { describe, expect, it } from "vitest";
import { isOgArtist, OG_BADGE_LIMIT_PER_STATE } from "@/lib/artistOg";

describe("OG artist badge", () => {
  it("includes artist signup ranks 1 and 150 in each state", () => {
    expect(isOgArtist(1)).toBe(true);
    expect(isOgArtist(OG_BADGE_LIMIT_PER_STATE)).toBe(true);
  });

  it("does not include signup rank 151 or an unassigned artist", () => {
    expect(isOgArtist(151)).toBe(false);
    expect(isOgArtist(null)).toBe(false);
  });
});