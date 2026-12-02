import { useRef, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Link2,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  apiDeleteProvider,
  apiInstallProvider,
  apiPingProvider,
  apiTestProvider,
  apiToggleProvider,
  type MediaProviderRecord,
  type ProviderManifest,
} from '../data/apiClient';
import {
  SakugaButton,
  SakugaCheckbox,
  SakugaIcon,
  SakugaToggle,
  SakugaTooltip,
  SakugaWordArt,
  showSakugaToast,
  type SakugaButtonHandle,
} from './SakugaControls';

interface ExtensionsViewProps {
  providers: MediaProviderRecord[];
  onProvidersChange: (items: MediaProviderRecord[]) => void;
}

export default function ExtensionsView({ providers, onProvidersChange }: ExtensionsViewProps) {
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [customName, setCustomName] = useState('');
  const [testing, setTesting] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [probeState, setProbeState] = useState<{
    ok: boolean;
    message: string;
    manifest?: ProviderManifest;
  } | null>(null);
  const [rowHealth, setRowHealth] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [fxActive, setFxActive] = useState<boolean>(() => !(window.SakugaFX?.paused ?? false));
  const installBtnRef = useRef<SakugaButtonHandle | null>(null);

  const handleToggleFx = (enabled: boolean) => {
    setFxActive(enabled);
    if (window.SakugaFX) {
      window.SakugaFX.paused = !enabled;
    }
    if (enabled) showSakugaToast('Sakuga VFX: ENABLED');
  };

  const handleTest = async () => {
    if (!baseUrl.trim()) return;
    setTesting(true);
    setProbeState(null);
    const res = await apiTestProvider(baseUrl.trim(), apiKey.trim() || undefined);
    setTesting(false);
    if (res.ok && res.manifest) {
      setProbeState({
        ok: true,
        message: `Manifest verified: ${res.manifest.name} v${res.manifest.version} (${res.manifest.formats.join(', ').toUpperCase()})`,
        manifest: res.manifest,
      });
    } else {
      setProbeState({ ok: false, message: res.error || 'Could not reach manifest.json' });
    }
  };

  const handleInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baseUrl.trim()) return;
    setInstalling(true);
    setProbeState(null);
    const res = await apiInstallProvider(
      baseUrl.trim(),
      apiKey.trim() || undefined,
      customName.trim() || undefined,
    );
    setInstalling(false);
    if (res.item) {
      const next = [...providers.filter((p) => p.id !== res.item!.id), res.item];
      onProvidersChange(next);
      setBaseUrl('');
      setApiKey('');
      setCustomName('');
      setProbeState({ ok: true, message: `Installed provider "${res.item.name}" to SQLite!` });
      installBtnRef.current?.done(1.8);
      showSakugaToast(`Installed ${res.item.name}!`);
    } else {
      setProbeState({ ok: false, message: res.error || 'Failed to install provider.' });
    }
  };

  const handleToggle = async (prov: MediaProviderRecord, nextEnabled: boolean) => {
    const updated = await apiToggleProvider(prov.id, nextEnabled);
    if (updated) {
      onProvidersChange(providers.map((p) => (p.id === prov.id ? updated : p)));
      showSakugaToast(`${prov.name}: ${nextEnabled ? 'ON' : 'OFF'}`);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await apiDeleteProvider(id);
    if (ok) {
      onProvidersChange(providers.filter((p) => p.id !== id));
      showSakugaToast('Provider removed');
    }
  };

  const handleCheckRow = async (prov: MediaProviderRecord) => {
    setRowHealth((prev) => ({ ...prev, [prov.id]: { ok: true, text: 'Checking...' } }));
    const res = await apiPingProvider(prov.id);
    setRowHealth((prev) => ({
      ...prev,
      [prov.id]: res.ok
        ? { ok: true, text: `ONLINE · v${res.manifest?.version || prov.version}` }
        : { ok: false, text: res.error || 'OFFLINE' },
    }));
  };

  return (
    <div className="watch-wrap">
      <div className="section-hdr">
        <div>
          <h1 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <SakugaIcon name="plug" size={22} color="var(--primary)" /> Self-Hosted Media Extensions
            <SakugaWordArt word="kachi" width={66} tone="lime" rotate={-7} opacity={0.85} />
          </h1>
          <div className="hud-underline">
            <i /><i /><i />
          </div>
        </div>
        <span className="meta-badge is-score">
          {providers.filter((p) => p.enabled).length} / {providers.length} ACTIVE
        </span>
      </div>

      <div className="dashboard-grid">
        {/* Left: Install Form + Installed Extensions List */}
        <div className="dash-main">
          <section className="hud-panel has-sakuga-fx">
            <span className="hud-corner-tl" />
            <span className="hud-corner-br" />
            <div className="hud-hdr">
              <div>
                <h2 className="hud-title">Add Your Self-Hosted Provider URL</h2>
                <div className="hud-underline">
                  <i /><i /><i />
                </div>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="meta-badge">PROVIDER PROTOCOL v1</span>
                <SakugaTooltip
                  text="Connect your own self-hosted media server (Jellyfin, Plex, MinIO/R2, or local HTTP) speaking the 3-endpoint JSON spec."
                  label="Provider protocol help"
                />
              </div>
            </div>

            <form onSubmit={handleInstall} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label
                  htmlFor="prov-url"
                  style={{ display: 'block', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--muted)', marginBottom: 5 }}
                >
                  PROVIDER BASE URL (MUST SERVE /manifest.json)
                </label>
                <div className="splash-search-box" style={{ padding: '7px 12px' }}>
                  <Link2 size={16} color="var(--primary)" />
                  <input
                    id="prov-url"
                    type="url"
                    required
                    className="splash-search-input"
                    placeholder="https://your-server.example/api/provider  or  http://localhost:4100/api/provider"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label
                    htmlFor="prov-name"
                    style={{ display: 'block', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--muted)', marginBottom: 5 }}
                  >
                    DISPLAY LABEL (OPTIONAL)
                  </label>
                  <input
                    id="prov-name"
                    type="text"
                    className="manga-input"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Defaults to manifest.name"
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label
                    htmlFor="prov-key"
                    style={{ display: 'block', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--muted)', marginBottom: 5 }}
                  >
                    API KEY / BEARER TOKEN (OPTIONAL)
                  </label>
                  <input
                    id="prov-key"
                    type="password"
                    className="manga-input"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="Sent as x-api-key & Bearer"
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <SakugaButton
                  variant="secondary"
                  compact
                  disabled={testing || !baseUrl.trim()}
                  onClick={handleTest}
                >
                  <RefreshCw size={13} className={testing ? 'spin' : ''} />
                  {testing ? 'Probing...' : 'Test Manifest'}
                </SakugaButton>
                <SakugaButton
                  type="submit"
                  compact
                  disabled={installing || !baseUrl.trim()}
                  actionRef={installBtnRef}
                >
                  <SakugaIcon name="plug" size={14} color="var(--primary)" />
                  {installing ? 'Installing...' : 'Install Provider'}
                </SakugaButton>
              </div>

              {probeState && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 3,
                    border: '2.5px solid var(--manga-ink)',
                    boxShadow: '3px 3px 0 var(--manga-ink)',
                    background: probeState.ok ? 'var(--manga-yellow)' : '#fde7df',
                    color: 'var(--manga-ink)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontFamily: 'var(--font-mono)',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {probeState.ok ? (
                    <CheckCircle2 size={16} color="var(--primary)" />
                  ) : (
                    <XCircle size={16} color="var(--danger)" />
                  )}
                  <span>{probeState.message}</span>
                </div>
              )}
            </form>
          </section>

          {/* Installed Providers List */}
          <section className="hud-panel">
            <span className="hud-corner-tl" />
            <span className="hud-corner-br" />
            <div className="hud-hdr">
              <div>
                <h2 className="hud-title">Installed Providers ({providers.length})</h2>
                <div className="hud-underline">
                  <i /><i /><i />
                </div>
              </div>
              <span className="meta-badge">SQLITE PERSISTED</span>
            </div>

            <div className="trend-list">
              {providers.map((prov) => {
                const status = rowHealth[prov.id];
                return (
                  <div
                    key={prov.id}
                    className="post-item"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 14,
                      flexWrap: 'wrap',
                      opacity: prov.enabled ? 1 : 0.6,
                    }}
                  >
                    <div style={{ minWidth: 220, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 14 }}>{prov.name}</strong>
                        <span className="post-tag chamfer-sm" style={{ marginBottom: 0 }}>
                          v{prov.version}
                        </span>
                        {prov.formats.map((fmt) => (
                          <span key={fmt} className="meta-badge" style={{ padding: '1px 6px', fontSize: 10 }}>
                            {fmt.toUpperCase()}
                          </span>
                        ))}
                        {prov.hasApiKey && (
                          <span className="meta-badge" style={{ padding: '1px 6px', fontSize: 10 }}>
                            <KeyRound size={10} /> KEY SET
                          </span>
                        )}
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--primary)', marginTop: 4 }}>
                        {prov.baseUrl}
                      </div>
                      {prov.description && (
                        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>{prov.description}</div>
                      )}
                      {status && (
                        <div
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 10.5,
                            marginTop: 5,
                            color: status.ok ? 'var(--primary)' : 'var(--danger)',
                          }}
                        >
                          &gt; {status.text}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <button
                        type="button"
                        className="btn-dark-outline"
                        style={{ padding: '6px 10px', fontSize: 11 }}
                        onClick={() => handleCheckRow(prov)}
                      >
                        <RefreshCw size={12} /> Ping
                      </button>
                      <SakugaCheckbox
                        compact
                        checked={prov.enabled}
                        onChange={(next) => handleToggle(prov, next)}
                      >
                        {prov.enabled ? 'Active' : 'Off'}
                      </SakugaCheckbox>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 32, height: 32 }}
                        title="Remove provider"
                        onClick={() => handleDelete(prov.id)}
                      >
                        <Trash2 size={14} color="var(--danger)" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Rail: Sakuga VFX Toggle + Self-Hosted Protocol Reference */}
        <aside className="dash-rail">
          <section className="hud-panel has-sakuga-fx">
            <span className="hud-corner-tl" />
            <span className="hud-corner-br" />
            <div className="hud-hdr">
              <div>
                <h2 className="hud-title">Sakuga VFX Engine</h2>
                <div className="hud-underline">
                  <i /><i /><i />
                </div>
              </div>
              <span className="meta-badge is-score">{fxActive ? 'ACTIVE' : 'PAUSED'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
                Hand-painted 43-frame Sakuga switch + canvas impact bursts, smoke puffs, and manga SFX lettering.
              </p>
              <div className="ks-toggle-wrap">
                <SakugaToggle
                  label="Sakuga VFX animations"
                  checked={fxActive}
                  onChange={handleToggleFx}
                />
              </div>
            </div>
          </section>

          <section className="hud-panel">
            <span className="hud-corner-tl" />
            <span className="hud-corner-br" />
            <div className="hud-hdr">
              <div>
                <h2 className="hud-title">Protocol Spec</h2>
                <div className="hud-underline">
                  <i /><i /><i />
                </div>
              </div>
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.55 }}>
              Expose these 3 JSON endpoints from your own server (or run the included{' '}
              <code>provider-template/server.ts</code> on your VPS / homelab):
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontFamily: 'var(--font-mono)', fontSize: 11 }}>
              <div className="post-item">
                <div style={{ color: 'var(--primary)', fontWeight: 800 }}>1. GET /manifest.json</div>
                <pre style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', color: 'var(--muted)' }}>
{`{
  "id": "my-server",
  "name": "My Media Server",
  "version": "1.0.0",
  "formats": ["hls", "mp4"]
}`}
                </pre>
              </div>
              <div className="post-item">
                <div style={{ color: 'var(--primary)', fontWeight: 800 }}>2. GET /anime/:anilistId/episodes</div>
                <pre style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', color: 'var(--muted)' }}>
{`{
  "episodes": [
    { "id": "ep-1", "number": 1, "title": "Ep 1" }
  ]
}`}
                </pre>
              </div>
              <div className="post-item">
                <div style={{ color: 'var(--primary)', fontWeight: 800 }}>3. GET /streams/:episodeId</div>
                <pre style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', color: 'var(--muted)' }}>
{`{
  "sources": [
    { "quality": "1080p", "type": "hls", "url": "https://.../master.m3u8" }
  ],
  "subtitles": [
    { "lang": "en", "label": "English", "url": "https://.../ep1.vtt" }
  ]
}`}
                </pre>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
