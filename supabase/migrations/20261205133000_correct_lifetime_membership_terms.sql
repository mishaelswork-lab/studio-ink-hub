-- Correct the lifetime membership terms to match the current ₹399 price.
-- Preserve all other pricing configuration and historical membership entitlements.
UPDATE public.platform_settings
SET value = jsonb_set(
  value,
  '{membership_terms}',
  to_jsonb(replace(value->>'membership_terms', '₹395', '₹399')),
  false
)
WHERE key = 'pricing'
  AND value->>'membership_terms' LIKE '%₹395%';
