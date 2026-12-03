import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Flame, Loader2, RotateCcw, Search, X } from 'lucide-react';
import { getDisplayTitle, type AnimeEntry, type TitleLang } from '../data/catalog';
import { apiSearchAnime, type SearchFilters, type WatchlistRecord } from '../data/apiClient';

interface CommandPaletteProps {
  open: boolean;
  initialTab?: 'ANIME' | 'WATCHLIST';
  trending: AnimeEntry[];
  watchlist: WatchlistRecord[];
  lang: TitleLang;
  onClose: () => void;
  onSelect: (anime: AnimeEntry) => void;
  onSelectById: (id: number) => void;
  onExploreDatabase: (filters: SearchFilters) => void;
}

const QUICK_FORMATS = ['ALL', 'TV', 'MOVIE', 'OVA', 'ONA', 'SPECIAL'];
const QUICK_GENRES = [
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
  'Sports',
  'Supernatural',
  'Thriller',
];
const QUICK_RATINGS = [
  { value: 0, label: 'Any Rating' },
  { value: 9, label: '★ 9.0+' },
  { value: 8, label: '★ 8.0+' },
  { value: 7, label: '★ 7.0+' },
  { value: 6, label: '★ 6.0+' },
  { value: 5, label: '★ 5.0+' },
];

export default function CommandPalette({
  open,
  initialTab = 'ANIME',
  trending,
  watchlist,
  lang,
  onClose,
  onSelect,
  onSelectById,
  onExploreDatabase,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState('ALL');
  const [genre, setGenre] = useState('ALL');
  const [minScore, setMinScore] = useState(0);
  const [tab, setTab] = useState<'ANIME' | 'WATCHLIST'>(initialTab);
  const [results, setResults] = useState<AnimeEntry[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const hasActiveFilter = Boolean(query.trim() || format !== 'ALL' || genre !== 'ALL' || minScore > 0);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setQuery('');
    setFormat('ALL');
    setGenre('ALL');
    setMinScore(0);
    setResults([]);
    setTotalMatches(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, initialTab, onClose]);

  useEffect(() => {
    if (!open || tab !== 'ANIME') return;
    if (!hasActiveFilter) {
      setResults([]);
      setTotalMatches(0);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      apiSearchAnime({
        q: query.trim() || undefined,
        format,
        genres: genre !== 'ALL' ? [genre] : undefined,
        minScore: minScore > 0 ? minScore : undefined,
        sort: minScore > 0 && !query.trim() ? 'SCORE' : 'POPULAR',
        perPage: 10,
      }).then((res) => {
        if (!alive) return;
        setResults(res.items);
        setTotalMatches(res.pageInfo.total);
        setLoading(false);
      });
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, tab, query, format, genre, minScore, hasActiveFilter]);

  if (!open) return null;

  const animeList = hasActiveFilter ? results : trending.slice(0, 6);

  const handleOpenFullExplorer = () => {
    onExploreDatabase({
      q: query.trim(),
      format,
      genres: genre !== 'ALL' ? [genre] : [],
      minScore: minScore > 0 ? minScore : undefined,
    });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Global anime database search"
      onClick={onClose}
    >
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-input-row">
          {loading ? (
            <Loader2 size={18} color="var(--primary)" className="spin" />
          ) : (
            <Search size={18} color="var(--primary)" />
          )}
          <input
            ref={inputRef}
            type="text"
            className="splash-search-input"
            placeholder="Search anime database by title, type, genre, or rating..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && tab === 'ANIME') {
                e.preventDefault();
                handleOpenFullExplorer();
              }
            }}
          />
          <div className="pill-tabs">
            {(['ANIME', 'WATCHLIST'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`pill-tab ${tab === t ? 'is-active' : ''}`}
                onClick={() => setTab(t)}
              >
                {t}
                {t === 'WATCHLIST' ? ` (${watchlist.length})` : ''}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            onClick={onClose}
            aria-label="Close search"
          >
            <X size={15} />
          </button>
        </div>

        {/* Dynamic Type / Genre / Rating Filter Bar */}
        {tab === 'ANIME' && (
          <div className="cmd-filter-bar">
            <select
              aria-label="Quick filter by type"
              className="manga-select"
              style={{ padding: '5px 8px', fontSize: 11.5 }}
              value={format}
              onChange={(e) => setFormat(e.target.value)}
            >
              {QUICK_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f === 'ALL' ? 'Type: All' : `Type: ${f}`}
                </option>
              ))}
            </select>

            <select
              aria-label="Quick filter by genre"
              className="manga-select"
              style={{ padding: '5px 8px', fontSize: 11.5 }}
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
            >
              {QUICK_GENRES.map((g) => (
                <option key={g} value={g}>
                  {g === 'ALL' ? 'Genre: All' : g}
                </option>
              ))}
            </select>

            <select
              aria-label="Quick filter by minimum rating"
              className="manga-select"
              style={{ padding: '5px 8px', fontSize: 11.5 }}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
            >
              {QUICK_RATINGS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>

            {hasActiveFilter && (
              <button
                type="button"
                className="btn-dark-outline"
                style={{ padding: '5px 9px', fontSize: 11, marginLeft: 'auto' }}
                onClick={() => {
                  setQuery('');
                  setFormat('ALL');
                  setGenre('ALL');
                  setMinScore(0);
                }}
              >
                <RotateCcw size={11} /> Clear
              </button>
            )}
          </div>
        )}

        <div className="cmd-results">
          <div
            style={{
              padding: '4px 10px 6px',
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              fontWeight: 800,
              color: 'var(--gray)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Flame size={12} color="var(--primary)" />
            {tab === 'WATCHLIST'
              ? 'SAVED WATCHLIST (SQLITE)'
              : hasActiveFilter
                ? loading
                  ? 'QUERYING DATABASE...'
                  : `DATABASE MATCHES (${totalMatches.toLocaleString()})`
                : 'TRENDING NOW'}
          </div>

          {tab === 'WATCHLIST' ? (
            watchlist.length === 0 ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--zinc)', fontSize: 13 }}>
                No titles bookmarked yet — open any show and click Add Watchlist.
              </div>
            ) : (
              watchlist.map((w, idx) => (
                <button
                  key={w.animeId}
                  type="button"
                  className="cmd-row"
                  onClick={() => {
                    onSelectById(w.animeId);
                    onClose();
                  }}
                >
                  <span className="cmd-num">{String(idx + 1).padStart(2, '0')}</span>
                  {w.coverImage && (
                    <img
                      src={w.coverImage}
                      alt=""
                      style={{ width: 34, height: 48, objectFit: 'cover', borderRadius: 5, flexShrink: 0 }}
                    />
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{w.titleEn}</div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--zinc)' }}>
                      {w.status} · EP {w.progressEp}
                    </div>
                  </div>
                  <span className="kbd">OPEN</span>
                </button>
              ))
            )
          ) : animeList.length === 0 && !loading ? (
            <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--zinc)', fontSize: 13 }}>
              No database matches for the selected filters.
            </div>
          ) : (
            animeList.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className="cmd-row"
                onClick={() => {
                  onSelect(item);
                  onClose();
                }}
              >
                <span className="cmd-num">{String(idx + 1).padStart(2, '0')}</span>
                <img
                  src={item.coverImage}
                  alt=""
                  style={{ width: 34, height: 48, objectFit: 'cover', borderRadius: 5, flexShrink: 0 }}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: 13.5,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {getDisplayTitle(item, lang)}
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--zinc)' }}>
                    ★ {item.score.toFixed(1)} · {item.format} · {item.year} · {item.genres.slice(0, 2).join(', ')}
                  </div>
                </div>
                <span className="kbd">WATCH</span>
              </button>
            ))
          )}
        </div>

        {tab === 'ANIME' && (
          <div className="cmd-footer">
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--muted)' }}>
              Press Enter to view all results with multi-genre &amp; season filters
            </span>
            <button
              type="button"
              className="btn-lime-solid"
              style={{ padding: '6px 12px', fontSize: 11.5 }}
              onClick={handleOpenFullExplorer}
            >
              Open Database Search <ArrowRight size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
