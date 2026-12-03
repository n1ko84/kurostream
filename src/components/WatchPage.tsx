import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  ExternalLink,
  Lightbulb,
  Maximize,
  Minimize,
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
  SakugaTabs,
  SakugaWordArt,
  showSakugaToast,
  type SakugaButtonHandle,
} from './SakugaControls';
import {
  formatTimecode,
  getDisplayTitle,
  type AnimeEntry,
  type TitleLang,
} from '../data/catalog';
import {
  apiGetAnimeDetail,
  apiGetWatchEpisodes,
  apiGetWatchStreams,
  type AnimeDetailResponse,
  type StreamEpisode,
  type StreamSource,
  type StreamSubtitle,
} from '../data/apiClient';

interface WatchPageProps {
  anime: AnimeEntry;
  lang: TitleLang;
  inWatchlist: boolean;
  onToggleWatchlist: (anime: AnimeEntry, progressEp: number) => void;
  onBack: () => void;
  onOpenAnimeById: (id: number, fallback?: AnimeEntry) => void;
}

export default function WatchPage({
  anime,
  lang,
  inWatchlist,
  onToggleWatchlist,
  onBack,
  onOpenAnimeById,
}: WatchPageProps) {
  const [detail, setDetail] = useState<AnimeDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(true);
  const [episode, setEpisode] = useState(1);
  const [audioTrack, setAudioTrack] = useState<'SUB' | 'DUB'>('SUB');
  const [sourceMode, setSourceMode] = useState<'html5' | 'trailer'>('html5');

  // Direct Backend Stream state
  const [streamEpisodes, setStreamEpisodes] = useState<StreamEpisode[]>([]);
  const [streamSources, setStreamSources] = useState<StreamSource[]>([]);
  const [streamSubtitles, setStreamSubtitles] = useState<StreamSubtitle[]>([]);
  const [episodeFallbackSubtitles, setEpisodeFallbackSubtitles] = useState<StreamSubtitle[]>([]);
  const [activeSourceIdx, setActiveSourceIdx] = useState<number>(0);
  const [activeSubLang, setActiveSubLang] = useState<string>('en');
  const [streamStatus, setStreamStatus] = useState<string>('');

  const [videoSrc, setVideoSrc] = useState<string>('');
  const [videoType, setVideoType] = useState<'hls' | 'mp4'>('hls');
  const [lightsOff, setLightsOff] = useState(false);

  // HLS Quality levels (populated by hls.js for .m3u8 streams)
  const [hlsLevels, setHlsLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [hlsLevelIdx, setHlsLevelIdx] = useState<number>(-1); // -1 = AUTO
  const hlsRef = useRef<Hls | null>(null);

  // Custom integrated on-screen video HUD controls state
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const watchlistBtnRef = useRef<SakugaButtonHandle | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(85);
  const [currentTime, setCurrentTime] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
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

  const activateStreamSource = useCallback(
    (
      sources: StreamSource[],
      idx: number,
      fallbackSubs: StreamSubtitle[],
      statusNote?: string,
    ) => {
      const target = sources[idx];
      if (!target) return;
      const nextSubs = target.subtitles && target.subtitles.length > 0 ? target.subtitles : fallbackSubs;
      setActiveSourceIdx(idx);
      setStreamSubtitles(nextSubs);
      setVideoSrc(target.url);
      setVideoType(target.type === 'hls' || target.url.includes('.m3u8') ? 'hls' : 'mp4');
      setActiveSubLang((curr) => {
        if (curr === 'off') return 'off';
        if (nextSubs.some((s) => s.lang === curr)) return curr;
        return nextSubs.find((s) => s.lang === 'en')?.lang ?? nextSubs[0]?.lang ?? curr;
      });
      if (statusNote !== undefined) {
        setStreamStatus(statusNote);
      }
    },
    [],
  );

  // Fetch episode map directly from backend streaming API
  useEffect(() => {
    setStreamEpisodes([]);
    setStreamSources([]);
    setStreamSubtitles([]);
    setEpisodeFallbackSubtitles([]);
    setActiveSourceIdx(0);
    setVideoSrc('');

    let alive = true;
    setStreamStatus('Loading episodes...');
    apiGetWatchEpisodes(anime.id).then((res) => {
      if (!alive) return;
      setStreamEpisodes(res.episodes);
      if (res.episodes.length === 0) {
        setStreamStatus(res.error || 'No playable episodes available yet.');
      }
    });
    return () => {
      alive = false;
    };
  }, [anime.id]);

  // Resolve streams & subtitles for the selected episode and audio track
  useEffect(() => {
    const matchEp =
      streamEpisodes.find((e) => e.number === episode && (!e.audio || e.audio.includes(audioTrack))) ||
      streamEpisodes.find((e) => e.number === episode) ||
      streamEpisodes[0];
    if (!matchEp) return;

    let alive = true;
    setStreamSources([]);
    setStreamSubtitles([]);
    setEpisodeFallbackSubtitles([]);
    setVideoSrc('');
    setStreamStatus(`Loading EP ${matchEp.number} (${audioTrack})...`);

    apiGetWatchStreams(anime.id, matchEp.id, audioTrack).then((res) => {
      if (!alive) return;
      setStreamSources(res.sources);
      setEpisodeFallbackSubtitles(res.subtitles);
      if (res.sources.length > 0) {
        activateStreamSource(res.sources, 0, res.subtitles, '');
      } else {
        setStreamSubtitles([]);
        setStreamStatus(res.error || 'No playable streams found for this episode.');
      }
    });
    return () => {
      alive = false;
    };
  }, [streamEpisodes, episode, audioTrack, anime.id, activateStreamSource]);

  const tryFallbackSource = useCallback(
    (reason: string) => {
      const nextIdx = activeSourceIdx + 1;
      if (nextIdx < streamSources.length) {
        const next = streamSources[nextIdx];
        activateStreamSource(
          streamSources,
          nextIdx,
          episodeFallbackSubtitles,
          `Switched to ${next.quality}`,
        );
      } else {
        setStreamStatus(`${reason} — try another server or episode.`);
      }
    },
    [activeSourceIdx, streamSources, episodeFallbackSubtitles, activateStreamSource],
  );

  const tryFallbackRef = useRef(tryFallbackSource);
  tryFallbackRef.current = tryFallbackSource;
  const audioTrackRef = useRef(audioTrack);
  audioTrackRef.current = audioTrack;

  // Wire hls.js cleanly whenever videoSrc / videoType changes
  useEffect(() => {
    const video = videoRef.current;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setHlsLevels([]);
    setHlsLevelIdx(-1);

    if (!video || sourceMode !== 'html5') return;
    if (!videoSrc) {
      video.removeAttribute('src');
      video.load();
      setIsPlaying(false);
      setIsBuffering(false);
      setCurrentTime(0);
      setBufferedEnd(0);
      setDuration(0);
      return;
    }

    const isHls = videoType === 'hls' || /\.m3u8($|\?)/i.test(videoSrc);
    if (isHls && Hls.isSupported()) {
      let mediaRecoveryAttempted = false;
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        fragLoadingTimeOut: 20000,
        manifestLoadingTimeOut: 20000,
      });
      hlsRef.current = hls;
      hls.loadSource(videoSrc);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const levels = hls.levels.map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `L${idx + 1}`,
        }));
        setHlsLevels(levels);
        if (hls.audioTracks.length > 1) {
          const wantedTrack = audioTrackRef.current;
          const wantedIdx = hls.audioTracks.findIndex((t) => {
            const label = `${t.lang || ''} ${t.name || ''}`.toLowerCase();
            return wantedTrack === 'DUB'
              ? /\b(?:en|eng|english)\b/.test(label)
              : /\b(?:ja|jpn|japanese|native)\b/.test(label);
          });
          if (wantedIdx >= 0) {
            hls.audioTrack = wantedIdx;
          }
        }
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecoveryAttempted) {
          mediaRecoveryAttempted = true;
          hls.recoverMediaError();
          return;
        }
        tryFallbackRef.current(`Stream error (${data.details})`);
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

  const syncTextTracks = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const tracks = video.textTracks;
    let shown = false;
    for (let i = 0; i < tracks.length; i++) {
      if (!shown && activeSubLang !== 'off' && tracks[i].language === activeSubLang) {
        tracks[i].mode = 'showing';
        shown = true;
      } else {
        tracks[i].mode = 'hidden';
      }
    }
  }, [activeSubLang]);

  // Sync WebVTT textTrack visibility
  useEffect(() => {
    syncTextTracks();
  }, [syncTextTracks, streamSubtitles, videoSrc]);

  const currentAnime = detail?.anime ?? anime;
  const title = getDisplayTitle(currentAnime, lang);
  const episodes = detail?.episodes ?? [];
  const activeEpMeta = episodes.find((e) => e.number === episode);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (isPlaying) {
      idleTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2800);
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!isPlaying) {
      setControlsVisible(true);
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      return;
    }
    idleTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 2800);
    return () => {
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [isPlaying]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === stageRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v || !videoSrc) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }, [videoSrc]);

  const seekBy = useCallback((delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
    setCurrentTime(v.currentTime);
  }, []);

  const handleVolumeChange = useCallback((nextPct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextPct)));
    setVolume(clamped);
    setMuted(clamped === 0);
    if (videoRef.current) {
      videoRef.current.volume = clamped / 100;
      videoRef.current.muted = clamped === 0;
    }
  }, []);

  const toggleMute = useCallback(() => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (videoRef.current) videoRef.current.muted = nextMuted;
  }, [muted]);

  const toggleFullscreen = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement === stage) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      stage.requestFullscreen?.().catch(() => {});
    }
  }, []);

  // Keyboard shortcuts for integrated player
  useEffect(() => {
    if (sourceMode !== 'html5') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'k') {
        e.preventDefault();
        togglePlay();
        revealControls();
      } else if (key === 'arrowleft' || key === 'j') {
        e.preventDefault();
        seekBy(-10);
        revealControls();
      } else if (key === 'arrowright' || key === 'l') {
        e.preventDefault();
        seekBy(10);
        revealControls();
      } else if (key === 'm') {
        e.preventDefault();
        toggleMute();
        revealControls();
      } else if (key === 'f') {
        e.preventDefault();
        toggleFullscreen();
        revealControls();
      } else if (key === 'c' && streamSubtitles.length > 0) {
        e.preventDefault();
        setActiveSubLang((curr) => (curr === 'off' ? streamSubtitles[0].lang : 'off'));
        revealControls();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sourceMode, togglePlay, seekBy, toggleMute, toggleFullscreen, revealControls, streamSubtitles]);

  const selectQualityLevel = (lvlIdx: number) => {
    setHlsLevelIdx(lvlIdx);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = lvlIdx;
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;
  const isLoadingStream = !videoSrc && Boolean(streamStatus) && /^Loading/i.test(streamStatus);
  const showOverlay = controlsVisible || !isPlaying || isBuffering || !videoSrc;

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
        {/* Left: Adaptive HLS HUD Player + Full Metadata */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className={`player-shell ${lightsOff ? 'is-spotlight' : ''}`}>
            <div
              ref={stageRef}
              className={`player-stage ${sourceMode === 'html5' && isPlaying && !showOverlay ? 'is-idle' : ''}`}
              onMouseMove={sourceMode === 'html5' ? revealControls : undefined}
              onMouseLeave={() => {
                if (isPlaying) setControlsVisible(false);
              }}
              onTouchStart={sourceMode === 'html5' ? revealControls : undefined}
            >
              {sourceMode === 'trailer' && currentAnime.trailerYoutubeId ? (
                <iframe
                  className="player-iframe"
                  src={`https://www.youtube-nocookie.com/embed/${currentAnime.trailerYoutubeId}?rel=0`}
                  title={`${title} Official Trailer`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <>
                  <video
                    ref={videoRef}
                    className="player-video"
                    crossOrigin="anonymous"
                    poster={activeEpMeta?.thumbnail || currentAnime.bannerImage}
                    muted={muted}
                    onClick={() => {
                      togglePlay();
                      revealControls();
                    }}
                    onDoubleClick={toggleFullscreen}
                    onPlay={() => {
                      setIsPlaying(true);
                      setIsBuffering(false);
                    }}
                    onPause={() => setIsPlaying(false)}
                    onWaiting={() => setIsBuffering(true)}
                    onPlaying={() => setIsBuffering(false)}
                    onCanPlay={() => setIsBuffering(false)}
                    onProgress={(e) => {
                      const v = e.currentTarget;
                      if (v.buffered.length > 0) {
                        setBufferedEnd(v.buffered.end(v.buffered.length - 1));
                      }
                    }}
                    onTimeUpdate={(e) => {
                      const v = e.currentTarget;
                      setCurrentTime(v.currentTime);
                      if (v.buffered.length > 0) {
                        setBufferedEnd(v.buffered.end(v.buffered.length - 1));
                      }
                    }}
                    onLoadedMetadata={(e) => {
                      setDuration(e.currentTarget.duration);
                      setBufferedEnd(0);
                      setIsBuffering(false);
                      syncTextTracks();
                    }}
                    onError={() => {
                      setIsBuffering(false);
                      if (videoType === 'mp4' && videoSrc && streamSources.length > 0) {
                        tryFallbackSource('Video playback error');
                      }
                    }}
                  >
                    {streamSubtitles.map((sub, idx) => (
                      <track
                        key={`${sub.url}-${idx}`}
                        kind="subtitles"
                        src={sub.url}
                        srcLang={sub.lang}
                        label={sub.label}
                        default={idx === 0 && sub.lang === activeSubLang}
                      />
                    ))}
                  </video>

                  {/* Center Play / Loading / Status Overlay */}
                  <div className="player-center-layer">
                    {isLoadingStream || isBuffering ? (
                      <div className="player-status-pill">
                        <span className="player-spinner" />
                        <span>{isLoadingStream ? streamStatus : 'Buffering...'}</span>
                      </div>
                    ) : !videoSrc && streamStatus ? (
                      <div className="player-status-pill">{streamStatus}</div>
                    ) : !isPlaying && videoSrc ? (
                      <button
                        type="button"
                        className="player-center-play"
                        aria-label="Play episode"
                        onClick={() => {
                          togglePlay();
                          revealControls();
                        }}
                      >
                        <Play size={28} fill="currentColor" style={{ marginLeft: 3 }} />
                      </button>
                    ) : null}
                  </div>

                  {/* Integrated Top + Bottom On-Screen HUD */}
                  <div className={`player-overlay ${showOverlay ? '' : 'is-hidden'}`}>
                    <div className="player-top-hud">
                      <div className="player-top-title">
                        <span className="player-top-ep">EP {episode}</span>
                        <span className="player-top-name">
                          {activeEpMeta?.title || title}
                        </span>
                      </div>
                      <span className="player-top-badge">
                        {audioTrack} · {videoType.toUpperCase()}
                      </span>
                    </div>

                    <div
                      className="player-bottom-hud"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="player-scrubber-wrap">
                        <div className="player-scrubber-track">
                          <div className="player-scrubber-buffered" style={{ width: `${bufferedPct}%` }} />
                          <div className="player-scrubber-fill" style={{ width: `${progressPct}%` }} />
                        </div>
                        <input
                          type="range"
                          className="player-scrubber"
                          min={0}
                          max={duration || 100}
                          step={0.1}
                          value={currentTime}
                          aria-label="Seek video timeline"
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            if (videoRef.current) videoRef.current.currentTime = next;
                            setCurrentTime(next);
                          }}
                        />
                      </div>

                      <div className="player-bar-row">
                        <div className="player-ctrl-group">
                          <button
                            type="button"
                            data-sakuga="play"
                            className="player-ctrl-btn is-primary"
                            onClick={togglePlay}
                            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                          >
                            {isPlaying ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
                            {isPlaying ? 'Pause' : 'Play'}
                          </button>
                          <button
                            type="button"
                            data-sakuga="seek-back"
                            className="player-ctrl-btn"
                            onClick={() => seekBy(-10)}
                            title="Back 10s (←)"
                          >
                            <RotateCcw size={14} />
                          </button>
                          <button
                            type="button"
                            data-sakuga="seek-fwd"
                            className="player-ctrl-btn"
                            onClick={() => seekBy(10)}
                            title="Forward 10s (→)"
                          >
                            <RotateCw size={14} />
                          </button>
                          <div className="player-vol-cluster">
                            <button
                              type="button"
                              className="player-ctrl-btn"
                              onClick={toggleMute}
                              title={muted ? 'Unmute (M)' : 'Mute (M)'}
                            >
                              {muted || volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
                            </button>
                            <input
                              type="range"
                              className="player-vol-range"
                              aria-label="Player volume"
                              min={0}
                              max={100}
                              step={5}
                              value={muted ? 0 : volume}
                              onChange={(e) => handleVolumeChange(Number(e.target.value))}
                            />
                          </div>
                          <span className="player-timecode">
                            {formatTimecode(currentTime)} / {formatTimecode(duration)}
                          </span>
                        </div>

                        <div className="player-ctrl-group">
                          {/* Adaptive HLS Quality Selector */}
                          {hlsLevels.length > 0 && (
                            <select
                              aria-label="HLS adaptive quality"
                              className="player-ctrl-select"
                              value={hlsLevelIdx}
                              onChange={(e) => selectQualityLevel(Number(e.target.value))}
                            >
                              <option value={-1}>AUTO</option>
                              {hlsLevels.map((lvl) => (
                                <option key={lvl.index} value={lvl.index}>
                                  {lvl.label}
                                </option>
                              ))}
                            </select>
                          )}

                          {/* WebVTT Subtitle Track Selector */}
                          {streamSubtitles.length > 0 && (
                            <button
                              type="button"
                              className={`player-ctrl-btn ${activeSubLang !== 'off' ? 'is-on' : ''}`}
                              onClick={() =>
                                setActiveSubLang((curr) => (curr === 'off' ? streamSubtitles[0].lang : 'off'))
                              }
                              title="Toggle Subtitles (C)"
                            >
                              <Subtitles size={13} /> {activeSubLang === 'off' ? 'CC' : activeSubLang.toUpperCase()}
                            </button>
                          )}

                          <select
                            aria-label="Playback speed"
                            className="player-ctrl-select"
                            value={playbackRate}
                            onChange={(e) => {
                              const rate = Number(e.target.value);
                              setPlaybackRate(rate);
                              if (videoRef.current) videoRef.current.playbackRate = rate;
                            }}
                          >
                            {[0.5, 1, 1.25, 1.5, 2].map((r) => (
                              <option key={r} value={r}>
                                {r}x
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            className="player-ctrl-btn"
                            onClick={toggleFullscreen}
                            title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
                          >
                            {isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Playback Mode, Server & Audio Bar */}
            <div className="player-source-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {currentAnime.trailerYoutubeId && (
                  <div className="pill-tabs">
                    <button
                      type="button"
                      className={`pill-tab ${sourceMode === 'html5' ? 'is-active' : ''}`}
                      onClick={() => setSourceMode('html5')}
                    >
                      EPISODE
                    </button>
                    <button
                      type="button"
                      className={`pill-tab ${sourceMode === 'trailer' ? 'is-active' : ''}`}
                      onClick={() => setSourceMode('trailer')}
                    >
                      OFFICIAL TRAILER
                    </button>
                  </div>
                )}

                {/* Stream Server Pills */}
                {streamSources.length > 0 && (
                  <div className="pill-tabs">
                    {streamSources.map((src, idx) => (
                      <button
                        key={`${src.url}-${idx}`}
                        type="button"
                        className={`pill-tab ${idx === activeSourceIdx && sourceMode === 'html5' ? 'is-active' : ''}`}
                        onClick={() => {
                          activateStreamSource(
                            streamSources,
                            idx,
                            episodeFallbackSubtitles,
                            '',
                          );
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

              {streamStatus && videoSrc && (
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--muted)' }}>
                  {streamStatus}
                </span>
              )}
            </div>
          </div>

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
