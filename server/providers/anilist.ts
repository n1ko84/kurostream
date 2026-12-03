import {
  OPEN_LICENSE_STREAMS,
  makeBannerSvg,
  makePosterSvg,
  type AnimeEntry,
  type ScheduleDay,
} from '../../src/data/catalog';

const ANILIST_URL = 'https://graphql.anilist.co';
const DAYS: ScheduleDay[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export interface CharacterEntry {
  id: number;
  name: string;
  role: string;
  image: string;
  voiceActor?: {
    name: string;
    language: string;
    image: string;
  };
}

export interface ExternalLinkEntry {
  site: string;
  url: string;
  type: string;
  color?: string;
}

export interface RelatedAnimeEntry {
  id: number;
  relationType: string;
  titleEn: string;
  titleJp: string;
  coverImage: string;
  format: string;
  year: number;
  score: number;
}

export interface EpisodeMetadata {
  number: number;
  title: string;
  titleJapanese?: string;
  thumbnail?: string;
  officialUrl?: string;
  site?: string;
  aired?: string;
  score?: number;
  filler: boolean;
  recap: boolean;
}

export interface AnimeDetailResponse {
  anime: AnimeEntry & {
    malId: number | null;
    titleNative: string;
    season: string | null;
    popularity: number;
    favourites: number;
    source: string;
    nextAiringEpisode: { episode: number; airingAt: number; timeUntilAiring: number } | null;
  };
  characters: CharacterEntry[];
  relations: RelatedAnimeEntry[];
  recommendations: RelatedAnimeEntry[];
  externalLinks: ExternalLinkEntry[];
  episodes: EpisodeMetadata[];
  episodesSource: 'anilist' | 'jikan' | 'generated';
}

export interface ScheduleSlot {
  id: number;
  episode: number;
  airingAt: number;
  airingTime: string;
  day: ScheduleDay;
  anime: AnimeEntry;
}

export interface SearchPageResult {
  items: AnimeEntry[];
  pageInfo: {
    total: number;
    currentPage: number;
    lastPage: number;
    hasNextPage: boolean;
  };
}

export interface HomeCollections {
  hero: AnimeEntry[];
  latest: AnimeEntry[];
  popular: AnimeEntry[];
  upcoming: AnimeEntry[];
  trendingDay: AnimeEntry[];
  trendingWeek: AnimeEntry[];
  trendingMonth: AnimeEntry[];
}

interface RawMedia {
  id: number;
  idMal?: number | null;
  title?: { english?: string | null; romaji?: string | null; native?: string | null };
  description?: string | null;
  coverImage?: { extraLarge?: string | null; large?: string | null; color?: string | null };
  bannerImage?: string | null;
  averageScore?: number | null;
  popularity?: number | null;
  favourites?: number | null;
  format?: string | null;
  status?: string | null;
  season?: string | null;
  seasonYear?: number | null;
  source?: string | null;
  duration?: number | null;
  episodes?: number | null;
  genres?: string[];
  studios?: { nodes?: Array<{ name?: string }> };
  trailer?: { id?: string | null; site?: string | null } | null;
  nextAiringEpisode?: { episode: number; airingAt: number; timeUntilAiring: number } | null;
  externalLinks?: Array<{ site: string; url: string; type?: string; color?: string | null }>;
  streamingEpisodes?: Array<{ title?: string | null; thumbnail?: string | null; url?: string | null; site?: string | null }>;
  characters?: {
    edges?: Array<{
      role?: string;
      node?: { id: number; name?: { full?: string }; image?: { large?: string; medium?: string } };
      voiceActors?: Array<{ name?: { full?: string }; languageV2?: string; image?: { large?: string; medium?: string } }>;
    }>;
  };
  relations?: {
    edges?: Array<{
      relationType?: string;
      node?: RawMedia;
    }>;
  };
  recommendations?: {
    nodes?: Array<{
      mediaRecommendation?: RawMedia | null;
    }>;
  };
}

const MEDIA_CARD_FIELDS = `
  id
  idMal
  title { english romaji native }
  description(asHtml: false)
  coverImage { extraLarge large color }
  bannerImage
  averageScore
  popularity
  format
  status
  seasonYear
  duration
  episodes
  genres
  studios(isMain: true) { nodes { name } }
  trailer { id site }
  nextAiringEpisode { episode airingAt timeUntilAiring }
`;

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

export function mapRawMedia(raw: RawMedia, idx: number, section: 'latest' | 'new' | 'upcoming'): AnimeEntry {
  const titleEn = raw.title?.english || raw.title?.romaji || `Anime #${raw.id}`;
  const titleJp = raw.title?.romaji || titleEn;
  const accent = raw.coverImage?.color || '#7ccf00';
  const fmt =
    raw.format === 'ONA' || raw.format === 'MOVIE' || raw.format === 'OVA' || raw.format === 'SPECIAL'
      ? raw.format
      : 'TV';
  const status =
    raw.status === 'FINISHED' || raw.status === 'NOT_YET_RELEASED' ? raw.status : 'RELEASING';
  const epTotal = raw.episodes ?? null;
  const airedSub =
    status === 'NOT_YET_RELEASED'
      ? 0
      : raw.nextAiringEpisode?.episode
        ? Math.max(1, raw.nextAiringEpisode.episode - 1)
        : epTotal ?? 12;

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
    score: raw.averageScore ? Number((raw.averageScore / 10).toFixed(1)) : 7.8,
    format: fmt,
    status,
    year: raw.seasonYear || 2026,
    duration: raw.duration || 24,
    episodesTotal: epTotal,
    episodesSub: airedSub,
    episodesDub: Math.max(0, airedSub - (idx % 3 === 0 ? 0 : 2)),
    rating: fmt === 'MOVIE' ? 'PG-13' : 'TV-14',
    genres: (raw.genres && raw.genres.length > 0 ? raw.genres : ['Action']).slice(0, 4),
    studio: raw.studios?.nodes?.[0]?.name || 'Studio',
    trailerYoutubeId: raw.trailer?.site === 'youtube' && raw.trailer.id ? raw.trailer.id : undefined,
    demoStreamUrl: OPEN_LICENSE_STREAMS[idx % OPEN_LICENSE_STREAMS.length].url,
    airingDay,
    airingTime,
    section,
    popularityRank: idx + 1,
  };
}

async function queryAnilist<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`AniList HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as { data?: T; errors?: Array<{ message: string }> };
    if (!json.data) {
      throw new Error(json.errors?.[0]?.message || 'Empty AniList GraphQL response');
    }
    return json.data;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchHomeCollections(): Promise<HomeCollections> {
  const query = `
    query KuroHomeCollections {
      trending: Page(page: 1, perPage: 12) {
        media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} }
      }
      latest: Page(page: 1, perPage: 12) {
        media(type: ANIME, status: RELEASING, sort: UPDATED_AT_DESC, isAdult: false, averageScore_greater: 60) { ${MEDIA_CARD_FIELDS} }
      }
      popular: Page(page: 1, perPage: 12) {
        media(type: ANIME, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} }
      }
      topRated: Page(page: 1, perPage: 10) {
        media(type: ANIME, sort: SCORE_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} }
      }
      upcoming: Page(page: 1, perPage: 12) {
        media(type: ANIME, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) { ${MEDIA_CARD_FIELDS} }
      }
    }
  `;

  const data = await queryAnilist<{
    trending: { media: RawMedia[] };
    latest: { media: RawMedia[] };
    popular: { media: RawMedia[] };
    topRated: { media: RawMedia[] };
    upcoming: { media: RawMedia[] };
  }>(query);

  const trending = data.trending.media.map((m, i) => mapRawMedia(m, i, 'latest'));
  const latest = data.latest.media.map((m, i) => mapRawMedia(m, i, 'latest'));
  const popular = data.popular.media.map((m, i) => mapRawMedia(m, i, 'new'));
  const topRated = data.topRated.media.map((m, i) => mapRawMedia(m, i, 'new'));
  const upcoming = data.upcoming.media.map((m, i) => mapRawMedia(m, i, 'upcoming'));

  return {
    hero: trending.slice(0, 8),
    latest,
    popular,
    upcoming,
    trendingDay: trending.slice(0, 10),
    trendingWeek: popular.slice(0, 10),
    trendingMonth: topRated.slice(0, 10),
  };
}

export async function searchAnilistCatalog(params: {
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
}): Promise<SearchPageResult> {
  const query = `
    query KuroSearch(
      $page: Int,
      $perPage: Int,
      $search: String,
      $format: MediaFormat,
      $genreIn: [String],
      $status: MediaStatus,
      $averageScoreGreater: Int,
      $seasonYear: Int,
      $season: MediaSeason,
      $sort: [MediaSort]
    ) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { total currentPage lastPage hasNextPage }
        media(
          type: ANIME,
          isAdult: false,
          search: $search,
          format: $format,
          genre_in: $genreIn,
          status: $status,
          averageScore_greater: $averageScoreGreater,
          seasonYear: $seasonYear,
          season: $season,
          sort: $sort
        ) {
          ${MEDIA_CARD_FIELDS}
        }
      }
    }
  `;

  const sortMap: Record<string, string[]> = {
    TRENDING: ['TRENDING_DESC'],
    POPULAR: ['POPULARITY_DESC'],
    SCORE: ['SCORE_DESC'],
    NEWEST: ['START_DATE_DESC'],
    TITLE: ['TITLE_ENGLISH'],
  };

  const variables: Record<string, unknown> = {
    page: Math.max(1, params.page || 1),
    perPage: Math.min(24, Math.max(6, params.perPage || 18)),
    sort: sortMap[params.sort || 'POPULAR'] || ['POPULARITY_DESC'],
  };
  if (params.q && params.q.trim()) variables.search = params.q.trim();
  if (params.format && params.format !== 'ALL') variables.format = params.format;

  const combinedGenres = Array.from(
    new Set(
      [
        ...(params.genre && params.genre !== 'ALL' ? [params.genre] : []),
        ...(Array.isArray(params.genres) ? params.genres : []),
      ]
        .map((g) => g.trim())
        .filter((g) => g && g !== 'ALL'),
    ),
  );
  if (combinedGenres.length > 0) variables.genreIn = combinedGenres;

  if (params.status && params.status !== 'ALL') variables.status = params.status;
  if (typeof params.minScore === 'number' && Number.isFinite(params.minScore) && params.minScore > 0) {
    // AniList averageScore is 0-100; e.g. 8.0+ maps to averageScore_greater: 79 (>= 80)
    variables.averageScoreGreater = Math.max(1, Math.min(99, Math.round(params.minScore * 10) - 1));
  }
  if (typeof params.year === 'number' && Number.isFinite(params.year) && params.year >= 1960 && params.year <= 2030) {
    variables.seasonYear = Math.trunc(params.year);
  }
  if (params.season && ['WINTER', 'SPRING', 'SUMMER', 'FALL'].includes(params.season.toUpperCase())) {
    variables.season = params.season.toUpperCase();
  }

  const data = await queryAnilist<{
    Page: {
      pageInfo: SearchPageResult['pageInfo'];
      media: RawMedia[];
    };
  }>(query, variables);

  return {
    items: data.Page.media.map((m, i) => mapRawMedia(m, i, 'new')),
    pageInfo: data.Page.pageInfo,
  };
}

export async function fetchWeeklySchedule(): Promise<Record<ScheduleDay, ScheduleSlot[]>> {
  const nowSec = Math.floor(Date.now() / 1000);
  const startSec = nowSec - 12 * 3600;
  const endSec = nowSec + 7 * 24 * 3600;

  const query = `
    query KuroWeeklySchedule($start: Int, $end: Int) {
      Page(page: 1, perPage: 50) {
        airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
          id
          episode
          airingAt
          media {
            ${MEDIA_CARD_FIELDS}
          }
        }
      }
    }
  `;

  const data = await queryAnilist<{
    Page: {
      airingSchedules: Array<{
        id: number;
        episode: number;
        airingAt: number;
        media: RawMedia & { isAdult?: boolean };
      }>;
    };
  }>(query, { start: startSec, end: endSec });

  const grouped: Record<ScheduleDay, ScheduleSlot[]> = {
    SUN: [],
    MON: [],
    TUE: [],
    WED: [],
    THU: [],
    FRI: [],
    SAT: [],
  };

  const seenPerDay = new Set<string>();
  data.Page.airingSchedules.forEach((slot, idx) => {
    if (!slot.media || slot.media.isAdult) return;
    const dt = new Date(slot.airingAt * 1000);
    const day = DAYS[dt.getDay()];
    const dedupe = `${day}-${slot.media.id}`;
    if (seenPerDay.has(dedupe)) return;
    seenPerDay.add(dedupe);

    const airingTime = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    const mapped = mapRawMedia(slot.media, idx, 'latest');
    mapped.airingDay = day;
    mapped.airingTime = airingTime;

    grouped[day].push({
      id: slot.id,
      episode: slot.episode,
      airingAt: slot.airingAt,
      airingTime,
      day,
      anime: mapped,
    });
  });

  return grouped;
}

export async function fetchAnimeDetailFromAnilist(
  id: number,
): Promise<Omit<AnimeDetailResponse, 'episodes' | 'episodesSource'> & { anilistEpisodes: EpisodeMetadata[] }> {
  const query = `
    query KuroAnimeDetail($id: Int) {
      Media(id: $id, type: ANIME, isAdult: false) {
        ${MEDIA_CARD_FIELDS}
        season
        favourites
        source
        externalLinks { site url type color }
        streamingEpisodes { title thumbnail url site }
        characters(sort: [ROLE, RELEVANCE], perPage: 10) {
          edges {
            role
            node {
              id
              name { full }
              image { large medium }
            }
            voiceActors(language: JAPANESE, sort: RELEVANCE) {
              name { full }
              languageV2
              image { large medium }
            }
          }
        }
        relations {
          edges {
            relationType
            node {
              id
              type
              title { english romaji }
              coverImage { large }
              format
              seasonYear
              averageScore
            }
          }
        }
        recommendations(sort: RATING_DESC, perPage: 8) {
          nodes {
            mediaRecommendation {
              id
              title { english romaji }
              coverImage { large }
              format
              seasonYear
              averageScore
            }
          }
        }
      }
    }
  `;

  const data = await queryAnilist<{ Media: RawMedia }>(query, { id });
  const raw = data.Media;
  const base = mapRawMedia(raw, 0, 'latest');

  const characters: CharacterEntry[] = (raw.characters?.edges ?? [])
    .filter((e) => e.node)
    .map((e) => {
      const va = e.voiceActors?.[0];
      return {
        id: e.node!.id,
        name: e.node!.name?.full || 'Character',
        role: e.role || 'SUPPORTING',
        image: e.node!.image?.large || e.node!.image?.medium || '',
        voiceActor: va
          ? {
              name: va.name?.full || 'VA',
              language: va.languageV2 || 'Japanese',
              image: va.image?.large || va.image?.medium || '',
            }
          : undefined,
      };
    });

  const relations: RelatedAnimeEntry[] = (raw.relations?.edges ?? [])
    .filter((e) => e.node && (e.node as RawMedia & { type?: string }).type === 'ANIME')
    .slice(0, 6)
    .map((e) => {
      const n = e.node!;
      return {
        id: n.id,
        relationType: (e.relationType || 'RELATED').replace(/_/g, ' '),
        titleEn: n.title?.english || n.title?.romaji || `#${n.id}`,
        titleJp: n.title?.romaji || n.title?.english || `#${n.id}`,
        coverImage: n.coverImage?.large || '',
        format: n.format || 'TV',
        year: n.seasonYear || 0,
        score: n.averageScore ? Number((n.averageScore / 10).toFixed(1)) : 0,
      };
    });

  const recommendations: RelatedAnimeEntry[] = (raw.recommendations?.nodes ?? [])
    .map((n) => n.mediaRecommendation)
    .filter((m): m is RawMedia => Boolean(m))
    .slice(0, 6)
    .map((n) => ({
      id: n.id,
      relationType: 'RECOMMENDED',
      titleEn: n.title?.english || n.title?.romaji || `#${n.id}`,
      titleJp: n.title?.romaji || n.title?.english || `#${n.id}`,
      coverImage: n.coverImage?.large || '',
      format: n.format || 'TV',
      year: n.seasonYear || 0,
      score: n.averageScore ? Number((n.averageScore / 10).toFixed(1)) : 0,
    }));

  const externalLinks: ExternalLinkEntry[] = (raw.externalLinks ?? [])
    .filter((l) => l.url && (l.type === 'STREAMING' || l.type === 'INFO'))
    .slice(0, 8)
    .map((l) => ({
      site: l.site,
      url: l.url,
      type: l.type || 'INFO',
      color: l.color || undefined,
    }));

  const anilistEpisodes: EpisodeMetadata[] = (raw.streamingEpisodes ?? [])
    .map((ep, idx) => {
      const rawTitle = (ep.title || `Episode ${idx + 1}`).trim();
      const match = rawTitle.match(/^Episode\s+(\d+(?:\.\d+)?)\s*[-–—:]\s*(.+)$/i);
      const numMatch = rawTitle.match(/^Episode\s+(\d+)/i);
      const number = match ? Math.round(Number(match[1])) : numMatch ? Number(numMatch[1]) : idx + 1;
      const cleanTitle = match ? match[2].trim() : rawTitle;
      return {
        number,
        title: cleanTitle,
        thumbnail: ep.thumbnail || undefined,
        officialUrl: ep.url || undefined,
        site: ep.site || undefined,
        filler: false,
        recap: false,
      };
    })
    .sort((a, b) => a.number - b.number);

  return {
    anime: {
      ...base,
      malId: raw.idMal ?? null,
      titleNative: raw.title?.native || base.titleJp,
      season: raw.season ?? null,
      popularity: raw.popularity ?? 0,
      favourites: raw.favourites ?? 0,
      source: (raw.source || 'ORIGINAL').replace(/_/g, ' '),
      nextAiringEpisode: raw.nextAiringEpisode ?? null,
    },
    characters,
    relations,
    recommendations,
    externalLinks,
    anilistEpisodes,
  };
}
