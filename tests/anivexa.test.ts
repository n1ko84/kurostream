import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchAnivexaEpisodes,
  fetchAnivexaStreams,
  normalizeSubtitleLang,
} from '../server/providers/anivexa';
import {
  convertSubtitleToWebVtt,
  createProxySession,
  decryptFlixManifest,
  rewriteHlsManifest,
  unwrapFlixImageSegment,
  validateExternalHttpUrl,
} from '../server/providers/streamProxy';
import { createApp } from '../server/index';
import { createDatabase } from '../server/db';

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.ANIVEXA_API_URL;
});

describe('Anivexa adapter', () => {
  it('queries playable providers in parallel, merges SUB/DUB candidates, and tolerates failing providers', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/episodes/anikoto/')) {
        return new Response(
          JSON.stringify({
            anikoto: {
              episodes: {
                sub: [{ id: 'watch/anikoto/21/sub/anikoto-3', number: 3, title: 'Episode 3' }],
                dub: [{ id: 'watch/anikoto/21/dub/anikoto-3', number: 3, title: 'Episode 3 Dub' }],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/episodes/anizone/')) {
        return new Response(
          JSON.stringify({
            anizone: {
              episodes: {
                sub: [{ id: 'watch/anizone/21/sub/anizone-8', number: 3, sourceNumber: 8, title: 'The Real Title' }],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error('Upstream provider timed out');
    });
    vi.stubGlobal('fetch', fetchMock);

    const episodes = await fetchAnivexaEpisodes('http://anivexa.test', 21, {
      providers: ['anikoto', 'anizone', 'broken'],
    });
    expect(episodes).toEqual([
      { id: 'multi~sub~anikoto:3,anizone:8', number: 3, title: 'The Real Title', audio: ['SUB'] },
      { id: 'anikoto~dub~3', number: 3, title: 'Episode 3 Dub', audio: ['DUB'] },
    ]);
  });

  it('requests watch routes, proxies HLS/MP4/subtitles, and skips embed and binary .sup tracks', async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(
        JSON.stringify({
          streams: [
            {
              url: 'https://cdn.example.com/master.m3u8',
              type: 'hls',
              server: 'AniZone',
              referer: 'https://anizone.to/',
              subtitles: [
                { url: 'https://cdn.example.com/en.ass', srclang: 'en', label: 'English [MTBB]', format: 'ass' },
                { url: 'https://cdn.example.com/en.sup', language: 'English', format: 'sup' },
              ],
            },
            {
              url: 'https://cdn.example.com/video.mp4',
              type: 'mp4',
              server: 'Direct',
            },
            {
              url: 'https://cdn.example.com/player',
              type: 'embed',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchAnivexaStreams('http://anivexa.test', 21, 'anizone~sub~3', 'SUB');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://anivexa.test/watch/anizone/21/sub/anizone-3',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
    expect(result.sources.map((source) => source.type)).toEqual(['hls', 'mp4']);
    expect(result.sources[0].url).toMatch(/^\/api\/v1\/stream-proxy\/hls\?sid=/);
    expect(result.sources[1].url).toMatch(/^\/api\/v1\/stream-proxy\/raw\?sid=/);
    expect(result.subtitles).toHaveLength(1);
    expect(result.subtitles[0]).toMatchObject({ lang: 'en', label: 'English [MTBB]' });
    expect(result.subtitles[0].url).toMatch(/^\/api\/v1\/stream-proxy\/sub\?sid=/);
  });

  it('aggregates multiple providers for multi-candidate episode IDs', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/watch/anikoto/')) {
        return new Response(
          JSON.stringify({
            streams: [{ url: 'https://cdn-a.example.com/master.m3u8', type: 'hls', server: 'HD-1' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/watch/reanime/')) {
        return new Response(
          JSON.stringify({
            streams: [
              {
                url: 'https://cdn-b.example.com/master.m3u8',
                type: 'hls',
                server: 'HD-2',
                playlist_key: Buffer.from('secret').toString('base64'),
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchAnivexaStreams('http://anivexa.test', 16498, 'multi~sub~anikoto:1,reanime:1', 'SUB', {
      proxyStreams: false,
    });
    expect(res.sources).toHaveLength(2);
    expect(res.sources[0].quality).toBe('Server 1');
    expect(res.sources[1].quality).toBe('Server 2');
  });

  it('normalizes verbose subtitle language names into ISO codes', () => {
    expect(normalizeSubtitleLang('English (English [USBD] (OCR))')).toBe('en');
    expect(normalizeSubtitleLang('und', 'Spanish (Latin America)')).toBe('es');
    expect(normalizeSubtitleLang('ja')).toBe('ja');
  });
});

describe('Stream proxy helpers', () => {
  it('rewrites master and media HLS manifests including keys, audio playlists, and protocol-relative segments', () => {
    const sid = createProxySession({ referer: 'https://anizone.to/' });
    const master = [
      '#EXTM3U',
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="g",NAME="JP",URI="audio/0_ja/playlist.m3u8"',
      '#EXT-X-STREAM-INF:BANDWIDTH=2000000',
      'video/720/playlist.m3u8',
    ].join('\n');

    const rewrittenMaster = rewriteHlsManifest(master, 'https://cdn.example.com/ep1/master.m3u8', sid);
    expect(rewrittenMaster).toContain('URI="/api/v1/stream-proxy/hls?sid=');
    expect(rewrittenMaster).toContain(encodeURIComponent('https://cdn.example.com/ep1/audio/0_ja/playlist.m3u8'));
    expect(rewrittenMaster).toContain(encodeURIComponent('https://cdn.example.com/ep1/video/720/playlist.m3u8'));

    const media = [
      '#EXTM3U',
      '#EXT-X-KEY:METHOD=AES-128,URI="../../keys/abc.key",IV=0x01',
      '#EXTINF:6.0,',
      '//edge.example.com/seg-001.jpg',
    ].join('\n');
    const rewrittenMedia = rewriteHlsManifest(media, 'https://cdn.example.com/ep1/video/720/playlist.m3u8', sid);
    expect(rewrittenMedia).toContain('URI="/api/v1/stream-proxy/raw?sid=');
    expect(rewrittenMedia).toContain(encodeURIComponent('https://cdn.example.com/ep1/keys/abc.key'));
    expect(rewrittenMedia).toContain('/api/v1/stream-proxy/seg?sid=');
    expect(rewrittenMedia).toContain(encodeURIComponent('https://edge.example.com/seg-001.jpg'));
  });

  it('decrypts FlixCloud Base64+XOR manifests and unwraps PNG-wrapped TS segments', () => {
    const plain = '#EXTM3U\n#EXT-X-VERSION:3\nseg-0.ts';
    const key = Buffer.from('kurostream-key-1234');
    const encrypted = Buffer.alloc(plain.length);
    for (let i = 0; i < plain.length; i++) {
      encrypted[i] = plain.charCodeAt(i) ^ key[i % key.length];
    }
    const decoded = decryptFlixManifest(Buffer.from(encrypted.toString('base64')), key.toString('base64'));
    expect(decoded).toBe(plain);

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const tsPayload = Buffer.from([0x47, 0x40, 0x00, 0x10, 0xaa, 0xbb]);
    const unwrapped = unwrapFlixImageSegment(Buffer.concat([pngHeader, tsPayload]));
    expect(unwrapped.unwrapped).toBe(true);
    expect(unwrapped.body.equals(tsPayload)).toBe(true);
  });

  it('converts SRT and ASS subtitles into valid WebVTT', () => {
    const srt = '1\n00:00:01,250 --> 00:00:04,500\nHello world!\n';
    const vttFromSrt = convertSubtitleToWebVtt(srt);
    expect(vttFromSrt).toContain('WEBVTT');
    expect(vttFromSrt).toContain('00:00:01.250 --> 00:00:04.500');
    expect(vttFromSrt).toContain('Hello world!');

    const ass = [
      '[Script Info]',
      'Title: Test',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
      'Dialogue: 0,0:00:02.50,0:00:05.75,Default,,0,0,0,,{\\i1}Line one\\NLine two{\\i0}',
    ].join('\n');
    const vttFromAss = convertSubtitleToWebVtt(ass);
    expect(vttFromAss).toContain('WEBVTT');
    expect(vttFromAss).toContain('00:00:02.500 --> 00:00:05.750');
    expect(vttFromAss).toContain('Line one\nLine two');
  });

  it('blocks private/loopback URLs and rejects tampered proxy signatures', async () => {
    expect(() => validateExternalHttpUrl('http://127.0.0.1:4000/secret')).toThrow();
    expect(() => validateExternalHttpUrl('http://localhost:4001/map/1')).toThrow();
    expect(() => validateExternalHttpUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => validateExternalHttpUrl('file:///etc/passwd')).toThrow();

    const srv = createApp(createDatabase(':memory:')).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => srv.once('listening', resolve));
    const port = (srv.address() as AddressInfo).port;
    try {
      const res = await fetch(
        `http://127.0.0.1:${port}/api/v1/stream-proxy/hls?sid=deadbeef&u=${encodeURIComponent('https://example.com/a.m3u8')}&sig=tampered`,
      );
      expect(res.status).toBe(403);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });
});
