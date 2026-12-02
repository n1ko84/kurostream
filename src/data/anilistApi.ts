import {
  FALLBACK_CATALOG,
  OPEN_LICENSE_STREAMS,
  makeBannerSvg,
  makePosterSvg,
  type AnimeEntry,
  type ScheduleDay,
} from './catalog';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

const CATALOG_QUERY = `
query KuroStreamHome {
  trending: Page(page: 1, perPage: 12) {
    media(type: ANIME, sort: TRENDING_DESC, isAdult: false) {
      id
      title { english romaji }
      description(asHtml: false)
      coverImage { extraLarge large color }
      bannerImage
      averageScore
      format
      status
      seasonYear
      duration
      episodes
      genres
      studios(isMain: true) { nodes { name } }
      trailer { id site }
      nextAiringEpisode { episode airingAt }
    }
  }
  upcoming: Page(page: 1, perPage: 6) {
    media(type: ANIME, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) {
      id
      title { english romaji }
      description(asHtml: false)
      coverImage { extraLarge large color }
      bannerImage
      averageScore
      format
      status
      seasonYear
      duration
      episodes
      genres
      studios(isMain: true) { nodes { name } }
      trailer { id site }
      nextAiringEpisode { episode airingAt }
    }
  }
}
`;

interface RawAnilistMedia {
  id: number;
  title?: { english?: string | null; romaji?: string | null };
  description?: string | null;
  coverImage?: { extraLarge?: string | null; large?: string | null; color?: string | null };
  bannerImage?: string | null;
  averageScore?: number | null;
  format?: string | null;
  status?: string | null;
  seasonYear?: number | null;
  duration?: number | null;
  episodes?: number | null;
  genres?: string[];
  studios?: { nodes?: Array<{ name?: string }> };
  trailer?: { id?: string | null; site?: string | null } | null;
  nextAiringEpisode?: { episode?: number; airingAt?: number } | null;
}

const DAYS: ScheduleDay[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function stripHtml(raw: string | null | undefined): string {
  if (!raw) return 'No synopsis available yet.';
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapMedia(raw: RawAnilistMedia, idx: number, section: 'latest' | 'new' | 'upcoming'): AnimeEntry {
  const titleEn = raw.title?.english || raw.title?.romaji || `Title #${raw.id}`;
  const titleJp = raw.title?.romaji || titleEn;
  const accent = raw.coverImage?.color || '#7ccf00';
  const fmt = raw.format === 'ONA' || raw.format === 'MOVIE' || raw.format === 'OVA' ? raw.format : 'TV';
  const st =
    raw.status === 'FINISHED' || raw.status === 'NOT_YET_RELEASED' ? raw.status : 'RELEASING';
  const epCount = raw.episodes ?? null;
  const airedSub =
    st === 'NOT_YET_RELEASED'
      ? 0
      : raw.nextAiringEpisode?.episode
        ? Math.max(1, raw.nextAiringEpisode.episode - 1)
        : epCount ?? 12;

  let airingDay: ScheduleDay = (['TUE', 'WED', 'THU'] as ScheduleDay[])[idx % 3];
  let airingTime = `${String(16 + (idx % 7)).padStart(2, '0')}:${idx % 2 === 0 ? '00' : '30'}`;
  if (raw.nextAiringEpisode?.airingAt) {
    const dt = new Date(raw.nextAiringEpisode.airingAt * 1000);
    airingDay = DAYS[dt.getDay()];
    airingTime = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  }

  return {
    id: raw.id,
    titleEn,
    titleJp,
    synopsis: stripHtml(raw.description),
    coverImage:
      raw.coverImage?.extraLarge ||
      raw.coverImage?.large ||
      makePosterSvg(titleEn, fmt, '#121a2a', '#06080d', accent),
    bannerImage:
      raw.bannerImage ||
      raw.coverImage?.extraLarge ||
      makeBannerSvg(titleEn, '#101b2e', '#080b12', accent),
    accentColor: accent,
    score: raw.averageScore ? Number((raw.averageScore / 10).toFixed(1)) : 8.1,
    format: fmt,
    status: st,
    year: raw.seasonYear || 2026,
    duration: raw.duration || 24,
    episodesTotal: epCount,
    episodesSub: airedSub,
    episodesDub: Math.max(0, airedSub - (idx % 3 === 0 ? 0 : 2)),
    rating: fmt === 'MOVIE' ? 'PG-13' : 'TV-14',
    genres: (raw.genres && raw.genres.length > 0 ? raw.genres : ['Action', 'Sci-Fi']).slice(0, 4),
    studio: raw.studios?.nodes?.[0]?.name || 'Studio',
    trailerYoutubeId: raw.trailer?.site === 'youtube' && raw.trailer.id ? raw.trailer.id : undefined,
    demoStreamUrl: OPEN_LICENSE_STREAMS[idx % OPEN_LICENSE_STREAMS.length].url,
    airingDay,
    airingTime,
    section,
    popularityRank: idx + 1,
  };
}

export async function fetchLiveCatalog(): Promise<{ items: AnimeEntry[]; source: 'anilist' | 'curated' }> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 4500);

  try {
    const resp = await fetch(ANILIST_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: CATALOG_QUERY }),
      signal: controller.signal,
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const payload = (await resp.json()) as {
      data?: {
        trending?: { media?: RawAnilistMedia[] };
        upcoming?: { media?: RawAnilistMedia[] };
      };
    };

    const trendingRaw = payload.data?.trending?.media ?? [];
    const upcomingRaw = payload.data?.upcoming?.media ?? [];
    if (trendingRaw.length < 6) throw new Error('Insufficient live entries');

    const seen = new Set<number>();
    const combined: AnimeEntry[] = [];

    trendingRaw.forEach((raw, idx) => {
      if (seen.has(raw.id)) return;
      seen.add(raw.id);
      const section = idx < 6 ? 'latest' : 'new';
      combined.push(mapMedia(raw, combined.length, section));
    });

    upcomingRaw.forEach((raw) => {
      if (seen.has(raw.id)) return;
      seen.add(raw.id);
      combined.push(mapMedia(raw, combined.length, 'upcoming'));
    });

    return { items: combined, source: 'anilist' };
  } catch {
    return { items: FALLBACK_CATALOG, source: 'curated' };
  } finally {
    window.clearTimeout(timeoutId);
  }
}
