export const OG_BADGE_LIMIT_PER_STATE = 150;

export function isOgArtist(signupRank: number | null | undefined): boolean {
  return Number.isInteger(signupRank) && signupRank > 0 && signupRank <= OG_BADGE_LIMIT_PER_STATE;
}