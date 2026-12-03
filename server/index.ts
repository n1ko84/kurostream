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
  fetchAnivexaEpisodes,
  fetchAnivexaStreams,
  getAnivexaBaseUrl,
  type StreamEpisode,
} from './providers/anivexa';
import { handleStreamProxyRequest } from './providers/streamProxy';
import { FALLBACK_CATALOG, filterCatalog, type ScheduleDay } from '../src/data/catalog';

const TTL_HOME_MS = 15 * 60 * 1000; // 15 min
const TTL_SEARCH_MS = 10 * 60 * 1000; // 10 min
const TTL_SCHEDULE_MS = 20 * 60 * 1000; // 20 min
const TTL_DETAIL_MS = 60 * 60 * 1000; // 60 min
const TTL_EPISODES_MS = 24 * 60 * 60 * 1000; // 24 h
const TTL_WATCH_EPISODES_MS = 10 * 60 * 1000; // 10 min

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
      service: 'kurostream-api',
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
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
    const genre = String(req.query.genre ?? 'ALL').trim();
    const rawGenres = String(req.query.genres ?? '').trim();
    const genres = Array.from(
      new Set(
        [
          ...(genre && genre !== 'ALL' ? [genre] : []),
          ...(rawGenres ? rawGenres.split(',') : []),
        ]
          .map((g) => g.trim())
          .filter((g) => g && g !== 'ALL'),
      ),
    );
    const minScoreRaw = Number.parseFloat(String(req.query.minScore ?? '0'));
    const minScore = Number.isFinite(minScoreRaw) && minScoreRaw > 0 ? Math.min(10, Math.max(0, minScoreRaw)) : 0;
    const status = String(req.query.status ?? 'ALL').toUpperCase();
    const yearRaw = Number.parseInt(String(req.query.year ?? '0'), 10);
    const year = Number.isFinite(yearRaw) && yearRaw >= 1960 && yearRaw <= 2030 ? yearRaw : 0;
    const season = String(req.query.season ?? 'ALL').toUpperCase();
    const sort = String(req.query.sort ?? 'POPULAR').toUpperCase();
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const perPage = Math.min(24, Math.max(6, Number.parseInt(String(req.query.perPage ?? '18'), 10) || 18));

    const cacheKey = `search:v2:${q.toLowerCase()}|${format}|${genres.join(',')}|${minScore}|${status}|${year}|${season}|${sort}|${page}|${perPage}`;
    const cached = db.getCached(cacheKey);
    if (cached) {
      return res.json({ ...(cached as Record<string, unknown>), cached: true, source: 'anilist+sqlite' });
    }

    try {
      const result = await searchAnilistCatalog({
        q,
        format,
        genres,
        minScore: minScore > 0 ? minScore : undefined,
        status,
        year: year > 0 ? year : undefined,
        season: season !== 'ALL' ? season : undefined,
        sort,
        page,
        perPage,
      });
      db.setCached(cacheKey, result, TTL_SEARCH_MS);
      return res.json({ ...result, cached: false, source: 'anilist+sqlite' });
    } catch {
      const filtered = filterCatalog(FALLBACK_CATALOG, {
        query: q,
        format,
        genres,
        minScore: minScore > 0 ? minScore : undefined,
        status,
        year: year > 0 ? year : undefined,
        sort,
      });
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
  // 10. Direct Streaming Backend API (/api/v1/watch/*)
  //     Backed by the configured Anivexa service on the server side.
  // ==========================================================================
  app.get('/api/v1/watch/:anilistId/episodes', async (req, res) => {
    const anilistId = Number.parseInt(req.params.anilistId, 10);
    if (!Number.isSafeInteger(anilistId) || anilistId <= 0) {
      return res.status(400).json({ error: 'Invalid anilistId', episodes: [] });
    }
    const cacheKey = `watch:episodes:v3:${anilistId}`;
    const cached = db.getCached<StreamEpisode[]>(cacheKey);
    if (cached && cached.length > 0) {
      return res.json({ episodes: cached, cached: true });
    }
    try {
      const episodes = await fetchAnivexaEpisodes(getAnivexaBaseUrl(), anilistId);
      if (episodes.length > 0) {
        db.setCached(cacheKey, episodes, TTL_WATCH_EPISODES_MS);
      }
      return res.json({ episodes, cached: false });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to load episode streams',
        episodes: [],
      });
    }
  });

  app.get('/api/v1/watch/:anilistId/streams/:episodeId', async (req, res) => {
    const anilistId = Number.parseInt(req.params.anilistId, 10);
    const rawAudio = String(req.query.audio || 'SUB').toUpperCase();
    const audio: 'SUB' | 'DUB' = rawAudio === 'DUB' ? 'DUB' : 'SUB';
    if (!Number.isSafeInteger(anilistId) || anilistId <= 0) {
      return res.status(400).json({ error: 'Invalid anilistId', sources: [], subtitles: [] });
    }
    try {
      const result = await fetchAnivexaStreams(getAnivexaBaseUrl(), anilistId, req.params.episodeId, audio);
      return res.json(result);
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to load video streams',
        sources: [],
        subtitles: [],
      });
    }
  });

  // ==========================================================================
  // 11. Signed Stream & Subtitle Proxy (/api/v1/stream-proxy/*)
  // ==========================================================================
  app.get('/api/v1/stream-proxy/hls', (req, res) => {
    void handleStreamProxyRequest(req, res, 'hls');
  });

  app.get('/api/v1/stream-proxy/seg', (req, res) => {
    void handleStreamProxyRequest(req, res, 'seg');
  });

  app.get('/api/v1/stream-proxy/raw', (req, res) => {
    void handleStreamProxyRequest(req, res, 'raw');
  });

  app.get('/api/v1/stream-proxy/sub', (req, res) => {
    void handleStreamProxyRequest(req, res, 'sub');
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
    console.log(`[KuroStream API] listening on http://localhost:${port} (SQLite + AniList + Jikan + Streaming)`);
  });
}
