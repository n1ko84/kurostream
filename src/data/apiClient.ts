import {
  COMMUNITY_POSTS,
  FALLBACK_CATALOG,
  INITIAL_CHAT_MESSAGES,
  filterCatalog,
  type AnimeEntry,
  type ChatMessage,
  type CommunityPost,
  type ScheduleDay,
} from './catalog';
import type {
  AnimeDetailResponse,
  HomeCollections,
  ScheduleSlot,
  SearchPageResult,
} from '../../server/providers/anilist';
import type { WatchlistRecord } from '../../server/db';
import type {
  StreamEpisode,
  StreamSource,
  StreamsResponse,
  StreamSubtitle,
} from '../../server/providers/anivexa';

export type {
  AnimeDetailResponse,
  HomeCollections,
  ScheduleSlot,
  SearchPageResult,
  StreamEpisode,
  StreamSource,
  StreamsResponse,
  StreamSubtitle,
  WatchlistRecord,
};

export interface HealthTelemetry {
  status: string;
  uptimeSec: number;
  sqlite: {
    totalEntries: number;
    activeEntries: number;
    cacheHits: number;
    cacheMisses: number;
  };
}

async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(init?.headers || {}),
      },
      signal: controller.signal,
    });
    if (!resp.ok) {
      let detail = '';
      try {
        const errBody = (await resp.json()) as { error?: string };
        if (errBody?.error) detail = errBody.error;
      } catch {
        // ignore non-json error body
      }
      throw new Error(detail || `HTTP ${resp.status}`);
    }
    return (await resp.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function apiGetHealth(): Promise<HealthTelemetry | null> {
  try {
    return await fetchJson<HealthTelemetry>('/api/v1/health', undefined, 2500);
  } catch {
    return null;
  }
}

export async function apiGetHome(): Promise<{ data: HomeCollections; source: string; cached: boolean }> {
  try {
    return await fetchJson<{ data: HomeCollections; source: string; cached: boolean }>('/api/v1/home');
  } catch {
    return {
      data: {
        hero: FALLBACK_CATALOG.slice(0, 8),
        latest: FALLBACK_CATALOG.filter((c) => c.section === 'latest'),
        popular: FALLBACK_CATALOG.slice(0, 12),
        upcoming: FALLBACK_CATALOG.filter((c) => c.section === 'upcoming'),
        trendingDay: FALLBACK_CATALOG.slice(0, 10),
        trendingWeek: [...FALLBACK_CATALOG].sort((a, b) => b.score - a.score).slice(0, 10),
        trendingMonth: [...FALLBACK_CATALOG].sort((a, b) => b.episodesSub - a.episodesSub).slice(0, 10),
      },
      source: 'offline-curated',
      cached: false,
    };
  }
}

export interface SearchFilters {
  q?: string;
  format?: string;
  genre?: string;
  genres?: string[];
  minScore?: number;
  status?: string;
  year?: number;
  season?: string;
  sort?: string;
  page?: number;
  perPage?: number;
}

export async function apiSearchAnime(
  params: SearchFilters,
): Promise<SearchPageResult & { source: string; cached?: boolean }> {
  const qs = new URLSearchParams();
  if (params.q && params.q.trim()) qs.set('q', params.q.trim());
  if (params.format && params.format !== 'ALL') qs.set('format', params.format);
  if (params.genre && params.genre !== 'ALL') qs.set('genre', params.genre);
  if (params.genres && params.genres.length > 0) qs.set('genres', params.genres.join(','));
  if (params.minScore && params.minScore > 0) qs.set('minScore', String(params.minScore));
  if (params.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params.year && params.year > 0) qs.set('year', String(params.year));
  if (params.season && params.season !== 'ALL') qs.set('season', params.season);
  if (params.sort) qs.set('sort', params.sort);
  if (params.page) qs.set('page', String(params.page));
  if (params.perPage) qs.set('perPage', String(params.perPage));

  try {
    return await fetchJson<SearchPageResult & { source: string; cached?: boolean }>(
      `/api/v1/search?${qs.toString()}`,
    );
  } catch {
    const items = filterCatalog(FALLBACK_CATALOG, {
      query: params.q,
      format: params.format,
      genre: params.genre,
      genres: params.genres,
      minScore: params.minScore,
      status: params.status,
      year: params.year,
      sort: params.sort,
    });
    return {
      items,
      pageInfo: { total: items.length, currentPage: 1, lastPage: 1, hasNextPage: false },
      source: 'offline-curated',
    };
  }
}

export async function apiGetSchedule(): Promise<{ days: Record<ScheduleDay, ScheduleSlot[]>; source: string }> {
  try {
    return await fetchJson<{ days: Record<ScheduleDay, ScheduleSlot[]>; source: string }>('/api/v1/schedule');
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
    return { days, source: 'offline-curated' };
  }
}

export async function apiGetAnimeDetail(id: number, fallbackItem?: AnimeEntry): Promise<AnimeDetailResponse> {
  try {
    return await fetchJson<AnimeDetailResponse>(`/api/v1/anime/${id}`, undefined, 9000);
  } catch {
    const base = fallbackItem || FALLBACK_CATALOG.find((c) => c.id === id) || FALLBACK_CATALOG[0];
    const total = Math.max(1, Math.min(24, base.episodesTotal || base.episodesSub || 12));
    return {
      anime: {
        ...base,
        malId: null,
        titleNative: base.titleJp,
        season: null,
        popularity: 95000,
        favourites: 8400,
        source: 'MANGA',
        nextAiringEpisode: null,
      },
      characters: [],
      relations: [],
      recommendations: FALLBACK_CATALOG.filter((c) => c.id !== base.id)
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
      episodes: Array.from({ length: total }, (_, idx) => ({
        number: idx + 1,
        title: `Episode ${idx + 1}`,
        filler: false,
        recap: false,
      })),
      episodesSource: 'generated',
    };
  }
}

export async function apiGetWatchlist(): Promise<WatchlistRecord[] | null> {
  try {
    const res = await fetchJson<{ items: WatchlistRecord[] }>('/api/v1/watchlist', undefined, 3000);
    return res.items;
  } catch {
    return null;
  }
}

export async function apiSaveWatchlist(entry: Omit<WatchlistRecord, 'updatedAt'>): Promise<void> {
  try {
    await fetchJson('/api/v1/watchlist', { method: 'POST', body: JSON.stringify(entry) }, 3000);
  } catch {
    // localStorage mirror handles offline mode
  }
}

export async function apiDeleteWatchlist(animeId: number): Promise<void> {
  try {
    await fetchJson(`/api/v1/watchlist/${animeId}`, { method: 'DELETE' }, 3000);
  } catch {
    // ignore offline
  }
}

export async function apiGetPosts(): Promise<CommunityPost[]> {
  try {
    const res = await fetchJson<{ items: CommunityPost[] }>('/api/v1/posts', undefined, 3000);
    return res.items;
  } catch {
    return COMMUNITY_POSTS;
  }
}

export async function apiCreatePost(tag: CommunityPost['tag'], title: string): Promise<CommunityPost | null> {
  try {
    const res = await fetchJson<{ item: CommunityPost }>(
      '/api/v1/posts',
      { method: 'POST', body: JSON.stringify({ tag, title, author: 'n1ko84' }) },
      3000,
    );
    return res.item;
  } catch {
    return null;
  }
}

export async function apiUpvotePost(id: string): Promise<CommunityPost | null> {
  try {
    const res = await fetchJson<{ item: CommunityPost }>(`/api/v1/posts/${id}/vote`, { method: 'POST' }, 3000);
    return res.item;
  } catch {
    return null;
  }
}

export async function apiGetChat(): Promise<ChatMessage[]> {
  try {
    const res = await fetchJson<{ items: ChatMessage[] }>('/api/v1/chat', undefined, 3000);
    return res.items;
  } catch {
    return INITIAL_CHAT_MESSAGES;
  }
}

export async function apiSendChat(user: string, text: string): Promise<ChatMessage | null> {
  try {
    const res = await fetchJson<{ item: ChatMessage }>(
      '/api/v1/chat',
      { method: 'POST', body: JSON.stringify({ user, text }) },
      3000,
    );
    return res.item;
  } catch {
    return null;
  }
}

export async function apiGetWatchEpisodes(
  anilistId: number,
): Promise<{ episodes: StreamEpisode[]; error?: string }> {
  try {
    const res = await fetchJson<{ episodes: StreamEpisode[] }>(
      `/api/v1/watch/${anilistId}/episodes`,
      undefined,
      25000,
    );
    return { episodes: res.episodes };
  } catch (err) {
    return {
      episodes: [],
      error: err instanceof Error ? err.message : 'Could not load episodes',
    };
  }
}

export async function apiGetWatchStreams(
  anilistId: number,
  episodeId: string,
  audio?: 'SUB' | 'DUB',
): Promise<StreamsResponse & { error?: string }> {
  try {
    const qs = audio ? `?audio=${encodeURIComponent(audio)}` : '';
    return await fetchJson<StreamsResponse>(
      `/api/v1/watch/${anilistId}/streams/${encodeURIComponent(episodeId)}${qs}`,
      undefined,
      25000,
    );
  } catch (err) {
    return {
      sources: [],
      subtitles: [],
      error: err instanceof Error ? err.message : 'Could not load video stream',
    };
  }
}
