ALTER POLICY "Anyone can read platform settings" ON public.platform_settings
  USING (key IN ('pricing', 'limits', 'contact', 'features', 'content') OR public.has_role(auth.uid(), 'admin'));

ALTER POLICY "Certifications viewable by everyone" ON public.artist_certifications
  USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.artists a WHERE a.id = artist_certifications.artist_id
      AND (a.user_id = auth.uid() OR (
        artist_certifications.verified = true
        AND a.application_status = 'approved' AND a.available = true
        AND cardinality(a.portfolio_images) >= 2
      ))
    )
  );

ALTER POLICY "Reviews viewable by everyone" ON public.reviews
  USING (
    customer_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.artists a WHERE a.id = reviews.artist_id
      AND (a.user_id = auth.uid() OR (
        a.application_status = 'approved' AND a.available = true
        AND cardinality(a.portfolio_images) >= 2
      ))
    )
  );

ALTER TABLE public.perf_metrics ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER POLICY "Anyone can insert perf metrics" ON public.perf_metrics
  WITH CHECK (
    user_id IS NOT DISTINCT FROM auth.uid()
    AND event IN ('ttfb', 'dom_content_loaded', 'lcp', 'failed_load', 'js_error', 'query')
    AND (value IS NULL OR (value >= 0 AND value <= 86400000))
    AND (url IS NULL OR length(url) <= 2048)
    AND (meta IS NULL OR (jsonb_typeof(meta) = 'object' AND octet_length(meta::text) <= 8192))
    AND created_at BETWEEN now() - interval '1 day' AND now() + interval '5 minutes'
  );

ALTER TABLE public.usage_events ADD COLUMN IF NOT EXISTS user_id uuid DEFAULT auth.uid();
ALTER POLICY "usage_events_insert" ON public.usage_events
  WITH CHECK (
    user_id IS NOT DISTINCT FROM auth.uid()
    AND category IN ('ai', 'db', 'media', 'push', 'storage')
    AND event IN (
      'moderate-image', 's3-upload', 'supabase-upload', 'reel-insert',
      'generate-tattoo-designs', 'generate-tattoo-designs-done',
      'tattoo-suggest', 'tattoo-suggest-done'
    )
    AND jsonb_typeof(meta) = 'object' AND octet_length(meta::text) <= 8192
    AND created_at BETWEEN now() - interval '1 day' AND now() + interval '5 minutes'
  );