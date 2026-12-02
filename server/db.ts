import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// Node 22 built-in SQLite (zero native compilation needed)
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => {
    exec: (sql: string) => void;
    prepare: (sql: string) => {
      get: (...params: unknown[]) => Record<string, unknown> | undefined;
      all: (...params: unknown[]) => Array<Record<string, unknown>>;
      run: (...params: unknown[]) => { changes: number };
    };
  };
};

export interface WatchlistRecord {
  animeId: number;
  titleEn: string;
  coverImage: string;
  status: 'WATCHING' | 'PLANNING' | 'COMPLETED';
  progressEp: number;
  updatedAt: number;
}

export interface DbPost {
  id: string;
  tag: 'DISCUSSION' | 'THEORY' | 'REVIEW' | 'NEWS' | 'SPOILER';
  title: string;
  author: string;
  rankStyle: 'circuit' | 'sakura' | 'ember' | 'tidal' | 'carbon';
  rankLabel: string;
  votes: number;
  replies: number;
  timeAgo: string;
}

export interface DbChatMessage {
  id: string;
  user: string;
  rankStyle: 'circuit' | 'sakura' | 'ember' | 'tidal' | 'carbon';
  text: string;
  time: string;
}

export interface MediaProviderRecord {
  id: string;
  name: string;
  baseUrl: string;
  apiKey?: string;
  hasApiKey: boolean;
  enabled: boolean;
  version: string;
  description: string;
  formats: Array<'hls' | 'mp4'>;
  createdAt: number;
}

let cacheHits = 0;
let cacheMisses = 0;

export function createDatabase(dbFilePath?: string) {
  const targetPath =
    dbFilePath || path.resolve(process.cwd(), 'server', 'data', 'kurostream.db');

  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);

  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS api_cache (
      cache_key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      fetched_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS watchlist (
      anime_id INTEGER PRIMARY KEY,
      title_en TEXT NOT NULL,
      cover_image TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'WATCHING',
      progress_ep INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS community_posts (
      id TEXT PRIMARY KEY,
      tag TEXT NOT NULL,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      rank_style TEXT NOT NULL,
      rank_label TEXT NOT NULL,
      votes INTEGER NOT NULL DEFAULT 1,
      replies INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      user TEXT NOT NULL,
      rank_style TEXT NOT NULL,
      text TEXT NOT NULL,
      time_label TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_key TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      version TEXT NOT NULL DEFAULT '1.0.0',
      description TEXT NOT NULL DEFAULT '',
      formats_json TEXT NOT NULL DEFAULT '["hls","mp4"]',
      created_at INTEGER NOT NULL
    );
  `);

  // Seed built-in reference self-hosted provider once
  const provCountRow = db.prepare('SELECT COUNT(*) as cnt FROM media_providers').get();
  if (Number(provCountRow?.cnt ?? 0) === 0) {
    const port = process.env.PORT || '4000';
    db.prepare(
      'INSERT INTO media_providers (id, name, base_url, api_key, enabled, version, description, formats_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(
      'builtin-open-media',
      'Built-In Open Media Provider',
      `http://localhost:${port}/api/provider-demo`,
      '',
      1,
      '1.0.0',
      'Reference self-hosted provider serving open-license Blender HLS/MP4 demos + WebVTT captions.',
      '["hls","mp4"]',
      Date.now(),
    );
  }

  // Seed initial community posts once
  const postCountRow = db.prepare('SELECT COUNT(*) as cnt FROM community_posts').get();
  if (Number(postCountRow?.cnt ?? 0) === 0) {
    const now = Date.now();
    const insPost = db.prepare(
      'INSERT INTO community_posts (id, tag, title, author, rank_style, rank_label, votes, replies, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    insPost.run('post-1', 'DISCUSSION', 'Which 2026 simulcast has the cleanest sakuga compositing so far?', 'n1ko84', 'circuit', 'ARCH-MOD', 184, 42, now - 7200_000);
    insPost.run('post-2', 'THEORY', 'Serial Experiments Lain predicted modern neural nets back in 1998', 'WiredGhost', 'tidal', 'NET-OPS', 139, 31, now - 18000_000);
    insPost.run('post-3', 'REVIEW', 'AniList GraphQL + Jikan episode indexing keeps metadata under 5ms via SQLite', 'KuroFrame', 'ember', 'BACKEND', 97, 19, now - 28800_000);
    insPost.run('post-4', 'NEWS', 'Live 7-day airing schedule & character VA metadata now synced!', 'SakuraPulse', 'sakura', 'CURATOR', 76, 14, now - 86400_000);
  }

  // Seed initial chat messages once
  const chatCountRow = db.prepare('SELECT COUNT(*) as cnt FROM chat_messages').get();
  if (Number(chatCountRow?.cnt ?? 0) === 0) {
    const now = Date.now();
    const insChat = db.prepare(
      'INSERT INTO chat_messages (id, user, rank_style, text, time_label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    insChat.run('c1', 'NyanKite', 'sakura', 'Frieren soundtrack still hits different', '00:52', now - 300_000);
    insChat.run('c2', 'n1ko84', 'circuit', 'AniList + Jikan SQLite metadata backend is live!', '00:55', now - 180_000);
    insChat.run('c3', 'KuroFrame', 'ember', 'try searching any anime in history with Cmd/Ctrl+S', '00:58', now - 90_000);
    insChat.run('c4', 'WiredGhost', 'tidal', 'open any series to see real episode titles, VAs & relations', '01:01', now - 30_000);
  }

  function getCached<T>(key: string): T | null {
    const row = db.prepare('SELECT payload, expires_at FROM api_cache WHERE cache_key = ?').get(key);
    if (!row) {
      cacheMisses += 1;
      return null;
    }
    if (Date.now() > Number(row.expires_at)) {
      cacheMisses += 1;
      return null;
    }
    cacheHits += 1;
    try {
      return JSON.parse(String(row.payload)) as T;
    } catch {
      return null;
    }
  }

  function setCached<T>(key: string, data: T, ttlMs: number): void {
    const now = Date.now();
    db.prepare(
      'INSERT INTO api_cache (cache_key, payload, fetched_at, expires_at) VALUES (?, ?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload, fetched_at=excluded.fetched_at, expires_at=excluded.expires_at',
    ).run(key, JSON.stringify(data), now, now + ttlMs);
  }

  function getCacheStats() {
    const totalEntries = Number(db.prepare('SELECT COUNT(*) as cnt FROM api_cache').get()?.cnt ?? 0);
    const activeEntries = Number(
      db.prepare('SELECT COUNT(*) as cnt FROM api_cache WHERE expires_at > ?').get(Date.now())?.cnt ?? 0,
    );
    return { totalEntries, activeEntries, cacheHits, cacheMisses, dbPath: targetPath };
  }

  function listWatchlist(): WatchlistRecord[] {
    const rows = db.prepare('SELECT * FROM watchlist ORDER BY updated_at DESC').all();
    return rows.map((r) => ({
      animeId: Number(r.anime_id),
      titleEn: String(r.title_en),
      coverImage: String(r.cover_image),
      status: String(r.status) as WatchlistRecord['status'],
      progressEp: Number(r.progress_ep),
      updatedAt: Number(r.updated_at),
    }));
  }

  function upsertWatchlist(entry: Omit<WatchlistRecord, 'updatedAt'>): WatchlistRecord {
    const updatedAt = Date.now();
    db.prepare(
      'INSERT INTO watchlist (anime_id, title_en, cover_image, status, progress_ep, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(anime_id) DO UPDATE SET title_en=excluded.title_en, cover_image=excluded.cover_image, status=excluded.status, progress_ep=excluded.progress_ep, updated_at=excluded.updated_at',
    ).run(entry.animeId, entry.titleEn, entry.coverImage, entry.status, entry.progressEp, updatedAt);
    return { ...entry, updatedAt };
  }

  function removeWatchlist(animeId: number): boolean {
    const res = db.prepare('DELETE FROM watchlist WHERE anime_id = ?').run(animeId);
    return res.changes > 0;
  }

  function formatRelative(createdAt: number): string {
    const mins = Math.max(1, Math.floor((Date.now() - createdAt) / 60_000));
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  }

  function listPosts(): DbPost[] {
    const rows = db.prepare('SELECT * FROM community_posts ORDER BY votes DESC, created_at DESC LIMIT 20').all();
    return rows.map((r) => ({
      id: String(r.id),
      tag: String(r.tag) as DbPost['tag'],
      title: String(r.title),
      author: String(r.author),
      rankStyle: String(r.rank_style) as DbPost['rankStyle'],
      rankLabel: String(r.rank_label),
      votes: Number(r.votes),
      replies: Number(r.replies),
      timeAgo: formatRelative(Number(r.created_at)),
    }));
  }

  function createPost(input: { tag: DbPost['tag']; title: string; author?: string }): DbPost {
    const id = `post-${Date.now()}`;
    const createdAt = Date.now();
    const author = (input.author || 'n1ko84').slice(0, 24);
    db.prepare(
      'INSERT INTO community_posts (id, tag, title, author, rank_style, rank_label, votes, replies, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(id, input.tag, input.title.trim().slice(0, 140), author, 'circuit', 'MEMBER', 1, 0, createdAt);
    return {
      id,
      tag: input.tag,
      title: input.title.trim().slice(0, 140),
      author,
      rankStyle: 'circuit',
      rankLabel: 'MEMBER',
      votes: 1,
      replies: 0,
      timeAgo: 'just now',
    };
  }

  function upvotePost(id: string): DbPost | null {
    const res = db.prepare('UPDATE community_posts SET votes = votes + 1 WHERE id = ?').run(id);
    if (res.changes === 0) return null;
    const row = db.prepare('SELECT * FROM community_posts WHERE id = ?').get(id);
    if (!row) return null;
    return {
      id: String(row.id),
      tag: String(row.tag) as DbPost['tag'],
      title: String(row.title),
      author: String(row.author),
      rankStyle: String(row.rank_style) as DbPost['rankStyle'],
      rankLabel: String(row.rank_label),
      votes: Number(row.votes),
      replies: Number(row.replies),
      timeAgo: formatRelative(Number(row.created_at)),
    };
  }

  function listChat(limit = 40): DbChatMessage[] {
    const rows = db
      .prepare('SELECT * FROM chat_messages ORDER BY created_at DESC LIMIT ?')
      .all(limit)
      .reverse();
    return rows.map((r) => ({
      id: String(r.id),
      user: String(r.user),
      rankStyle: String(r.rank_style) as DbChatMessage['rankStyle'],
      text: String(r.text),
      time: String(r.time_label),
    }));
  }

  function addChat(user: string, text: string, rankStyle: DbChatMessage['rankStyle'] = 'circuit'): DbChatMessage {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const id = `c-${Date.now()}`;
    const cleanUser = (user.trim() || 'n1ko84').slice(0, 24);
    const cleanText = text.trim().slice(0, 280);
    db.prepare(
      'INSERT INTO chat_messages (id, user, rank_style, text, time_label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, cleanUser, rankStyle, cleanText, time, Date.now());
    return { id, user: cleanUser, rankStyle, text: cleanText, time };
  }

  function mapProviderRow(r: Record<string, unknown>, includeSecret = false): MediaProviderRecord {
    let formats: Array<'hls' | 'mp4'> = ['hls', 'mp4'];
    try {
      formats = JSON.parse(String(r.formats_json || '["hls","mp4"]')) as Array<'hls' | 'mp4'>;
    } catch {
      formats = ['hls', 'mp4'];
    }
    const rawKey = String(r.api_key || '');
    return {
      id: String(r.id),
      name: String(r.name),
      baseUrl: String(r.base_url),
      ...(includeSecret ? { apiKey: rawKey } : {}),
      hasApiKey: rawKey.length > 0,
      enabled: Number(r.enabled) === 1,
      version: String(r.version || '1.0.0'),
      description: String(r.description || ''),
      formats,
      createdAt: Number(r.created_at),
    };
  }

  function listProviders(includeSecret = false): MediaProviderRecord[] {
    const rows = db.prepare('SELECT * FROM media_providers ORDER BY created_at ASC').all();
    return rows.map((r) => mapProviderRow(r, includeSecret));
  }

  function getProviderById(id: string, includeSecret = false): MediaProviderRecord | null {
    const row = db.prepare('SELECT * FROM media_providers WHERE id = ?').get(id);
    return row ? mapProviderRow(row, includeSecret) : null;
  }

  function upsertProvider(input: {
    id: string;
    name: string;
    baseUrl: string;
    apiKey?: string;
    enabled?: boolean;
    version?: string;
    description?: string;
    formats?: Array<'hls' | 'mp4'>;
  }): MediaProviderRecord {
    const now = Date.now();
    const enabledInt = input.enabled === false ? 0 : 1;
    const formatsJson = JSON.stringify(input.formats && input.formats.length > 0 ? input.formats : ['hls', 'mp4']);
    db.prepare(
      `INSERT INTO media_providers (id, name, base_url, api_key, enabled, version, description, formats_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name=excluded.name,
         base_url=excluded.base_url,
         api_key=excluded.api_key,
         enabled=excluded.enabled,
         version=excluded.version,
         description=excluded.description,
         formats_json=excluded.formats_json`,
    ).run(
      input.id,
      input.name,
      input.baseUrl,
      input.apiKey || '',
      enabledInt,
      input.version || '1.0.0',
      input.description || '',
      formatsJson,
      now,
    );
    return getProviderById(input.id, false)!;
  }

  function setProviderEnabled(id: string, enabled: boolean): MediaProviderRecord | null {
    const res = db.prepare('UPDATE media_providers SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
    if (res.changes === 0) return null;
    return getProviderById(id, false);
  }

  function deleteProvider(id: string): boolean {
    const res = db.prepare('DELETE FROM media_providers WHERE id = ?').run(id);
    return res.changes > 0;
  }

  return {
    getCached,
    setCached,
    getCacheStats,
    listWatchlist,
    upsertWatchlist,
    removeWatchlist,
    listPosts,
    createPost,
    upvotePost,
    listChat,
    addChat,
    listProviders,
    getProviderById,
    upsertProvider,
    setProviderEnabled,
    deleteProvider,
  };
}

export type KuroDb = ReturnType<typeof createDatabase>;
