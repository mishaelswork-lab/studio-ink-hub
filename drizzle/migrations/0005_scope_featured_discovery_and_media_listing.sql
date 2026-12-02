-- Policy-only hardening; preserves data, existing write policies, and public URLs.
ALTER POLICY "Featured artists viewable by everyone"
ON public.featured_artists TO anon, authenticated
USING (
  active = true
  AND (expires_at IS NULL OR expires_at > now())
  AND EXISTS (
    SELECT 1 FROM public.artists a
    WHERE a.id = featured_artists.artist_id
      AND a.application_status = 'approved'
      AND a.available = true
      AND (SELECT count(DISTINCT image) FROM unnest(a.portfolio_images) AS image WHERE image IS NOT NULL) >= 2
  )
);

-- Public bucket URLs bypass object SELECT policies; listing is not used by discovery.
-- Retain owner SELECT for upload upserts, updates, deletes, and private media management.
ALTER POLICY "Reel videos are publicly accessible"
ON storage.objects TO authenticated
USING (
  bucket_id = 'reels-videos'
  AND auth.uid() IS NOT NULL
  AND public.can_write_media(name)
);
COMMENT ON POLICY "Featured artists viewable by everyone" ON public.featured_artists
IS 'Public promotions require active, unexpired, approved and available artists with at least two distinct portfolio photos. Admin access is retained by the existing management policy.';
COMMENT ON POLICY "Reel videos are publicly accessible" ON storage.objects
IS 'Object listing is owner/admin-only. Public direct URL delivery remains enabled by the unchanged public bucket setting.';