export type ArtistPublicationCandidate = {
  status: string;
  available: boolean;
  portfolio: string[];
};

export const isPublishedArtist = (artist: ArtistPublicationCandidate) =>
  artist.status === "active" &&
  artist.available === true &&
  new Set(artist.portfolio || []).size >= 2;
