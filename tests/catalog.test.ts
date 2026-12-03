import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CATALOG,
  filterCatalog,
  formatTimecode,
  getDisplayTitle,
  getScheduleForDay,
  getTrendingByPeriod,
} from '../src/data/catalog';
import { classifySakugaRole } from '../src/data/sakugaDirector';

describe('KuroStream Catalog Engine', () => {
  it('switches cleanly between EN and JP titles', () => {
    const frieren = FALLBACK_CATALOG[0];
    expect(getDisplayTitle(frieren, 'EN')).toContain('Frieren');
    expect(getDisplayTitle(frieren, 'JP')).toBe('Sousou no Frieren');
  });

  it('filters by query, format, genre, and sub/dub availability', () => {
    const cyberpunk = filterCatalog(FALLBACK_CATALOG, { query: 'lain' });
    expect(cyberpunk).toHaveLength(1);
    expect(cyberpunk[0].titleEn).toBe('Serial Experiments Lain');

    const upcoming = filterCatalog(FALLBACK_CATALOG, { subFilter: 'DUB' });
    expect(upcoming.every((i) => i.episodesDub > 0)).toBe(true);

    const sciFi = filterCatalog(FALLBACK_CATALOG, { genre: 'Sci-Fi' });
    expect(sciFi.length).toBeGreaterThanOrEqual(4);

    const highRatedAction = filterCatalog(FALLBACK_CATALOG, {
      format: 'TV',
      genres: ['Action', 'Sci-Fi'],
      minScore: 8.5,
      sort: 'SCORE',
    });
    expect(highRatedAction.every((i) => i.format === 'TV' && i.score >= 8.5)).toBe(true);
    expect(highRatedAction.every((i) => i.genres.includes('Action') && i.genres.includes('Sci-Fi'))).toBe(true);
    for (let i = 1; i < highRatedAction.length; i++) {
      expect(highRatedAction[i - 1].score).toBeGreaterThanOrEqual(highRatedAction[i].score);
    }
  });

  it('ranks top trending entries across DAY, WEEK, and MONTH periods', () => {
    const day = getTrendingByPeriod(FALLBACK_CATALOG, 'DAY');
    const week = getTrendingByPeriod(FALLBACK_CATALOG, 'WEEK');
    const month = getTrendingByPeriod(FALLBACK_CATALOG, 'MONTH');
    expect(day).toHaveLength(10);
    expect(week[0].score).toBeGreaterThanOrEqual(week[9].score);
    expect(month[0].episodesSub).toBeGreaterThanOrEqual(month[9].episodesSub);
  });

  it('groups airing schedule chronologically per day', () => {
    const tue = getScheduleForDay(FALLBACK_CATALOG, 'TUE');
    expect(tue.length).toBeGreaterThan(0);
    for (let i = 1; i < tue.length; i++) {
      expect(tue[i].airingTime >= tue[i - 1].airingTime).toBe(true);
    }
  });

  it('formats player timecodes accurately', () => {
    expect(formatTimecode(0)).toBe('00:00');
    expect(formatTimecode(65)).toBe('01:05');
    expect(formatTimecode(1425)).toBe('23:45');
    expect(formatTimecode(-5)).toBe('00:00');
  });

  it('maps KuroStream UI elements to bespoke Sakuga VFX choreography roles', () => {
    const fakeEl = (classes: string[], role?: string) =>
      ({
        dataset: role ? { sakuga: role } : {},
        classList: { contains: (c: string) => classes.includes(c) },
      }) as unknown as HTMLElement;

    expect(classifySakugaRole(fakeEl(['brand-wordmark']))).toBe('brand');
    expect(classifySakugaRole(fakeEl(['anime-card']))).toBe('card');
    expect(classifySakugaRole(fakeEl(['trend-row']))).toBe('row');
    expect(classifySakugaRole(fakeEl(['ep-detail-row']))).toBe('episode');
    expect(classifySakugaRole(fakeEl(['sb-btn']))).toBe('sidebar');
    expect(classifySakugaRole(fakeEl(['btn-lime-solid']))).toBe('primary');
    expect(classifySakugaRole(fakeEl(['icon-btn'], 'frost'))).toBe('frost');
    expect(classifySakugaRole(fakeEl(['icon-btn'], 'theme'))).toBe('theme');
    expect(classifySakugaRole(fakeEl(['sb-btn'], 'dice'))).toBe('dice');
    expect(classifySakugaRole(fakeEl(['btn-dark-outline']))).toBe('secondary');
  });
});
