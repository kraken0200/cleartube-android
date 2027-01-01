const { app, net } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const streamProxy = require('./streamProxy');

const streamCache = new Map();
const searchCache = new Map();
const channelCache = new Map();
const playlistCache = new Map();
const commentsCache = new Map();
const avatarCache = new Map();
const inflightStreams = new Map();

const CACHE_TTL_MS = 5 * 60 * 1000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

function getWritableYtDlpPath() {
  return path.join(app.getPath('userData'), 'yt-dlp.exe');
}

function getBundledYtDlpPath() {
  const prod = path.join(process.resourcesPath || '', 'bin', 'yt-dlp.exe');
  if (fs.existsSync(prod)) return prod;
  const dev = path.join(__dirname, '..', '..', 'bin', 'yt-dlp.exe');
  if (fs.existsSync(dev)) return dev;
  return 'yt-dlp';
}

function getYtDlpPath() {
  const writable = getWritableYtDlpPath();
  return fs.existsSync(writable) ? writable : getBundledYtDlpPath();
}

function runYtDlp(args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    execFile(
      getYtDlpPath(),
      args,
      { timeout: timeoutMs, maxBuffer: 25 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) reject(new Error((stderr || err.message || 'yt-dlp error').trim().slice(0, 300)));
        else resolve(stdout);
      }
    );
  });
}

function formatCompact(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(num >= 10_000_000 ? 0 : 1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(num >= 10_000 ? 0 : 1)}K`;
  return String(num);
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (x) => String(x).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

function extractVideoId(input) {
  const s = String(input || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1).split('/')[0] || '';
    if (u.pathname.startsWith('/shorts/')) return u.pathname.split('/')[2] || '';
    if (u.pathname.startsWith('/live/')) return u.pathname.split('/')[2] || '';
    return u.searchParams.get('v') || '';
  } catch {
    return '';
  }
}

function pickQualities(info) {
  const formats = Array.isArray(info.formats) ? info.formats : [];

  // Live streams: prefer MUXED HLS (.m3u8) formats WITH audio (e.g. itag 96/95/94/93) over silent video-only (270/232/231)!
  if (info.is_live) {
    const hlsFormats = formats
      .filter((f) => f.url && (f.protocol || '').includes('m3u8') && f.vcodec !== 'none')
      .sort((a, b) => {
        const aHasAudio = a.acodec && a.acodec !== 'none' ? 1 : 0;
        const bHasAudio = b.acodec && b.acodec !== 'none' ? 1 : 0;
        if (aHasAudio !== bHasAudio) return bHasAudio - aHasAudio;
        return (b.height || 0) - (a.height || 0);
      });

    const muxedHls = hlsFormats.filter((f) => f.acodec && f.acodec !== 'none');
    const pool = muxedHls.length ? muxedHls : hlsFormats;

    const qualities = [];
    const seenH = new Set();
    for (const f of pool) {
      const h = f.height || 720;
      if (seenH.has(h)) continue;
      seenH.add(h);
      qualities.push({ label: `${h}p LIVE`, height: h, videoUrl: f.url, audioUrl: null, isHls: true, hasAudio: Boolean(f.acodec && f.acodec !== 'none') });
    }
    if (!qualities.length && (info.manifest_url || info.url)) {
      qualities.push({
        label: 'LIVE',
        height: info.height || 720,
        videoUrl: info.manifest_url || info.url,
        audioUrl: null,
        isHls: true,
        hasAudio: true
      });
    }
    return qualities;
  }

  const bestAudio = formats
    .filter((f) => f.url && f.vcodec === 'none' && f.acodec && f.acodec !== 'none' && (f.ext === 'm4a' || f.ext === 'webm'))
    .sort((a, b) => (b.abr || b.tbr || 0) - (a.abr || a.tbr || 0))[0];

  const progressive = formats
    .filter((f) => f.url && f.vcodec && f.vcodec !== 'none' && f.acodec && f.acodec !== 'none' && f.ext === 'mp4')
    .sort((a, b) => (b.height || 0) - (a.height || 0))[0];

  const targets = [1080, 720, 480, 360];
  const qualities = [];

  for (const target of targets) {
    const vid = formats
      .filter((f) => f.url && f.vcodec && f.vcodec !== 'none' && f.height === target && (f.ext === 'mp4' || f.ext === 'webm') && !(f.protocol || '').includes('m3u8'))
      .sort((a, b) => {
        const aScore = (a.vcodec.startsWith('avc1') ? 10000 : a.ext === 'mp4' ? 5000 : 0) + (a.tbr || 0);
        const bScore = (b.vcodec.startsWith('avc1') ? 10000 : b.ext === 'mp4' ? 5000 : 0) + (b.tbr || 0);
        return bScore - aScore;
      })[0];

    if (vid && bestAudio && vid.acodec === 'none') {
      qualities.push({ label: `${target}p`, height: target, videoUrl: vid.url, audioUrl: bestAudio.url, isHls: false });
    } else if (vid && vid.acodec && vid.acodec !== 'none') {
      qualities.push({ label: `${target}p`, height: target, videoUrl: vid.url, audioUrl: null, isHls: false });
    }
  }

  if (progressive && !qualities.some((q) => q.height === progressive.height)) {
    qualities.push({ label: `${progressive.height || 360}p`, height: progressive.height || 360, videoUrl: progressive.url, audioUrl: null, isHls: false });
  }
  if (!qualities.length && info.url) {
    qualities.push({
      label: info.height ? `${info.height}p` : 'Auto',
      height: info.height || 720,
      videoUrl: info.url,
      audioUrl: null,
      isHls: String(info.url).includes('.m3u8')
    });
  }

  return qualities.sort((a, b) => b.height - a.height);
}

async function getStreamInfo(videoIdOrUrl, forceRefresh = false) {
  const videoId = extractVideoId(videoIdOrUrl);
  const url = videoId ? `https://www.youtube.com/watch?v=${videoId}` : videoIdOrUrl;
  const cacheKey = videoId || url;

  if (forceRefresh) streamCache.delete(cacheKey);
  const cached = streamCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS && !cached.data.isLive) {
    return cached.data;
  }
  if (!forceRefresh && inflightStreams.has(cacheKey)) return inflightStreams.get(cacheKey);

  const job = (async () => {
    const raw = await runYtDlp([
      '--dump-single-json',
      '--no-playlist',
      '--no-warnings',
      '--skip-download',
      '--no-check-formats',
      '--no-check-certificates',
      '--no-cache-dir',
      url
    ]);

    const info = JSON.parse(raw);
    const qualities = pickQualities(info);
    const primary = qualities[0] || { label: info.is_live ? 'LIVE' : 'Auto', videoUrl: info.url || '', audioUrl: null, isHls: Boolean(info.is_live) };
    const chId = info.channel_id || '';
    const avatar = chId ? avatarCache.get(chId) || '' : '';

    // Pick best DIRECT HTTPS audio-only stream (exclude HLS/DASH manifests; prefer m4a mp4a for widest reliability!)
    const formats = Array.isArray(info.formats) ? info.formats : [];
    const directAudioFormats = formats
      .filter((f) => {
        if (!f.url || f.vcodec !== 'none' || !f.acodec || f.acodec === 'none') return false;
        const proto = String(f.protocol || '').toLowerCase();
        if (proto.includes('m3u8') || proto.includes('dash') || String(f.url).includes('.m3u8')) return false;
        return f.ext === 'm4a' || f.ext === 'webm';
      })
      .sort((a, b) => {
        const aScore = (a.ext === 'm4a' ? 500 : 0) + (a.abr || a.tbr || 0);
        const bScore = (b.ext === 'm4a' ? 500 : 0) + (b.abr || b.tbr || 0);
        return bScore - aScore;
      });
    const audioOnlyFormat = directAudioFormats[0] || null;
    const rawAudioUrl = audioOnlyFormat?.url || (!primary.isHls ? (primary.audioUrl || primary.videoUrl) : '');
    const audioMime = audioOnlyFormat?.ext === 'webm' ? 'audio/webm' : 'audio/mp4';
    const proxiedAudioUrl = rawAudioUrl && !String(rawAudioUrl).includes('.m3u8')
      ? await streamProxy.registerStream(rawAudioUrl, audioOnlyFormat?.http_headers || {}, audioMime)
      : rawAudioUrl;

    // Also proxy non-HLS adaptive audio & video streams for reliable Range playback in Electron!
    const proxiedQualities = [];
    for (const q of qualities) {
      if (q.isHls) {
        proxiedQualities.push(q);
      } else {
        const pVid = q.videoUrl ? await streamProxy.registerStream(q.videoUrl, {}, 'video/mp4') : '';
        const pAud = q.audioUrl ? await streamProxy.registerStream(q.audioUrl, {}, 'audio/mp4') : null;
        proxiedQualities.push({ ...q, videoUrl: pVid, audioUrl: pAud });
      }
    }
    const pPrimary = proxiedQualities[0] || primary;

    // Pick English WebVTT subtitles (manual preferred, auto-caption fallback)
    const subSources = [
      ...(info.subtitles?.en || []),
      ...(info.subtitles?.['en-US'] || []),
      ...(info.automatic_captions?.en || []),
      ...(info.automatic_captions?.['en-orig'] || [])
    ];
    const vttSub = subSources.find((x) => x.ext === 'vtt' && x.url);

    const data = {
      videoId: info.id || videoId,
      url: info.webpage_url || url,
      title: info.title || 'YouTube Video',
      description: info.description || '',
      channel: info.channel || info.uploader || 'YouTube Channel',
      channelId: chId,
      channelUrl: info.channel_url || info.uploader_url || (chId ? `https://www.youtube.com/channel/${chId}` : ''),
      avatar,
      views: Number(info.view_count || 0),
      viewsText: info.is_live ? `${formatCompact(info.concurrent_view_count || info.view_count || 0)} watching` : `${formatCompact(info.view_count || 0)} views`,
      likes: Number(info.like_count || 0),
      likesText: formatCompact(info.like_count || 0),
      uploadDate: info.upload_date ? `${info.upload_date.slice(0, 4)}-${info.upload_date.slice(4, 6)}-${info.upload_date.slice(6, 8)}` : '',
      durationSec: info.is_live ? 0 : Number(info.duration || 0),
      duration: info.is_live ? 'LIVE' : formatDuration(info.duration || 0),
      thumbnail: info.thumbnail || `https://i.ytimg.com/vi/${info.id || videoId}/hqdefault.jpg`,
      isLive: Boolean(info.is_live),
      isHls: Boolean(primary.isHls),
      videoUrl: pPrimary.videoUrl,
      audioUrl: pPrimary.audioUrl,
      audioOnlyUrl: proxiedAudioUrl || pPrimary.audioUrl || pPrimary.videoUrl,
      captionUrl: vttSub?.url || '',
      qualities: proxiedQualities
    };

    if (!data.isLive) streamCache.set(cacheKey, { at: Date.now(), data });
    return data;
  })();

  inflightStreams.set(cacheKey, job);
  try {
    return await job;
  } finally {
    inflightStreams.delete(cacheKey);
  }
}

function prefetchStream(videoIdOrUrl) {
  const key = extractVideoId(videoIdOrUrl);
  if (!key || streamCache.has(key) || inflightStreams.has(key) || inflightStreams.size >= 2) return;
  getStreamInfo(key).catch(() => {});
}

function buildSearchSp({ sort = 'relevance', date = 'any', type = 'all' } = {}) {
  const bytes = [];
  const sortMap = { relevance: 0, rating: 1, newest: 2, views: 3 };
  const sVal = sortMap[sort] || 0;
  if (sVal > 0) bytes.push(0x08, sVal);

  const filterBytes = [];
  const dateMap = { hour: 1, today: 2, week: 3, month: 4, year: 5 };
  if (dateMap[date]) filterBytes.push(0x08, dateMap[date]);
  if (type === 'video' || type === 'live' || type === 'short' || type === 'long') {
    filterBytes.push(0x10, 0x01); // Video type
  }
  if (type === 'short') filterBytes.push(0x18, 0x01); // <4 min
  if (type === 'long') filterBytes.push(0x18, 0x03);  // >20 min
  if (type === 'live') filterBytes.push(0x40, 0x01);  // Live flag

  if (filterBytes.length) {
    bytes.push(0x12, filterBytes.length, ...filterBytes);
  }
  return bytes.length ? Buffer.from(bytes).toString('base64') : '';
}

function parseSearchResults(root, limit = 30) {
  const results = [];
  const seen = new Set();
  const walk = (node) => {
    if (!node || typeof node !== 'object' || results.length >= limit) return;
    if (node.videoRenderer?.videoId) {
      const v = node.videoRenderer;
      const vid = v.videoId;
      if (!seen.has(vid)) {
        seen.add(vid);
        const title = v.title?.runs?.map((r) => r.text).join('') || v.title?.simpleText || 'Untitled';
        const channel = v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || '';
        const channelId = v.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '';
        const avatar =
          v.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url ||
          v.channelThumbnail?.thumbnails?.[0]?.url ||
          '';
        if (channelId && avatar) avatarCache.set(channelId, avatar);

        const isLive = Boolean(v.badges?.some((b) => /live/i.test(b.metadataBadgeRenderer?.label || '')));
        const views = v.shortViewCountText?.simpleText || v.viewCountText?.simpleText || '';
        const age = v.publishedTimeText?.simpleText || '';
        const duration = v.lengthText?.simpleText || (isLive ? 'LIVE' : '');

        results.push({
          videoId: vid,
          title,
          channel,
          channelId,
          avatar,
          views,
          age,
          duration,
          isLive,
          thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${vid}`
        });
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
    } else {
      for (const k of Object.keys(node)) walk(node[k]);
    }
  };
  walk(root);
  return results;
}

async function searchYouTubePaged(query, options = {}) {
  const q = String(query || '').trim();
  if (!q) return { items: [], continuation: null };
  const limit = Number(options.limit) || 24;
  const sp = buildSearchSp(options);
  const cacheKey = `${q.toLowerCase()}:${sp}:${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;

  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}${sp ? `&sp=${encodeURIComponent(sp)}` : ''}`;
  const res = await net.fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || '';
  const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || '2.20261201.00.00';
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) return { items: [], continuation: null };

  const data = JSON.parse(m[1]);
  const items = parseSearchResults(data, limit);
  const token = findContinuationToken(data);
  const out = {
    items,
    continuation: token && apiKey ? { apiKey, clientVersion, token } : null
  };
  searchCache.set(cacheKey, { at: Date.now(), data: out });
  return out;
}

async function searchYouTubeMore({ apiKey, clientVersion, token }) {
  if (!apiKey || !token) return { items: [], continuation: null };
  const res = await net.fetch(`https://www.youtube.com/youtubei/v1/search?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB', clientVersion: clientVersion || '2.20261201.00.00', hl: 'en', gl: 'US' } },
      continuation: token
    })
  });
  if (!res.ok) return { items: [], continuation: null };
  const json = await res.json();
  const commands = json.onResponseReceivedCommands || [];
  const itemsBlock = commands.flatMap((c) => c.appendContinuationItemsAction?.continuationItems || []);
  const items = parseSearchResults(itemsBlock, 30);
  const nextToken = findContinuationToken(itemsBlock);
  return {
    items,
    continuation: nextToken ? { apiKey, clientVersion, token: nextToken } : null
  };
}

async function searchYouTubeFast(query, limit = 20) {
  const res = await searchYouTubePaged(query, { limit });
  return res.items;
}

function normalizeChannelUrl(input, tab = 'videos') {
  const s = String(input || '').trim();
  const suffixMap = {
    home: '/featured',
    featured: '/featured',
    videos: '/videos',
    shorts: '/shorts',
    live: '/streams',
    streams: '/streams',
    playlists: '/playlists'
  };
  const suffix = suffixMap[tab] || '/videos';
  if (/^UC[\w-]{20,}$/.test(s)) return `https://www.youtube.com/channel/${s}${suffix}`;
  if (s.startsWith('@')) return `https://www.youtube.com/${s}${suffix}`;
  if (/^https?:\/\//i.test(s)) {
    const clean = s.replace(/\/(videos|shorts|streams|playlists|about|featured)\/?$/i, '').replace(/\/$/, '');
    return `${clean}${suffix}`;
  }
  return `https://www.youtube.com/@${s.replace(/^@/, '')}${suffix}`;
}

function findContinuationToken(node) {
  let token = '';
  const walk = (n) => {
    if (!n || typeof n !== 'object' || token) return;
    if (n.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token) {
      token = n.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
      return;
    }
    if (Array.isArray(n)) {
      for (const x of n) walk(x);
    } else {
      for (const k of Object.keys(n)) walk(n[k]);
    }
  };
  walk(node);
  return token;
}

function parseSingleItem(node, channelMeta) {
  if (!node || typeof node !== 'object') return null;

  // Playlist / Series card
  if (node.lockupViewModel?.contentImage?.collectionThumbnailViewModel) {
    const vm = node.lockupViewModel;
    const plId = vm.contentId || vm.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.playlistId || '';
    if (!plId) return null;
    const title = vm.metadata?.lockupMetadataViewModel?.title?.content || 'Playlist';
    const badges = vm.contentImage.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.overlays?.[0]?.thumbnailOverlayBadgeViewModel?.thumbnailBadges || [];
    const countText = badges[0]?.thumbnailBadgeViewModel?.text || '';
    const thumb = vm.contentImage.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.image?.sources?.slice(-1)[0]?.url || '';
    return {
      kind: 'playlist',
      playlistId: plId,
      title,
      countText,
      thumbnail: thumb,
      channel: channelMeta.name,
      channelId: channelMeta.channelId
    };
  }

  // Video card (lockupViewModel)
  if (node.lockupViewModel?.contentId && /^[\w-]{11}$/.test(node.lockupViewModel.contentId)) {
    const vm = node.lockupViewModel;
    const vid = vm.contentId;
    const title = vm.metadata?.lockupMetadataViewModel?.title?.content || 'YouTube Video';
    const rows = vm.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
    const parts = rows.flatMap((r) => (r.metadataParts || []).map((p) => p.text?.content).filter(Boolean));
    const badge = vm.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text || '';
    return {
      kind: 'video',
      videoId: vid,
      title,
      channel: channelMeta.name,
      channelId: channelMeta.channelId,
      avatar: channelMeta.avatar,
      views: parts[0] || '',
      age: parts[1] || '',
      duration: badge,
      isLive: /live/i.test(badge),
      thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${vid}`
    };
  }

  // Short card
  if (node.shortsLockupViewModel?.entityId) {
    const sm = node.shortsLockupViewModel;
    const vid = sm.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId || '';
    if (!vid) return null;
    return {
      kind: 'short',
      videoId: vid,
      title: sm.overlayMetadata?.primaryText?.content || 'Short',
      channel: channelMeta.name,
      channelId: channelMeta.channelId,
      avatar: channelMeta.avatar,
      views: sm.overlayMetadata?.secondaryText?.content || '',
      age: '',
      duration: 'Short',
      thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      url: `https://www.youtube.com/shorts/${vid}`
    };
  }

  // Legacy videoRenderer / gridVideoRenderer
  const vr = node.videoRenderer || node.gridVideoRenderer || node.playlistVideoRenderer;
  if (vr?.videoId) {
    const vid = vr.videoId;
    const title = vr.title?.runs?.map((r) => r.text).join('') || vr.title?.simpleText || 'YouTube Video';
    const isLive = Boolean(vr.badges?.some((b) => /live/i.test(b.metadataBadgeRenderer?.label || '')));
    const duration = vr.lengthText?.simpleText || (isLive ? 'LIVE' : '');
    return {
      kind: 'video',
      videoId: vid,
      title,
      channel: vr.ownerText?.runs?.[0]?.text || vr.shortBylineText?.runs?.[0]?.text || channelMeta.name,
      channelId: channelMeta.channelId,
      avatar: channelMeta.avatar,
      views: vr.shortViewCountText?.simpleText || vr.viewCountText?.simpleText || '',
      age: vr.publishedTimeText?.simpleText || '',
      duration,
      isLive,
      thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${vid}`
    };
  }

  // Unwrap richItemRenderer
  if (node.richItemRenderer?.content) {
    return parseSingleItem(node.richItemRenderer.content, channelMeta);
  }

  return null;
}

function parseListDeep(root, channelMeta, wantedKind = 'any', limit = 100) {
  const items = [];
  const seen = new Set();
  const walk = (node) => {
    if (!node || typeof node !== 'object' || items.length >= limit) return;
    const parsed = parseSingleItem(node, channelMeta);
    if (parsed) {
      const id = parsed.playlistId || parsed.videoId;
      if (id && !seen.has(id) && (wantedKind === 'any' || parsed.kind === wantedKind)) {
        seen.add(id);
        items.push(parsed);
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const x of node) walk(x);
    } else {
      for (const k of Object.keys(node)) walk(node[k]);
    }
  };
  walk(root);
  return items;
}

function parseChannelShelves(data, channelMeta) {
  const shelves = [];
  const tabs = data.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
  const homeTab = tabs.find((t) => t.tabRenderer?.selected || t.tabRenderer?.title === 'Home');
  const sections = homeTab?.tabRenderer?.content?.sectionListRenderer?.contents || [];

  for (const sec of sections) {
    const isContent = sec.itemSectionRenderer?.contents?.[0];
    if (!isContent) continue;
    const shelf = isContent.shelfRenderer || isContent.reelShelfRenderer;
    if (!shelf) continue;
    const title =
      shelf.title?.runs?.map((r) => r.text).join('') ||
      shelf.title?.simpleText ||
      'Section';
    const items = parseListDeep(shelf.content || shelf.items || shelf, channelMeta, 'any', 16);
    if (items.length) {
      shelves.push({ title, items });
    }
  }
  return shelves;
}

async function getChannelPage(channelIdOrUrl, tab = 'videos') {
  const url = normalizeChannelUrl(channelIdOrUrl, tab);
  const cached = channelCache.get(url);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;

  const res = await net.fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} loading channel`);
  const html = await res.text();
  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || '';
  const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || '2.20261201.00.00';
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) throw new Error('Could not parse channel page');
  const data = JSON.parse(m[1]);

  const cm = data.metadata?.channelMetadataRenderer || {};
  const ph = data.header?.pageHeaderRenderer?.content?.pageHeaderViewModel || {};
  const banner = ph.banner?.imageBannerViewModel?.image?.sources?.slice(-1)[0]?.url || '';
  const avatar = cm.avatar?.thumbnails?.[0]?.url || ph.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources?.slice(-1)[0]?.url || '';
  const channelId = cm.externalId || '';
  if (channelId && avatar) avatarCache.set(channelId, avatar);

  const metaRows = ph.metadata?.contentMetadataViewModel?.metadataRows || [];
  const flatMeta = metaRows.flatMap((r) => (r.metadataParts || []).map((p) => p.text?.content).filter(Boolean));
  const handle = flatMeta.find((x) => x.startsWith('@')) || '';
  const subscribersText = flatMeta.find((x) => /subscriber/i.test(x)) || '';
  const videosCountText = flatMeta.find((x) => /video/i.test(x)) || '';

  const channelMeta = { channelId, name: cm.title || 'YouTube Channel', avatar };

  const tabs = data.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
  const activeTabObj = tabs.find((t) => t.tabRenderer?.selected) || tabs[0];
  const tabContent = activeTabObj?.tabRenderer?.content || data;

  const wantedKind = tab === 'playlists' ? 'playlist' : tab === 'shorts' ? 'short' : 'any';
  const items = tab === 'home' ? [] : parseListDeep(tabContent, channelMeta, wantedKind, 60);
  const shelves = tab === 'home' ? parseChannelShelves(data, channelMeta) : [];
  const nextToken = tab === 'home' ? '' : findContinuationToken(tabContent);

  const pageData = {
    channelId,
    name: channelMeta.name,
    handle,
    description: cm.description || '',
    avatar,
    banner,
    subscribersText,
    videosCountText,
    url: cm.channelUrl || `https://www.youtube.com/channel/${channelId}`,
    tab,
    items,
    shelves,
    continuation: nextToken && apiKey ? { apiKey, clientVersion, token: nextToken } : null
  };

  channelCache.set(url, { at: Date.now(), data: pageData });
  return pageData;
}

async function getChannelMore({ apiKey, clientVersion, token, channelMeta, tab }) {
  if (!apiKey || !token) return { items: [], continuation: null };
  const res = await net.fetch(`https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB', clientVersion: clientVersion || '2.20261201.00.00', hl: 'en', gl: 'US' } },
      continuation: token
    })
  });
  if (!res.ok) return { items: [], continuation: null };
  const json = await res.json();
  const actions = json.onResponseReceivedActions || [];
  const list = actions.flatMap((a) => a.appendContinuationItemsAction?.continuationItems || []);
  const wantedKind = tab === 'playlists' ? 'playlist' : tab === 'shorts' ? 'short' : 'any';
  const items = parseListDeep(list, channelMeta || { name: 'YouTube Channel', channelId: '', avatar: '' }, wantedKind, 60);
  const nextToken = findContinuationToken(list);
  return {
    items,
    continuation: nextToken ? { apiKey, clientVersion, token: nextToken } : null
  };
}

async function getPlaylistVideos(playlistId) {
  const key = String(playlistId || '').trim();
  if (!key) throw new Error('Missing playlist ID');
  const cached = playlistCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;

  const url = `https://www.youtube.com/playlist?list=${encodeURIComponent(key)}`;
  const res = await net.fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} loading playlist`);
  const html = await res.text();
  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || '';
  const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || '2.20261201.00.00';
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) throw new Error('Could not parse playlist');
  const data = JSON.parse(m[1]);
  const title = data.metadata?.playlistMetadataRenderer?.title || 'Playlist';
  const items = parseListDeep(data.contents || data, { name: '', channelId: '', avatar: '' }, 'video', 120);
  const token = findContinuationToken(data.contents || data);
  const out = { playlistId: key, title, items, continuation: token && apiKey ? { apiKey, clientVersion, token } : null };
  playlistCache.set(key, { at: Date.now(), data: out });
  return out;
}

async function getPlaylistMore({ apiKey, clientVersion, token }) {
  if (!apiKey || !token) return { items: [], continuation: null };
  const res = await net.fetch(`https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: clientVersion || '2.20261201.00.00', hl: 'en', gl: 'US' } }, continuation: token })
  });
  if (!res.ok) return { items: [], continuation: null };
  const json = await res.json();
  const list = (json.onResponseReceivedActions || []).flatMap((a) => a.appendContinuationItemsAction?.continuationItems || []);
  const items = parseListDeep(list, { name: '', channelId: '', avatar: '' }, 'video', 120);
  const nextToken = findContinuationToken(list);
  return { items, continuation: nextToken ? { apiKey, clientVersion, token: nextToken } : null };
}

function extractCommentsFromJson(json) {
  const mutations = json.frameworkUpdates?.entityBatchUpdate?.mutations || [];
  const comments = [];
  for (const m of mutations) {
    const p = m.payload?.commentEntityPayload;
    if (!p?.properties?.content?.content) continue;
    comments.push({
      id: p.properties.commentId || m.entityKey || String(comments.length),
      author: p.author?.displayName || 'Viewer',
      avatar: p.author?.avatarThumbnailUrl || '',
      channelId: p.author?.channelId || '',
      isCreator: Boolean(p.author?.isCreator),
      text: p.properties.content.content,
      likes: p.toolbar?.likeCountNotliked || '0',
      time: p.properties.publishedTime || ''
    });
  }
  const endpoints = json.onResponseReceivedEndpoints || [];
  let nextToken = '';
  for (const ep of endpoints) {
    const items = ep.reloadContinuationItemsCommand?.continuationItems || ep.appendContinuationItemsAction?.continuationItems || [];
    const found = findContinuationToken(items);
    if (found) { nextToken = found; break; }
  }
  return { comments, nextToken };
}

async function getComments(videoId) {
  const id = extractVideoId(videoId);
  if (!id) return { comments: [], continuation: null };
  const cached = commentsCache.get(id);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;

  const r = await net.fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }
  });
  if (!r.ok) return { comments: [], continuation: null };
  const html = await r.text();
  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || '';
  const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || '2.20261201.00.00';
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m || !apiKey) return { comments: [], continuation: null };
  const data = JSON.parse(m[1]);

  let token = '';
  const walk = (n) => {
    if (!n || typeof n !== 'object' || token) return;
    if (n.itemSectionRenderer?.sectionIdentifier === 'comment-item-section') {
      const c = n.itemSectionRenderer.contents?.find((x) => x.continuationItemRenderer);
      token = c?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token || '';
      return;
    }
    if (Array.isArray(n)) for (const x of n) walk(x);
    else for (const k of Object.keys(n)) walk(n[k]);
  };
  walk(data);
  if (!token) return { comments: [], continuation: null };

  const out = await getCommentsMore({ apiKey, clientVersion, token });
  commentsCache.set(id, { at: Date.now(), data: out });
  return out;
}

async function getCommentsMore({ apiKey, clientVersion, token }) {
  if (!apiKey || !token) return { comments: [], continuation: null };
  const cr = await net.fetch(`https://www.youtube.com/youtubei/v1/next?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB', clientVersion: clientVersion || '2.20261201.00.00', hl: 'en', gl: 'US' } },
      continuation: token
    })
  });
  if (!cr.ok) return { comments: [], continuation: null };
  const json = await cr.json();
  const { comments, nextToken } = extractCommentsFromJson(json);
  return { comments, continuation: nextToken ? { apiKey, clientVersion, token: nextToken } : null };
}

async function fetchSubtitleText(captionUrl) {
  if (!captionUrl || !/^https:\/\//i.test(captionUrl)) return '';
  try {
    const res = await net.fetch(captionUrl);
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  }
}

function downloadToFile(url, outputPath, mode = 'video') {
  const args =
    mode === 'audio'
      ? ['--no-playlist', '--no-warnings', '-f', 'bestaudio[ext=m4a]/bestaudio', '-o', outputPath, url]
      : ['--no-playlist', '--no-warnings', '-f', 'best[ext=mp4]/best', '-o', outputPath, url];
  return runYtDlp(args, 15 * 60 * 1000);
}

async function getAvatarForChannel(channelId) {
  if (!channelId) return '';
  if (avatarCache.has(channelId)) return avatarCache.get(channelId);
  try {
    const ch = await getChannelPage(channelId, 'videos');
    return ch.avatar || '';
  } catch {
    return '';
  }
}

// ---- Live Search Autocomplete (YouTube Suggest API) ----
async function getSearchSuggestions(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  try {
    const res = await net.fetch(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(q)}`);
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.[1]) ? json[1].map((s) => String(s)).slice(0, 10) : [];
  } catch {
    return [];
  }
}

// ---- Real-Time YouTube Live Chat ----
function parseLiveChatActions(actions) {
  const msgs = [];
  for (const act of actions || []) {
    const item = act?.addChatItemAction?.item;
    if (!item) continue;
    const r = item.liveChatTextMessageRenderer || item.liveChatPaidMessageRenderer;
    if (!r) continue;
    const isSuper = Boolean(item.liveChatPaidMessageRenderer);
    const author = r.authorName?.simpleText || '';
    const avatar = r.authorPhoto?.thumbnails?.[r.authorPhoto.thumbnails.length - 1]?.url || '';
    const text = (r.message?.runs || []).map((run) => run.text || run.emoji?.shortcuts?.[0] || run.emoji?.emojiId || '').join('').trim();
    if (!author && !text) continue;
    const badges = (r.authorBadges || []).map((b) => b.liveChatAuthorBadgeRenderer?.tooltip || '').filter(Boolean);
    const isMod = badges.some((b) => /moderator/i.test(b));
    const isOwner = badges.some((b) => /owner/i.test(b));
    const isMember = badges.some((b) => /member/i.test(b));
    msgs.push({
      id: r.id || `${author}-${Math.random().toString(36).slice(2, 8)}`,
      author,
      avatar,
      text,
      isSuper,
      amount: r.purchaseAmountText?.simpleText || '',
      isMod,
      isOwner,
      isMember
    });
  }
  return msgs;
}

async function initLiveChat(videoId) {
  const vid = extractVideoId(videoId) || String(videoId || '').trim();
  if (!vid) return { ok: false, messages: [], session: null };
  try {
    const htmlRes = await net.fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36' }
    });
    if (!htmlRes.ok) return { ok: false, messages: [], session: null };
    const html = await htmlRes.text();
    const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
    const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || '2.20261222.00.00';
    const cont = html.match(/"liveChatRenderer":\{[\s\S]{0,800}"continuation":"([^"]+)"/)?.[1];
    if (!apiKey || !cont) return { ok: false, messages: [], session: null, error: 'Live chat unavailable' };
    return pollLiveChat({ apiKey, clientVersion, continuation: cont });
  } catch (err) {
    return { ok: false, messages: [], session: null, error: err?.message || 'Live chat error' };
  }
}

async function pollLiveChat(session) {
  if (!session?.apiKey || !session?.continuation) return { ok: false, messages: [], session: null };
  try {
    const res = await net.fetch(`https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?key=${encodeURIComponent(session.apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: session.clientVersion || '2.20261222.00.00', hl: 'en', gl: 'US' } },
        continuation: session.continuation
      })
    });
    if (!res.ok) return { ok: false, messages: [], session };
    const json = await res.json();
    const contObj = json?.continuationContents?.liveChatContinuation;
    const messages = parseLiveChatActions(contObj?.actions || []);
    const nextCont =
      contObj?.continuations?.[0]?.invalidationContinuationData?.continuation ||
      contObj?.continuations?.[0]?.timedContinuationData?.continuation ||
      session.continuation;
    const timeoutMs =
      contObj?.continuations?.[0]?.invalidationContinuationData?.timeoutMs ||
      contObj?.continuations?.[0]?.timedContinuationData?.timeoutMs ||
      4000;
    return {
      ok: true,
      messages,
      timeoutMs: Math.max(2500, Math.min(8000, Number(timeoutMs) || 4000)),
      session: { apiKey: session.apiKey, clientVersion: session.clientVersion, continuation: nextCont }
    };
  } catch {
    return { ok: false, messages: [], session };
  }
}

async function getVersion() {
  try { return (await runYtDlp(['--version'], 10000)).trim(); } catch { return null; }
}

async function updateBinary() {
  const bundled = getBundledYtDlpPath();
  const writable = getWritableYtDlpPath();
  if (!fs.existsSync(writable) && fs.existsSync(bundled)) {
    fs.mkdirSync(path.dirname(writable), { recursive: true });
    fs.copyFileSync(bundled, writable);
  }
  const out = await runYtDlp(['-U'], 90000);
  return { ok: true, version: await getVersion(), message: out.trim().split('\n').pop() || 'Updated' };
}

function clearStreamCache() {
  streamCache.clear();
  searchCache.clear();
  channelCache.clear();
  playlistCache.clear();
  commentsCache.clear();
  return true;
}

module.exports = {
  getStreamInfo,
  prefetchStream,
  searchYouTubeFast,
  searchYouTubePaged,
  searchYouTubeMore,
  getChannelPage,
  getChannelMore,
  getPlaylistVideos,
  getPlaylistMore,
  getComments,
  getCommentsMore,
  fetchSubtitleText,
  downloadToFile,
  getAvatarForChannel,
  getSearchSuggestions,
  initLiveChat,
  pollLiveChat,
  getVersion,
  updateBinary,
  clearStreamCache,
  extractVideoId,
  getYtDlpPath
};
