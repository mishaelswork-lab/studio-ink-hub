// Upload artist media only to the existing private Supabase buckets.
// Public delivery is handled separately through short-lived, server-issued signed URLs.
import { supabase } from "@/integrations/supabase/client";
import { logUsage } from "@/lib/usage";

export type UploadFolder = "portfolio" | "reels" | "avatars";

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

const extOf = (file: File) => {
  const extension = EXTENSION_BY_MIME[file.type];
  if (!extension) throw new Error("Unsupported media type");
  return extension;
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
