import {
  createProxySession,
  signProxyUrl,
  validateExternalHttpUrl,
} from './streamProxy';

export interface StreamEpisode {
  id: string;
  number: number;
  title?: string;
  audio?: Array<'SUB' | 'DUB'>;
}

export interface StreamSubtitle {
  lang: string;
  label: string;
  url: string;
}

export interface StreamSource {
  quality: string;
  type: 'hls' | 'mp4';
  url: string;
  label?: string;
  audio?: 'SUB' | 'DUB';
  subtitles?: StreamSubtitle[];
}

export interface StreamsResponse {
  sources: StreamSource[];
  subtitles: StreamSubtitle[];
}

type JsonRecord = Record<string, unknown>;

export const DEFAULT_ANIVEXA_API_URL = 'http://localhost:4001';

export const DEFAULT_ANIVEXA_PROVIDERS = [
  'reanime',
  'anikoto',
  'anizone',
  'kaa',
  'anihq',
  'mmani',
  'animeheaven',
] as const;

const DEFAULT_PROVIDER_REFERERS: Record<string, string> = {
  anizone: 'https://anizone.to/',
  reanime: 'https://flixcloud.cc/',
  kaa: 'https://krussdomi.com/',
  animeheaven: 'https://animeheaven.me/',
  animegg: 'https://www.animegg.org/',
  mmani: 'https://play.anien.top/',
};

const IGNORED_RESPONSE_KEYS = new Set(['page', 'type', 'mappings', '_unknownProviders', 'error']);
const UNSUPPORTED_SUB_FORMATS = new Set(['sup', 'pgs', 'vobsub', 'idx', 'sub']);
const MAX_STREAM_CANDIDATES = 6;
const MAX_SOURCES_PER_PROVIDER = 2;

export function getAnivexaBaseUrl(): string {
  const configured = process.env.ANIVEXA_API_URL?.trim().replace(/\/+$/, '');
  return configured || DEFAULT_ANIVEXA_API_URL;
}

function getTimeoutMs(): number {
  const value = Number.parseInt(process.env.ANIVEXA_TIMEOUT_MS || '15000', 10);
  return Number.isFinite(value) && value >= 1000 ? value : 15000;
}

function getPerProviderEpisodeTimeoutMs(): number {
  const overall = getTimeoutMs();
  return Math.max(4000, Math.min(overall, 10000));
}

export function getConfiguredAnivexaProviders(): string[] {
  const raw = process.env.ANIVEXA_PROVIDERS?.trim();
  if (raw) {
    const parsed = raw
      .split(',')
      .map((s) => normalizeProviderName(s))
      .filter(Boolean);
    if (parsed.length > 0) return Array.from(new Set(parsed));
  }
  return [...DEFAULT_ANIVEXA_PROVIDERS];
}

async function fetchJson<T>(baseUrl: string, route: string, timeoutMs = getTimeoutMs()): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/, '')}${route}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Streaming API returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 180)}` : ''}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeProviderName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function episodeRouteNumber(episode: JsonRecord, provider: string): string {
  const id = typeof episode.id === 'string' ? episode.id : '';
  const match = id.match(new RegExp(`${provider}-(\\d+(?:\\.\\d+)?)$`, 'i'));
  const sourceNumber = Number(episode.sourceNumber);
  const number = Number(episode.number);
  return (
    match?.[1] ||
    (Number.isFinite(sourceNumber) && sourceNumber > 0 ? String(sourceNumber) : String(number))
  );
}

function isGenericEpisodeTitle(title: string, num: number): boolean {
  const t = title.trim().toLowerCase();
  return !t || t === `episode ${num}` || t === `ep ${num}` || t === `${num}`;
}

export function normalizeSubtitleLang(rawLang: string, rawLabel = ''): string {
  const source = `${rawLang} ${rawLabel}`.trim().toLowerCase();
  if (/^(?:en|eng|english)\b/.test(source) || /\benglish\b/.test(source)) return 'en';
  if (/^(?:es|spa|spanish|espanol|español)\b/.test(source) || /\bspanish\b/.test(source)) return 'es';
  if (/^(?:pt|por|portuguese|português)\b/.test(source) || /\bportuguese\b/.test(source)) return 'pt';
  if (/^(?:fr|fre|fra|french|français)\b/.test(source) || /\bfrench\b/.test(source)) return 'fr';
  if (/^(?:de|ger|deu|german|deutsch)\b/.test(source) || /\bgerman\b/.test(source)) return 'de';
  if (/^(?:it|ita|italian|italiano)\b/.test(source) || /\bitalian\b/.test(source)) return 'it';
  if (/^(?:ar|ara|arabic)\b/.test(source) || /\barabic\b/.test(source)) return 'ar';
  if (/^(?:ru|rus|russian)\b/.test(source) || /\brussian\b/.test(source)) return 'ru';
  if (/^(?:ja|jpn|japanese)\b/.test(source) || /\bjapanese\b/.test(source)) return 'ja';
  if (/^(?:ko|kor|korean)\b/.test(source) || /\bkorean\b/.test(source)) return 'ko';
  if (/^(?:zh|chi|zho|chinese)\b/.test(source) || /\bchinese\b/.test(source)) return 'zh';
  if (/^(?:id|ind|indonesian)\b/.test(source) || /\bindonesian\b/.test(source)) return 'id';
  if (/^(?:tr|tur|turkish)\b/.test(source) || /\bturkish\b/.test(source)) return 'tr';
  const short = rawLang.trim().toLowerCase().replace(/[^a-z-]/g, '');
  if (short.length >= 2 && short.length <= 5) return short;
  return 'und';
}

function extractStreamHeaders(provider: string, stream: JsonRecord): {
  referer?: string;
  headers?: Record<string, string>;
} {
  const headers: Record<string, string> = {};
  if (stream.headers && typeof stream.headers === 'object' && !Array.isArray(stream.headers)) {
    for (const [k, v] of Object.entries(stream.headers as JsonRecord)) {
      if (typeof v === 'string' && v.trim()) {
        headers[k] = v.trim();
      }
    }
  }
  const explicitReferer =
    (typeof stream.referer === 'string' && stream.referer.trim()) ||
    Object.entries(headers).find(([k]) => k.toLowerCase() === 'referer')?.[1] ||
    DEFAULT_PROVIDER_REFERERS[provider];

  return {
    referer: explicitReferer || undefined,
    headers: Object.keys(headers).length > 0 ? headers : undefined,
  };
}

export interface FetchAnivexaEpisodesOptions {
  providers?: string[];
  perProviderTimeoutMs?: number;
}

export async function fetchAnivexaEpisodes(
  baseUrl: string,
  anilistId: number,
  options?: FetchAnivexaEpisodesOptions,
): Promise<StreamEpisode[]> {
  const providers = options?.providers?.length ? options.providers : getConfiguredAnivexaProviders();
  const timeoutMs = options?.perProviderTimeoutMs ?? getPerProviderEpisodeTimeoutMs();

  // Query each playable upstream in parallel with an individual timeout so one
  // hanging upstream never stalls episode resolution.
  const settled = await Promise.allSettled(
    providers.map(async (provider) => {
      const raw = await fetchJson<JsonRecord>(
        baseUrl,
        `/episodes/${encodeURIComponent(provider)}/${anilistId}?map=false`,
        timeoutMs,
      );
      return { requestedProvider: provider, raw };
    }),
  );

  let succeededCount = 0;
  let firstError: Error | null = null;

  const grouped = new Map<
    string,
    {
      number: number;
      audio: 'SUB' | 'DUB';
      title: string;
      candidates: Map<string, string>;
    }
  >();

  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled') {
      if (!firstError) {
        firstError = outcome.reason instanceof Error ? outcome.reason : new Error(String(outcome.reason));
      }
      continue;
    }
    succeededCount += 1;
    const { raw } = outcome.value;
    if (!raw || typeof raw !== 'object') continue;

    for (const [providerKey, providerValue] of Object.entries(raw)) {
      if (IGNORED_RESPONSE_KEYS.has(providerKey)) continue;
      if (!providerValue || typeof providerValue !== 'object') continue;
      const providerData = providerValue as JsonRecord;
      const audioLists = providerData.episodes;
      if (!audioLists || typeof audioLists !== 'object') continue;

      const provider = normalizeProviderName(providerKey);
      if (!provider) continue;

      for (const [audioKey, list] of Object.entries(audioLists as JsonRecord)) {
        if (!Array.isArray(list)) continue;
        const audio: 'SUB' | 'DUB' = audioKey.toUpperCase() === 'DUB' ? 'DUB' : 'SUB';
        for (const item of list) {
          if (!item || typeof item !== 'object') continue;
          const episode = item as JsonRecord;
          const number = Number(episode.number);
          if (!Number.isFinite(number) || number <= 0) continue;

          const routeNumber = episodeRouteNumber(episode, provider);
          if (!/^\d+(?:\.\d+)?$/.test(routeNumber)) continue;

          const groupKey = `${number}~${audio}`;
          const candidateTitle = typeof episode.title === 'string' ? episode.title.trim() : '';
          let group = grouped.get(groupKey);
          if (!group) {
            group = {
              number,
              audio,
              title: candidateTitle || `Episode ${number}`,
              candidates: new Map<string, string>(),
            };
            grouped.set(groupKey, group);
          } else if (
            isGenericEpisodeTitle(group.title, number) &&
            candidateTitle &&
            !isGenericEpisodeTitle(candidateTitle, number)
          ) {
            group.title = candidateTitle;
          }

          if (!group.candidates.has(provider)) {
            group.candidates.set(provider, routeNumber);
          }
        }
      }
    }
  }

  if (succeededCount === 0 && firstError) {
    throw firstError;
  }

  const providerRank = new Map<string, number>(providers.map((p, idx) => [normalizeProviderName(p), idx]));

  const result: StreamEpisode[] = [];
  for (const group of grouped.values()) {
    const orderedCandidates = Array.from(group.candidates.entries()).sort((a, b) => {
      const rankA = providerRank.get(a[0]) ?? 999;
      const rankB = providerRank.get(b[0]) ?? 999;
      return rankA - rankB;
    });

    const id =
      orderedCandidates.length === 1
        ? `${orderedCandidates[0][0]}~${group.audio.toLowerCase()}~${orderedCandidates[0][1]}`
        : `multi~${group.audio.toLowerCase()}~${orderedCandidates.map(([p, ep]) => `${p}:${ep}`).join(',')}`;

    result.push({
      id,
      number: group.number,
      title: group.title,
      audio: [group.audio],
    });
  }

  return result.sort((a, b) => a.number - b.number || (a.audio?.[0] === 'SUB' ? -1 : 1));
}

interface ParsedEpisodeCandidates {
  routeAudio: 'sub' | 'dub';
  candidates: Array<{ provider: string; routeNumber: string }>;
}

function parseEpisodeIdentifier(episodeId: string, fallbackAudio: 'SUB' | 'DUB'): ParsedEpisodeCandidates {
  const parts = episodeId.split('~');
  if (parts.length === 3 && parts[0] === 'multi') {
    const routeAudio: 'sub' | 'dub' = parts[1] === 'dub' || fallbackAudio === 'DUB' ? 'dub' : 'sub';
    const candidates: Array<{ provider: string; routeNumber: string }> = [];
    for (const token of parts[2].split(',')) {
      const [provider, routeNumber] = token.split(':');
      if (!provider || !routeNumber) continue;
      if (!/^[a-z0-9]+$/i.test(provider) || !/^\d+(?:\.\d+)?$/.test(routeNumber)) continue;
      candidates.push({ provider: provider.toLowerCase(), routeNumber });
    }
    if (candidates.length === 0) {
      throw new Error('Invalid episode identifier');
    }
    return { routeAudio, candidates };
  }

  const [provider, routeAudioRaw, routeNumber] = parts;
  if (!provider || !routeNumber || !/^[a-z0-9]+$/i.test(provider) || !/^\d+(?:\.\d+)?$/.test(routeNumber)) {
    throw new Error('Invalid episode identifier');
  }
  const routeAudio: 'sub' | 'dub' = routeAudioRaw === 'dub' || fallbackAudio === 'DUB' ? 'dub' : 'sub';
  return {
    routeAudio,
    candidates: [{ provider: provider.toLowerCase(), routeNumber }],
  };
}

export interface FetchAnivexaStreamsOptions {
  proxyStreams?: boolean;
  timeoutMs?: number;
}

export async function fetchAnivexaStreams(
  baseUrl: string,
  anilistId: number,
  episodeId: string,
  audio: 'SUB' | 'DUB' = 'SUB',
  options?: FetchAnivexaStreamsOptions,
): Promise<StreamsResponse> {
  const { routeAudio, candidates } = parseEpisodeIdentifier(episodeId, audio);
  const proxyStreams = options?.proxyStreams !== false;
  const timeoutMs = options?.timeoutMs ?? getTimeoutMs();

  const targetCandidates = candidates.slice(0, MAX_STREAM_CANDIDATES);

  const settled = await Promise.allSettled(
    targetCandidates.map(async ({ provider, routeNumber }) => {
      const route = `/watch/${provider}/${anilistId}/${routeAudio}/${provider}-${routeNumber}`;
      const raw = await fetchJson<JsonRecord>(baseUrl, route, timeoutMs);
      return { provider, raw };
    }),
  );

  const sources: StreamSource[] = [];
  const mergedSubtitles: StreamSubtitle[] = [];
  const seenSourceUrls = new Set<string>();
  const seenMergedSubUrls = new Set<string>();
  let firstError: Error | null = null;
  let anySucceeded = false;

  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled') {
      if (!firstError) {
        firstError = outcome.reason instanceof Error ? outcome.reason : new Error(String(outcome.reason));
      }
      continue;
    }
    anySucceeded = true;
    const { provider, raw } = outcome.value;
    const rawStreams = Array.isArray(raw.streams) ? raw.streams : [];

    const rankedStreams = rawStreams
      .filter((item): item is JsonRecord => Boolean(item && typeof item === 'object'))
      .sort((a, b) => {
        const activeA = a.isActive === false ? 0 : 1;
        const activeB = b.isActive === false ? 0 : 1;
        if (activeA !== activeB) return activeB - activeA;
        return Number(b.priority || 0) - Number(a.priority || 0);
      });

    let addedForProvider = 0;
    for (const stream of rankedStreams) {
      if (addedForProvider >= MAX_SOURCES_PER_PROVIDER) break;

      const url = typeof stream.url === 'string' ? stream.url.trim() : '';
      if (!url || seenSourceUrls.has(url)) continue;

      const rawType = String(stream.type || '').toLowerCase();
      const isMp4 = rawType === 'mp4' || /\.mp4(?:$|\?)/i.test(url);
      const isHls = rawType === 'hls' || /\.m3u8(?:$|\?)/i.test(url);
      if (!isMp4 && !isHls) continue;

      const playlistKey =
        (typeof stream.playlist_key === 'string' && stream.playlist_key.trim()) ||
        (typeof stream.key === 'string' && stream.key.trim()) ||
        undefined;

      const { referer, headers } = extractStreamHeaders(provider, stream);
      const unwrapFlixSegments =
        Boolean(playlistKey) || provider === 'reanime' || /flixcloud/i.test(url);

      let playbackUrl = url;
      let sid: string | null = null;

      if (proxyStreams) {
        try {
          validateExternalHttpUrl(url);
        } catch {
          continue;
        }
        sid = createProxySession({
          referer,
          headers,
          playlistKey,
          unwrapFlixSegments,
        });
        playbackUrl = signProxyUrl(isMp4 ? 'raw' : 'hls', sid, url);
      }

      const sourceSubtitles: StreamSubtitle[] = [];
      const seenSubForSource = new Set<string>();

      if (Array.isArray(stream.subtitles)) {
        for (const itemSubtitle of stream.subtitles) {
          if (!itemSubtitle || typeof itemSubtitle !== 'object') continue;
          const subtitle = itemSubtitle as JsonRecord;
          const subUrl = typeof subtitle.url === 'string' ? subtitle.url.trim() : '';
          if (!subUrl || seenSubForSource.has(subUrl)) continue;

          const format = String(subtitle.format || '').toLowerCase().trim();
          const urlExtMatch = subUrl.match(/\.([a-z0-9]{2,4})(?:$|\?)/i);
          const ext = format || (urlExtMatch ? urlExtMatch[1].toLowerCase() : '');
          if (ext && UNSUPPORTED_SUB_FORMATS.has(ext)) continue;

          let finalSubUrl = subUrl;
          if (proxyStreams && sid) {
            try {
              validateExternalHttpUrl(subUrl);
              finalSubUrl = signProxyUrl('sub', sid, subUrl);
            } catch {
              continue;
            }
          }

          const rawLang = String(subtitle.srclang || subtitle.lang || subtitle.language || 'und');
          const label = String(subtitle.label || subtitle.title || subtitle.language || rawLang);
          const lang = normalizeSubtitleLang(rawLang, label);

          seenSubForSource.add(subUrl);
          const entry: StreamSubtitle = { lang, label, url: finalSubUrl };
          sourceSubtitles.push(entry);

          if (!seenMergedSubUrls.has(subUrl)) {
            seenMergedSubUrls.add(subUrl);
            mergedSubtitles.push(entry);
          }
        }
      }

      seenSourceUrls.add(url);
      addedForProvider += 1;
      const serverNum = sources.length + 1;
      const serverLabel = `Server ${serverNum}`;

      sources.push({
        quality: serverLabel,
        type: isMp4 ? 'mp4' : 'hls',
        url: playbackUrl,
        label: serverLabel,
        audio: routeAudio === 'dub' ? 'DUB' : 'SUB',
        subtitles: sourceSubtitles,
      });
    }
  }

  if (!anySucceeded && firstError) {
    throw firstError;
  }

  const primarySubtitles =
    sources.find((s) => s.subtitles && s.subtitles.length > 0)?.subtitles ?? mergedSubtitles;

  return { sources, subtitles: primarySubtitles };
}
