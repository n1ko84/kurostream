export interface ProviderManifest {
  id: string;
  name: string;
  version: string;
  description?: string;
  formats: Array<'hls' | 'mp4'>;
}

export interface ProviderEpisode {
  id: string;
  number: number;
  title?: string;
  audio?: Array<'SUB' | 'DUB'>;
}

export interface ProviderStreamSource {
  quality: string;
  type: 'hls' | 'mp4';
  url: string;
  label?: string;
  audio?: 'SUB' | 'DUB';
}

export interface ProviderSubtitle {
  lang: string;
  label: string;
  url: string;
}

export interface ProviderStreamsResponse {
  sources: ProviderStreamSource[];
  subtitles: ProviderSubtitle[];
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL. Must start with http:// or https://');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// provider URLs are supported.');
  }
  return trimmed;
}

function getProviderTimeoutMs(): number {
  const parsed = Number.parseInt(process.env.PROVIDER_TIMEOUT_MS || '8000', 10);
  return Number.isFinite(parsed) && parsed >= 1000 ? parsed : 8000;
}

async function fetchProviderJson<T>(url: string, apiKey?: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), getProviderTimeoutMs());
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey && apiKey.trim()) {
      headers['x-api-key'] = apiKey.trim();
      headers.Authorization = `Bearer ${apiKey.trim()}`;
    }
    const resp = await fetch(url, { headers, signal: controller.signal });
    if (!resp.ok) {
      throw new Error(`Provider returned HTTP ${resp.status} for ${url}`);
    }
    return (await resp.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

export async function probeProviderManifest(baseUrl: string, apiKey?: string): Promise<ProviderManifest> {
  const clean = normalizeBaseUrl(baseUrl);
  const raw = await fetchProviderJson<Partial<ProviderManifest>>(`${clean}/manifest.json`, apiKey);
  if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new Error('Invalid manifest.json — missing required "name" field.');
  }
  const id = (raw.id && typeof raw.id === 'string' ? raw.id : raw.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 48);
  const formats: Array<'hls' | 'mp4'> = Array.isArray(raw.formats)
    ? raw.formats.filter((f): f is 'hls' | 'mp4' => f === 'hls' || f === 'mp4')
    : ['hls', 'mp4'];
  return {
    id,
    name: raw.name.trim().slice(0, 64),
    version: typeof raw.version === 'string' ? raw.version.slice(0, 24) : '1.0.0',
    description: typeof raw.description === 'string' ? raw.description.slice(0, 180) : undefined,
    formats: formats.length > 0 ? formats : ['hls', 'mp4'],
  };
}

export async function fetchProviderEpisodes(
  baseUrl: string,
  anilistId: number,
  apiKey?: string,
): Promise<ProviderEpisode[]> {
  const clean = normalizeBaseUrl(baseUrl);
  const raw = await fetchProviderJson<{ episodes?: ProviderEpisode[] }>(
    `${clean}/anime/${encodeURIComponent(String(anilistId))}/episodes`,
    apiKey,
  );
  return Array.isArray(raw.episodes) ? raw.episodes : [];
}

export async function fetchProviderStreams(
  baseUrl: string,
  episodeId: string,
  apiKey?: string,
  audio?: 'SUB' | 'DUB',
): Promise<ProviderStreamsResponse> {
  const clean = normalizeBaseUrl(baseUrl);
  const qs = audio ? `?audio=${encodeURIComponent(audio)}` : '';
  const raw = await fetchProviderJson<Partial<ProviderStreamsResponse>>(
    `${clean}/streams/${encodeURIComponent(episodeId)}${qs}`,
    apiKey,
  );
  return {
    sources: Array.isArray(raw.sources)
      ? raw.sources.filter((s) => s && typeof s.url === 'string' && s.url.length > 0)
      : [],
    subtitles: Array.isArray(raw.subtitles)
      ? raw.subtitles.filter((s) => s && typeof s.url === 'string' && s.url.length > 0)
      : [],
  };
}
