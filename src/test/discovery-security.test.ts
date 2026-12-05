import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

const anon = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false } });

describe('Public discovery security regressions', () => {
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
