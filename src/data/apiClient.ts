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
import type { MediaProviderRecord, WatchlistRecord } from '../../server/db';
import type {
  ProviderEpisode,
  ProviderManifest,
  ProviderStreamSource,
  ProviderStreamsResponse,
  ProviderSubtitle,
} from '../../server/providers/providerProtocol';

export type {
  AnimeDetailResponse,
  HomeCollections,
  MediaProviderRecord,
  ProviderEpisode,
  ProviderManifest,
  ProviderStreamSource,
  ProviderStreamsResponse,
  ProviderSubtitle,
  ScheduleSlot,
  SearchPageResult,
  WatchlistRecord,
};

export interface HealthTelemetry {
  status: string;
  uptimeSec: number;
  providers: string[];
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
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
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

export async function apiSearchAnime(params: {
  q?: string;
  format?: string;
  genre?: string;
  status?: string;
  sort?: string;
  page?: number;
  perPage?: number;
}): Promise<SearchPageResult & { source: string; cached?: boolean }> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.format && params.format !== 'ALL') qs.set('format', params.format);
  if (params.genre && params.genre !== 'ALL') qs.set('genre', params.genre);
  if (params.status && params.status !== 'ALL') qs.set('status', params.status);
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

export async function apiListProviders(): Promise<MediaProviderRecord[]> {
  try {
    const res = await fetchJson<{ items: MediaProviderRecord[] }>('/api/v1/providers', undefined, 3500);
    return res.items;
  } catch {
    return [];
  }
}

export async function apiTestProvider(
  baseUrl: string,
  apiKey?: string,
): Promise<{ ok: boolean; baseUrl?: string; manifest?: ProviderManifest; error?: string }> {
  try {
    const resp = await fetch('/api/v1/providers/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl, apiKey }),
    });
    return (await resp.json()) as { ok: boolean; baseUrl?: string; manifest?: ProviderManifest; error?: string };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function apiPingProvider(
  id: string,
): Promise<{ ok: boolean; baseUrl?: string; manifest?: ProviderManifest; error?: string }> {
  try {
    const resp = await fetch(`/api/v1/providers/${encodeURIComponent(id)}/ping`, {
      method: 'POST',
    });
    return (await resp.json()) as { ok: boolean; baseUrl?: string; manifest?: ProviderManifest; error?: string };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function apiInstallProvider(
  baseUrl: string,
  apiKey?: string,
  name?: string,
): Promise<{ item?: MediaProviderRecord; error?: string }> {
  try {
    const resp = await fetch('/api/v1/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl, apiKey, name }),
    });
    return (await resp.json()) as { item?: MediaProviderRecord; error?: string };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function apiToggleProvider(id: string, enabled: boolean): Promise<MediaProviderRecord | null> {
  try {
    const res = await fetchJson<{ item: MediaProviderRecord }>(`/api/v1/providers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
    return res.item;
  } catch {
    return null;
  }
}

export async function apiDeleteProvider(id: string): Promise<boolean> {
  try {
    const res = await fetchJson<{ deleted: boolean }>(`/api/v1/providers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return Boolean(res.deleted);
  } catch {
    return false;
  }
}

export async function apiGetProviderEpisodes(providerId: string, anilistId: number): Promise<ProviderEpisode[]> {
  try {
    const res = await fetchJson<{ episodes: ProviderEpisode[] }>(
      `/api/v1/providers/${encodeURIComponent(providerId)}/episodes/${anilistId}`,
    );
    return res.episodes;
  } catch {
    return [];
  }
}

export async function apiGetProviderStreams(
  providerId: string,
  episodeId: string,
  audio?: 'SUB' | 'DUB',
): Promise<ProviderStreamsResponse & { providerName?: string; error?: string }> {
  try {
    const qs = audio ? `?audio=${encodeURIComponent(audio)}` : '';
    return await fetchJson<ProviderStreamsResponse & { providerName?: string }>(
      `/api/v1/providers/${encodeURIComponent(providerId)}/streams/${encodeURIComponent(episodeId)}${qs}`,
    );
  } catch (err) {
    return {
      sources: [],
      subtitles: [],
      error: err instanceof Error ? err.message : 'Could not fetch streams',
    };
  }
}
