// Upload artist media only to the existing private Supabase buckets.
// Public delivery is handled separately through short-lived, server-issued signed URLs.
import { supabase } from "@/integrations/supabase/client";
import { logUsage } from "@/lib/usage";

export type UploadFolder = "portfolio" | "reels" | "avatars";

const extOf = (file: File) => {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  const ext = fromName && fromName.length <= 5 ? fromName : file.type.split("/")[1] || "bin";
  return ext === "jpeg" ? "jpg" : ext;
};

export async function uploadMedia(file: File, folder: UploadFolder, ownerId: string): Promise<string> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) throw new Error("Authentication required for private media upload");

  const bucket = folder === "reels" ? "portfolio-reels" : "portfolio-private";
  const path = `${authData.user.id}/${ownerId}/${Date.now()}-${crypto.randomUUID()}.${extOf(file)}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;

  logUsage("media", "supabase-private-upload", { folder, size: file.size, type: file.type });
  return path;
}
