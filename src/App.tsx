import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Home,
  Moon,
  Search,
  Snowflake,
  Sun,
  Tv,
} from 'lucide-react';
import {
  SakugaIcon,
  SakugaToastHost,
  setSakugaThemeMode,
  showSakugaToast,
  type ThemeMode,
} from './components/SakugaControls';
import {
  COMMUNITY_POSTS,
  FALLBACK_CATALOG,
  type AnimeEntry,
  type CommunityPost,
  type ScheduleDay,
  type TitleLang,
} from './data/catalog';
import {
  apiDeleteWatchlist,
  apiGetHealth,
  apiGetHome,
  apiGetPosts,
  apiGetSchedule,
  apiGetWatchlist,
  apiListProviders,
  apiSaveWatchlist,
  type HealthTelemetry,
  type HomeCollections,
  type MediaProviderRecord,
  type ScheduleSlot,
  type WatchlistRecord,
} from './data/apiClient';
import SplashLanding from './components/SplashLanding';
import PortalHome from './components/PortalHome';
import WatchPage from './components/WatchPage';
import CommandPalette from './components/CommandPalette';
import GlobalChatBar from './components/GlobalChatBar';
import CatalogSearchView from './components/CatalogSearchView';
import ExtensionsView from './components/ExtensionsView';

type ViewMode = 'splash' | 'home' | 'watch' | 'search' | 'schedule' | 'extensions';

function parseInitialRoute(): { view: ViewMode; watchId?: number } {
  const hash = window.location.hash.replace('#', '').toLowerCase();
  if (hash.startsWith('watch/')) {
    const id = Number.parseInt(hash.slice(6), 10);
    return { view: 'watch', watchId: Number.isNaN(id) ? undefined : id };
  }
  if (hash === 'home') return { view: 'home' };
  if (hash === 'search') return { view: 'search' };
  if (hash === 'schedule') return { view: 'schedule' };
  if (hash === 'extensions') return { view: 'extensions' };
  if (hash === 'splash') return { view: 'splash' };
  return { view: 'home' };
}

const DEFAULT_COLLECTIONS: HomeCollections = {
  hero: FALLBACK_CATALOG.slice(0, 8),
  latest: FALLBACK_CATALOG.filter((c) => c.section === 'latest'),
  popular: FALLBACK_CATALOG.slice(0, 12),
  upcoming: FALLBACK_CATALOG.filter((c) => c.section === 'upcoming'),
  trendingDay: FALLBACK_CATALOG.slice(0, 10),
  trendingWeek: [...FALLBACK_CATALOG].sort((a, b) => b.score - a.score).slice(0, 10),
  trendingMonth: [...FALLBACK_CATALOG].sort((a, b) => b.episodesSub - a.episodesSub).slice(0, 10),
};

const EMPTY_SCHEDULE: Record<ScheduleDay, ScheduleSlot[]> = {
  SUN: [], MON: [], TUE: [], WED: [], THU: [], FRI: [], SAT: [],
};

export default function App() {
  const initial = parseInitialRoute();
  const [collections, setCollections] = useState<HomeCollections>(DEFAULT_COLLECTIONS);
  const [scheduleDays, setScheduleDays] = useState<Record<ScheduleDay, ScheduleSlot[]>>(EMPTY_SCHEDULE);
  const [posts, setPosts] = useState<CommunityPost[]>(COMMUNITY_POSTS);
  const [providers, setProviders] = useState<MediaProviderRecord[]>([]);
  const [apiSource, setApiSource] = useState<string>('loading');
  const [health, setHealth] = useState<HealthTelemetry | null>(null);

  const [view, setView] = useState<ViewMode>(initial.view);
  const [activeAnime, setActiveAnime] = useState<AnimeEntry>(
    () => FALLBACK_CATALOG.find((a) => a.id === initial.watchId) ?? FALLBACK_CATALOG[0],
  );
  const [searchInitQuery, setSearchInitQuery] = useState('');
  const [lang, setLang] = useState<TitleLang>('EN');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const domTheme = document.documentElement.dataset.theme;
      if (domTheme === 'dark' || domTheme === 'light') return domTheme;
      const saved = localStorage.getItem('kurostream_theme_v1');
      if (saved === 'dark' || saved === 'light') return saved;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [frostMode, setFrostMode] = useState(false);
  const [railHidden, setRailHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteTab, setPaletteTab] = useState<'ANIME' | 'WATCHLIST'>('ANIME');
  const [watchlist, setWatchlist] = useState<WatchlistRecord[]>(() => {
    try {
      const saved = localStorage.getItem('kurostream_watchlist_v2');
      return saved ? (JSON.parse(saved) as WatchlistRecord[]) : [];
    } catch {
      return [];
    }
  });

  const combinedCatalog = useMemo(() => {
    const map = new Map<number, AnimeEntry>();
    [...collections.hero, ...collections.latest, ...collections.popular, ...collections.upcoming].forEach((item) => {
      map.set(item.id, item);
    });
    return Array.from(map.values());
  }, [collections]);

  // Hydrate all backend metadata & extension provider endpoints in parallel on mount
  useEffect(() => {
    let alive = true;
    Promise.all([
      apiGetHome(),
      apiGetSchedule(),
      apiGetPosts(),
      apiGetWatchlist(),
      apiGetHealth(),
      apiListProviders(),
    ]).then(([homeRes, schedRes, postsRes, watchRes, healthRes, provRes]) => {
      if (!alive) return;
      setCollections(homeRes.data);
      setApiSource(homeRes.source);
      setScheduleDays(schedRes.days);
      setPosts(postsRes);
      if (watchRes) setWatchlist(watchRes);
      setHealth(healthRes);
      setProviders(provRes);

        if (initial.watchId) {
          const all = [...homeRes.data.hero, ...homeRes.data.latest, ...homeRes.data.popular, ...homeRes.data.upcoming];
          const found = all.find((x) => x.id === initial.watchId);
          setActiveAnime(
            found || {
              ...FALLBACK_CATALOG[0],
              id: initial.watchId,
              titleEn: `Loading #${initial.watchId}...`,
              titleJp: `Loading #${initial.watchId}...`,
            },
          );
        } else if (homeRes.data.hero[0]) {
          setActiveAnime(homeRes.data.hero[0]);
        }
      });
    return () => {
      alive = false;
    };
  }, [initial.watchId]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    setSakugaThemeMode(theme);
    try {
      localStorage.setItem('kurostream_theme_v1', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('kurostream_watchlist_v2', JSON.stringify(watchlist));
    } catch {
      // ignore
    }
  }, [watchlist]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const targetHash = view === 'watch' ? `#watch/${activeAnime.id}` : `#${view}`;
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash);
    }
  }, [view, activeAnime.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 's')) {
        e.preventDefault();
        setPaletteTab('ANIME');
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const switchLang = useCallback(
    (nextLang: TitleLang) => {
      if (nextLang === lang) return;
      const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
      if (doc.startViewTransition) {
        document.documentElement.classList.add('ks-title-fade');
        const vt = doc.startViewTransition(() => setLang(nextLang));
        vt.finished.finally(() => document.documentElement.classList.remove('ks-title-fade'));
      } else {
        setLang(nextLang);
      }
    },
    [lang],
  );

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next;
      setSakugaThemeMode(next);
      setTheme(next);
    };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
    if (doc.startViewTransition) {
      document.documentElement.classList.add('ks-title-fade');
      const vt = doc.startViewTransition(apply);
      vt.finished.finally(() => document.documentElement.classList.remove('ks-title-fade'));
    } else {
      apply();
    }
    showSakugaToast(next === 'dark' ? 'Dark Manga Mode' : 'Light Manga Mode');
  }, [theme]);

  const openWatch = useCallback((anime: AnimeEntry) => {
    setActiveAnime(anime);
    setView('watch');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openAnimeById = useCallback(
    (id: number, fallback?: AnimeEntry) => {
      const existing = fallback || combinedCatalog.find((a) => a.id === id);
      if (existing) {
        openWatch(existing);
      } else {
        openWatch({
          ...FALLBACK_CATALOG[0],
          id,
          titleEn: `Loading #${id}...`,
          titleJp: `Loading #${id}...`,
        });
      }
    },
    [combinedCatalog, openWatch],
  );

  const openRandom = useCallback(() => {
    const pick = combinedCatalog[Math.floor(Math.random() * combinedCatalog.length)] ?? FALLBACK_CATALOG[0];
    if (pick) openWatch(pick);
  }, [combinedCatalog, openWatch]);

  const toggleWatchlist = useCallback(
    (anime: AnimeEntry, progressEp = 1) => {
      const exists = watchlist.some((w) => w.animeId === anime.id);
      if (exists) {
        setWatchlist((prev) => prev.filter((w) => w.animeId !== anime.id));
        apiDeleteWatchlist(anime.id);
        showSakugaToast(`Removed ${anime.titleEn.slice(0, 18)}`);
      } else {
        const entry: WatchlistRecord = {
          animeId: anime.id,
          titleEn: anime.titleEn,
          coverImage: anime.coverImage,
          status: 'WATCHING',
          progressEp,
          updatedAt: Date.now(),
        };
        setWatchlist((prev) => [entry, ...prev]);
        apiSaveWatchlist(entry);
        showSakugaToast(`Bookmarked EP ${progressEp}!`);
      }
    },
    [watchlist],
  );

  return (
    <>
      {frostMode && (
        <div className="frost-snow" aria-hidden="true">
          <div className="frost-layer l1" />
          <div className="frost-layer l2" />
        </div>
      )}

      {view === 'splash' ? (
        <SplashLanding
          catalog={combinedCatalog}
          lang={lang}
          theme={theme}
          onToggleTheme={toggleTheme}
          onEnterPortal={() => {
            setView('home');
            window.scrollTo({ top: 0 });
          }}
          onOpenSchedule={() => {
            setView('schedule');
            window.scrollTo({ top: 0 });
          }}
          onOpenSearch={(q) => {
            setSearchInitQuery(q || '');
            setView('search');
            window.scrollTo({ top: 0 });
          }}
          onSelectAnime={openWatch}
        />
      ) : (
        <div className="portal-shell">
          <header className={`hdr ${scrolled || view !== 'home' ? 'is-scrolled' : ''}`}>
            <div className="hdr-left">
              <button
                type="button"
                className="brand-wordmark"
                style={{ fontSize: 22 }}
                onClick={() => {
                  setView('home');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                <span className="w-accent">KURO:</span>
                <span>STREAM</span>
                <span className="w-spark">✦</span>
              </button>

              <button
                type="button"
                className="hdr-search-trigger"
                onClick={() => {
                  setPaletteTab('ANIME');
                  setPaletteOpen(true);
                }}
              >
                <Search size={15} />
                <span>Search anime DB...</span>
                <span className="kbd-pair">
                  <span className="kbd">⌘</span>
                  <span className="kbd">S</span>
                </span>
              </button>
            </div>

            <div className="hdr-right">
              <div className="lang-toggle" role="group" aria-label="Title language">
                <button
                  type="button"
                  data-sakuga="kachi"
                  className={`lang-btn ${lang === 'EN' ? 'is-active' : ''}`}
                  onClick={() => switchLang('EN')}
                >
                  EN
                </button>
                <button
                  type="button"
                  data-sakuga="kachi"
                  className={`lang-btn ${lang === 'JP' ? 'is-active' : ''}`}
                  onClick={() => switchLang('JP')}
                >
                  JP
                </button>
              </div>

              <button
                type="button"
                data-sakuga="theme"
                className={`icon-btn ${theme === 'dark' ? 'is-on' : ''}`}
                title={theme === 'dark' ? 'Switch to Light Manga Mode' : 'Switch to Dark Manga Mode'}
                aria-label={theme === 'dark' ? 'Switch to Light Manga Mode' : 'Switch to Dark Manga Mode'}
                aria-pressed={theme === 'dark'}
                onClick={toggleTheme}
              >
                {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              </button>

              <button
                type="button"
                data-sakuga="frost"
                className={`icon-btn ${frostMode ? 'is-on' : ''}`}
                title="Toggle Frost Parallax Snow"
                aria-label="Toggle Frost snow overlay"
                onClick={() => {
                  setFrostMode((f) => {
                    const next = !f;
                    showSakugaToast(next ? 'Frost FX: ON' : 'Frost FX: OFF');
                    return next;
                  });
                }}
              >
                <Snowflake size={17} />
              </button>

              <button type="button" className="signin-btn chamfer-md" onClick={() => setView('splash')}>
                SPLASH
              </button>
            </div>
          </header>

          <aside className={`sb ${railHidden ? 'is-hidden' : ''}`} aria-label="Primary navigation">
            <button
              type="button"
              className={`sb-btn ${view === 'home' ? 'is-active' : ''}`}
              data-tip="Home Portal"
              aria-label="Home Portal"
              onClick={() => {
                setView('home');
                window.scrollTo({ top: 0 });
              }}
            >
              <Home size={19} />
            </button>
            <button
              type="button"
              className={`sb-btn ${view === 'search' ? 'is-active' : ''}`}
              data-tip="Database Search"
              aria-label="Database Search"
              onClick={() => {
                setView('search');
                window.scrollTo({ top: 0 });
              }}
            >
              <Compass size={19} />
            </button>
            <button
              type="button"
              data-sakuga="dice"
              className="sb-btn"
              data-tip="Random Pick"
              aria-label="Random Pick"
              onClick={openRandom}
            >
              <SakugaIcon name="dice" size={19} />
            </button>
            <button
              type="button"
              className={`sb-btn ${view === 'schedule' ? 'is-active' : ''}`}
              data-tip="Airing Schedule"
              aria-label="Airing Schedule"
              onClick={() => {
                setView('schedule');
                window.scrollTo({ top: 0 });
              }}
            >
              <SakugaIcon name="schedule" size={19} />
            </button>
            <button
              type="button"
              className={`sb-btn ${view === 'watch' ? 'is-active' : ''}`}
              data-tip="Series Detail & Player"
              aria-label="Series Detail & Player"
              onClick={() => setView('watch')}
            >
              <Tv size={19} />
            </button>
            <button
              type="button"
              className="sb-btn"
              data-tip={`Watchlist (${watchlist.length})`}
              aria-label="Open Watchlist"
              onClick={() => {
                setPaletteTab('WATCHLIST');
                setPaletteOpen(true);
              }}
            >
              <SakugaIcon name="bookmark" size={19} />
            </button>
            <button
              type="button"
              className={`sb-btn ${view === 'extensions' ? 'is-active' : ''}`}
              data-tip={`Extensions (${providers.filter((p) => p.enabled).length})`}
              aria-label="Self-Hosted Media Extensions"
              onClick={() => {
                setView('extensions');
                window.scrollTo({ top: 0 });
              }}
            >
              <SakugaIcon name="plug" size={19} />
            </button>
            <button type="button" className="sb-btn" data-tip="Splash Landing" aria-label="Splash Landing" onClick={() => setView('splash')}>
              <SakugaIcon name="spark" size={19} />
            </button>

            <div className="sb-spacer" />

            <button
              type="button"
              className="sb-btn"
              data-tip="Collapse Rail"
              aria-label="Collapse Sidebar"
              onClick={() => setRailHidden(true)}
            >
              <ChevronLeft size={18} />
            </button>
          </aside>

          {railHidden && (
            <button
              type="button"
              className="icon-btn"
              style={{ position: 'fixed', left: 10, bottom: 52, zIndex: 850 }}
              aria-label="Expand sidebar"
              onClick={() => setRailHidden(false)}
            >
              <ChevronRight size={18} />
            </button>
          )}

          <main className={`portal-main ${railHidden ? 'is-rail-hidden' : ''}`}>
            {view === 'home' && (
              <PortalHome
                collections={collections}
                scheduleDays={scheduleDays}
                posts={posts}
                onPostsChange={setPosts}
                apiSource={apiSource}
                health={health}
                lang={lang}
                onWatch={openWatch}
                onOpenSchedule={() => {
                  setView('schedule');
                  window.scrollTo({ top: 0 });
                }}
                onOpenSearch={() => {
                  setSearchInitQuery('');
                  setView('search');
                  window.scrollTo({ top: 0 });
                }}
              />
            )}

            {view === 'watch' && (
              <WatchPage
                anime={activeAnime}
                providers={providers}
                lang={lang}
                inWatchlist={watchlist.some((w) => w.animeId === activeAnime.id)}
                onToggleWatchlist={toggleWatchlist}
                onBack={() => setView('home')}
                onOpenAnimeById={openAnimeById}
                onOpenExtensions={() => {
                  setView('extensions');
                  window.scrollTo({ top: 0 });
                }}
              />
            )}

            {view === 'extensions' && (
              <ExtensionsView providers={providers} onProvidersChange={setProviders} />
            )}

            {(view === 'search' || view === 'schedule') && (
              <CatalogSearchView
                mode={view}
                initialQuery={searchInitQuery}
                scheduleDays={scheduleDays}
                lang={lang}
                onWatch={openWatch}
              />
            )}

            <footer className="portal-footer">
              <div>
                <span className="brand-wordmark" style={{ fontSize: 18 }}>
                  <span className="w-accent">KURO:</span>
                  <span>STREAM</span>
                  <span className="w-spark">✦</span>
                </span>
                <div style={{ marginTop: 4 }}>
                  Express + SQLite Metadata Backend · Live AniList GraphQL + Jikan v4 (MAL) Episode Indexing.
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: 'var(--font-mono)' }}>
                <span>
                  Built by{' '}
                  <a href="https://n1ko84.github.io/" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)' }}>
                    Niko (@n1ko84)
                  </a>
                </span>
              </div>
            </footer>
          </main>

          <GlobalChatBar />
        </div>
      )}

      <CommandPalette
        open={paletteOpen}
        initialTab={paletteTab}
        trending={collections.trendingDay}
        watchlist={watchlist}
        lang={lang}
        onClose={() => setPaletteOpen(false)}
        onSelect={openWatch}
        onSelectById={openAnimeById}
      />

      <SakugaToastHost />
    </>
  );
}
