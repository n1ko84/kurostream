# Anivexa Backend Integration

KuroStream connects directly to a self-hosted Anivexa API on the Express backend. The frontend never exposes provider settings, extensions, or manual URL mounting—it simply loads episodes and proxied HLS/MP4 streams directly from KuroStream's backend (`/api/v1/watch/*` and `/api/v1/stream-proxy/*`).

## 1. Run Anivexa separately

Clone and install [Anivexa-API](https://github.com/walterwhite-69/Anivexa-API):

```bash
git clone https://github.com/walterwhite-69/Anivexa-API
cd Anivexa-API
npm install
cp .env.example .env
```

KuroStream uses port `4000` by default, so run Anivexa on port `4001` (enabling `CACHE_ENABLED=true` is recommended for faster repeat lookups):

```env
PORT=4001
CACHE_ENABLED=true
```

Start Anivexa:

```bash
node server.js
```

## 2. Configure KuroStream's `.env`

In KuroStream's `.env`:

```env
ANIVEXA_API_URL=http://localhost:4001
ANIVEXA_TIMEOUT_MS=15000
```

## 3. Playback architecture

- `GET /api/v1/watch/:anilistId/episodes` queries playable upstreams in parallel with per-provider timeouts and caches results in SQLite for 10 minutes.
- `GET /api/v1/watch/:anilistId/streams/:episodeId?audio=SUB|DUB` resolves playable HLS/MP4 streams and exposes them as clean `Server 1`, `Server 2`, ... choices with automatic client failover.
- `GET /api/v1/stream-proxy/{hls,seg,raw,sub}` signs and proxies manifests, segments, AES keys, Range-capable MP4 streams, FlixCloud decrypted manifests/segments, and WebVTT-converted subtitles so playback works directly in the browser without CORS or Referer errors.

## Configuration

| Variable | Default | Purpose |
|---|---:|---|
| `ANIVEXA_API_URL` | `http://localhost:4001` | Base URL of the backend Anivexa API service. |
| `ANIVEXA_TIMEOUT_MS` | `15000` | Timeout for backend streaming API requests. |
| `ANIVEXA_PROVIDERS` | `reanime,anikoto,anizone,kaa,anihq,mmani,animeheaven` | Optional comma-separated override of upstream sources queried on the backend. |
