import { useEffect, useState } from 'react';
import { Send, X } from 'lucide-react';
import { INITIAL_CHAT_MESSAGES, type ChatMessage } from '../data/catalog';
import { apiGetChat, apiSendChat } from '../data/apiClient';
import { SakugaIcon } from './SakugaControls';

export default function GlobalChatBar() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_CHAT_MESSAGES);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [tickerIdx, setTickerIdx] = useState(0);

  useEffect(() => {
    let alive = true;
    apiGetChat().then((items) => {
      if (alive && items.length > 0) setMessages(items);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTickerIdx((i) => (i + 1) % Math.max(1, messages.length));
    }, 5500);
    return () => window.clearInterval(id);
  }, [messages.length]);

  const latest = messages[tickerIdx % messages.length] ?? messages[messages.length - 1];

  const handleSend = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');

    const persisted = await apiSendChat('n1ko84', text);
    if (persisted) {
      setMessages((prev) => {
        setTickerIdx(prev.length);
        return [...prev, persisted];
      });
    } else {
      const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setMessages((prev) => {
        setTickerIdx(prev.length);
        return [...prev, { id: `m-${Date.now()}`, user: 'n1ko84', rankStyle: 'circuit', text, time: now }];
      });
    }
  };

  return (
    <>
      {open && (
        <aside className="chat-drawer" aria-label="Global community chat">
          <div
            style={{
              padding: '10px 14px',
              background: 'var(--manga-yellow)',
              borderBottom: '3px solid var(--panel-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              color: 'var(--manga-ink)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-mono)', fontSize: 12, fontWeight: 800 }}>
              <span className="live-dot" />
              GLOBAL CHAT // MANGA LOUNGE
            </div>
            <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => setOpen(false)} aria-label="Close chat">
              <X size={14} />
            </button>
          </div>

          <div className="chat-messages">
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  lineHeight: 1.45,
                  padding: '6px 9px',
                  background: 'var(--card)',
                  border: '2px solid var(--panel-border)',
                  borderRadius: 3,
                  boxShadow: '2px 2px 0 var(--panel-shadow)',
                }}
              >
                <span style={{ color: 'var(--zinc)', fontFamily: 'var(--font-mono)', fontSize: 10.5, marginRight: 6 }}>
                  {m.time}
                </span>
                <span className={`rank-name r-${m.rankStyle}`} style={{ marginRight: 6 }}>
                  {m.user}:
                </span>
                <span style={{ color: 'var(--fg)', fontWeight: 500 }}>{m.text}</span>
              </div>
            ))}
          </div>

          <form className="chat-form" onSubmit={handleSend}>
            <input
              type="text"
              className="manga-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Send a persistent message..."
              style={{ flex: 1, padding: '7px 10px', fontSize: 12.5 }}
            />
            <button type="submit" data-sakuga="send" className="signin-btn chamfer-sm" style={{ padding: '7px 12px', display: 'grid', placeItems: 'center' }} aria-label="Send message">
              <Send size={14} />
            </button>
          </form>
        </aside>
      )}

      <div
        className="chat-bar"
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setOpen((o) => !o);
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, overflow: 'hidden' }}>
          <span className="live-dot" />
          <span className={`rank-name r-${latest.rankStyle}`}>{latest.user}</span>
          <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {latest.text}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--gray)', flexShrink: 0 }}>
          <SakugaIcon name="chat" size={14} color="var(--primary)" />
          <span>{messages.length} msgs · Live DB</span>
        </div>
      </div>
    </>
  );
}
