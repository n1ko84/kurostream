import { useEffect, useState } from 'react';
import { Loader2, Play, Search } from 'lucide-react';
import {
  getDisplayTitle,
  type AnimeEntry,
  type ScheduleDay,
  type TitleLang,
} from '../data/catalog';
import { apiSearchAnime, type ScheduleSlot } from '../data/apiClient';
import { SakugaButton, SakugaIcon, SakugaProgress, SakugaTabs, SakugaWordArt } from './SakugaControls';

interface CatalogSearchViewProps {
  mode: 'search' | 'schedule';
  initialQuery?: string;
  scheduleDays: Record<ScheduleDay, ScheduleSlot[]>;
  lang: TitleLang;
  onWatch: (anime: AnimeEntry) => void;
}

const ALL_DAYS: ScheduleDay[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const FORMATS = ['ALL', 'TV', 'ONA', 'MOVIE', 'OVA'];
const GENRES = [
  'ALL',
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Horror',
  'Mecha',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Supernatural',
  'Thriller',
];
const SORTS = [
  { id: 'POPULAR', label: 'Most Popular' },
  { id: 'TRENDING', label: 'Trending Now' },
  { id: 'SCORE', label: 'Highest Rated' },
  { id: 'NEWEST', label: 'Newest' },
];

export default function CatalogSearchView({
  mode,
  initialQuery = '',
  scheduleDays,
  lang,
  onWatch,
}: CatalogSearchViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [format, setFormat] = useState('ALL');
  const [genre, setGenre] = useState('ALL');
  const [sort, setSort] = useState('POPULAR');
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

  useEffect(() => {
    setQuery(initialQuery);
    setPage(1);
  }, [initialQuery]);

  useEffect(() => {
    if (mode !== 'search') return;
    let alive = true;
    let hideTimer = 0;
    setLoading(true);
    setShowProgress(true);
    setLoadProgress(0.28);
    const timer = window.setTimeout(() => {
      setLoadProgress(0.72);
      apiSearchAnime({ q: query, format, genre, sort, page, perPage: 18 }).then((res) => {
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
    }, 240);

    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.clearTimeout(hideTimer);
    };
  }, [mode, query, format, genre, sort, page]);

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
            <h1 className="section-title">Anime Database Explorer</h1>
            <SakugaWordArt word="shu" width={68} tone="lime" rotate={-7} opacity={0.82} />
          </div>
          <div className="hud-underline">
            <i /><i /><i />
          </div>
        </div>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--primary)' }}>
          {loading ? 'QUERYING DB...' : `${total.toLocaleString()} TITLES · ${sourceLabel.toUpperCase()}`}
        </span>
      </div>

      <section className="hud-panel has-sakuga-fx" style={{ marginBottom: 22 }}>
        <span className="hud-corner-tl" />
        <span className="hud-corner-br" />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="splash-search-box" style={{ flex: 1, minWidth: 240, padding: '6px 12px' }}>
            {loading ? <Loader2 size={16} color="var(--primary)" className="spin" /> : <Search size={16} color="var(--primary)" />}
            <input
              type="text"
              className="splash-search-input"
              placeholder="Search any anime in the AniList database (e.g. Steins;Gate, Monster, Naruto)..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <SakugaTabs
            label="Anime format filter"
            compact
            value={format}
            options={FORMATS.map((f) => ({ value: f, label: f }))}
            onChange={(val) => {
              setFormat(val);
              setPage(1);
            }}
          />

          <select
            aria-label="Filter by genre"
            className="manga-select"
            value={genre}
            onChange={(e) => {
              setGenre(e.target.value);
              setPage(1);
            }}
          >
            {GENRES.map((g) => (
              <option key={g} value={g}>
                Genre: {g}
              </option>
            ))}
          </select>

          <select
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
                Sort: {s.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {showProgress && (
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
          <SakugaProgress label="Querying AniList catalog" value={loadProgress} width={300} />
        </div>
      )}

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
