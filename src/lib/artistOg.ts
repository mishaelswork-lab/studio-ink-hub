export const OG_BADGE_LIMIT_PER_STATE = 150;

export function isOgArtist(signupRank: number | null | undefined): boolean {
  return typeof signupRank === "number" && Number.isInteger(signupRank) && signupRank > 0 && signupRank <= OG_BADGE_LIMIT_PER_STATE;
}

// Read the server-assigned rank without inventing eligibility when Cloud's
// generated types have not yet caught up with the additive schema change.
export function readArtistOgRank(artist: object): number | null {
  if (!("og_state_rank" in artist)) return null;
  const rank = artist.og_state_rank;
  return typeof rank === "number" && Number.isInteger(rank) && rank > 0 ? rank : null;
}