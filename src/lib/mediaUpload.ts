// Unified media upload: prefers AWS S3 (served via CloudFront) to keep
// Cloud egress costs down, falls back to Supabase Storage when the S3
// edge function is not configured.
import { supabase } from "@/integrations/supabase/client";
import { logUsage } from "@/lib/usage";

export type UploadFolder = "portfolio" | "reels" | "avatars";

const extOf = (file: File) => {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  const ext = fromName && fromName.length <= 5 ? fromName : file.type.split("/")[1] || "bin";
  return ext === "jpeg" ? "jpg" : ext;
};

async function s3Upload(file: File, folder: UploadFolder, ownerId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.functions.invoke("s3-presign", {
      body: {
        folder,
        ownerId,
        filename: `${Date.now()}.${extOf(file)}`,
        contentType: file.type || "application/octet-stream",
      },
    });
    if (error || !data?.uploadUrl || !data?.publicUrl) return null;

    const put = await fetch(data.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file,
    });
    if (!put.ok) return null;

    logUsage("media", "s3-upload", { folder, size: file.size, type: file.type });
    return data.publicUrl as string;
  } catch {
    return null;
  }
}

async function supabaseUpload(file: File, folder: UploadFolder, ownerId: string): Promise<string> {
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

/** Upload a file and return its public URL (CloudFront when S3 is configured). */
export async function uploadMedia(file: File, folder: UploadFolder, ownerId: string): Promise<string> {
  const s3 = await s3Upload(file, folder, ownerId);
  if (s3) return s3;
  return supabaseUpload(file, folder, ownerId);
}
