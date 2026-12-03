import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import type { Request, Response } from 'express';

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const MAX_SESSIONS = 2000;
const PROXY_FETCH_TIMEOUT_MS = 20_000;

const FLIX_IMAGE_SEGMENT_XOR_KEY = Uint8Array.from([
  157, 42, 241, 71, 179, 142, 92, 112,
  166, 25, 228, 59, 216, 98, 15, 197,
]);

export type ProxyKind = 'hls' | 'seg' | 'raw' | 'sub';

export interface StreamProxySessionOptions {
  referer?: string;
  origin?: string;
  headers?: Record<string, string>;
  playlistKey?: string;
  unwrapFlixSegments?: boolean;
}

interface StoredProxySession extends StreamProxySessionOptions {
  createdAt: number;
}

const hmacSecret = crypto.randomBytes(32);
const sessions = new Map<string, StoredProxySession>();

function pruneSessions(now = Date.now()): void {
  for (const [id, entry] of sessions) {
    if (now - entry.createdAt > SESSION_TTL_MS) {
      sessions.delete(id);
    }
  }
  while (sessions.size > MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '0:0:0:0:0:0:0:1') {
    return true;
  }
  const v4Mapped = host.startsWith('::ffff:') ? host.slice(7) : host;
  const ipv4Match = v4Mapped.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    return false;
  }
  if (host.includes(':')) {
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd') || host === '::') {
      return true;
    }
  }
  return false;
}

export function validateExternalHttpUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid stream URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https stream URLs are allowed');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error('Private or loopback stream URLs are blocked');
  }
  return parsed;
}

export function createProxySession(options: StreamProxySessionOptions): string {
  pruneSessions();
  const sid = crypto.randomBytes(8).toString('hex');
  sessions.set(sid, {
    ...options,
    createdAt: Date.now(),
  });
  return sid;
}

function computeSignature(kind: ProxyKind, sid: string, targetUrl: string): string {
  return crypto
    .createHmac('sha256', hmacSecret)
    .update(`${kind}|${sid}|${targetUrl}`)
    .digest()
    .subarray(0, 16)
    .toString('base64url');
}

export function signProxyUrl(kind: ProxyKind, sid: string, targetUrl: string): string {
  const sig = computeSignature(kind, sid, targetUrl);
  const params = new URLSearchParams({ sid, u: targetUrl, sig });
  return `/api/v1/stream-proxy/${kind}?${params.toString()}`;
}

function verifyProxyRequest(
  kind: ProxyKind,
  sid: string,
  targetUrl: string,
  sig: string,
): StoredProxySession | null {
  if (!sid || !targetUrl || !sig) return null;
  const session = sessions.get(sid);
  if (!session) return null;
  if (Date.now() - session.createdAt > SESSION_TTL_MS) {
    sessions.delete(sid);
    return null;
  }
  const expected = computeSignature(kind, sid, targetUrl);
  const actualBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }
  try {
    validateExternalHttpUrl(targetUrl);
  } catch {
    return null;
  }
  return session;
}

function buildUpstreamHeaders(session: StoredProxySession, clientRange?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': DEFAULT_USER_AGENT,
    Accept: '*/*',
  };

  if (session.headers) {
    for (const [k, v] of Object.entries(session.headers)) {
      if (!v) continue;
      const lower = k.toLowerCase();
      if (lower === 'host' || lower === 'connection' || lower === 'content-length') continue;
      headers[k] = v;
    }
  }

  const hasReferer = Object.keys(headers).some((k) => k.toLowerCase() === 'referer');
  const hasOrigin = Object.keys(headers).some((k) => k.toLowerCase() === 'origin');

  if (!hasReferer && session.referer) {
    headers.Referer = session.referer;
  }
  if (!hasOrigin) {
    if (session.origin) {
      headers.Origin = session.origin;
    } else {
      const refVal =
        session.referer ||
        Object.entries(headers).find(([k]) => k.toLowerCase() === 'referer')?.[1];
      if (refVal) {
        try {
          headers.Origin = new URL(refVal).origin;
        } catch {
          // ignore malformed referer
        }
      }
    }
  }

  if (clientRange) {
    headers.Range = clientRange;
  }

  return headers;
}

export function decryptFlixManifest(raw: Buffer, playlistKey: string): string {
  const trimmed = raw.toString('utf8').trim();
  if (trimmed.startsWith('#EXTM3U')) return trimmed;

  const key = Buffer.from(playlistKey, 'base64');
  if (key.length === 0) {
    throw new Error('Invalid FlixCloud playlist key');
  }
  const payload = Buffer.from(trimmed, 'base64');
  const out = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i++) {
    out[i] = payload[i] ^ key[i % key.length];
  }
  const text = out.toString('utf8').trim();
  if (!text.startsWith('#EXTM3U')) {
    throw new Error('FlixCloud manifest decrypt failed');
  }
  return text;
}

export function unwrapFlixImageSegment(body: Buffer): { body: Buffer; unwrapped: boolean } {
  let offset = 0;
  let needsXor = false;

  const isWebp =
    body.length > 12 &&
    body[0] === 0x52 &&
    body[1] === 0x49 &&
    body[2] === 0x46 &&
    body[3] === 0x46 &&
    body[8] === 0x57 &&
    body[9] === 0x45 &&
    body[10] === 0x42 &&
    body[11] === 0x50;

  const isPng =
    body.length > 8 &&
    body[0] === 0x89 &&
    body[1] === 0x50 &&
    body[2] === 0x4e &&
    body[3] === 0x47 &&
    body[4] === 0x0d &&
    body[5] === 0x0a &&
    body[6] === 0x1a &&
    body[7] === 0x0a;

  if (isWebp) {
    offset = 12;
    needsXor = body[offset] !== 0x47;
  } else if (isPng) {
    offset = 8;
    needsXor = body[offset] !== 0x47;
  }

  if (!offset) {
    return { body, unwrapped: false };
  }

  const out = Buffer.from(body.subarray(offset));
  if (needsXor) {
    for (let i = 0; i < out.length; i++) {
      out[i] ^= FLIX_IMAGE_SEGMENT_XOR_KEY[i % FLIX_IMAGE_SEGMENT_XOR_KEY.length];
    }
  }
  return { body: out, unwrapped: true };
}

function resolvePlaylistUri(rawUri: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(rawUri, baseUrl).toString();
    validateExternalHttpUrl(resolved);
    return resolved;
  } catch {
    return null;
  }
}

export function rewriteHlsManifest(manifestText: string, baseUrl: string, sid: string): string {
  const lines = manifestText.split(/\r?\n/);
  const output: string[] = [];
  let expectVariantPlaylist = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      output.push(rawLine);
      continue;
    }

    if (trimmed.startsWith('#')) {
      if (trimmed.startsWith('#EXT-X-STREAM-INF')) {
        expectVariantPlaylist = true;
      }

      if (trimmed.includes('URI="')) {
        const rewritten = rawLine.replace(/URI="([^"]+)"/g, (full, rawUri: string) => {
          const resolved = resolvePlaylistUri(rawUri, baseUrl);
          if (!resolved) return full;

          let kind: ProxyKind = 'raw';
          if (
            trimmed.startsWith('#EXT-X-KEY') ||
            trimmed.startsWith('#EXT-X-SESSION-KEY') ||
            trimmed.startsWith('#EXT-X-MAP')
          ) {
            kind = 'raw';
          } else if (trimmed.startsWith('#EXT-X-MEDIA') || trimmed.startsWith('#EXT-X-I-FRAME-STREAM-INF')) {
            if (/TYPE=SUBTITLES/i.test(trimmed) && /\.(?:vtt|srt|ass|ssa)(?:$|\?)/i.test(resolved)) {
              kind = 'sub';
            } else {
              kind = 'hls';
            }
          } else if (/\.m3u8(?:$|\?)/i.test(resolved)) {
            kind = 'hls';
          } else {
            kind = 'seg';
          }
          return `URI="${signProxyUrl(kind, sid, resolved)}"`;
        });
        output.push(rewritten);
      } else {
        output.push(rawLine);
      }
      continue;
    }

    const resolved = resolvePlaylistUri(trimmed, baseUrl);
    if (!resolved) {
      output.push(rawLine);
      expectVariantPlaylist = false;
      continue;
    }

    const isChildPlaylist = expectVariantPlaylist || /\.m3u8(?:$|\?)/i.test(resolved);
    expectVariantPlaylist = false;
    output.push(signProxyUrl(isChildPlaylist ? 'hls' : 'seg', sid, resolved));
  }

  return output.join('\n');
}

function parseAssTimeToVtt(raw: string): { ms: number; text: string } | null {
  const match = raw.trim().match(/^(\d+):(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/);
  if (!match) return null;
  const h = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  const s = Number.parseInt(match[3], 10);
  const fracRaw = match[4];
  const msPart =
    fracRaw.length === 1
      ? Number.parseInt(fracRaw, 10) * 100
      : fracRaw.length === 2
        ? Number.parseInt(fracRaw, 10) * 10
        : Number.parseInt(fracRaw.slice(0, 3), 10);
  const totalMs = ((h * 60 + m) * 60 + s) * 1000 + msPart;
  const text = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(msPart).padStart(3, '0')}`;
  return { ms: totalMs, text };
}

function convertAssToWebVtt(assText: string): string {
  const lines = assText.split(/\r?\n/);
  let inEvents = false;
  let formatCols = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
  const cues: Array<{ startMs: number; start: string; end: string; text: string }> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('[')) {
      inEvents = line.toLowerCase() === '[events]';
      continue;
    }
    if (!inEvents) continue;

    if (/^format:/i.test(line)) {
      formatCols = line
        .slice(7)
        .split(',')
        .map((c) => c.trim().toLowerCase());
      continue;
    }

    if (!/^dialogue:/i.test(line)) continue;
    const payload = line.slice(9).trim();
    const parts: string[] = [];
    let current = '';
    const maxSplits = Math.max(1, formatCols.length - 1);
    let splits = 0;
    for (let i = 0; i < payload.length; i++) {
      if (payload[i] === ',' && splits < maxSplits) {
        parts.push(current);
        current = '';
        splits += 1;
      } else {
        current += payload[i];
      }
    }
    parts.push(current);

    const startIdx = formatCols.indexOf('start');
    const endIdx = formatCols.indexOf('end');
    const textIdx = formatCols.indexOf('text');
    if (startIdx < 0 || endIdx < 0 || textIdx < 0) continue;

    const start = parseAssTimeToVtt(parts[startIdx] || '');
    const end = parseAssTimeToVtt(parts[endIdx] || '');
    if (!start || !end || end.ms <= start.ms) continue;

    const rawText = parts[textIdx] || '';
    // Drop vector drawing lines ({\p1}...)
    if (/\{\\[^}]*\\p[1-9][^}]*\}/.test(rawText) || /\{\\p[1-9][^}]*\}/.test(rawText)) {
      continue;
    }
    const cleanText = rawText
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\N/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\h/g, ' ')
      .trim();
    if (!cleanText) continue;

    cues.push({ startMs: start.ms, start: start.text, end: end.text, text: cleanText });
  }

  cues.sort((a, b) => a.startMs - b.startMs);
  const blocks = cues.map((c) => `${c.start} --> ${c.end}\n${c.text}`);
  return `WEBVTT\n\n${blocks.join('\n\n')}\n`;
}

function convertSrtToWebVtt(srtText: string): string {
  const normalized = srtText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const converted = normalized.replace(
    /(\d{1,2}):(\d{2}):(\d{2}),(\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2}),(\d{1,3})/g,
    (_m, h1, m1, s1, ms1, h2, m2, s2, ms2) =>
      `${String(h1).padStart(2, '0')}:${m1}:${s1}.${String(ms1).padEnd(3, '0')} --> ${String(h2).padStart(2, '0')}:${m2}:${s2}.${String(ms2).padEnd(3, '0')}`,
  );
  return `WEBVTT\n\n${converted}\n`;
}

export function convertSubtitleToWebVtt(rawText: string): string {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const trimmedStart = cleaned.trimStart();
  if (/^WEBVTT(?:\s|$)/i.test(trimmedStart)) {
    return cleaned.replace(/\r\n/g, '\n');
  }
  if (/^\[Script Info\]/i.test(trimmedStart) || /^\[Events\]/im.test(cleaned) || /^Dialogue:/im.test(cleaned)) {
    return convertAssToWebVtt(cleaned);
  }
  return convertSrtToWebVtt(cleaned);
}

async function fetchUpstreamWithAbort(
  req: Request,
  targetUrl: string,
  headers: Record<string, string>,
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROXY_FETCH_TIMEOUT_MS);
  const onClose = () => controller.abort();
  req.once('close', onClose);
  try {
    return await fetch(targetUrl, {
      headers,
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    req.off('close', onClose);
  }
}

function setCommonCorsHeaders(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
}

export async function handleStreamProxyRequest(req: Request, res: Response, kind: ProxyKind): Promise<void> {
  const sid = String(req.query.sid || '');
  const targetUrl = String(req.query.u || '');
  const sig = String(req.query.sig || '');

  const session = verifyProxyRequest(kind, sid, targetUrl, sig);
  if (!session) {
    res.status(403).json({ error: 'Invalid or expired stream proxy token' });
    return;
  }

  const clientRange = kind === 'raw' || kind === 'seg' ? req.headers.range : undefined;
  const upstreamHeaders = buildUpstreamHeaders(session, clientRange);

  try {
    const upstream = await fetchUpstreamWithAbort(req, targetUrl, upstreamHeaders);
    if (!upstream.ok && upstream.status !== 206) {
      setCommonCorsHeaders(res);
      res.status(upstream.status === 404 ? 404 : 502).json({
        error: `Upstream media returned HTTP ${upstream.status}`,
      });
      return;
    }

    setCommonCorsHeaders(res);

    if (kind === 'hls') {
      const buf = Buffer.from(await upstream.arrayBuffer());
      let manifestText: string;
      if (session.playlistKey) {
        manifestText = decryptFlixManifest(buf, session.playlistKey);
      } else {
        manifestText = buf.toString('utf8');
      }
      if (!manifestText.trimStart().startsWith('#EXTM3U')) {
        res.status(502).json({ error: 'Upstream did not return a valid HLS manifest' });
        return;
      }
      const effectiveBaseUrl = upstream.url || targetUrl;
      const rewritten = rewriteHlsManifest(manifestText, effectiveBaseUrl, sid);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(rewritten);
      return;
    }

    if (kind === 'sub') {
      const rawText = await upstream.text();
      const vtt = convertSubtitleToWebVtt(rawText);
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.status(200).send(vtt);
      return;
    }

    if (kind === 'seg' && session.unwrapFlixSegments) {
      const rawBuf = Buffer.from(await upstream.arrayBuffer());
      const { body, unwrapped } = unwrapFlixImageSegment(rawBuf);
      const upstreamSegCt = upstream.headers.get('content-type') || 'video/mp2t';
      const segCt =
        unwrapped || /^(?:image\/|text\/html|application\/javascript|text\/javascript)/i.test(upstreamSegCt)
          ? 'video/mp2t'
          : upstreamSegCt;
      res.setHeader('Content-Type', segCt);
      res.setHeader('Content-Length', String(body.length));
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.status(200).send(body);
      return;
    }

    // Streaming pass-through for regular HLS segments, AES keys, and Range-capable MP4 files
    const upstreamCt = upstream.headers.get('content-type') || 'application/octet-stream';
    let contentType = upstreamCt;
    if (kind === 'seg' && /^(?:image\/|text\/html|application\/javascript|text\/javascript)/i.test(upstreamCt)) {
      contentType = 'video/mp2t';
    }
    res.setHeader('Content-Type', contentType);

    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');
    const acceptRanges = upstream.headers.get('accept-ranges');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    if (contentRange) res.setHeader('Content-Range', contentRange);
    if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
    res.setHeader('Cache-Control', kind === 'seg' ? 'public, max-age=300' : 'no-store');
    res.status(upstream.status);

    if (!upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeWebReadableStream);
    const cleanup = () => {
      nodeStream.destroy();
    };
    req.once('close', cleanup);
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    nodeStream.on('end', () => {
      req.off('close', cleanup);
    });
    nodeStream.pipe(res);
  } catch (err) {
    if (req.destroyed || res.writableEnded) return;
    setCommonCorsHeaders(res);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Stream proxy fetch failed',
    });
  }
}
