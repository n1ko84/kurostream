import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/index';
import { createDatabase } from '../server/db';
import { buildFallbackEpisodes } from '../server/providers/jikan';
import { normalizeBaseUrl } from '../server/providers/providerProtocol';

describe('KuroStream SQLite Metadata & Persistence Layer', () => {
  it('caches and expires JSON API payloads in SQLite', () => {
    const db = createDatabase(':memory:');
    expect(db.getCached('missing:key')).toBeNull();

    db.setCached('home:test', { count: 42 }, 60_000);
    expect(db.getCached<{ count: number }>('home:test')).toEqual({ count: 42 });

    db.setCached('expired:key', { ok: true }, -10);
    expect(db.getCached('expired:key')).toBeNull();

    const stats = db.getCacheStats();
    expect(stats.activeEntries).toBe(1);
    expect(stats.cacheHits).toBeGreaterThanOrEqual(1);
  });

  it('persists watchlist entries, updates progress, and removes cleanly', () => {
    const db = createDatabase(':memory:');
    expect(db.listWatchlist()).toHaveLength(0);

    db.upsertWatchlist({
      animeId: 154587,
      titleEn: "Frieren: Beyond Journey's End",
      coverImage: 'https://example.com/cover.jpg',
      status: 'WATCHING',
      progressEp: 5,
    });
    expect(db.listWatchlist()).toHaveLength(1);
    expect(db.listWatchlist()[0].progressEp).toBe(5);

    db.upsertWatchlist({
      animeId: 154587,
      titleEn: "Frieren: Beyond Journey's End",
      coverImage: 'https://example.com/cover.jpg',
      status: 'COMPLETED',
      progressEp: 28,
    });
    expect(db.listWatchlist()).toHaveLength(1);
    expect(db.listWatchlist()[0].status).toBe('COMPLETED');

    expect(db.removeWatchlist(154587)).toBe(true);
    expect(db.listWatchlist()).toHaveLength(0);
  });

  it('persists community posts, upvotes, and global chat messages', () => {
    const db = createDatabase(':memory:');
    const initialPosts = db.listPosts();
    expect(initialPosts.length).toBeGreaterThanOrEqual(4);

    const created = db.createPost({ tag: 'THEORY', title: 'New Cyber-HUD metadata architecture', author: 'n1ko84' });
    expect(created.votes).toBe(1);

    const upvoted = db.upvotePost(created.id);
    expect(upvoted?.votes).toBe(2);

    const msg = db.addChat('n1ko84', 'SQLite persistence check!');
    const chat = db.listChat(50);
    expect(chat[chat.length - 1].id).toBe(msg.id);
    expect(chat[chat.length - 1].text).toBe('SQLite persistence check!');
  });

  it('generates clean fallback episodes when Jikan has no episode table', () => {
    const eps = buildFallbackEpisodes(12);
    expect(eps).toHaveLength(12);
    expect(eps[0]).toMatchObject({ number: 1, title: 'Episode 1', filler: false });
  });
});

describe('Self-Hosted Media Provider Extensions', () => {
  it('validates and normalizes http/https provider URLs cleanly', () => {
    expect(normalizeBaseUrl('https://media.example.com/api/provider///')).toBe('https://media.example.com/api/provider');
    expect(() => normalizeBaseUrl('file:///etc/passwd')).toThrow();
    expect(() => normalizeBaseUrl('not-a-url')).toThrow();
  });

  it('persists media providers in SQLite, masks secrets on public list, toggles, and deletes', () => {
    const db = createDatabase(':memory:');
    // Built-in open-media demo provider is seeded by default
    expect(db.listProviders().some((p) => p.id === 'builtin-open-media')).toBe(true);

    const saved = db.upsertProvider({
      id: 'homelab-media',
      name: 'My Proxmox Media',
      baseUrl: 'http://192.168.1.50:4100/api/provider',
      apiKey: 'super-secret-token',
      formats: ['hls', 'mp4'],
    });
    expect(saved.hasApiKey).toBe(true);
    expect(saved.apiKey).toBeUndefined();

    const withSecret = db.getProviderById('homelab-media', true);
    expect(withSecret?.apiKey).toBe('super-secret-token');

    const disabled = db.setProviderEnabled('homelab-media', false);
    expect(disabled?.enabled).toBe(false);

    expect(db.deleteProvider('homelab-media')).toBe(true);
    expect(db.getProviderById('homelab-media')).toBeNull();
  });

  it('installs, pings, and fetches episodes/streams from the built-in open-media provider', async () => {
    const kuroSrv = createApp(createDatabase(':memory:')).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => kuroSrv.once('listening', resolve));

    const kuroPort = (kuroSrv.address() as AddressInfo).port;
    const kuroOrigin = `http://127.0.0.1:${kuroPort}`;

    try {
      const installRes = await fetch(`${kuroOrigin}/api/v1/providers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: `${kuroOrigin}/api/provider-demo`,
        }),
      });
      expect(installRes.status).toBe(201);
      const installed = (await installRes.json()) as { item: { id: string } };
      expect(installed.item.id).toBe('builtin-open-media');

      const pingRes = await fetch(`${kuroOrigin}/api/v1/providers/${installed.item.id}/ping`, {
        method: 'POST',
      });
      expect(pingRes.status).toBe(200);
      const pingData = (await pingRes.json()) as { ok: boolean; manifest?: { id: string } };
      expect(pingData.ok).toBe(true);
      expect(pingData.manifest?.id).toBe('builtin-open-media');

      const epsRes = await fetch(`${kuroOrigin}/api/v1/providers/${installed.item.id}/episodes/154587`);
      expect(epsRes.status).toBe(200);
      const epsData = (await epsRes.json()) as { episodes: Array<{ id: string; number: number }> };
      expect(epsData.episodes.length).toBeGreaterThanOrEqual(1);

      const streamsRes = await fetch(
        `${kuroOrigin}/api/v1/providers/${installed.item.id}/streams/${encodeURIComponent(epsData.episodes[0].id)}?audio=DUB`,
      );
      expect(streamsRes.status).toBe(200);
      const streamsData = (await streamsRes.json()) as {
        sources: Array<{ type: string; url: string; audio?: string }>;
        subtitles: Array<{ lang: string; url: string }>;
      };
      expect(streamsData.sources.length).toBeGreaterThanOrEqual(2);
      expect(streamsData.sources[0].audio).toBe('DUB');
      expect(streamsData.subtitles.length).toBeGreaterThanOrEqual(1);
    } finally {
      await new Promise<void>((resolve) => kuroSrv.close(() => resolve()));
    }
  });
});
