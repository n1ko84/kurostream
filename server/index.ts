import express from 'express';
import cors from 'cors';
import { createDatabase, type DbPost, type KuroDb } from './db';
import { loadLocalEnv } from './env';
import {
  fetchAnimeDetailFromAnilist,
  fetchHomeCollections,
  fetchWeeklySchedule,
  searchAnilistCatalog,
  type AnimeDetailResponse,
  type HomeCollections,
  type ScheduleSlot,
} from './providers/anilist';
import { buildFallbackEpisodes, fetchJikanEpisodes } from './providers/jikan';
import {
  fetchProviderEpisodes,
  fetchProviderStreams,
  normalizeBaseUrl,
  probeProviderManifest,
} from './providers/providerProtocol';
import { FALLBACK_CATALOG, OPEN_LICENSE_STREAMS, filterCatalog, type ScheduleDay } from '../src/data/catalog';

const TTL_HOME_MS = 15 * 60 * 1000; // 15 min
const TTL_SEARCH_MS = 10 * 60 * 1000; // 10 min
const TTL_SCHEDULE_MS = 20 * 60 * 1000; // 20 min
const TTL_DETAIL_MS = 60 * 60 * 1000; // 60 min
const TTL_EPISODES_MS = 24 * 60 * 60 * 1000; // 24 h

function buildFallbackHome(): HomeCollections {
  return {
    hero: FALLBACK_CATALOG.slice(0, 8),
    latest: FALLBACK_CATALOG.filter((c) => c.section === 'latest'),
    popular: FALLBACK_CATALOG.slice(0, 12),
    upcoming: FALLBACK_CATALOG.filter((c) => c.section === 'upcoming'),
    trendingDay: FALLBACK_CATALOG.slice(0, 10),
    trendingWeek: [...FALLBACK_CATALOG].sort((a, b) => b.score - a.score).slice(0, 10),
    trendingMonth: [...FALLBACK_CATALOG].sort((a, b) => b.episodesSub - a.episodesSub).slice(0, 10),
  };
}

export function createApp(db: KuroDb = createDatabase()) {
  const app = express();
  const startedAt = Date.now();

  app.use(cors());
  app.use(express.json());

  // 1. Health & Database Telemetry
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'kurostream-metadata-api',
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      providers: ['AniList GraphQL v2', 'Jikan v4 (MyAnimeList Episodes)'],
      sqlite: db.getCacheStats(),
    });
  });

  // 2. Home Portal Collections (Cached in SQLite)
  app.get('/api/v1/home', async (_req, res) => {
    const cacheKey = 'home:v1';
    const cached = db.getCached<HomeCollections>(cacheKey);
    if (cached) {
      return res.json({ data: cached, cached: true, source: 'anilist+sqlite' });
    }
    try {
      const live = await fetchHomeCollections();
      db.setCached(cacheKey, live, TTL_HOME_MS);
      return res.json({ data: live, cached: false, source: 'anilist+sqlite' });
    } catch {
      return res.json({ data: buildFallbackHome(), cached: false, source: 'fallback' });
    }
  });

  // 3. Full-Database Search across AniList (Cached per query in SQLite)
  app.get('/api/v1/search', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    const format = String(req.query.format ?? 'ALL').toUpperCase();
    const genre = String(req.query.genre ?? 'ALL');
    const status = String(req.query.status ?? 'ALL').toUpperCase();
    const sort = String(req.query.sort ?? 'POPULAR').toUpperCase();
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const perPage = Math.min(24, Math.max(6, Number.parseInt(String(req.query.perPage ?? '18'), 10) || 18));

    const cacheKey = `search:${q.toLowerCase()}|${format}|${genre}|${status}|${sort}|${page}|${perPage}`;
    const cached = db.getCached(cacheKey);
    if (cached) {
      return res.json({ ...(cached as Record<string, unknown>), cached: true, source: 'anilist+sqlite' });
    }

    try {
      const result = await searchAnilistCatalog({ q, format, genre, status, sort, page, perPage });
      db.setCached(cacheKey, result, TTL_SEARCH_MS);
      return res.json({ ...result, cached: false, source: 'anilist+sqlite' });
    } catch {
      const filtered = filterCatalog(FALLBACK_CATALOG, { query: q, format, genre });
      return res.json({
        items: filtered,
        pageInfo: { total: filtered.length, currentPage: 1, lastPage: 1, hasNextPage: false },
        cached: false,
        source: 'fallback',
      });
    }
  });

  // 4. Live 7-Day Airing Schedule
  app.get('/api/v1/schedule', async (_req, res) => {
    const cacheKey = 'schedule:weekly:v1';
    const cached = db.getCached<Record<ScheduleDay, ScheduleSlot[]>>(cacheKey);
    if (cached) {
      return res.json({ days: cached, cached: true, source: 'anilist+sqlite' });
    }
    try {
      const days = await fetchWeeklySchedule();
      db.setCached(cacheKey, days, TTL_SCHEDULE_MS);
      return res.json({ days, cached: false, source: 'anilist+sqlite' });
    } catch {
      const days: Record<ScheduleDay, ScheduleSlot[]> = {
        SUN: [], MON: [], TUE: [], WED: [], THU: [], FRI: [], SAT: [],
      };
      FALLBACK_CATALOG.forEach((a, idx) => {
        days[a.airingDay].push({
          id: idx + 1,
          episode: Math.max(1, a.episodesSub),
          airingAt: Math.floor(Date.now() / 1000) + idx * 3600,
          airingTime: a.airingTime,
          day: a.airingDay,
          anime: a,
        });
      });
      return res.json({ days, cached: false, source: 'fallback' });
    }
  });

  // 5. Deep Anime Detail (AniList Characters/VAs/Relations/Links + Jikan Real Episode Titles)
  app.get('/api/v1/anime/:id', async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (Number.isNaN(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid anime ID' });
    }

    const detailKey = `anime:detail:v2:${id}`;
    const cachedDetail = db.getCached<AnimeDetailResponse>(detailKey);
    if (cachedDetail) {
      return res.json({ ...cachedDetail, cached: true });
    }

    try {
      const { anilistEpisodes, ...anilistDetail } = await fetchAnimeDetailFromAnilist(id);
      const malId = anilistDetail.anime.malId;
      let episodes = anilistEpisodes;
      let episodesSource: 'anilist' | 'jikan' | 'generated' = anilistEpisodes.length > 0 ? 'anilist' : 'generated';

      if (episodes.length === 0 && malId) {
        const epKey = `jikan:episodes:${malId}`;
        const cachedEps = db.getCached<typeof episodes>(epKey);
        if (cachedEps && cachedEps.length > 0) {
          episodes = cachedEps;
          episodesSource = 'jikan';
        } else {
          try {
            const jikanEps = await fetchJikanEpisodes(malId);
            if (jikanEps.length > 0) {
              episodes = jikanEps;
              episodesSource = 'jikan';
              db.setCached(epKey, jikanEps, TTL_EPISODES_MS);
            }
          } catch {
            // Fall through to generated episode slots
          }
        }
      }

      if (episodes.length === 0) {
        episodes = buildFallbackEpisodes(anilistDetail.anime.episodesTotal || anilistDetail.anime.episodesSub || 12);
        episodesSource = 'generated';
      }

      const full: AnimeDetailResponse = {
        ...anilistDetail,
        episodes,
        episodesSource,
      };
      db.setCached(detailKey, full, TTL_DETAIL_MS);
      return res.json({ ...full, cached: false });
    } catch {
      const fallback = FALLBACK_CATALOG.find((c) => c.id === id) || FALLBACK_CATALOG[0];
      return res.json({
        anime: {
          ...fallback,
          malId: null,
          titleNative: fallback.titleJp,
          season: null,
          popularity: 100000,
          favourites: 12000,
          source: 'MANGA',
          nextAiringEpisode: null,
        },
        characters: [],
        relations: [],
        recommendations: FALLBACK_CATALOG.filter((c) => c.id !== fallback.id)
          .slice(0, 6)
          .map((c) => ({
            id: c.id,
            relationType: 'RECOMMENDED',
            titleEn: c.titleEn,
            titleJp: c.titleJp,
            coverImage: c.coverImage,
            format: c.format,
            year: c.year,
            score: c.score,
          })),
        externalLinks: [],
        episodes: buildFallbackEpisodes(fallback.episodesTotal || fallback.episodesSub || 12),
        episodesSource: 'generated',
        cached: false,
      });
    }
  });

  // 6. Random Top Anime Pick
  app.get('/api/v1/random', async (_req, res) => {
    const cachedHome = db.getCached<HomeCollections>('home:v1');
    const pool = cachedHome
      ? [...cachedHome.trendingDay, ...cachedHome.popular, ...cachedHome.latest]
      : FALLBACK_CATALOG;
    const pick = pool[Math.floor(Math.random() * pool.length)] || FALLBACK_CATALOG[0];
    res.json({ anime: pick });
  });

  // 7. Persistent SQLite Watchlist
  app.get('/api/v1/watchlist', (_req, res) => {
    res.json({ items: db.listWatchlist() });
  });

  app.post('/api/v1/watchlist', (req, res) => {
    const body = req.body as {
      animeId?: number;
      titleEn?: string;
      coverImage?: string;
      status?: 'WATCHING' | 'PLANNING' | 'COMPLETED';
      progressEp?: number;
    };
    if (!body.animeId || !body.titleEn) {
      return res.status(400).json({ error: 'animeId and titleEn are required' });
    }
    const saved = db.upsertWatchlist({
      animeId: Number(body.animeId),
      titleEn: String(body.titleEn),
      coverImage: String(body.coverImage || ''),
      status: body.status || 'WATCHING',
      progressEp: Math.max(1, Number(body.progressEp || 1)),
    });
    return res.status(201).json({ item: saved });
  });

  app.delete('/api/v1/watchlist/:animeId', (req, res) => {
    const animeId = Number.parseInt(req.params.animeId, 10);
    if (Number.isNaN(animeId)) return res.status(400).json({ error: 'Invalid animeId' });
    const removed = db.removeWatchlist(animeId);
    return res.json({ removed });
  });

  // 8. Persistent SQLite Community Posts
  app.get('/api/v1/posts', (_req, res) => {
    res.json({ items: db.listPosts() });
  });

  app.post('/api/v1/posts', (req, res) => {
    const body = req.body as { tag?: DbPost['tag']; title?: string; author?: string };
    if (!body.title || body.title.trim().length < 4) {
      return res.status(400).json({ error: 'Post title must be at least 4 characters' });
    }
    const validTags: DbPost['tag'][] = ['DISCUSSION', 'THEORY', 'REVIEW', 'NEWS', 'SPOILER'];
    const tag = body.tag && validTags.includes(body.tag) ? body.tag : 'DISCUSSION';
    const created = db.createPost({ tag, title: body.title, author: body.author });
    return res.status(201).json({ item: created });
  });

  app.post('/api/v1/posts/:id/vote', (req, res) => {
    const updated = db.upvotePost(req.params.id);
    if (!updated) return res.status(404).json({ error: 'Post not found' });
    return res.json({ item: updated });
  });

  // 9. Persistent SQLite Global Chat
  app.get('/api/v1/chat', (_req, res) => {
    res.json({ items: db.listChat(50) });
  });

  app.post('/api/v1/chat', (req, res) => {
    const body = req.body as { user?: string; text?: string };
    if (!body.text || !body.text.trim()) {
      return res.status(400).json({ error: 'Message text is required' });
    }
    const msg = db.addChat(body.user || 'n1ko84', body.text);
    return res.status(201).json({ item: msg });
  });

  // ==========================================================================
  // 10. Built-In Reference Open-Media Self-Hosted Provider (/api/provider-demo)
  //     Implements the exact 3-endpoint Self-Hosted Provider Protocol using
  //     open-license Blender Foundation demos + live WebVTT sample captions.
  // ==========================================================================
  app.get('/api/provider-demo/manifest.json', (_req, res) => {
    res.json({
      id: 'builtin-open-media',
      name: 'Built-In Open Media Provider',
      version: '1.0.0',
      description: 'Reference self-hosted provider serving open-license HLS (.m3u8) & MP4 demos + WebVTT captions.',
      formats: ['hls', 'mp4'],
    });
  });

  app.get('/api/provider-demo/anime/:anilistId/episodes', (req, res) => {
    const anilistId = req.params.anilistId;
    const episodes = Array.from({ length: 12 }, (_, idx) => ({
      id: `${anilistId}-ep-${idx + 1}`,
      number: idx + 1,
      title: `Open Media Demo — Episode ${idx + 1}`,
      audio: ['SUB', 'DUB'],
    }));
    res.json({ episodes });
  });

  app.get('/api/provider-demo/subtitles/:episodeId.vtt', (req, res) => {
    res.type('text/vtt; charset=utf-8');
    res.send(
      `WEBVTT\n\n00:00:01.000 --> 00:00:06.000\n[KURO:STREAM Provider Extension Active — ${req.params.episodeId}]\n\n00:00:06.500 --> 00:00:13.000\nSoft WebVTT captions + adaptive HLS playback ready for your self-hosted server.\n`,
    );
  });

  app.get('/api/provider-demo/streams/:episodeId', (req, res) => {
    const epId = req.params.episodeId;
    const epNumMatch = epId.match(/(\d+)$/);
    const epNum = epNumMatch ? Number.parseInt(epNumMatch[1], 10) : 1;
    const rawAudio = String(req.query.audio || '').toUpperCase();
    const audio: 'SUB' | 'DUB' = rawAudio === 'DUB' ? 'DUB' : 'SUB';
    const demoMp4 = OPEN_LICENSE_STREAMS[(epNum - 1) % OPEN_LICENSE_STREAMS.length];
    const base = `${req.protocol}://${req.get('host')}`;
    res.json({
      sources: [
        {
          quality: `Adaptive HLS (${audio})`,
          type: 'hls',
          url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
          audio,
        },
        {
          quality: `720p MP4 (${audio})`,
          type: 'mp4',
          url: demoMp4.url,
          audio,
        },
      ],
      subtitles: [
        {
          lang: 'en',
          label: 'English (VTT)',
          url: `${base}/api/provider-demo/subtitles/${encodeURIComponent(epId)}.vtt`,
        },
      ],
    });
  });

  // ==========================================================================
  // 11. Self-Hosted Provider Extensions Manager API (/api/v1/providers)
  // ==========================================================================
  app.get('/api/v1/providers', (_req, res) => {
    res.json({ items: db.listProviders(false) });
  });

  app.post('/api/v1/providers/test', async (req, res) => {
    const body = req.body as { baseUrl?: string; apiKey?: string };
    if (!body.baseUrl) {
      return res.status(400).json({ error: 'baseUrl is required' });
    }
    try {
      const cleanUrl = normalizeBaseUrl(body.baseUrl);
      const manifest = await probeProviderManifest(cleanUrl, body.apiKey);
      return res.json({ ok: true, baseUrl: cleanUrl, manifest });
    } catch (err) {
      return res.status(422).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load manifest.json',
      });
    }
  });

  app.post('/api/v1/providers', async (req, res) => {
    const body = req.body as { baseUrl?: string; apiKey?: string; name?: string };
    if (!body.baseUrl) {
      return res.status(400).json({ error: 'baseUrl is required' });
    }
    try {
      const cleanUrl = normalizeBaseUrl(body.baseUrl);
      const manifest = await probeProviderManifest(cleanUrl, body.apiKey);
      const saved = db.upsertProvider({
        id: manifest.id,
        name: (body.name && body.name.trim()) || manifest.name,
        baseUrl: cleanUrl,
        apiKey: body.apiKey || '',
        enabled: true,
        version: manifest.version,
        description: manifest.description || '',
        formats: manifest.formats,
      });
      return res.status(201).json({ item: saved, manifest });
    } catch (err) {
      return res.status(422).json({
        error: err instanceof Error ? err.message : 'Could not validate provider manifest.json',
      });
    }
  });

  app.patch('/api/v1/providers/:id', (req, res) => {
    const body = req.body as { enabled?: boolean };
    if (typeof body.enabled !== 'boolean') {
      return res.status(400).json({ error: 'enabled boolean is required' });
    }
    const updated = db.setProviderEnabled(req.params.id, body.enabled);
    if (!updated) return res.status(404).json({ error: 'Provider not found' });
    return res.json({ item: updated });
  });

  app.delete('/api/v1/providers/:id', (req, res) => {
    const deleted = db.deleteProvider(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Provider not found' });
    return res.json({ deleted: true });
  });

  app.post('/api/v1/providers/:id/ping', async (req, res) => {
    const prov = db.getProviderById(req.params.id, true);
    if (!prov) {
      return res.status(404).json({ ok: false, error: 'Provider not found' });
    }
    try {
      const manifest = await probeProviderManifest(prov.baseUrl, prov.apiKey);
      return res.json({ ok: true, baseUrl: prov.baseUrl, manifest });
    } catch (err) {
      return res.status(422).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to reach manifest.json',
      });
    }
  });

  app.get('/api/v1/providers/:id/episodes/:anilistId', async (req, res) => {
    const prov = db.getProviderById(req.params.id, true);
    if (!prov || !prov.enabled) {
      return res.status(404).json({ error: 'Provider not found or disabled' });
    }
    const anilistId = Number.parseInt(req.params.anilistId, 10);
    if (Number.isNaN(anilistId)) {
      return res.status(400).json({ error: 'Invalid anilistId' });
    }
    try {
      const episodes = await fetchProviderEpisodes(prov.baseUrl, anilistId, prov.apiKey);
      return res.json({ providerId: prov.id, episodes });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch episodes from provider',
        episodes: [],
      });
    }
  });

  app.get('/api/v1/providers/:id/streams/:episodeId', async (req, res) => {
    const prov = db.getProviderById(req.params.id, true);
    if (!prov || !prov.enabled) {
      return res.status(404).json({ error: 'Provider not found or disabled' });
    }
    const rawAudio = String(req.query.audio || '').toUpperCase();
    const audio: 'SUB' | 'DUB' | undefined = rawAudio === 'SUB' || rawAudio === 'DUB' ? rawAudio : undefined;
    try {
      const result = await fetchProviderStreams(prov.baseUrl, req.params.episodeId, prov.apiKey, audio);
      return res.json({ providerId: prov.id, providerName: prov.name, ...result });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch streams from provider',
        sources: [],
        subtitles: [],
      });
    }
  });

  return app;
}

// Start HTTP listener when run directly
const isDirectRun =
  process.argv[1] && (process.argv[1].endsWith('server/index.ts') || process.argv[1].endsWith('server/index.js'));

if (isDirectRun) {
  loadLocalEnv();
  const port = Number.parseInt(process.env.PORT || '4000', 10);
  const app = createApp();
  app.listen(port, () => {
    console.log(`[KuroStream API] listening on http://localhost:${port} (SQLite + AniList + Jikan)`);
  });
}
