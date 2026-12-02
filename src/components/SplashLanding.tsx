import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Cpu,
  Filter,
  Layers,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { getDisplayTitle, type AnimeEntry, type TitleLang } from '../data/catalog';
import { apiSearchAnime } from '../data/apiClient';
import {
  SakugaButton,
  SakugaIcon,
  SakugaTooltip,
  SakugaWordArt,
  type ThemeMode,
} from './SakugaControls';

interface SplashLandingProps {
  catalog: AnimeEntry[];
  lang: TitleLang;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onEnterPortal: () => void;
  onOpenSchedule: () => void;
  onOpenSearch: (query?: string) => void;
  onSelectAnime: (anime: AnimeEntry) => void;
}

const SUGGESTIONS = ['Frieren', 'Steins;Gate', 'Jujutsu Kaisen', 'Lain', 'Cowboy Bebop'];

export default function SplashLanding({
  catalog,
  lang,
  theme,
  onToggleTheme,
  onEnterPortal,
  onOpenSchedule,
  onOpenSearch,
  onSelectAnime,
}: SplashLandingProps) {
  const [query, setQuery] = useState('');
  const [quickHits, setQuickHits] = useState<AnimeEntry[]>([]);

  useEffect(() => {
    if (!query.trim()) {
      setQuickHits([]);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      apiSearchAnime({ q: query.trim(), perPage: 6 }).then((res) => {
        if (alive) setQuickHits(res.items.slice(0, 4));
      });
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const featured3 = catalog.slice(0, 3);
  const mosaic12 = catalog.slice(0, 12);

  return (
    <div className="splash-page">
      <button
        type="button"
        data-sakuga="theme"
        className="btn-dark-outline splash-theme-float"
        onClick={onToggleTheme}
        title={theme === 'dark' ? 'Switch to Light Manga Mode' : 'Switch to Dark Manga Mode'}
        aria-label={theme === 'dark' ? 'Switch to Light Manga Mode' : 'Switch to Dark Manga Mode'}
        aria-pressed={theme === 'dark'}
      >
        {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        <span>{theme === 'dark' ? 'LIGHT' : 'DARK'}</span>
      </button>

      {/* Above-the-Fold Hero Splash */}
      <section className="splash-hero">
        <div className="splash-bg-collage" aria-hidden="true">
          {catalog.slice(0, 12).map((item) => (
            <img key={item.id} src={item.coverImage} alt="" />
          ))}
        </div>
        <div className="splash-vignette" aria-hidden="true" />

        <div className="splash-hero-inner">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="brand-wordmark"
              style={{ fontSize: 44 }}
              onClick={onEnterPortal}
            >
              <span className="w-accent">KURO:</span>
              <span>STREAM</span>
              <span className="w-spark">✦</span>
            </button>
            <SakugaWordArt word="don" width={88} tone="lime" rotate={-8} opacity={0.92} />
          </div>

          <h1 className="splash-h1">ISSUE #01 — MANGA COMIC ANIME &amp; MEDIA PORTAL</h1>

          <div className="splash-search-wrap">
            <form
              className="splash-search-box"
              onSubmit={(e) => {
                e.preventDefault();
                onOpenSearch(query);
              }}
            >
              <Search size={18} color="var(--fg)" />
              <input
                type="text"
                className="splash-search-input"
                placeholder="Search anime, studio, or genre..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search anime catalog"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  style={{ border: 'none', background: 'transparent', color: 'var(--muted)', cursor: 'pointer', display: 'grid' }}
                  aria-label="Clear search"
                >
                  <X size={16} />
                </button>
              )}
              <button type="submit" className="splash-filter-btn">
                Filter <Filter size={14} />
              </button>
            </form>

            {query.trim().length > 0 && (
              <div className="splash-dropdown">
                {quickHits.length === 0 ? (
                  <div style={{ padding: '14px 16px', color: 'var(--muted)', fontSize: 13 }}>
                    No direct catalog match for “{query}”. Press Enter to search all filters.
                  </div>
                ) : (
                  <>
                    {quickHits.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="splash-drop-item"
                        onClick={() => onSelectAnime(item)}
                      >
                        <img src={item.coverImage} alt="" />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {getDisplayTitle(item, lang)}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--muted)', fontFamily: 'var(--font-mono)' }}>
                            {item.format} · {item.year} · ★ {item.score.toFixed(1)} · {item.studio}
                          </div>
                        </div>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="splash-drop-item"
                      style={{ justifyContent: 'center', color: 'var(--primary)', fontWeight: 700, borderBottom: 'none' }}
                      onClick={() => onOpenSearch(query)}
                    >
                      View All Results →
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="splash-suggestions">
            <span>Suggestion:</span>
            {SUGGESTIONS.map((term) => (
              <button
                key={term}
                type="button"
                className="splash-sugg-btn"
                onClick={() => setQuery(term)}
              >
                {term}
              </button>
            ))}
            <SakugaTooltip
              text="Press ⌘S or Ctrl+K anywhere in KuroStream to search AniList or open your Watchlist."
              label="Search shortcut help"
            />
          </div>

          <div className="splash-cta-row" style={{ alignItems: 'center' }}>
            <SakugaButton onClick={onEnterPortal}>
              <SakugaIcon name="play" size={16} color="var(--primary)" /> Enter Portal
            </SakugaButton>
            <SakugaButton variant="secondary" onClick={onOpenSchedule}>
              <SakugaIcon name="schedule" size={16} /> View Schedule
            </SakugaButton>
          </div>
        </div>
      </section>

      {/* Section 2: About */}
      <section className="splash-section">
        <div>
          <h2 className="eyebrow">ABOUT KURO:STREAM</h2>
          <p className="splash-lead">
            Inked like a Shonen Jump tankōbon—bold panels, halftone screentones, and Sakuga impact frames.
          </p>
          <p className="splash-copy">
            KuroStream pairs live AniList GraphQL catalog indexing with hand-inked manga comic panels, instant EN/JP View Transitions, spring-physics Sakuga controls, a ⌘S command palette, and an integrated HTML5/HLS player for official trailers and self-hosted media libraries.
          </p>
          <SakugaButton variant="secondary" compact onClick={onEnterPortal}>
            Open Dashboard <ArrowRight size={14} />
          </SakugaButton>
        </div>
        <div className="fanned-cards">
          <div className="ambient-glow" />
          {featured3[1] && (
            <div className="fanned-card c-left">
              <img src={featured3[1].coverImage} alt="" loading="lazy" />
            </div>
          )}
          {featured3[0] && (
            <div className="fanned-card c-mid">
              <img src={featured3[0].coverImage} alt="" loading="lazy" />
            </div>
          )}
          {featured3[2] && (
            <div className="fanned-card c-right">
              <img src={featured3[2].coverImage} alt="" loading="lazy" />
            </div>
          )}
        </div>
      </section>

      {/* Section 3: Features */}
      <section className="splash-section">
        <div className="fanned-cards">
          <div className="ambient-glow" />
          {catalog[5] && (
            <div className="fanned-card c-left">
              <img src={catalog[5].coverImage} alt="" loading="lazy" />
            </div>
          )}
          {catalog[3] && (
            <div className="fanned-card c-mid">
              <img src={catalog[3].coverImage} alt="" loading="lazy" />
            </div>
          )}
          {catalog[7] && (
            <div className="fanned-card c-right">
              <img src={catalog[7].coverImage} alt="" loading="lazy" />
            </div>
          )}
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
            <h2 className="eyebrow" style={{ margin: 0 }}>WHY KURO:STREAM?</h2>
            <SakugaWordArt word="gogo" width={72} tone="lime" rotate={-6} opacity={0.8} />
          </div>
          <div className="feature-list">
            <div className="feature-item">
              <div className="feature-icon-tile">
                <Cpu size={20} />
              </div>
              <div>
                <h3>Sakuga VFX + Pure CSS HUD</h3>
                <p>Spring-physics anime impact buttons, sliding tabs, manga SFX lettering, and GPU-composited parallax Frost mode.</p>
              </div>
            </div>
            <div className="feature-item">
              <div className="feature-icon-tile">
                <Layers size={20} />
              </div>
              <div>
                <h3>Live AniList GraphQL Sync</h3>
                <p>Real trending shows, airing timestamps, studio metadata, English/Romaji titles, and graceful offline fallback.</p>
              </div>
            </div>
            <div className="feature-item">
              <div className="feature-icon-tile">
                <ShieldCheck size={20} />
              </div>
              <div>
                <h3>Self-Hosted &amp; Local Media Ready</h3>
                <p>Watch official trailers, play open-license demos, or drop any local/homelab MP4 stream directly into the HUD player.</p>
              </div>
            </div>
            <div className="feature-item">
              <div className="feature-icon-tile">
                <SakugaIcon name="spark" size={20} />
              </div>
              <div>
                <h3>Command Palette &amp; Global Ticker</h3>
                <p>Press ⌘S / Ctrl+K anywhere to jump straight to trending titles, filter by genre, or open the community chat drawer.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Infinite Library */}
      <section className="splash-section" style={{ paddingBottom: 110 }}>
        <div>
          <h2 className="eyebrow">INFINITE LIBRARY</h2>
          <p className="splash-lead">From 1998 cyberpunk classics to the latest seasonal simulcasts.</p>
          <p className="splash-copy">
            Filter across TV, ONA, and Movie formats, toggle English or Japanese Romaji titles instantaneously, and bookmark favorites directly to your local watchlist.
          </p>
          <SakugaButton onClick={() => onOpenSearch('')}>
            <SakugaIcon name="burst" size={16} color="var(--primary)" /> Explore the Catalog <ArrowRight size={15} />
          </SakugaButton>
        </div>
        <div className="library-mosaic">
          {mosaic12.map((item, idx) => {
            const isVivid = idx === 5 || idx === 6 || idx === 9;
            return (
              <button
                key={item.id}
                type="button"
                className={`mosaic-tile ${isVivid ? 'is-vivid' : ''}`}
                style={{ padding: 0, background: 'transparent', cursor: 'pointer' }}
                onClick={() => onSelectAnime(item)}
                title={getDisplayTitle(item, lang)}
              >
                <img src={item.coverImage} alt={getDisplayTitle(item, lang)} loading="lazy" />
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
