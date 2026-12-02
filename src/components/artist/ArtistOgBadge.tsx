import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { isOgArtist } from "@/lib/artistOg";

export function ArtistOgBadge({ rank, compact = false }: { rank: number | null | undefined; compact?: boolean }) {
  if (!isOgArtist(rank)) return null;

  return (
    <Badge
      aria-label="OG early artist"
      title="One of the first 150 artists in their state"
      className={`-rotate-3 border-dashed border-gold/70 bg-gold/15 font-heading text-gold shadow-sm ${compact ? "gap-0.5 px-1.5 py-0 text-[10px]" : "gap-1 px-2 py-0.5 text-xs"}`}
    >
      <Sparkles aria-hidden="true" className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} />
      OG
    </Badge>
  );
}