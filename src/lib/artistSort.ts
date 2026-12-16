export const artistSortOptions = [
  { value: "recommended", label: "Recommended" },
  { value: "rating", label: "Highest rated" },
  { value: "reviews", label: "Most reviewed" },
  { value: "name", label: "Name (A–Z)" },
] as const;

export type ArtistSort = typeof artistSortOptions[number]["value"];

export function readArtistSort(value: string | null): ArtistSort {
  return artistSortOptions.find(option => option.value === value)?.value ?? "recommended";
}

type SortableArtist = { name?: string | null; rating?: number | null; reviewCount?: number | null };
const safeNumber = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
const names = new Intl.Collator("en", { sensitivity: "base" });

/** Equal values keep the fetched order; never mutate the shared query cache. */
export function sortArtists<T extends SortableArtist>(artists: readonly T[], sort: ArtistSort): T[] {
  return artists.map((artist, index) => ({ artist, index })).sort((a, b) => {
    let difference = 0;
    if (sort === "rating") difference = safeNumber(b.artist.rating) - safeNumber(a.artist.rating);
    if (sort === "reviews") difference = safeNumber(b.artist.reviewCount) - safeNumber(a.artist.reviewCount);
    if (sort === "name") {
      const first = a.artist.name?.trim() || "";
      const second = b.artist.name?.trim() || "";
      difference = first && second ? names.compare(first, second) : first ? -1 : second ? 1 : 0;
    }
    return difference || a.index - b.index;
  }).map(({ artist }) => artist);
}