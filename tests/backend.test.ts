import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/index';
import { createDatabase } from '../server/db';
import { buildFallbackEpisodes } from '../server/providers/jikan';

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.ANIVEXA_API_URL;
});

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

describe('Direct Backend Streaming API', () => {
  it('serves episodes and proxied streams directly via /api/v1/watch without provider endpoints', async () => {
    const realFetch = globalThis.fetch;
    process.env.ANIVEXA_API_URL = 'http://anivexa.mock';

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.startsWith('http://anivexa.mock/episodes/')) {
          if (url.includes('/episodes/anikoto/')) {
            return new Response(
              JSON.stringify({
                anikoto: {
                  episodes: {
                    sub: [{ id: 'watch/anikoto/154587/sub/anikoto-1', number: 1, title: "The Journey's End" }],
                    dub: [{ id: 'watch/anikoto/154587/dub/anikoto-1', number: 1, title: "The Journey's End" }],
                  },
                },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }
          return new Response(JSON.stringify({}), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.startsWith('http://anivexa.mock/watch/anikoto/154587/dub/anikoto-1')) {
          return new Response(
            JSON.stringify({
              streams: [
                {
                  url: 'https://cdn.example.com/master.m3u8',
                  type: 'hls',
                  server: 'HD-1',
                  referer: 'https://megaplay.buzz/',
                  subtitles: [{ url: 'https://cdn.example.com/en.vtt', srclang: 'en', label: 'English' }],
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return realFetch(input, init);
      }),
    );

    const kuroSrv = createApp(createDatabase(':memory:')).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => kuroSrv.once('listening', resolve));
    const kuroPort = (kuroSrv.address() as AddressInfo).port;
    const kuroOrigin = `http://127.0.0.1:${kuroPort}`;

    try {
      const epsRes = await realFetch(`${kuroOrigin}/api/v1/watch/154587/episodes`);
      expect(epsRes.status).toBe(200);
      const epsData = (await epsRes.json()) as { episodes: Array<{ id: string; number: number; audio?: string[] }> };
      const dubEp = epsData.episodes.find((e) => e.audio?.includes('DUB'));
      expect(dubEp).toBeDefined();

      const streamsRes = await realFetch(
        `${kuroOrigin}/api/v1/watch/154587/streams/${encodeURIComponent(dubEp!.id)}?audio=DUB`,
      );
      expect(streamsRes.status).toBe(200);
      const streamsData = (await streamsRes.json()) as {
        sources: Array<{ type: string; url: string; quality: string; audio?: string }>;
        subtitles: Array<{ lang: string; url: string }>;
      };
      expect(streamsData.sources).toHaveLength(1);
      expect(streamsData.sources[0].quality).toBe('Server 1');
      expect(streamsData.sources[0].audio).toBe('DUB');
      expect(streamsData.sources[0].url).toMatch(/^\/api\/v1\/stream-proxy\/hls\?sid=/);
      expect(streamsData.subtitles[0].url).toMatch(/^\/api\/v1\/stream-proxy\/sub\?sid=/);

      // Legacy provider management endpoints should no longer be exposed
      const legacyRes = await realFetch(`${kuroOrigin}/api/v1/providers`);
      expect(legacyRes.status).toBe(404);
    } finally {
      await new Promise<void>((resolve) => kuroSrv.close(() => resolve()));
    }
  });

  it('forwards dynamic type, multi-genre, rating, season, and year filters to AniList search', async () => {
    const realFetch = globalThis.fetch;
    let capturedVariables: Record<string, unknown> | null = null;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === 'https://graphql.anilist.co') {
          const parsed = JSON.parse(String(init?.body || '{}')) as { variables?: Record<string, unknown> };
          capturedVariables = parsed.variables ?? null;
          return new Response(
            JSON.stringify({
              data: {
                Page: {
                  pageInfo: { total: 1, currentPage: 1, lastPage: 1, hasNextPage: false },
                  media: [
                    {
                      id: 154587,
                      title: { english: "Frieren: Beyond Journey's End", romaji: 'Sousou no Frieren' },
                      averageScore: 91,
                      format: 'TV',
                      status: 'FINISHED',
                      seasonYear: 2023,
                      genres: ['Adventure', 'Fantasy'],
                    },
                  ],
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return realFetch(input, init);
      }),
    );

    const kuroSrv = createApp(createDatabase(':memory:')).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => kuroSrv.once('listening', resolve));
    const kuroPort = (kuroSrv.address() as AddressInfo).port;

    try {
      const res = await realFetch(
        `http://127.0.0.1:${kuroPort}/api/v1/search?q=frieren&format=TV&genres=Adventure,Fantasy&minScore=9&status=FINISHED&year=2023&season=FALL&sort=SCORE`,
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as { items: Array<{ id: number; score: number }> };
      expect(data.items).toHaveLength(1);
      expect(data.items[0].id).toBe(154587);
      expect(capturedVariables).toMatchObject({
        search: 'frieren',
        format: 'TV',
        genreIn: ['Adventure', 'Fantasy'],
        averageScoreGreater: 89,
        status: 'FINISHED',
        seasonYear: 2023,
        season: 'FALL',
        sort: ['SCORE_DESC'],
      });
    } finally {
      await new Promise<void>((resolve) => kuroSrv.close(() => resolve()));
    }
  });
});
