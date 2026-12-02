import type { EpisodeMetadata } from './anilist';

const JIKAN_BASE = 'https://api.jikan.moe/v4';

interface JikanEpisodeRaw {
  mal_id: number;
  title?: string | null;
  title_japanese?: string | null;
  title_romanji?: string | null;
  aired?: string | null;
  score?: number | null;
  filler?: boolean;
  recap?: boolean;
}

export async function fetchJikanEpisodes(malId: number): Promise<EpisodeMetadata[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2200);
  try {
    const resp = await fetch(`${JIKAN_BASE}/anime/${malId}/episodes?page=1`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`Jikan HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as { data?: JikanEpisodeRaw[] };
    const rows = json.data ?? [];
    return rows.map((ep, idx) => ({
      number: ep.mal_id || idx + 1,
      title: ep.title || `Episode ${ep.mal_id || idx + 1}`,
      titleJapanese: ep.title_romanji || ep.title_japanese || undefined,
      aired: ep.aired ? ep.aired.slice(0, 10) : undefined,
      score: typeof ep.score === 'number' ? Number(ep.score.toFixed(2)) : undefined,
      filler: Boolean(ep.filler),
      recap: Boolean(ep.recap),
    }));
  } finally {
    clearTimeout(timeout);
  }
}

export function buildFallbackEpisodes(count: number): EpisodeMetadata[] {
  const total = Math.max(1, Math.min(48, count || 12));
  return Array.from({ length: total }, (_, idx) => ({
    number: idx + 1,
    title: `Episode ${idx + 1}`,
    filler: false,
    recap: false,
  }));
}
