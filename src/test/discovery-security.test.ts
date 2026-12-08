import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

const testUrl = process.env.SUPABASE_TEST_URL;
const testKey = process.env.SUPABASE_TEST_ANON_KEY;
const anon = createClient(testUrl || "http://127.0.0.1:54321", testKey || "test-anon-key",
  { auth: { persistSession: false } });

describe.skipIf(!testUrl || !testKey)('Public discovery security regressions (disposable Supabase only)', () => {
  it('allows guests to read only public designs', async () => {
    const { data, error } = await anon.from('designs').select('id').eq('is_public', true).limit(1);
    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);
  });

  it('hides unpublished designs from guests', async () => {
    const { data, error } = await anon.from('designs').select('id').eq('is_public', false);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('rejects guest attempts to publish a design', async () => {
    const { error } = await anon.from('designs').insert({
      title: 'forged-guest-publication',
      image_url: 'https://example.org/design.jpg',
      is_public: true,
    });
    expect(error?.code).toBe('42501');
  });

  it('does not expose inactive featured promotions', async () => {
    const { data, error } = await anon.from('featured_artists').select('id').eq('active', false);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('does not expose expired featured promotions', async () => {
    const { data, error } = await anon.from('featured_artists').select('id').lt('expires_at', new Date().toISOString());
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('does not allow anonymous listing of private portfolio media', async () => {
    const { data, error } = await anon.storage.from('portfolio-private').list('', { limit: 100 });
    expect(error ? [] : data).toEqual([]);
  });

  it('does not allow anonymous listing of private reel media', async () => {
    const { data, error } = await anon.storage.from('portfolio-reels').list('', { limit: 100 });
    expect(error ? [] : data).toEqual([]);
  });
});
