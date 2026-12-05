import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { ArrowLeft, Upload, Send, Loader2, Crown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Navbar } from "@/components/layout/Navbar";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useMembership } from "@/hooks/useMembership";
import { MembershipBanner } from "@/components/MembershipBanner";

const StartConsultation = () => {
  const { artistId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [artist, setArtist] = useState<any>(null);
  const [description, setDescription] = useState("");
  const [referenceFiles, setReferenceFiles] = useState<Array<{ file: File; preview: string }>>([]);
  const previewUrls = useRef<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { canChat, chatsRemaining, incrementChatCount, isMember } = useMembership();

  useEffect(() => {
    supabase.from("artists").select("*").eq("id", artistId!).eq("status", "active").eq("available", true).maybeSingle().then(({ data }) => setArtist(data));
  }, [artistId]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = "";
    const available = Math.max(0, 3 - referenceFiles.length);
    const accepted: Array<{ file: File; preview: string }> = [];
    for (const file of selected.slice(0, available)) {
      if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
        toast.error("Use JPG, PNG, WebP or GIF images");
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error("Each reference image must be 5MB or smaller");
        continue;
      }
      const preview = URL.createObjectURL(file);
      previewUrls.current.push(preview);
      accepted.push({ file, preview });
    }
    setReferenceFiles(prev => [...prev, ...accepted]);
  };

  useEffect(() => () => {
    previewUrls.current.forEach(URL.revokeObjectURL);
  }, []);

  const handleSubmit = async () => {
    if (!user || !artistId || !description.trim()) {
      toast.error("Please describe your design idea");
      return;
    }
    if (!canChat) {
      toast.error("You've used all 3 free chats. Upgrade to Premium for unlimited consultations!");
      return;
    }
    setSubmitting(true);

    const artistUserId = artist?.user_id;
    if (!artistUserId) { toast.error("Artist not found"); setSubmitting(false); return; }

    const { data: consultationId, error } = await supabase.rpc("create_artist_consultation", {
      p_artist_user_id: artistUserId,
      p_description: description.trim(),
    });

    if (error || !consultationId) {
      toast.error(error?.message || "Failed to start consultation");
      setSubmitting(false);
      return;
    }

    let uploadedCount = 0;
    for (const item of referenceFiles) {
      const extension = item.file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = consultationId + "/" + crypto.randomUUID() + "." + extension;
      const { error: uploadError } = await supabase.storage.from("consultation-media").upload(path, item.file, {
        contentType: item.file.type,
        upsert: false,
      });
      if (uploadError) {
        toast.error("Consultation started, but one reference image could not be uploaded");
        continue;
      }
      const { error: messageError } = await supabase.from("consultation_messages").insert({
        consultation_id: consultationId,
        sender_id: user.id,
        image_url: path,
      });
      if (messageError) {
        toast.error("Consultation started, but a reference image could not be attached");
        continue;
      }
      uploadedCount += 1;
    }

    await incrementChatCount();
    toast.success(uploadedCount === referenceFiles.length ? "Consultation started!" : "Consultation started; some reference images need to be resent.");
    navigate("/consultation/" + consultationId);
  };

  if (!artist) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="pt-24 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-gold" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <Navbar />
      <div className="pt-20 px-4 max-w-2xl mx-auto">
        <Link to={`/artist/${artistId}`} className="inline-flex items-center gap-1 text-muted-foreground text-sm mb-6 hover:text-foreground">
          <ArrowLeft className="w-4 h-4" /> Back
        </Link>

        <h1 className="font-heading text-2xl font-bold text-foreground mb-2">Start Design Consultation</h1>
        <p className="text-muted-foreground text-sm mb-6">Chat with {artist.name} about your custom tattoo design.</p>

        {!isMember && (
          <div className="mb-6">
            <MembershipBanner chatsRemaining={chatsRemaining} showChatTrigger />
          </div>
        )}

        <div className="bg-card rounded-lg border border-border p-6 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-border">
            <img src={artist.avatar_url || "https://via.placeholder.com/48"} alt={artist.name} className="w-12 h-12 rounded-full object-cover border border-gold/30" />
            <div>
              <p className="text-foreground font-medium">{artist.name}</p>
              <p className="text-muted-foreground text-xs">{artist.specialty} · {artist.studio_name}</p>
            </div>
          </div>

          {!canChat ? (
            <div className="text-center py-6">
              <Crown className="w-10 h-10 text-gold mx-auto mb-3" />
              <p className="text-foreground font-medium mb-1">Free chats used up</p>
              <p className="text-muted-foreground text-sm">Upgrade to Premium for unlimited artist consultations</p>
            </div>
          ) : (
            <>
              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">Describe your design idea *</label>
                <Textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Describe your tattoo idea, style preferences, size, placement..."
                  rows={4}
                  className="bg-secondary border-border text-foreground resize-none"
                />
              </div>

              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">Reference images (optional, max 3)</label>
                <div className="flex gap-2 flex-wrap">
                  {referenceFiles.map((item, i) => (
                    <img key={i} src={item.preview} alt="ref" className="w-20 h-20 rounded-lg object-cover border border-border" />
                  ))}
                  {referenceFiles.length < 3 && (
                    <label className="w-20 h-20 rounded-lg border-2 border-dashed border-border flex items-center justify-center cursor-pointer hover:border-gold/30 transition-colors">
                      {uploading ? <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /> : <Upload className="w-5 h-5 text-muted-foreground" />}
                      <input type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} disabled={uploading} />
                    </label>
                  )}
                </div>
              </div>

              <Button variant="gold" className="w-full gap-2" onClick={handleSubmit} disabled={submitting || !description.trim()}>
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Start Consultation
                {!isMember && chatsRemaining !== undefined && <span className="text-xs opacity-70">({chatsRemaining} free left)</span>}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default StartConsultation;
