import { useEffect, useMemo, useState } from 'react';
import { Filter, Loader2, Play, RotateCcw, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import {
  getDisplayTitle,
  type AnimeEntry,
  type ScheduleDay,
  type TitleLang,
} from '../data/catalog';
import { apiSearchAnime, type ScheduleSlot, type SearchFilters } from '../data/apiClient';
import { SakugaButton, SakugaIcon, SakugaProgress, SakugaTabs, SakugaWordArt } from './SakugaControls';

interface CatalogSearchViewProps {
  mode: 'search' | 'schedule';
  initialFilters?: SearchFilters & { _seq?: number };
  scheduleDays: Record<ScheduleDay, ScheduleSlot[]>;
  lang: TitleLang;
  onWatch: (anime: AnimeEntry) => void;
}

const ALL_DAYS: ScheduleDay[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const FORMATS = ['ALL', 'TV', 'MOVIE', 'OVA', 'ONA', 'SPECIAL'];
const GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Horror',
  'Mahou Shoujo',
  'Mecha',
  'Music',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
  'Supernatural',
  'Thriller',
];
const RATING_OPTIONS = [
  { value: 0, label: 'Any' },
  { value: 9, label: '9+' },
  { value: 8, label: '8+' },
  { value: 7, label: '7+' },
  { value: 6, label: '6+' },
  { value: 5, label: '5+' },
];
const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Status' },
  { value: 'RELEASING', label: 'Airing' },
  { value: 'FINISHED', label: 'Finished' },
  { value: 'NOT_YET_RELEASED', label: 'Upcoming' },
];
const SEASON_OPTIONS = [
  { value: 'ALL', label: 'Any Season' },
  { value: 'WINTER', label: 'Winter' },
  { value: 'SPRING', label: 'Spring' },
  { value: 'SUMMER', label: 'Summer' },
  { value: 'FALL', label: 'Fall' },
];
const YEAR_OPTIONS = Array.from({ length: 2026 - 1990 + 1 }, (_, i) => 2026 - i);
const SORTS = [
  { id: 'POPULAR', label: 'Most Popular' },
  { id: 'TRENDING', label: 'Trending Now' },
  { id: 'SCORE', label: 'Highest Rated' },
  { id: 'NEWEST', label: 'Newest' },
  { id: 'TITLE', label: 'Title A–Z' },
];

export default function CatalogSearchView({
  mode,
  initialFilters,
  scheduleDays,
  lang,
  onWatch,
}: CatalogSearchViewProps) {
  const [query, setQuery] = useState(initialFilters?.q ?? '');
  const [format, setFormat] = useState(initialFilters?.format ?? 'ALL');
  const [selectedGenres, setSelectedGenres] = useState<string[]>(() => {
    const base: string[] = [];
    if (initialFilters?.genre && initialFilters.genre !== 'ALL') base.push(initialFilters.genre);
    if (initialFilters?.genres) base.push(...initialFilters.genres);
    return Array.from(new Set(base));
  });
  const [minScore, setMinScore] = useState<number>(initialFilters?.minScore ?? 0);
  const [status, setStatus] = useState(initialFilters?.status ?? 'ALL');
  const [year, setYear] = useState<number>(initialFilters?.year ?? 0);
  const [season, setSeason] = useState(initialFilters?.season ?? 'ALL');
  const [sort, setSort] = useState(initialFilters?.sort ?? 'POPULAR');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<AnimeEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [showProgress, setShowProgress] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('anilist+sqlite');

  const [activeDay, setActiveDay] = useState<ScheduleDay>(() => {
    return (['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as ScheduleDay[])[new Date().getDay()];
  });

  // Apply external filter handoff (e.g. from Global Search modal or Splash)
  useEffect(() => {
    if (!initialFilters?._seq) return;
    setQuery(initialFilters.q ?? '');
    setFormat(initialFilters.format ?? 'ALL');
    const nextGenres: string[] = [];
    if (initialFilters.genre && initialFilters.genre !== 'ALL') nextGenres.push(initialFilters.genre);
    if (initialFilters.genres) nextGenres.push(...initialFilters.genres);
    setSelectedGenres(Array.from(new Set(nextGenres)));
    setMinScore(initialFilters.minScore ?? 0);
    setStatus(initialFilters.status ?? 'ALL');
    setYear(initialFilters.year ?? 0);
    setSeason(initialFilters.season ?? 'ALL');
    setSort(initialFilters.sort ?? 'POPULAR');
    setPage(1);
  }, [initialFilters]);

  const genresKey = selectedGenres.join(',');

  useEffect(() => {
    if (mode !== 'search') return;
    let alive = true;
    let hideTimer = 0;
    setLoading(true);
    setShowProgress(true);
    setLoadProgress(0.28);

    const timer = window.setTimeout(() => {
      setLoadProgress(0.72);
      apiSearchAnime({
        q: query,
        format,
        genres: selectedGenres,
        minScore: minScore > 0 ? minScore : undefined,
        status,
        year: year > 0 ? year : undefined,
        season: season !== 'ALL' ? season : undefined,
        sort,
        page,
        perPage: 18,
      }).then((res) => {
        if (!alive) return;
        setItems((prev) => (page === 1 ? res.items : [...prev, ...res.items]));
        setTotal(res.pageInfo.total);
        setHasNextPage(res.pageInfo.hasNextPage);
        setSourceLabel(res.source);
        setLoading(false);
        setLoadProgress(1);
        hideTimer = window.setTimeout(() => {
          if (alive) setShowProgress(false);
        }, 850);
      });
    }, 220);

    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.clearTimeout(hideTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, query, format, genresKey, minScore, status, year, season, sort, page]);

  const toggleGenre = (genreName: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genreName) ? prev.filter((g) => g !== genreName) : [...prev, genreName],
    );
    setPage(1);
  };

  const resetAllFilters = () => {
    setQuery('');
    setFormat('ALL');
    setSelectedGenres([]);
    setMinScore(0);
    setStatus('ALL');
    setYear(0);
    setSeason('ALL');
    setSort('POPULAR');
    setPage(1);
  };

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (query.trim()) count += 1;
    if (format !== 'ALL') count += 1;
    count += selectedGenres.length;
    if (minScore > 0) count += 1;
    if (status !== 'ALL') count += 1;
    if (year > 0) count += 1;
    if (season !== 'ALL') count += 1;
    return count;
  }, [query, format, selectedGenres, minScore, status, year, season]);

  if (mode === 'schedule') {
    const dayList = scheduleDays[activeDay] || [];
    return (
      <div className="watch-wrap">
        <div className="section-hdr">
          <div>
            <h1 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <SakugaIcon name="schedule" size={22} color="var(--primary)" /> Weekly Simulcast Schedule (Live AniList DB)
              <SakugaWordArt word="kachi" width={62} tone="lime" rotate={-6} opacity={0.8} />
            </h1>
            <div className="hud-underline">
              <i /><i /><i />
            </div>
          </div>
          <span className="meta-badge">{dayList.length} AIRING ON {activeDay}</span>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 22 }}>
          {ALL_DAYS.map((day) => (
            <button
              key={day}
              type="button"
              className={`day-btn chamfer-sm ${activeDay === day ? 'is-active' : ''}`}
              style={{ minWidth: 74, padding: '9px 14px' }}
              onClick={() => setActiveDay(day)}
            >
              {day} ({(scheduleDays[day] || []).length})
            </button>
          ))}
        </div>

        <div className="hud-panel">
          <span className="hud-corner-tl" />
          <span className="hud-corner-br" />
          {dayList.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--zinc)' }}>
              No airing episodes scheduled for {activeDay} in the current 7-day AniList window.
            </div>
          ) : (
            <div className="trend-list">
              {dayList.map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  className="sched-row"
                  style={{ padding: '12px 14px' }}
                  onClick={() => onWatch(slot.anime)}
                >
                  <span className="sched-time" style={{ fontSize: 13 }}>{slot.airingTime}</span>
                  <img
                    src={slot.anime.coverImage}
                    alt=""
                    style={{ width: 42, height: 58, objectFit: 'cover', borderRadius: 5 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14.5 }} data-anime-title>
                      {getDisplayTitle(slot.anime, lang)}
                    </div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--muted)' }}>
                      EP {slot.episode} · {slot.anime.format} · ★ {slot.anime.score.toFixed(1)} · {slot.anime.studio}
                    </div>
                  </div>
                  <span className="signin-btn chamfer-sm" style={{ padding: '7px 12px', fontSize: 11 }}>
                    OPEN
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="watch-wrap">
      <div className="section-hdr">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 className="section-title">Anime Database Search</h1>
            <SakugaWordArt word="shu" width={68} tone="lime" rotate={-7} opacity={0.82} />
          </div>
          <div className="hud-underline">
            <i /><i /><i />
          </div>
        </div>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--primary)', fontWeight: 800 }}>
          {loading ? 'QUERYING DB...' : `${total.toLocaleString()} TITLES · ${sourceLabel.toUpperCase()}`}
        </span>
      </div>

      {/* Dynamic Global Filter Deck */}
      <section className="hud-panel has-sakuga-fx filter-deck" style={{ marginBottom: 22 }}>
        <span className="hud-corner-tl" />
        <span className="hud-corner-br" />

        {/* Row 1: Live Search Box + Sort */}
        <div className="filter-top-row">
          <div className="splash-search-box" style={{ flex: 1, minWidth: 240, padding: '7px 12px' }}>
            {loading ? (
              <Loader2 size={16} color="var(--primary)" className="spin" />
            ) : (
              <Search size={16} color="var(--primary)" />
            )}
            <input
              type="text"
              className="splash-search-input"
              placeholder="Search any anime by title, studio, or keyword (e.g. Frieren, Steins;Gate, MAPPA)..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
            {query && (
              <button
                type="button"
                className="icon-btn"
                style={{ width: 26, height: 26 }}
                aria-label="Clear search text"
                onClick={() => {
                  setQuery('');
                  setPage(1);
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="filter-field-inline">
            <label htmlFor="db-sort" className="filter-label">
              <SlidersHorizontal size={12} /> SORT
            </label>
            <select
              id="db-sort"
              aria-label="Sort results"
              className="manga-select"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Type + Min Rating + Status + Season + Year */}
        <div className="filter-controls-grid">
          <div className="filter-field">
            <span className="filter-label">TYPE</span>
            <SakugaTabs
              label="Anime type filter"
              compact
              value={format}
              options={FORMATS.map((f) => ({ value: f, label: f }))}
              onChange={(val) => {
                setFormat(val);
                setPage(1);
              }}
            />
          </div>

          <div className="filter-field">
            <span className="filter-label">
              <Star size={11} /> MIN RATING
            </span>
            <div className="pill-tabs" role="group" aria-label="Minimum rating filter">
              {RATING_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`pill-tab ${minScore === opt.value ? 'is-active' : ''}`}
                  onClick={() => {
                    setMinScore(opt.value);
                    setPage(1);
                  }}
                >
                  {opt.value > 0 ? `★ ${opt.label}` : opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="filter-select-row">
            <div className="filter-field">
              <label htmlFor="db-status" className="filter-label">STATUS</label>
              <select
                id="db-status"
                className="manga-select"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-field">
              <label htmlFor="db-season" className="filter-label">SEASON</label>
              <select
                id="db-season"
                className="manga-select"
                value={season}
                onChange={(e) => {
                  setSeason(e.target.value);
                  setPage(1);
                }}
              >
                {SEASON_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-field">
              <label htmlFor="db-year" className="filter-label">YEAR</label>
              <select
                id="db-year"
                className="manga-select"
                value={year}
                onChange={(e) => {
                  setYear(Number(e.target.value));
                  setPage(1);
                }}
              >
                <option value={0}>Any Year</option>
                {YEAR_OPTIONS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Row 3: Dynamic Multi-Genre Chip Selector */}
        <div className="filter-field">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="filter-label">
              <Filter size={11} /> GENRES {selectedGenres.length > 0 ? `(${selectedGenres.length} SELECTED)` : '(MULTI-SELECT)'}
            </span>
            {selectedGenres.length > 0 && (
              <button
                type="button"
                className="filter-clear-link"
                onClick={() => {
                  setSelectedGenres([]);
                  setPage(1);
                }}
              >
                Clear genres
              </button>
            )}
          </div>
          <div className="genre-chip-grid" role="group" aria-label="Filter by genres">
            {GENRES.map((g) => {
              const active = selectedGenres.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  className={`genre-chip ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => toggleGenre(g)}
                >
                  {g}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 4: Active Filter Pills + One-Click Reset */}
        {activeFilterCount > 0 && (
          <div className="active-filters-row">
            <span className="filter-label" style={{ marginRight: 4 }}>ACTIVE:</span>
            {query.trim() && (
              <button type="button" className="active-filter-pill" onClick={() => { setQuery(''); setPage(1); }}>
                “{query.trim()}” <X size={11} />
              </button>
            )}
            {format !== 'ALL' && (
              <button type="button" className="active-filter-pill" onClick={() => { setFormat('ALL'); setPage(1); }}>
                Type: {format} <X size={11} />
              </button>
            )}
            {minScore > 0 && (
              <button type="button" className="active-filter-pill" onClick={() => { setMinScore(0); setPage(1); }}>
                Rating: ★ {minScore}+ <X size={11} />
              </button>
            )}
            {status !== 'ALL' && (
              <button type="button" className="active-filter-pill" onClick={() => { setStatus('ALL'); setPage(1); }}>
                Status: {STATUS_OPTIONS.find((s) => s.value === status)?.label || status} <X size={11} />
              </button>
            )}
            {season !== 'ALL' && (
              <button type="button" className="active-filter-pill" onClick={() => { setSeason('ALL'); setPage(1); }}>
                Season: {season} <X size={11} />
              </button>
            )}
            {year > 0 && (
              <button type="button" className="active-filter-pill" onClick={() => { setYear(0); setPage(1); }}>
                Year: {year} <X size={11} />
              </button>
            )}
            {selectedGenres.map((g) => (
              <button key={g} type="button" className="active-filter-pill" onClick={() => toggleGenre(g)}>
                {g} <X size={11} />
              </button>
            ))}
            <button
              type="button"
              className="btn-dark-outline"
              style={{ marginLeft: 'auto', padding: '4px 10px', fontSize: 11 }}
              onClick={resetAllFilters}
            >
              <RotateCcw size={12} /> Reset All
            </button>
          </div>
        )}
      </section>

      {showProgress && (
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
          <SakugaProgress label="Querying AniList catalog" value={loadProgress} width={300} />
        </div>
      )}

      {!loading && items.length === 0 ? (
        <section className="hud-panel" style={{ textAlign: 'center', padding: '42px 20px' }}>
          <span className="hud-corner-tl" />
          <span className="hud-corner-br" />
          <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 6 }}>No matching anime found</div>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--muted)' }}>
            Try loosening your type, genre, or minimum rating filters.
          </p>
          {activeFilterCount > 0 && (
            <SakugaButton compact onClick={resetAllFilters}>
              <RotateCcw size={13} /> Reset Filters
            </SakugaButton>
          )}
        </section>
      ) : (
        <div className="anime-grid">
          {items.map((item) => {
            const title = getDisplayTitle(item, lang);
            return (
              <button key={item.id} type="button" className="anime-card" onClick={() => onWatch(item)}>
                <div className="anime-poster-wrap">
                  <img src={item.coverImage} alt={title} className="anime-poster" loading="lazy" />
                  <div className="poster-top-badges">
                    <span className="poster-chip is-star">★ {item.score.toFixed(1)}</span>
                    <span className="poster-chip">{item.format}</span>
                  </div>
                  <div className="poster-bottom-bar">
                    <span>SUB {item.episodesSub}</span>
                    <span>DUB {item.episodesDub}</span>
                    <span>/{item.episodesTotal ?? '?'}</span>
                  </div>
                  <div className="poster-play-hover">
                    <span className="play-orb">
                      <Play size={18} fill="currentColor" />
                    </span>
                  </div>
                </div>
                <div className="anime-card-title" data-anime-title>
                  <span className="live-dot" />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</span>
                </div>
                <div className="anime-card-meta">
                  {item.studio} · {item.year}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {hasNextPage && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 28 }}>
          <SakugaButton disabled={loading} onClick={() => setPage((p) => p + 1)}>
            <SakugaIcon name="burst" size={15} color="var(--primary)" />
            {loading ? 'Loading...' : 'Load More Anime →'}
          </SakugaButton>
        </div>
      )}
    </div>
  );
}
