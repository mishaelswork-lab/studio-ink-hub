import { Mail, ShieldCheck, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SUPPORT_EMAIL, mailto } from "@/lib/contact";

export const DeleteAccountCard = () => (
  <div className="mt-6 bg-card rounded-lg border border-destructive/30 p-4">
    <p className="text-foreground text-sm font-medium mb-1 flex items-center gap-1.5">
      <AlertTriangle className="w-4 h-4 text-destructive" /> Delete my account
    </p>
    <p className="text-muted-foreground text-xs mb-3">
      Secure in-app account deletion is temporarily unavailable while we complete the
      database evidence-retention and deletion safeguards. Your request can still be
      submitted through support, where account ownership and any booking, payment,
      dispute, safety-report or legal-retention requirements will be reviewed.
    </p>
    <Button asChild variant="outline" size="sm" className="border-destructive/50 text-destructive hover:bg-destructive/10 gap-1.5">
      <a href={mailto("Account deletion request", "I request deletion of my ArtSpace Connect account.\n\nRegistered account email:\nAccount type (customer/artist):\n\nPlease verify account ownership and advise which records must be retained.")}>
        <Mail className="w-3.5 h-3.5" /> Email deletion request
      </a>
    </Button>
    <p className="text-muted-foreground text-[11px] mt-2">
      Support: {SUPPORT_EMAIL}. Do not send passwords or one-time codes.
    </p>
  </div>
);

export default DeleteAccountCard;
