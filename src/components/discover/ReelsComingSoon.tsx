import { Play } from "lucide-react";

export const ReelsComingSoon = () => (
  <div className="max-w-md mx-auto text-center border border-gold/20 rounded-xl p-10 bg-card/40">
    <Play className="w-10 h-10 text-gold mx-auto mb-4" />
    <p className="font-heading text-2xl text-foreground mb-2">Reels coming soon</p>
    <p className="text-muted-foreground text-sm">Our artists are uploading and importing their reels from Instagram. Check back shortly.</p>
  </div>
);
