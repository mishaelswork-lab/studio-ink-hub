import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

const anon = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false } });

describe('Public discovery security regressions', () => {
  it('keeps existing curated designs readable without signing in', async () => {
    const { data, error } = await anon.from('daily_designs').select('id').like('external_id', 'pinterest:%').limit(1);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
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

  it('does not allow anonymous listing of other artists portfolio folders', async () => {
    const { data, error } = await anon.storage.from('reels-videos').list('portfolio', { limit: 100 });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('does not allow anonymous listing of reel folders', async () => {
    const { data, error } = await anon.storage.from('reels-videos').list('reels', { limit: 100 });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});