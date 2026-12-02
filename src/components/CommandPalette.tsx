import { useEffect, useRef, useState } from 'react';
import { Flame, Loader2, Search, X } from 'lucide-react';
import { getDisplayTitle, type AnimeEntry, type TitleLang } from '../data/catalog';
import { apiSearchAnime, type WatchlistRecord } from '../data/apiClient';

interface CommandPaletteProps {
  open: boolean;
  initialTab?: 'ANIME' | 'WATCHLIST';
  trending: AnimeEntry[];
  watchlist: WatchlistRecord[];
  lang: TitleLang;
  onClose: () => void;
  onSelect: (anime: AnimeEntry) => void;
  onSelectById: (id: number) => void;
}

export default function CommandPalette({
  open,
  initialTab = 'ANIME',
  trending,
  watchlist,
  lang,
  onClose,
  onSelect,
  onSelectById,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'ANIME' | 'WATCHLIST'>(initialTab);
  const [results, setResults] = useState<AnimeEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setQuery('');
    setResults([]);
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
    if (!query.trim()) {
      setResults([]);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      apiSearchAnime({ q: query.trim(), perPage: 8 }).then((res) => {
        if (!alive) return;
        setResults(res.items);
        setLoading(false);
      });
    }, 240);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, tab, query]);

  if (!open) return null;

  const animeList = query.trim() ? results : trending.slice(0, 6);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick search command palette"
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
            placeholder="Search entire AniList database..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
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
              : query.trim()
                ? loading
                  ? 'SEARCHING ANILIST...'
                  : `DATABASE MATCHES (${animeList.length})`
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
              No database results found for “{query}”.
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
                    ★ {item.score.toFixed(1)} · {item.format} · {item.year} · {item.studio}
                  </div>
                </div>
                <span className="kbd">ENTER</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
