import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  MessageSquare,
  Play,
  Plus,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  filterCatalog,
  getDisplayTitle,
  type AnimeEntry,
  type CommunityPost,
  type ScheduleDay,
  type SubFilter,
  type TitleLang,
  type TrendingPeriod,
} from '../data/catalog';
import {
  apiCreatePost,
  apiUpvotePost,
  type HealthTelemetry,
  type HomeCollections,
  type ScheduleSlot,
} from '../data/apiClient';
import {
  SakugaButton,
  SakugaIcon,
  SakugaTabs,
  SakugaWordArt,
  showSakugaToast,
  type SakugaButtonHandle,
} from './SakugaControls';

interface PortalHomeProps {
  collections: HomeCollections;
  scheduleDays: Record<ScheduleDay, ScheduleSlot[]>;
  posts: CommunityPost[];
  onPostsChange: (posts: CommunityPost[]) => void;
  apiSource: string;
  health: HealthTelemetry | null;
  lang: TitleLang;
  onWatch: (anime: AnimeEntry) => void;
  onOpenSchedule: () => void;
  onOpenSearch: () => void;
}

const SCHEDULE_TABS: ScheduleDay[] = ['TUE', 'WED', 'THU'];

function AnimeCard({
  item,
  lang,
  onSelect,
}: {
  item: AnimeEntry;
  lang: TitleLang;
  onSelect: (a: AnimeEntry) => void;
}) {
  const title = getDisplayTitle(item, lang);
  return (
    <button type="button" className="anime-card" onClick={() => onSelect(item)}>
      <div className="anime-poster-wrap">
        <img src={item.coverImage} alt={title} className="anime-poster" loading="lazy" decoding="async" />
        <div className="poster-top-badges">
          <span className="poster-chip is-star">★ {item.score.toFixed(1)}</span>
          <span className="poster-chip">{item.rating}</span>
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
        {item.format} · {item.duration}m · {item.year}
      </div>
    </button>
  );
}

export default function PortalHome({
  collections,
  scheduleDays,
  posts,
  onPostsChange,
  apiSource,
  health,
  lang,
  onWatch,
  onOpenSchedule,
  onOpenSearch,
}: PortalHomeProps) {
  const slides = collections.hero;
  const [slideIdx, setSlideIdx] = useState(0);
  const [showNotice, setShowNotice] = useState(true);
  const [subFilter, setSubFilter] = useState<SubFilter>('ALL');
  const [trendPeriod, setTrendPeriod] = useState<TrendingPeriod>('DAY');
  const [schedDay, setSchedDay] = useState<ScheduleDay>(() => {
    const today = (['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as ScheduleDay[])[new Date().getDay()];
    return SCHEDULE_TABS.includes(today) ? today : 'TUE';
  });
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  );
  const [composingPost, setComposingPost] = useState(false);
  const [newPostTitle, setNewPostTitle] = useState('');
  const [newPostTag, setNewPostTag] = useState<CommunityPost['tag']>('DISCUSSION');
  const postBtnRef = useRef<SakugaButtonHandle | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => {
      setSlideIdx((i) => (i + 1) % Math.max(1, slides.length));
    }, 7500);
    return () => window.clearInterval(t);
  }, [slides.length]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeSlide = slides[slideIdx % Math.max(1, slides.length)];

  const latestList = useMemo(
    () => filterCatalog(collections.latest, { subFilter }).slice(0, 6),
    [collections.latest, subFilter],
  );
  const popularList = useMemo(() => collections.popular.slice(0, 6), [collections.popular]);
  const upcomingList = useMemo(() => collections.upcoming.slice(0, 6), [collections.upcoming]);
  const trending = useMemo(() => {
    if (trendPeriod === 'WEEK') return collections.trendingWeek;
    if (trendPeriod === 'MONTH') return collections.trendingMonth;
    return collections.trendingDay;
  }, [collections, trendPeriod]);

  const scheduleRows = useMemo(() => (scheduleDays[schedDay] || []).slice(0, 6), [scheduleDays, schedDay]);

  const handleUpvote = async (postId: string) => {
    const updated = await apiUpvotePost(postId);
    if (updated) {
      onPostsChange(posts.map((p) => (p.id === postId ? updated : p)));
    } else {
      onPostsChange(posts.map((p) => (p.id === postId ? { ...p, votes: p.votes + 1 } : p)));
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPostTitle.trim().length < 4) return;
    const created = await apiCreatePost(newPostTag, newPostTitle.trim());
    if (created) {
      onPostsChange([created, ...posts]);
      postBtnRef.current?.done(1.4);
      showSakugaToast('Discussion posted!');
    }
    setNewPostTitle('');
    setComposingPost(false);
  };

  return (
    <>
      {activeSlide && (
        <section className="hero-stage" aria-label="Hero carousel">
          <img
            src={activeSlide.bannerImage}
            alt={getDisplayTitle(activeSlide, lang)}
            className="hero-backdrop"
            fetchPriority="high"
          />
          <div className="hero-scrim" aria-hidden="true" />
          <SakugaWordArt
            word="don"
            width={142}
            tone="white"
            rotate={-9}
            opacity={0.9}
            style={{ position: 'absolute', right: 32, top: 24, zIndex: 2 }}
          />

          <div className="hero-content">
            <div className="hero-badges">
              <span className="meta-badge is-score">
                <SakugaIcon name="star" size={12} color="currentColor" /> {activeSlide.score.toFixed(1)}
              </span>
              <span className="meta-badge">{activeSlide.format}</span>
              <span className="meta-badge">{activeSlide.year}</span>
              <span className="meta-badge">{activeSlide.studio}</span>
              {activeSlide.genres.slice(0, 2).map((g) => (
                <span key={g} className="meta-badge">
                  {g}
                </span>
              ))}
            </div>

            <h1 className="hero-title" data-anime-title>
              {getDisplayTitle(activeSlide, lang)}
            </h1>
            <p className="hero-synopsis">{activeSlide.synopsis}</p>

            <div className="hero-actions">
              <SakugaButton onClick={() => onWatch(activeSlide)}>
                <SakugaIcon name="play" size={15} color="var(--primary)" /> WATCH / DETAILS
              </SakugaButton>
              <SakugaButton variant="secondary" onClick={onOpenSearch}>
                <SakugaIcon name="burst" size={15} /> BROWSE DB
              </SakugaButton>
            </div>
          </div>

          <div className="hero-nav-controls">
            <button
              type="button"
              data-sakuga="hero-prev"
              className="icon-btn"
              aria-label="Previous slide"
              onClick={() => setSlideIdx((i) => (i - 1 + slides.length) % slides.length)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              data-sakuga="hero-next"
              className="icon-btn"
              aria-label="Next slide"
              onClick={() => setSlideIdx((i) => (i + 1) % slides.length)}
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="hero-dots" role="tablist" aria-label="Hero slides">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                className={`hero-dot ${idx === slideIdx ? 'is-active' : ''}`}
                aria-label={`Slide ${idx + 1}: ${s.titleEn}`}
                onClick={() => setSlideIdx(idx)}
              />
            ))}
          </div>
        </section>
      )}

      <div className="portal-container">
        <div className="dashboard-grid">
          <div className="dash-main">
            {showNotice && (
              <div className="notice-banner chamfer-lg" role="status">
                <div className="notice-left">
                  <div className="notice-icon">
                    <Database size={18} />
                  </div>
                  <div>
                    <div className="notice-kicker">
                      METADATA BACKEND // {health ? `ONLINE · SQLITE CACHE (${health.sqlite.activeEntries} KEYS, ${health.sqlite.cacheHits} HITS)` : apiSource.toUpperCase()}
                    </div>
                    <div className="notice-text">
                      Connected to live <strong>AniList GraphQL</strong> + <strong>Jikan v4 (MAL)</strong> episode metadata. Press <strong>⌘ S</strong> to search the entire anime database.
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    className="btn-dark-outline chamfer-sm"
                    style={{ padding: '7px 12px', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                    onClick={onOpenSearch}
                  >
                    SEARCH DB &gt;
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 30, height: 30 }}
                    aria-label="Dismiss notice"
                    onClick={() => setShowNotice(false)}
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            )}

            <section>
              <div className="section-hdr">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <h2 className="section-title">Latest Airing</h2>
                    <SakugaWordArt word="zuza" width={58} tone="lime" rotate={-7} opacity={0.75} />
                  </div>
                  <div className="hud-underline">
                    <i /><i /><i />
                  </div>
                </div>
                <SakugaTabs
                  label="Track filter"
                  compact
                  value={subFilter}
                  options={[
                    { value: 'ALL', label: 'ALL' },
                    { value: 'SUB', label: 'SUB' },
                    { value: 'DUB', label: 'DUB' },
                  ]}
                  onChange={(val) => setSubFilter(val as SubFilter)}
                />
              </div>
              <div className="anime-grid">
                {latestList.map((item) => (
                  <AnimeCard key={item.id} item={item} lang={lang} onSelect={onWatch} />
                ))}
              </div>
            </section>

            <section>
              <div className="section-hdr">
                <div>
                  <h2 className="section-title">Most Popular</h2>
                  <div className="hud-underline">
                    <i /><i /><i />
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-dark-outline"
                  style={{ padding: '6px 12px', fontSize: 11.5 }}
                  onClick={onOpenSearch}
                >
                  Search All →
                </button>
              </div>
              <div className="anime-grid">
                {popularList.map((item) => (
                  <AnimeCard key={item.id} item={item} lang={lang} onSelect={onWatch} />
                ))}
              </div>
            </section>

            <section>
              <div className="section-hdr">
                <div>
                  <h2 className="section-title">Upcoming Seasons</h2>
                  <div className="hud-underline">
                    <i /><i /><i />
                  </div>
                </div>
              </div>
              <div className="anime-grid">
                {upcomingList.map((item) => (
                  <AnimeCard key={item.id} item={item} lang={lang} onSelect={onWatch} />
                ))}
              </div>
            </section>
          </div>

          <aside className="dash-rail">
            <section className="hud-panel has-sakuga-fx">
              <span className="hud-corner-tl" />
              <span className="hud-corner-br" />
              <span className="hud-vents" />

              <div className="hud-hdr">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h2 className="hud-title">Top Trending</h2>
                    <SakugaWordArt word="gogo" width={54} tone="lime" rotate={-5} opacity={0.75} />
                  </div>
                  <div className="hud-underline">
                    <i /><i /><i />
                  </div>
                </div>
                <SakugaTabs
                  label="Trending period"
                  compact
                  value={trendPeriod}
                  options={[
                    { value: 'DAY', label: 'DAY' },
                    { value: 'WEEK', label: 'WEEK' },
                    { value: 'MONTH', label: 'MONTH' },
                  ]}
                  onChange={(val) => setTrendPeriod(val as TrendingPeriod)}
                />
              </div>

              <div className="trend-list">
                {trending.slice(0, 8).map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`trend-row ${idx === 0 ? 'is-top1' : ''}`}
                    onClick={() => onWatch(item)}
                  >
                    <img src={item.coverImage} alt="" className="trend-watermark" loading="lazy" />
                    <span className="trend-rank">{idx + 1}</span>
                    <div className="trend-info">
                      <div className="trend-name" data-anime-title>
                        {getDisplayTitle(item, lang)}
                      </div>
                      <div className="trend-sub">
                        <span style={{ color: 'var(--primary)', fontWeight: 900 }}>★ {item.score.toFixed(1)}</span> · {item.format} · EP {item.episodesSub} / {item.episodesTotal ?? '?'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="hud-panel">
              <span className="hud-corner-tl" />
              <span className="hud-corner-br" />
              <span className="hud-vents" />

              <div className="hud-hdr">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h2 className="hud-title">Airing Schedule</h2>
                    <SakugaWordArt word="kachi" width={52} tone="subtle" rotate={-6} opacity={0.85} />
                  </div>
                  <div className="hud-underline">
                    <i /><i /><i />
                  </div>
                </div>
                <button type="button" className="hud-tab is-active" style={{ fontSize: 10.5 }} onClick={onOpenSchedule}>
                  7-DAY GRID
                </button>
              </div>

              <div className="day-tabs">
                {SCHEDULE_TABS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`day-btn chamfer-sm ${schedDay === d ? 'is-active' : ''}`}
                    onClick={() => setSchedDay(d)}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <div className="trend-list">
                {scheduleRows.length === 0 ? (
                  <div style={{ padding: '14px 10px', color: 'var(--zinc)', fontSize: 12 }}>
                    No releases listed for {schedDay}. Open 7-Day Grid to view the full week.
                  </div>
                ) : (
                  scheduleRows.map((slot) => (
                    <button key={slot.id} type="button" className="sched-row" onClick={() => onWatch(slot.anime)}>
                      <span className="sched-time">{slot.airingTime}</span>
                      <span
                        style={{
                          flex: 1,
                          fontSize: 12.5,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                        data-anime-title
                      >
                        {getDisplayTitle(slot.anime, lang)}
                      </span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--zinc)' }}>
                        EP {slot.episode}
                      </span>
                    </button>
                  ))
                )}
              </div>

              <div
                style={{
                  marginTop: 12,
                  paddingTop: 10,
                  borderTop: '1px solid var(--border-hud)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  color: 'var(--gray)',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Clock size={12} color="var(--primary)" /> LOCAL {clock}
                </span>
                <span>LIVE SYNC</span>
              </div>
            </section>

            <section className="hud-panel has-sakuga-fx">
              <span className="hud-corner-tl" />
              <span className="hud-corner-br" />
              <span className="hud-vents" />

              <div className="hud-hdr">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h2 className="hud-title">Top Posts</h2>
                    <SakugaWordArt word="pon" width={46} tone="subtle" rotate={5} opacity={0.85} />
                  </div>
                  <div className="hud-underline">
                    <i /><i /><i />
                  </div>
                </div>
                <button
                  type="button"
                  className="hud-tab is-active"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
                  onClick={() => setComposingPost((c) => !c)}
                >
                  <Plus size={12} /> NEW
                </button>
              </div>

              {composingPost && (
                <form onSubmit={handleCreatePost} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                  <input
                    type="text"
                    className="manga-input"
                    value={newPostTitle}
                    onChange={(e) => setNewPostTitle(e.target.value)}
                    placeholder="Share a discussion topic..."
                  />
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <select
                      className="manga-select"
                      value={newPostTag}
                      onChange={(e) => setNewPostTag(e.target.value as CommunityPost['tag'])}
                      style={{ padding: '4px 8px', fontSize: 11 }}
                    >
                      {(['DISCUSSION', 'THEORY', 'REVIEW', 'NEWS'] as const).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <SakugaButton
                      type="submit"
                      compact
                      actionRef={postBtnRef}
                      style={{ marginLeft: 'auto' }}
                    >
                      POST
                    </SakugaButton>
                  </div>
                </form>
              )}

              <div className="trend-list">
                {posts.slice(0, 5).map((post) => (
                  <article key={post.id} className="post-item">
                    <span className="post-tag chamfer-sm">{post.tag}</span>
                    <h3 className="post-title">{post.title}</h3>
                    <div className="post-meta">
                      <span>
                        <span className={`rank-name r-${post.rankStyle}`}>{post.author}</span>{' '}
                        <span style={{ opacity: 0.6 }}>[{post.rankLabel}]</span>
                      </span>
                      <span style={{ display: 'inline-flex', gap: 10 }}>
                        <button
                          type="button"
                          data-sakuga="upvote"
                          onClick={() => handleUpvote(post.id)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'inherit',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            padding: 0,
                            fontFamily: 'inherit',
                            fontSize: 'inherit',
                          }}
                          title="Upvote post"
                        >
                          <ThumbsUp size={11} /> {post.votes}
                        </button>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <MessageSquare size={11} /> {post.replies}
                        </span>
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </>
  );
}
