import { describe, expect, it } from "vitest";
import { isOgArtist, readArtistOgRank } from "@/lib/artistOg";

describe("OG artist badge", () => {
  it("includes artist signup ranks 1 and 150 in each state", () => {
    expect(isOgArtist(1)).toBe(true);
    expect(isOgArtist(150)).toBe(true);
  });

  it("does not include signup rank 151 or an unassigned artist", () => {
    expect(isOgArtist(151)).toBe(false);
    expect(isOgArtist(null)).toBe(false);
  });

  it("does not treat invalid or absent ranks as OG eligibility", () => {
    for (const rank of [undefined, 0, -1, 1.5, NaN, Infinity]) {
      expect(isOgArtist(rank)).toBe(false);
    }
    expect(readArtistOgRank({})).toBeNull();
    expect(readArtistOgRank({ og_state_rank: "1" })).toBeNull();
    expect(readArtistOgRank({ og_state_rank: 150 })).toBe(150);
    expect(readArtistOgRank({ og_state_rank: 151 })).toBe(151);
  });
});