import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  ExternalLink,
  FolderOpen,
  Lightbulb,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Subtitles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  SakugaButton,
  SakugaIcon,
  SakugaRating,
  SakugaSlider,
  SakugaTabs,
  SakugaTooltip,
  SakugaWordArt,
  showSakugaToast,
  type SakugaButtonHandle,
} from './SakugaControls';
import {
  OPEN_LICENSE_STREAMS,
  formatTimecode,
  getDisplayTitle,
  type AnimeEntry,
  type TitleLang,
} from '../data/catalog';
import {
  apiGetAnimeDetail,
  apiGetProviderEpisodes,
  apiGetProviderStreams,
  type AnimeDetailResponse,
  type MediaProviderRecord,
  type ProviderEpisode,
  type ProviderStreamSource,
  type ProviderSubtitle,
} from '../data/apiClient';

interface WatchPageProps {
  anime: AnimeEntry;
  providers: MediaProviderRecord[];
  lang: TitleLang;
  inWatchlist: boolean;
  onToggleWatchlist: (anime: AnimeEntry, progressEp: number) => void;
  onBack: () => void;
  onOpenAnimeById: (id: number, fallback?: AnimeEntry) => void;
  onOpenExtensions: () => void;
}

export default function WatchPage({
  anime,
  providers,
  lang,
  inWatchlist,
  onToggleWatchlist,
  onBack,
  onOpenAnimeById,
  onOpenExtensions,
}: WatchPageProps) {
  const enabledProviders = providers.filter((p) => p.enabled);

  const [detail, setDetail] = useState<AnimeDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(true);
  const [episode, setEpisode] = useState(1);
  const [audioTrack, setAudioTrack] = useState<'SUB' | 'DUB'>('SUB');
  const [sourceMode, setSourceMode] = useState<'html5' | 'trailer'>('html5');

  // Extension Provider + HLS Stream state
  const [selectedProviderId, setSelectedProviderId] = useState<string>(
    () => enabledProviders[0]?.id || '',
  );
  const [providerEpisodes, setProviderEpisodes] = useState<ProviderEpisode[]>([]);
  const [providerSources, setProviderSources] = useState<ProviderStreamSource[]>([]);
  const [providerSubtitles, setProviderSubtitles] = useState<ProviderSubtitle[]>([]);
  const [activeSourceIdx, setActiveSourceIdx] = useState<number>(0);
  const [activeSubLang, setActiveSubLang] = useState<string>('en');
  const [providerStatus, setProviderStatus] = useState<string>('');

  const [videoSrc, setVideoSrc] = useState<string>(anime.demoStreamUrl);
  const [videoType, setVideoType] = useState<'hls' | 'mp4'>('mp4');
  const [sourceLabel, setSourceLabel] = useState<string>('Open-License HD Demo Stream');
  const [customUrl, setCustomUrl] = useState<string>('');
  const [lightsOff, setLightsOff] = useState(false);

  // HLS Quality levels (populated by hls.js for .m3u8 streams)
  const [hlsLevels, setHlsLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [hlsLevelIdx, setHlsLevelIdx] = useState<number>(-1); // -1 = AUTO
  const hlsRef = useRef<Hls | null>(null);

  // Custom HTML5 video HUD controls state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const watchlistBtnRef = useRef<SakugaButtonHandle | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(85);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [userRating, setUserRating] = useState<number>(0);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('kurostream_ratings_v1') || '{}') as Record<string, number>;
      setUserRating(Number(saved[String(anime.id)] || 0));
    } catch {
      setUserRating(0);
    }
  }, [anime.id]);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  const handleRateAnime = (score: number) => {
    setUserRating(score);
    try {
      const saved = JSON.parse(localStorage.getItem('kurostream_ratings_v1') || '{}') as Record<string, number>;
      if (score > 0) saved[String(anime.id)] = score;
      else delete saved[String(anime.id)];
      localStorage.setItem('kurostream_ratings_v1', JSON.stringify(saved));
    } catch {
      // ignore
    }
    showSakugaToast(score > 0 ? `Rated ${score}/5 stars!` : 'Rating cleared');
  };

  // Ensure selectedProviderId stays valid if providers list changes
  useEffect(() => {
    if (!enabledProviders.some((p) => p.id === selectedProviderId)) {
      setSelectedProviderId(enabledProviders[0]?.id || '');
    }
  }, [enabledProviders, selectedProviderId]);

  // Fetch rich AniList metadata + episode titles
  useEffect(() => {
    let alive = true;
    setLoadingDetail(true);
    setEpisode(1);
    setSourceMode('html5');
    setIsPlaying(false);
    setCurrentTime(0);

    apiGetAnimeDetail(anime.id, anime).then((res) => {
      if (!alive) return;
      setDetail(res);
      setLoadingDetail(false);
    });

    return () => {
      alive = false;
    };
  }, [anime]);

  // Query active self-hosted provider for episodes of this AniList ID
  useEffect(() => {
    setProviderSources([]);
    setProviderSubtitles([]);
    if (!selectedProviderId) {
      setProviderEpisodes([]);
      return;
    }
    let alive = true;
    setProviderStatus('Fetching provider episode map...');
    apiGetProviderEpisodes(selectedProviderId, anime.id).then((eps) => {
      if (!alive) return;
      setProviderEpisodes(eps);
      if (eps.length === 0) {
        setProviderStatus('No matching episodes mapped on this provider for AniList #' + anime.id);
      }
    });
    return () => {
      alive = false;
    };
  }, [selectedProviderId, anime.id]);

  // Resolve stream URLs & WebVTT subtitles from selected provider for active episode
  useEffect(() => {
    if (!selectedProviderId) return;
    const matchEp = providerEpisodes.find((e) => e.number === episode) || providerEpisodes[0];
    if (!matchEp) return;

    let alive = true;
    setProviderStatus(`Resolving ${audioTrack} streams for ${matchEp.id}...`);
    apiGetProviderStreams(selectedProviderId, matchEp.id, audioTrack).then((res) => {
      if (!alive) return;
      setProviderSources(res.sources);
      setProviderSubtitles(res.subtitles);
      setActiveSourceIdx(0);
      if (res.sources.length > 0) {
        const first = res.sources[0];
        setVideoSrc(first.url);
        setVideoType(first.type === 'hls' || first.url.includes('.m3u8') ? 'hls' : 'mp4');
        setSourceLabel(`${res.providerName || selectedProviderId} · ${first.quality}`);
        setProviderStatus(`Loaded ${res.sources.length} ${audioTrack} stream(s), ${res.subtitles.length} subtitle track(s)`);
      } else {
        setProviderStatus(res.error || 'Provider returned 0 stream sources for this episode.');
      }
    });
    return () => {
      alive = false;
    };
  }, [selectedProviderId, providerEpisodes, episode, audioTrack]);

  // Wire hls.js cleanly whenever videoSrc / videoType changes
  useEffect(() => {
    const video = videoRef.current;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setHlsLevels([]);
    setHlsLevelIdx(-1);

    if (!video || sourceMode !== 'html5' || !videoSrc) return;

    const isHls = videoType === 'hls' || /\.m3u8($|\?)/i.test(videoSrc);
    if (isHls && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
      hlsRef.current = hls;
      hls.loadSource(videoSrc);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const levels = hls.levels.map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `L${idx + 1}`,
        }));
        setHlsLevels(levels);
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal) {
          setProviderStatus(`HLS stream error (${data.details}) — switch source or check CORS.`);
        }
      });
    } else {
      video.src = videoSrc;
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [videoSrc, videoType, sourceMode]);

  // Sync WebVTT textTrack visibility
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const tracks = video.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      tracks[i].mode = tracks[i].language === activeSubLang ? 'showing' : 'hidden';
    }
  }, [activeSubLang, providerSubtitles, videoSrc]);

  const currentAnime = detail?.anime ?? anime;
  const title = getDisplayTitle(currentAnime, lang);
  const episodes = detail?.episodes ?? [];
  const activeEpMeta = episodes.find((e) => e.number === episode);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };

  const seekBy = (delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
  };

  const handleLoadLocalFile = (file: File | undefined) => {
    if (!file) return;
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    const blobUrl = URL.createObjectURL(file);
    blobUrlRef.current = blobUrl;
    setVideoSrc(blobUrl);
    setVideoType('mp4');
    setSourceLabel(`Local File: ${file.name}`);
    setSourceMode('html5');
    setIsPlaying(false);
    showSakugaToast(`Loaded ${file.name.slice(0, 20)}`);
  };

  const handleLoadCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customUrl.trim();
    if (!trimmed) return;
    const isHls = /\.m3u8($|\?)/i.test(trimmed);
    setVideoSrc(trimmed);
    setVideoType(isHls ? 'hls' : 'mp4');
    setSourceLabel(`Mounted ${isHls ? 'HLS' : 'MP4'}: ${trimmed.slice(0, 44)}`);
    setSourceMode('html5');
    showSakugaToast(`Mounted ${isHls ? 'HLS' : 'MP4'} stream!`);
  };

  const handleVolumeChange = (nextPct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextPct)));
    setVolume(clamped);
    setMuted(clamped === 0);
    if (videoRef.current) {
      videoRef.current.volume = clamped / 100;
      videoRef.current.muted = clamped === 0;
    }
  };

  const selectQualityLevel = (lvlIdx: number) => {
    setHlsLevelIdx(lvlIdx);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = lvlIdx;
    }
  };

  return (
    <div className="watch-wrap">
      {lightsOff && <div className="lights-dimmer" onClick={() => setLightsOff(false)} />}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <button type="button" className="btn-dark-outline" style={{ padding: '7px 14px', fontSize: 12.5 }} onClick={onBack}>
          <ArrowLeft size={15} /> Back to Portal
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {detail?.anime.malId && (
            <span className="meta-badge">
              ANILIST #{detail.anime.id} · MAL #{detail.anime.malId}
            </span>
          )}
          <button
            type="button"
            className="btn-dark-outline"
            style={{ padding: '7px 13px', fontSize: 12 }}
            onClick={onOpenExtensions}
          >
            <SakugaIcon name="plug" size={14} color="var(--primary)" /> Extensions ({enabledProviders.length})
          </button>
          <button
            type="button"
            data-sakuga="slash"
            className="btn-dark-outline"
            style={{ padding: '7px 13px', fontSize: 12, borderColor: lightsOff ? 'var(--primary)' : undefined }}
            onClick={() => setLightsOff((l) => !l)}
          >
            <Lightbulb size={14} /> {lightsOff ? 'Lights On' : 'Focus Dim'}
          </button>
          <SakugaButton
            compact
            variant={inWatchlist ? 'secondary' : 'primary'}
            actionRef={watchlistBtnRef}
            onClick={() => {
              const adding = !inWatchlist;
              onToggleWatchlist(currentAnime, episode);
              if (adding) watchlistBtnRef.current?.done(1.6);
            }}
          >
            <SakugaIcon name={inWatchlist ? 'check' : 'bookmark'} size={14} color="var(--primary)" />
            {inWatchlist ? 'In Watchlist' : 'Add Watchlist'}
          </SakugaButton>
        </div>
      </div>

      <div className="watch-grid">
        {/* Left: HLS HUD Player + Provider Switcher + Full Metadata */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className={`player-shell ${lightsOff ? 'is-spotlight' : ''}`}>
            <div className="player-stage">
              {sourceMode === 'trailer' && currentAnime.trailerYoutubeId ? (
                <iframe
                  className="player-iframe"
                  src={`https://www.youtube-nocookie.com/embed/${currentAnime.trailerYoutubeId}?rel=0`}
                  title={`${title} Official Trailer`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <video
                  ref={videoRef}
                  className="player-video"
                  crossOrigin="anonymous"
                  poster={activeEpMeta?.thumbnail || currentAnime.bannerImage}
                  muted={muted}
                  onClick={togglePlay}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                >
                  {providerSubtitles.map((sub) => (
                    <track
                      key={sub.url}
                      kind="subtitles"
                      src={sub.url}
                      srcLang={sub.lang}
                      label={sub.label}
                      default={sub.lang === activeSubLang}
                    />
                  ))}
                </video>
              )}
            </div>

            {sourceMode === 'html5' && (
              <div className="player-hud-controls">
                <input
                  type="range"
                  className="player-scrubber"
                  min={0}
                  max={duration || 100}
                  value={currentTime}
                  aria-label="Seek video timeline"
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (videoRef.current) videoRef.current.currentTime = next;
                    setCurrentTime(next);
                  }}
                />
                <div className="player-bar-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      data-sakuga="play"
                      className="btn-lime-solid"
                      style={{ padding: '6px 12px', fontSize: 12 }}
                      onClick={togglePlay}
                    >
                      {isPlaying ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
                      {isPlaying ? 'Pause' : 'Play'}
                    </button>
                    <button type="button" data-sakuga="seek-back" className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => seekBy(-10)} title="Back 10s">
                      <RotateCcw size={14} />
                    </button>
                    <button type="button" data-sakuga="seek-fwd" className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => seekBy(10)} title="Forward 10s">
                      <RotateCw size={14} />
                    </button>
                    <div className="ks-vol-cluster">
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 32, height: 32 }}
                        onClick={() => {
                          const nextMuted = !muted;
                          setMuted(nextMuted);
                          if (videoRef.current) videoRef.current.muted = nextMuted;
                        }}
                        title={muted ? 'Unmute' : 'Mute'}
                      >
                        {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                      </button>
                      <SakugaSlider
                        label="Player volume"
                        min={0}
                        max={100}
                        step={5}
                        value={muted ? 0 : volume}
                        unit="%"
                        width={106}
                        onInput={handleVolumeChange}
                        onChange={handleVolumeChange}
                      />
                    </div>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--muted)' }}>
                      {formatTimecode(currentTime)} / {formatTimecode(duration)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--primary)' }}>
                      EP {episode}
                      {activeEpMeta?.title ? ` — ${activeEpMeta.title.slice(0, 24)}` : ''} · {videoType.toUpperCase()}
                    </span>

                    {/* Adaptive HLS Quality Selector */}
                    {hlsLevels.length > 0 && (
                      <select
                        aria-label="HLS adaptive quality"
                        className="manga-select"
                        value={hlsLevelIdx}
                        onChange={(e) => selectQualityLevel(Number(e.target.value))}
                        style={{ padding: '4px 8px', fontSize: 11 }}
                      >
                        <option value={-1}>AUTO HLS</option>
                        {hlsLevels.map((lvl) => (
                          <option key={lvl.index} value={lvl.index}>
                            {lvl.label}
                          </option>
                        ))}
                      </select>
                    )}

                    {/* WebVTT Subtitle Track Selector */}
                    {providerSubtitles.length > 0 && (
                      <button
                        type="button"
                        className={`icon-btn ${activeSubLang !== 'off' ? 'is-on' : ''}`}
                        style={{ width: 'auto', padding: '0 8px', height: 30, gap: 4, display: 'inline-flex', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                        onClick={() =>
                          setActiveSubLang((curr) => (curr === 'off' ? providerSubtitles[0].lang : 'off'))
                        }
                        title="Toggle WebVTT Subtitles"
                      >
                        <Subtitles size={13} /> {activeSubLang === 'off' ? 'CC OFF' : activeSubLang.toUpperCase()}
                      </button>
                    )}

                    <select
                      aria-label="Playback speed"
                      className="manga-select"
                      value={playbackRate}
                      onChange={(e) => {
                        const rate = Number(e.target.value);
                        setPlaybackRate(rate);
                        if (videoRef.current) videoRef.current.playbackRate = rate;
                      }}
                      style={{ padding: '4px 8px', fontSize: 11 }}
                    >
                      {[0.5, 1, 1.25, 1.5, 2].map((r) => (
                        <option key={r} value={r}>
                          {r}x
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 32, height: 32 }}
                      onClick={() => videoRef.current?.requestFullscreen?.()}
                      title="Fullscreen"
                    >
                      <Maximize size={14} />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Extension Source & Mode Bar */}
            <div className="player-source-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div className="pill-tabs">
                  <button
                    type="button"
                    className={`pill-tab ${sourceMode === 'html5' ? 'is-active' : ''}`}
                    onClick={() => setSourceMode('html5')}
                  >
                    HLS / MP4 PLAYER
                  </button>
                  {currentAnime.trailerYoutubeId && (
                    <button
                      type="button"
                      className={`pill-tab ${sourceMode === 'trailer' ? 'is-active' : ''}`}
                      onClick={() => setSourceMode('trailer')}
                    >
                      OFFICIAL TRAILER
                    </button>
                  )}
                </div>

                {/* Self-Hosted Provider Picker */}
                <select
                  aria-label="Select media provider extension"
                  className="manga-select"
                  value={selectedProviderId}
                  onChange={(e) => {
                    setSelectedProviderId(e.target.value);
                    setSourceMode('html5');
                  }}
                  style={{ padding: '6px 10px', fontSize: 11.5 }}
                >
                  {enabledProviders.length === 0 ? (
                    <option value="">No Provider Enabled</option>
                  ) : (
                    enabledProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        EXT: {p.name}
                      </option>
                    ))
                  )}
                </select>

                {/* Stream Quality / Variant Pills from Provider */}
                {providerSources.length > 0 && (
                  <div className="pill-tabs">
                    {providerSources.map((src, idx) => (
                      <button
                        key={`${src.url}-${idx}`}
                        type="button"
                        className={`pill-tab ${idx === activeSourceIdx && sourceMode === 'html5' ? 'is-active' : ''}`}
                        onClick={() => {
                          setActiveSourceIdx(idx);
                          setVideoSrc(src.url);
                          setVideoType(src.type === 'hls' || src.url.includes('.m3u8') ? 'hls' : 'mp4');
                          setSourceLabel(src.quality);
                          setSourceMode('html5');
                        }}
                      >
                        {src.quality}
                      </button>
                    ))}
                  </div>
                )}

                <SakugaTabs
                  label="Audio track"
                  compact
                  value={audioTrack}
                  options={[
                    { value: 'SUB', label: 'SUB' },
                    { value: 'DUB', label: 'DUB' },
                  ]}
                  onChange={(val) => setAudioTrack(val as 'SUB' | 'DUB')}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleLoadLocalFile(e.target.files?.[0])}
                />
                <button
                  type="button"
                  className="btn-dark-outline"
                  style={{ padding: '6px 11px', fontSize: 11.5 }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FolderOpen size={13} /> Local File
                </button>
              </div>
            </div>
          </div>

          {/* Active Extension Status + Direct HLS/MP4 Mount */}
          <section className="hud-panel has-sakuga-fx">
            <span className="hud-corner-tl" />
            <span className="hud-corner-br" />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--primary)', fontWeight: 800 }}>
                ACTIVE STREAM: {sourceLabel}
                <SakugaTooltip
                  text="Mount any self-hosted .m3u8 (HLS) or .mp4 URL, or pick a local video file from disk."
                  label="Stream mount help"
                />
              </span>
              {providerStatus && (
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--muted)' }}>
                  {providerStatus}
                </span>
              )}
            </div>
            <form onSubmit={handleLoadCustomUrl} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="url"
                className="manga-input"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="Or mount a direct self-hosted .m3u8 (HLS) / .mp4 URL..."
                style={{ flex: 1, minWidth: 240 }}
              />
              <SakugaButton type="submit" variant="secondary" compact>
                MOUNT URL
              </SakugaButton>
              <button
                type="button"
                className="btn-dark-outline"
                style={{ padding: '7px 12px', fontSize: 11.5 }}
                onClick={onOpenExtensions}
              >
                + Add Provider URL
              </button>
            </form>
          </section>

          {/* Series Metadata & Official Links Card */}
          <section className="hud-panel has-sakuga-fx">
            <span className="hud-corner-tl" />
            <span className="hud-corner-br" />
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
              <img
                src={currentAnime.coverImage}
                alt={title}
                style={{ width: 136, height: 196, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }}
              />
              <div style={{ flex: 1, minWidth: 250 }}>
                <div className="hero-badges" style={{ marginBottom: 8 }}>
                  <span className="meta-badge is-score">
                    <SakugaIcon name="star" size={12} color="currentColor" /> {currentAnime.score.toFixed(1)}
                  </span>
                  <span className="meta-badge">{currentAnime.format}</span>
                  <span className="meta-badge">{currentAnime.status}</span>
                  <span className="meta-badge">
                    {detail?.anime.season ? `${detail.anime.season} ` : ''}
                    {currentAnime.year}
                  </span>
                  <span className="meta-badge">{currentAnime.studio}</span>
                  {detail?.anime.source && <span className="meta-badge">SRC: {detail.anime.source}</span>}
                </div>
                <h1 style={{ margin: '0 0 4px', fontSize: 25, fontWeight: 900 }} data-anime-title>
                  {title}
                </h1>
                {detail?.anime.titleNative && (
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--zinc)', marginBottom: 10 }}>
                    {detail.anime.titleNative} · {detail.anime.popularity.toLocaleString()} members ·{' '}
                    {detail.anime.favourites.toLocaleString()} favorites
                  </div>
                )}
                <p style={{ margin: '0 0 12px', color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.6 }}>
                  {currentAnime.synopsis}
                </p>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                  {currentAnime.genres.map((g) => (
                    <span key={g} className="post-tag chamfer-sm">
                      {g.toUpperCase()}
                    </span>
                  ))}
                </div>
                <div className="ks-rating-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>
                      YOUR SCORE {userRating > 0 ? `(${userRating}/5)` : ''}
                    </span>
                    <SakugaWordArt word="pon" width={40} tone="subtle" rotate={6} opacity={0.85} />
                  </div>
                  <SakugaRating
                    label={`Rate ${title}`}
                    compact
                    value={userRating}
                    onChange={handleRateAnime}
                  />
                </div>
                {detail && detail.externalLinks.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      gap: 8,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-hud)',
                    }}
                  >
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--gray)', fontWeight: 800 }}>
                      OFFICIAL LINKS:
                    </span>
                    {detail.externalLinks.map((link) => (
                      <a
                        key={`${link.site}-${link.url}`}
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-dark-outline"
                        style={{ padding: '4px 10px', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                      >
                        {link.site} <ExternalLink size={11} />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Characters & Japanese Voice Actors */}
          {detail && detail.characters.length > 0 && (
            <section className="hud-panel">
              <span className="hud-corner-tl" />
              <span className="hud-corner-br" />
              <div className="hud-hdr">
                <div>
                  <h2 className="hud-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Users size={17} color="var(--primary)" /> Characters &amp; Voice Cast
                  </h2>
                  <div className="hud-underline">
                    <i /><i /><i />
                  </div>
                </div>
                <span className="meta-badge">ANILIST DB</span>
              </div>
              <div className="cast-grid">
                {detail.characters.map((ch) => (
                  <div key={ch.id} className="cast-card">
                    <div className="cast-side">
                      {ch.image && <img src={ch.image} alt={ch.name} className="cast-avatar" loading="lazy" />}
                      <div style={{ minWidth: 0 }}>
                        <div className="cast-name">{ch.name}</div>
                        <div className="cast-role">{ch.role}</div>
                      </div>
                    </div>
                    {ch.voiceActor && (
                      <div className="cast-side is-right">
                        <div style={{ minWidth: 0, textAlign: 'right' }}>
                          <div className="cast-name">{ch.voiceActor.name}</div>
                          <div className="cast-role">{ch.voiceActor.language}</div>
                        </div>
                        {ch.voiceActor.image && (
                          <img src={ch.voiceActor.image} alt={ch.voiceActor.name} className="cast-avatar" loading="lazy" />
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Related Series */}
          {detail && detail.relations.length > 0 && (
            <section className="hud-panel">
              <span className="hud-corner-tl" />
              <span className="hud-corner-br" />
              <div className="hud-hdr">
                <div>
                  <h2 className="hud-title">Related Series &amp; Franchise</h2>
                  <div className="hud-underline">
                    <i /><i /><i />
                  </div>
                </div>
              </div>
              <div className="rel-grid">
                {detail.relations.map((rel) => (
                  <button
                    key={`${rel.relationType}-${rel.id}`}
                    type="button"
                    className="rel-card"
                    onClick={() => onOpenAnimeById(rel.id)}
                  >
                    {rel.coverImage && <img src={rel.coverImage} alt="" className="rel-thumb" loading="lazy" />}
                    <div style={{ minWidth: 0 }}>
                      <span className="post-tag chamfer-sm" style={{ marginBottom: 4 }}>
                        {rel.relationType}
                      </span>
                      <div style={{ fontWeight: 700, fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {lang === 'JP' ? rel.titleJp : rel.titleEn}
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--zinc)' }}>
                        {rel.format} {rel.year ? `· ${rel.year}` : ''} {rel.score ? `· ★ ${rel.score}` : ''}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right: Episode Index with Real Thumbnails + Recommendations */}
        <aside className="dash-rail">
          <section className="hud-panel">
            <span className="hud-corner-tl" />
            <span className="hud-corner-br" />
            <div className="hud-hdr">
              <div>
                <h2 className="hud-title">Episodes ({episodes.length || currentAnime.episodesTotal || '?'})</h2>
                <div className="hud-underline">
                  <i /><i /><i />
                </div>
              </div>
              <span className="meta-badge" style={{ color: detail?.episodesSource !== 'generated' ? 'var(--primary)' : undefined }}>
                {loadingDetail
                  ? 'SYNCING...'
                  : detail?.episodesSource === 'anilist'
                    ? 'ANILIST EPS'
                    : detail?.episodesSource === 'jikan'
                      ? 'MAL / JIKAN'
                      : 'INDEX'}
              </span>
            </div>

            <div className="ep-detail-list">
              {episodes.map((ep) => (
                <button
                  key={ep.number}
                  type="button"
                  className={`ep-detail-row ${ep.number === episode ? 'is-active' : ''}`}
                  onClick={() => {
                    setEpisode(ep.number);
                    if (!selectedProviderId) {
                      setVideoSrc(OPEN_LICENSE_STREAMS[(ep.number - 1) % OPEN_LICENSE_STREAMS.length].url);
                      setVideoType('mp4');
                    }
                    setSourceMode('html5');
                  }}
                >
                  {ep.thumbnail ? (
                    <img
                      src={ep.thumbnail}
                      alt=""
                      style={{
                        width: 58,
                        height: 34,
                        objectFit: 'cover',
                        borderRadius: 4,
                        flexShrink: 0,
                        border: '2px solid var(--panel-border)',
                      }}
                      loading="lazy"
                    />
                  ) : (
                    <span className="ep-num-badge">{String(ep.number).padStart(2, '0')}</span>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="ep-row-title">
                      <span style={{ color: 'var(--primary)', fontFamily: 'var(--font-mono)', marginRight: 6 }}>
                        {String(ep.number).padStart(2, '0')}
                      </span>
                      {ep.title}
                    </div>
                    <div className="ep-row-meta">
                      {ep.site ? ep.site : ep.aired ? ep.aired : 'Indexed'}
                      {ep.score ? ` · ★ ${ep.score}` : ''}
                      {ep.filler ? ' · FILLER' : ''}
                      {ep.recap ? ' · RECAP' : ''}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="hud-panel">
            <span className="hud-corner-tl" />
            <span className="hud-corner-br" />
            <div className="hud-hdr">
              <div>
                <h2 className="hud-title">Recommendations</h2>
                <div className="hud-underline">
                  <i /><i /><i />
                </div>
              </div>
            </div>
            <div className="trend-list">
              {(detail?.recommendations ?? []).map((item, idx) => (
                <button key={item.id} type="button" className="trend-row" onClick={() => onOpenAnimeById(item.id)}>
                  {item.coverImage && <img src={item.coverImage} alt="" className="trend-watermark" loading="lazy" />}
                  <span className="trend-rank" style={{ fontSize: 18 }}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="trend-info">
                    <div className="trend-name" data-anime-title>
                      {lang === 'JP' ? item.titleJp : item.titleEn}
                    </div>
                    <div className="trend-sub">
                      {item.score ? `★ ${item.score.toFixed(1)} · ` : ''}
                      {item.format} {item.year ? `· ${item.year}` : ''}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
