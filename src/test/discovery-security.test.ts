import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

// Live RLS suites require explicit disposable test credentials. Never use production credentials in CI.
const integrationEnabled = process.env.SUPABASE_INTEGRATION_TESTS === "true" && Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);
const testUrl = import.meta.env.VITE_SUPABASE_URL || "http://127.0.0.1:54321";
const testKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "test-anon-key";

const anon = createClient(testUrl, testKey,
  { auth: { persistSession: false } });

describe.skipIf(!integrationEnabled)('Public discovery security regressions', () => {
  it('keeps existing curated designs readable without signing in', async () => {
    const { data, error } = await anon.from('designs').select('id').eq('is_public', true).limit(1);
    expect(error).toBeNull();
    expect(data).toBeDefined();
  });

  it('hides unpublished designs from guests', async () => {
    const { data, error } = await anon.from('designs').select('id').eq('is_public', false);
    expect(Boolean(error) || (data ?? []).length === 0).toBe(true);
  });

  it('rejects guest attempts to publish a design', async () => {
    const { error } = await anon.from('designs').insert({ title: 'forged-guest-publication', image_url: 'https://example.org/design.jpg', is_public: true });
    expect(error?.code).toBe('42501');
  });

  it('does not expose inactive featured promotions', async () => {
    const { data, error } = await anon.from('featured_artists').select('id').eq('active', false);
    expect(Boolean(error) || (data ?? []).length === 0).toBe(true);
  });

  it('does not expose expired featured promotions', async () => {
    const { data, error } = await anon.from('featured_artists').select('id').lt('expires_at', new Date().toISOString());
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('does not allow anonymous listing of other artists portfolio folders', async () => {
    const { data, error } = await anon.storage.from('portfolio-reels').list('', { limit: 100 });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('does not expose private portfolio object paths to anonymous clients after the privilege migration', async () => {
    const { error } = await anon.from('portfolio_items').select('media_url').limit(1);
    expect(error).not.toBeNull();
  });

  it('does not allow anonymous listing of reel folders', async () => {
    const { data, error } = await anon.storage.from('portfolio-reels').list('', { limit: 100 });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});