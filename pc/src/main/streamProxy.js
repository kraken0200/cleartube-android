const http = require('http');
const crypto = require('crypto');
const { net } = require('electron');

const TOKEN = crypto.randomBytes(12).toString('hex');
const MAX_ENTRIES = 60;
const registry = new Map(); // id -> { url, headers, contentType, kind, filterAds }
let adsBlockedTotal = 0;
let server = null;
let port = 0;

function stripTwitchAds(m3u8Text, baseUrl) {
  const lines = String(m3u8Text || '').split(/\r?\n/);
  const out = [];
  let inAd = false;
  let strippedCount = 0;
  let skipNextUri = false;

  const abs = (uri) => {
    const t = uri.trim();
    if (!t || /^https?:\/\//i.test(t)) return t;
    try { return new URL(t, baseUrl).href; } catch { return t; }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const upper = line.toUpperCase();

    // Detect Twitch stitched ad metadata blocks
    if (upper.startsWith('#EXT-X-DATERANGE')) {
      if (/CLASS="TWITCH-STITCHED-AD"|X-TV-TWITCH-AD|AMAZON-ADSYSTEM|STITCHED-AD|AD-BREAK/i.test(line)) {
        strippedCount++;
        continue;
      }
      out.push(line);
      continue;
    }

    if (upper.startsWith('#EXT-X-CUE-OUT') || (upper.startsWith('#EXT-X-DISCONTINUITY') && /stitched|amazon|twitch-ad/i.test(lines[i + 1] || ''))) {
      inAd = true;
      strippedCount++;
      continue;
    }
    if (upper.startsWith('#EXT-X-CUE-IN')) {
      inAd = false;
      continue;
    }
    if (upper.startsWith('#EXTINF')) {
      const nextLine = lines[i + 1] || '';
      const isAdLabel = /stitched|amazon|twitch-ad|commercial|midroll|preroll/i.test(line) || /adsystem|stitched-ad|amazon-ad/i.test(nextLine);
      if (inAd || isAdLabel) {
        strippedCount++;
        skipNextUri = true;
        continue;
      }
      out.push(line);
      continue;
    }
    if (skipNextUri) {
      skipNextUri = false;
      if (line && !line.startsWith('#')) continue;
    }
    if (inAd && line && !line.startsWith('#')) {
      strippedCount++;
      continue;
    }
    if (line && !line.startsWith('#')) {
      out.push(abs(line));
    } else if (line.includes('URI="')) {
      out.push(line.replace(/URI="([^"]+)"/g, (_m, u) => `URI="${abs(u)}"`));
    } else {
      out.push(line);
    }
  }

  if (strippedCount > 0) adsBlockedTotal += strippedCount;
  return { text: out.join('\n'), strippedCount };
}

function ensureServer() {
  if (server) return Promise.resolve(port);
  return new Promise((resolve, reject) => {
    server = http.createServer(async (req, res) => {
      try {
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length !== 2 || parts[0] !== TOKEN) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const entry = registry.get(parts[1]);
        if (!entry?.url) {
          res.writeHead(404);
          res.end('Stream expired');
          return;
        }

        const hdrs = { ...(entry.headers || {}) };
        if (req.headers.range && entry.kind !== 'hls') hdrs.Range = req.headers.range;

        const upstream = await net.fetch(entry.url, { headers: hdrs });

        if (entry.kind === 'hls') {
          const raw = await upstream.text();
          const { text } = entry.filterAds ? stripTwitchAds(raw, entry.url) : { text: raw };
          res.writeHead(upstream.status, {
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*'
          });
          res.end(text);
          return;
        }

        const outHdrs = {
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
          'Content-Type': upstream.headers.get('content-type') || entry.contentType || 'audio/mp4'
        };
        const cl = upstream.headers.get('content-length');
        const cr = upstream.headers.get('content-range');
        if (cl) outHdrs['Content-Length'] = cl;
        if (cr) outHdrs['Content-Range'] = cr;

        res.writeHead(upstream.status, outHdrs);
        if (req.method === 'HEAD' || !upstream.body) {
          res.end();
          return;
        }

        const reader = upstream.body.getReader();
        let closed = false;
        const onClose = () => {
          closed = true;
          reader.cancel().catch(() => {});
        };
        req.on('close', onClose);

        try {
          while (!closed) {
            const { done, value } = await reader.read();
            if (done || closed) break;
            if (!res.write(Buffer.from(value))) {
              await new Promise((r) => res.once('drain', r));
            }
          }
        } catch {
          // Client aborted or seeked
        } finally {
          req.removeListener('close', onClose);
          if (!res.writableEnded) res.end();
        }
      } catch (err) {
        if (!res.headersSent) res.writeHead(502);
        if (!res.writableEnded) res.end(String(err?.message || 'Proxy error'));
      }
    });
    server.on('error', reject);
    server.keepAliveTimeout = 15000;
    server.headersTimeout = 20000;
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      resolve(port);
    });
  });
}

async function registerStream(upstreamUrl, headers = {}, contentType = 'audio/mp4') {
  if (!upstreamUrl || !/^https?:\/\//i.test(upstreamUrl)) return upstreamUrl;
  await ensureServer();
  const id = crypto.createHash('sha1').update(upstreamUrl).digest('hex').slice(0, 16);
  registry.set(id, { url: upstreamUrl, headers, contentType });
  if (registry.size > MAX_ENTRIES) {
    const oldest = registry.keys().next().value;
    registry.delete(oldest);
  }
  return `http://127.0.0.1:${port}/${TOKEN}/${id}`;
}

async function registerHlsPlaylist(upstreamUrl, headers = {}, filterAds = true) {
  if (!upstreamUrl || !/^https?:\/\//i.test(upstreamUrl)) return upstreamUrl;
  await ensureServer();
  const id = 'hls-' + crypto.createHash('sha1').update(upstreamUrl).digest('hex').slice(0, 14);
  registry.set(id, { url: upstreamUrl, headers, contentType: 'application/vnd.apple.mpegurl', kind: 'hls', filterAds });
  if (registry.size > MAX_ENTRIES) {
    const oldest = registry.keys().next().value;
    registry.delete(oldest);
  }
  return `http://127.0.0.1:${port}/${TOKEN}/${id}`;
}

function getAdsBlockedCount() {
  return adsBlockedTotal;
}

function closeProxy() {
  try { server?.close(); } catch {}
  server = null;
  port = 0;
}

module.exports = { ensureServer, registerStream, registerHlsPlaylist, getAdsBlockedCount, closeProxy };
