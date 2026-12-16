import { describe, expect, it } from "vitest";
import { readArtistSort, sortArtists } from "@/lib/artistSort";

describe("public artist sorting", () => {
  const artists = [
    { name: "Zara", rating: 4, reviewCount: 10 },
    { name: "alex", rating: 5, reviewCount: 2 },
    { name: "Alex", rating: 5, reviewCount: 10 },
  ];
  it("keeps recommended order and does not mutate fetched results", () => {
    expect(sortArtists(artists, "recommended")).toEqual(artists);
    expect(sortArtists(artists, "rating")).not.toBe(artists);
    expect(artists.map(a => a.name)).toEqual(["Zara", "alex", "Alex"]);
  });
  it("sorts ratings descending with fetched-order ties", () => {
    expect(sortArtists(artists, "rating").map(a => a.name)).toEqual(["alex", "Alex", "Zara"]);
  });
  it("sorts review counts descending with fetched-order ties", () => {
    expect(sortArtists(artists, "reviews").map(a => a.name)).toEqual(["Zara", "Alex", "alex"]);
  });
  it("sorts names alphabetically and keeps case-insensitive ties stable", () => {
    expect(sortArtists(artists, "name").map(a => a.name)).toEqual(["alex", "Alex", "Zara"]);
  });
  it.each(["rating", "reviews"] as const)("handles null, missing and invalid %s as zero", sort => {
    const items = [
      { name: "null", rating: null, reviewCount: null },
      { name: "missing" },
      { name: "nan", rating: NaN, reviewCount: Infinity },
      { name: "negative", rating: -1, reviewCount: -1 },
      { name: "known", rating: 4, reviewCount: 2 },
    ];
    expect(sortArtists(items, sort).map(a => a.name)).toEqual(["known", "null", "missing", "nan", "negative"]);
  });
  it("puts missing and blank names last, stably", () => {
    const items = [{ name: null }, { name: " " }, { name: " Bea " }, {}];
    expect(sortArtists(items, "name")).toEqual([items[2], items[0], items[1], items[3]]);
  });
  it("handles empty results and unknown URL values", () => {
    expect(sortArtists([], "reviews")).toEqual([]);
    expect(readArtistSort(null)).toBe("recommended");
    expect(readArtistSort("unknown")).toBe("recommended");
    expect(readArtistSort("rating")).toBe("rating");
  });
});