/* ==========================================================================
   ClearTube Android API Layer — Native CapacitorHttp (CORS-Free!)
   Supports: YouTube InnerTube, YouTube Music, Twitch GQL + Ad-Stripped HLS,
   SponsorBlock, YouTube Suggest, and Private Local Recommender.
   ========================================================================== */

const TWITCH_CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
const YT_CTX = { client: { clientName: 'WEB', clientVersion: '2.20250401.00.00', hl: 'en', gl: 'US' } };
const YTM_CTX = { client: { clientName: 'WEB_REMIX', clientVersion: '1.20250401.01.00', hl: 'en', gl: 'US' } };
const PIPED_FALLBACKS = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks'
];

// Dynamic Ad-Blocker Rules (auto-updated from GitHub Releases without reinstalling!)
const ADBLOCK_RULES_URL = 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/adblock-rules.json';
const ADBLOCK_STORE_KEY = 'ct_adblock_rules_v1';

let activeRules = {
  version: 'built-in',
  twitchAdDateRangeRegex: 'TWITCH-STITCHED-AD|X-TV-TWITCH-AD|AMAZON-ADSYSTEM|STITCHED-AD|AD-BREAK',
  twitchAdExtInfRegex: 'stitched|amazon|commercial|midroll|preroll|twitch-ad',
  twitchPlayerTypes: ['embed', 'site'],
  pipedInstances: [...PIPED_FALLBACKS],
  sponsorCategories: ['sponsor', 'selfpromo', 'intro', 'outro']
};

try {
  const saved = JSON.parse(localStorage.getItem(ADBLOCK_STORE_KEY) || 'null');
  if (saved?.version && Array.isArray(saved.pipedInstances)) {
    activeRules = { ...activeRules, ...saved };
  }
} catch {}

function safeRegex(pat, fallback) {
  try { return new RegExp(pat, 'i'); } catch { return new RegExp(fallback, 'i'); }
}

let adblockMeta = {
  status: activeRules.version !== 'built-in' ? 'active' : 'builtin',
  lastCheckedAt: '',
  lastError: ''
};

export function getAdblockRulesVersion() {
  return activeRules.version || 'built-in';
}

export function getAdblockStatus() {
  let regexOk = true;
  try {
    new RegExp(activeRules.twitchAdDateRangeRegex, 'i');
    new RegExp(activeRules.twitchAdExtInfRegex || 'stitched', 'i');
  } catch { regexOk = false; }
  return {
    version: activeRules.version || 'built-in',
    status: regexOk ? adblockMeta.status : 'error',
    working: regexOk,
    regexOk,
    pipedCount: (activeRules.pipedInstances || []).length,
    lastCheckedAt: adblockMeta.lastCheckedAt,
    lastError: adblockMeta.lastError
  };
}

export async function syncAdblockRules() {
  adblockMeta.status = 'updating';
  try {
    const r = await httpJson(`${ADBLOCK_RULES_URL}?t=${Date.now()}`);
    if (r?.version && typeof r.twitchAdDateRangeRegex === 'string') {
      new RegExp(r.twitchAdDateRangeRegex, 'i');
      new RegExp(r.twitchAdExtInfRegex || 'stitched', 'i');
      activeRules = {
        version: String(r.version),
        twitchAdDateRangeRegex: r.twitchAdDateRangeRegex,
        twitchAdExtInfRegex: r.twitchAdExtInfRegex || activeRules.twitchAdExtInfRegex,
        twitchPlayerTypes: Array.isArray(r.twitchPlayerTypes) && r.twitchPlayerTypes.length ? r.twitchPlayerTypes : activeRules.twitchPlayerTypes,
        pipedInstances: Array.isArray(r.pipedInstances) && r.pipedInstances.length ? r.pipedInstances : activeRules.pipedInstances,
        sponsorCategories: Array.isArray(r.sponsorCategories) && r.sponsorCategories.length ? r.sponsorCategories : activeRules.sponsorCategories
      };
      adblockMeta = {
        status: 'active',
        lastCheckedAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
        lastError: ''
      };
      try { localStorage.setItem(ADBLOCK_STORE_KEY, JSON.stringify(activeRules)); } catch {}
      return { ok: true, version: activeRules.version, status: 'active' };
    }
    throw new Error('Invalid rules payload');
  } catch (e) {
    adblockMeta = {
      status: 'fallback',
      lastCheckedAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      lastError: e?.message || 'Offline — using saved rules'
    };
  }
  return { ok: false, version: activeRules.version, status: adblockMeta.status };
}

const apiCache = new Map(); // key -> { at, val }
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE = 40;
let suggestAbort = null;

function cacheGet(key) {
  const hit = apiCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) { apiCache.delete(key); return null; }
  return hit.val;
}
function cacheSet(key, val) {
  apiCache.set(key, { at: Date.now(), val });
  if (apiCache.size > MAX_CACHE) apiCache.delete(apiCache.keys().next().value);
}

async function httpJson(url, opts = {}) {
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function httpText(url, opts = {}) {
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export function fmtCount(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(num >= 10_000 ? 0 : 1)}K`;
  return String(num);
}

export function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (x) => String(x).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

// ---------------- YouTube Search (InnerTube) ----------------
function extractRuns(obj) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  if (obj.simpleText) return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('');
  return '';
}

function walkVideos(node, out = [], seen = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const x of node) walkVideos(x, out, seen); return out; }
  if (node.videoRenderer?.videoId) {
    const v = node.videoRenderer;
    if (!seen.has(v.videoId)) {
      seen.add(v.videoId);
      const dur = extractRuns(v.lengthText);
      const isLive = !dur && (v.badges || []).some((b) => /LIVE/i.test(b?.metadataBadgeRenderer?.label || ''));
      out.push({
        videoId: v.videoId,
        title: extractRuns(v.title),
        channel: extractRuns(v.ownerText || v.longBylineText),
        channelId: v.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '',
        avatar: (v.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.slice(-1)[0]?.url || '').replace(/^\/\//, 'https://'),
        thumbnail: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
        duration: isLive ? 'LIVE' : dur,
        isLive,
        views: extractRuns(v.shortViewCountText || v.viewCountText),
        age: extractRuns(v.publishedTimeText),
        url: `https://www.youtube.com/watch?v=${v.videoId}`
      });
    }
    return out;
  }
  if (node.reelItemRenderer?.videoId && !seen.has(node.reelItemRenderer.videoId)) {
    const r = node.reelItemRenderer;
    seen.add(r.videoId);
    out.push({
      videoId: r.videoId,
      title: extractRuns(r.headline) || 'Short',
      thumbnail: r.thumbnail?.thumbnails?.slice(-1)[0]?.url || `https://i.ytimg.com/vi/${r.videoId}/mqdefault.jpg`,
      views: extractRuns(r.viewCountText),
      isShort: true,
      url: `https://www.youtube.com/shorts/${r.videoId}`
    });
    return out;
  }
  const sl = node.shortsLockupViewModel;
  if (sl) {
    const vid = sl.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId
      || (String(sl.entityId || '').match(/([\w-]{11})$/) || [])[1] || '';
    if (vid && !seen.has(vid)) {
      seen.add(vid);
      const acc = String(sl.accessibilityText || '');
      const title = sl.overlayMetadata?.primaryText?.content
        || acc.replace(/,\s*[\d.,KMB\s]+(?:thousand|million|billion)?\s*views?\s*-\s*play Short$/i, '').trim()
        || 'Short';
      const views = sl.overlayMetadata?.secondaryText?.content
        || (acc.match(/([\d.,]+(?:\s*(?:thousand|million|billion|[KMB]))?\s*views?)/i) || [])[1]
        || '';
      out.push({
        videoId: vid,
        title,
        thumbnail: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
        views,
        duration: 'SHORT',
        isShort: true,
        url: `https://www.youtube.com/shorts/${vid}`
      });
      return out;
    }
  }
  for (const k of Object.keys(node)) walkVideos(node[k], out, seen);
  return out;
}

function parseSubCount(txt) {
  const s = String(txt || '').replace(/,/g, '').trim();
  const m = s.match(/([\d.]+)\s*([KMB])?/i);
  if (!m) return 0;
  let n = parseFloat(m[1]) || 0;
  const u = (m[2] || '').toUpperCase();
  if (u === 'K') n *= 1e3;
  else if (u === 'M') n *= 1e6;
  else if (u === 'B') n *= 1e9;
  return n;
}

function normThumbUrl(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return `https:${s}`;
  return s;
}

function walkChannels(node, out = [], seen = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const x of node) walkChannels(x, out, seen); return out; }
  if (node.channelRenderer) {
    const c = node.channelRenderer;
    const channelId = c.channelId || '';
    if (channelId && !seen.has(channelId)) {
      seen.add(channelId);
      const t1 = c.subscriberCountText?.simpleText || '';
      const t2 = c.videoCountText?.simpleText || '';
      const subText = /subscriber/i.test(t2) ? t2 : (/subscriber/i.test(t1) ? t1 : '');
      const handleRaw = /^@/.test(t1) ? t1 : (/^@/.test(t2) ? t2 : (c.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl || '').replace(/^\/+/, ''));
      const handle = handleRaw && !handleRaw.startsWith('channel/') ? (handleRaw.startsWith('@') ? handleRaw : `@${handleRaw}`) : '';
      const subCount = parseSubCount(subText);
      const verified = (c.ownerBadges || []).some((b) => /VERIFIED/i.test(b?.metadataBadgeRenderer?.style || ''));
      // Only show big/notable channels (verified badge or 100K+ subscribers)
      if (verified || subCount >= 100000) {
        const thumbs = c.thumbnail?.thumbnails || [];
        const avatar = normThumbUrl(thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || '');
        const desc = (c.descriptionSnippet?.runs || []).map((r) => r.text || '').join('').trim();
        out.push({
          channelId,
          name: c.title?.simpleText || (c.title?.runs || []).map((r) => r.text).join('') || 'Channel',
          handle,
          subscribers: subText,
          subCount,
          verified,
          avatar,
          description: desc
        });
      }
    }
    return out;
  }
  for (const k of Object.keys(node)) walkChannels(node[k], out, seen);
  return out;
}

export async function ytSearchWithChannels(query, opts = {}) {
  const limit = opts.limit || 24;
  const cacheKey = `ytc:${query}:${opts.type || 'all'}:${limit}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;
  const body = { context: YT_CTX, query: String(query || 'popular videos today') };
  if (opts.params) body.params = opts.params;
  else if (opts.type === 'short') body.params = 'EgIYAQ%3D%3D';
  else if (opts.type === 'live') body.params = 'EgJAAQ%3D%3D';
  const json = await httpJson('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const videos = walkVideos(json).slice(0, limit);
  const channels = walkChannels(json).slice(0, 2);
  const out = { videos, channels };
  if (videos.length || channels.length) cacheSet(cacheKey, out);
  return out;
}

export async function ytSearch(query, opts = {}) {
  const cacheKey = `yt:${query}:${opts.type || 'all'}:${opts.limit || 24}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;
  const body = { context: YT_CTX, query: String(query || 'popular videos today') };
  if (opts.params) body.params = opts.params;
  else if (opts.type === 'short') body.params = 'EgIYAQ%3D%3D';
  else if (opts.type === 'live') body.params = 'EgJAAQ%3D%3D';
  const json = await httpJson('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const out = walkVideos(json).slice(0, opts.limit || 24);
  if (out.length) cacheSet(cacheKey, out);
  return out;
}

export async function ytSuggest(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const cached = cacheGet(`sug:${q.toLowerCase()}`);
  if (cached) return cached;
  try {
    if (suggestAbort) suggestAbort.abort();
    suggestAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const data = await httpJson(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(q)}`,
      suggestAbort ? { signal: suggestAbort.signal } : {}
    );
    const out = Array.isArray(data?.[1]) ? data[1].slice(0, 8) : [];
    cacheSet(`sug:${q.toLowerCase()}`, out);
    return out;
  } catch { return []; }
}

// ---------------- Local Randomized Discovery Recommender ----------------
const DISCOVERY_POOL = [
  'documentary short film', 'science experiments explained', 'indie games worth playing',
  'tech gadgets review', 'street food cooking', 'funny moments compilation',
  'amazing nature wildlife', 'car build restoration', 'space discovery news',
  'music production beat making', 'sports highlights', 'history mysteries explained',
  'diy woodworking build', 'movie breakdown analysis', 'architecture house tour',
  'animation short film', 'stand up comedy clips', 'retro gaming nostalgia',
  'cinematic photography tips', 'unsolved mysteries documentary'
];
const DISCOVERY_MODS = ['new', 'best', 'explained', 'underrated', 'highlights', 'review', '2026', 'deep dive'];
const STOP_WORDS = new Set(['the','and','for','with','from','that','this','what','when','how','why','who','you','your','are','was','were','have','has','not','but','can','will','just','like','more','out','all','into','over','about','most','best','new','part','episode','official','video','live','full','ft','feat']);

function shuffleArr(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function pickOne(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function extractTitleTopics(history = []) {
  const counts = new Map();
  for (const h of history.slice(0, 40)) {
    const words = String(h.title || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/);
    for (const w of words) {
      if (w.length >= 4 && !STOP_WORDS.has(w) && !/^\d+$/.test(w)) {
        counts.set(w, (counts.get(w) || 0) + 1);
      }
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 12);
}

export function getRecommendedQueries(store) {
  const interests = (store.interests || []).filter(Boolean);
  const histChs = [...new Set((store.history || []).slice(0, 40).map((h) => h.channel).filter(Boolean))];
  const histTopics = extractTitleTopics(store.history || []);
  const searches = [...new Set((store.searchHistory || []).slice(0, 12).filter(Boolean))];

  const basis = shuffleArr([...new Set([...interests, ...searches.slice(0, 4), ...histChs.slice(0, 4)])]).slice(0, 4);
  const queries = [];
  const used = new Set();
  const pushQ = (q) => {
    const clean = String(q || '').trim();
    if (clean && !used.has(clean.toLowerCase())) { used.add(clean.toLowerCase()); queries.push(clean); }
  };

  // 1. User Preferences (interests) with random fresh angle
  if (interests.length) {
    const pref = pickOne(interests);
    pushQ(`${pref} ${pickOne(DISCOVERY_MODS)}`);
  }
  // 2. Watch history topic OR search history with discovery angle (discovers RELATED creators, not just exact channel!)
  if (searches.length && Math.random() < 0.55) {
    const sq = pickOne(searches);
    pushQ(Math.random() < 0.5 ? `${sq} ${pickOne(DISCOVERY_MODS)}` : sq);
  } else if (histTopics.length) {
    const t1 = pickOne(histTopics);
    pushQ(`${t1} ${pickOne(DISCOVERY_MODS)}`);
  } else if (histChs.length) {
    pushQ(`like ${pickOne(histChs)} creators`);
  }
  // 3. Always include a fresh random "New Discovery" topic outside your usual bubble!
  const lowerAll = new Set([...interests, ...histChs, ...searches].map((x) => x.toLowerCase()));
  const freshPool = DISCOVERY_POOL.filter((d) => !lowerAll.has(d.toLowerCase()));
  const discoveryTopic = pickOne(freshPool.length ? freshPool : DISCOVERY_POOL);
  pushQ(discoveryTopic);

  // Fill up to 3 queries if user has little/no history yet
  while (queries.length < 3) {
    pushQ(pickOne(DISCOVERY_POOL));
  }

  return {
    personalized: interests.length > 0 || histChs.length > 0 || searches.length > 0,
    basis,
    discoveryTopic,
    queries: queries.slice(0, 3)
  };
}

export async function fetchForYouFeed(store) {
  const rec = getRecommendedQueries(store);
  const batches = await Promise.all(
    rec.queries.map((q) => ytSearch(q, { limit: 16 }).catch(() => []))
  );
  const seenHistory = new Set((store.history || []).map((h) => h.videoId));
  const subChannels = new Set((store.subscriptions || []).map((s) => s.channelId).filter(Boolean));
  const subNames = new Set((store.subscriptions || []).map((s) => (s.name || '').toLowerCase()).filter(Boolean));

  const dedup = new Map();
  const hideShorts = store.showHomeShorts !== true;
  for (const list of batches) {
    for (const v of list) {
      if (hideShorts && (v?.isShort || v?.duration === 'SHORT' || /\/shorts\//i.test(v?.url || ''))) continue;
      if (v?.videoId && !dedup.has(v.videoId)) dedup.set(v.videoId, v);
    }
  }
  const freshNew = [];
  const familiar = [];
  const perCh = new Map();
  for (const v of shuffleArr([...dedup.values()])) {
    const chKey = (v.channelId || v.channel || '').toLowerCase();
    const count = perCh.get(chKey) || 0;
    if (chKey && count >= 2) continue; // Keep variety — max 2 per creator!
    perCh.set(chKey, count + 1);
    const isSub = (v.channelId && subChannels.has(v.channelId)) || subNames.has((v.channel || '').toLowerCase());
    const isSeen = seenHistory.has(v.videoId);
    if (!isSeen && !isSub) freshNew.push(v);
    else familiar.push(v);
  }
  // Interleave ~4 fresh discoveries for every 1 familiar video so you always find new stuff!
  const mixed = [];
  let fi = 0, ki = 0;
  while (fi < freshNew.length || ki < familiar.length) {
    for (let k = 0; k < 4 && fi < freshNew.length; k++) mixed.push(freshNew[fi++]);
    if (ki < familiar.length) mixed.push(familiar[ki++]);
  }
  return { rec, videos: mixed.slice(0, 30) };
}

// ---------------- YouTube Stream Extraction (Ad-Free Direct + Fallback) ----------------
async function probeMidStreamOk(url, contentLength = 0) {
  if (!url) return false;
  try {
    const clen = Number(contentLength) || 0;
    const start = clen > 262144 ? Math.floor(clen / 2) : 65536;
    const end = start + 1023;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch(url, {
      method: 'GET',
      headers: { Range: `bytes=${start}-${end}` },
      signal: ctrl.signal
    });
    clearTimeout(timer);
    try { res.body?.cancel?.(); } catch {}
    return res.status === 206 || res.status === 200;
  } catch {
    return false;
  }
}

export function buildJsApiEmbedUrl(videoId, startSec = 0, showSubtitles = false) {
  const rawOrigin = (typeof window !== 'undefined' && window.location?.origin) ? String(window.location.origin) : '';
  // Never pass capacitor:// or file:// as YouTube origin (causes Error 153 on iOS WKWebView)
  const origin = /^https?:\/\//i.test(rawOrigin)
    ? `&origin=${encodeURIComponent(rawOrigin)}`
    : '';
  const start = startSec > 2 ? `&start=${Math.floor(startSec)}` : '';
  const cc = showSubtitles ? '&cc_load_policy=1&cc_lang_pref=en' : '&cc_load_policy=0';
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&playsinline=1&rel=0&controls=0&disablekb=1&fs=0&iv_load_policy=3${cc}&modestbranding=1&enablejsapi=1${start}${origin}`;
}

export async function ytGetStream(videoId) {
  // 1. Try YouTube InnerTube clients directly (keeps 100% custom ClearTube player overlay!)
  let fallbackDetails = null;
  const isIosEnv = typeof window !== 'undefined' && (
    window.Capacitor?.getPlatform?.() === 'ios' ||
    /iPhone|iPad|iPod/i.test(window.navigator?.userAgent || '')
  );
  const iosClient = {
    client: { clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82', hl: 'en', gl: 'US' },
    ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    useThirdParty: false
  };
  const androidClient = {
    client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 35, hl: 'en', gl: 'US' },
    ua: 'com.google.android.youtube/20.10.38 (Linux; U; Android 15) gzip',
    useThirdParty: false
  };
  const vrClient = {
    client: { clientName: 'ANDROID_VR', clientVersion: '1.60.19', deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32, osName: 'Android', osVersion: '12L', hl: 'en', gl: 'US' },
    ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    useThirdParty: false
  };
  const embedClient = {
    client: { clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', clientVersion: '2.0', hl: 'en', gl: 'US' },
    ua: 'Mozilla/5.0',
    useThirdParty: true
  };
  // On iOS, prefer IOS client first so AVPlayer gets native HLS (.m3u8) with zero Error 153
  const clients = isIosEnv
    ? [iosClient, androidClient, vrClient, embedClient]
    : [androidClient, iosClient, vrClient, embedClient];
  for (const cfg of clients) {
    try {
      const ctx = cfg.useThirdParty
        ? { client: cfg.client, thirdParty: { embedUrl: 'https://www.youtube.com/' } }
        : { client: cfg.client };
      const data = await httpJson('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': cfg.ua },
        body: JSON.stringify({
          context: ctx,
          videoId,
          contentCheckOk: true,
          racyCheckOk: true
        })
      });
      const sd = data?.streamingData;
      const details = data?.videoDetails || {};
      if (details.title && !fallbackDetails) fallbackDetails = details;
      if (sd?.hlsManifestUrl) {
        return {
          ok: true,
          mode: 'hls',
          videoId,
          title: details.title || 'YouTube Video',
          channel: details.author || 'YouTube',
          channelId: details.channelId || '',
          isLive: Boolean(details.isLive || details.isLiveContent),
          durationSec: Number(details.lengthSeconds) || 0,
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          qualities: [{ label: details.isLive ? 'LIVE' : 'Auto', videoUrl: sd.hlsManifestUrl, isHls: true }]
        };
      }
      const muxed = (sd?.formats || []).filter((f) => f.url && (!f.mimeType || f.mimeType.includes('mp4')));
      if (muxed.length) {
        muxed.sort((a, b) => (b.height || 0) - (a.height || 0));
        const okMid = await probeMidStreamOk(muxed[0].url, muxed[0].contentLength);
        if (okMid) {
          return {
            ok: true,
            mode: 'mp4',
            videoId,
            title: details.title || 'YouTube Video',
            channel: details.author || 'YouTube',
            channelId: details.channelId || '',
            isLive: Boolean(details.isLive),
            durationSec: Number(details.lengthSeconds) || 0,
            thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            qualities: muxed.map((f) => ({ label: f.qualityLabel || `${f.height || 360}p`, height: Number(f.height) || 0, videoUrl: f.url, isHls: false }))
          };
        }
      }
      // Adaptive MP4 — verify mid-stream 206 (avoids YouTube SABR 403 freeze on long/protected videos!)
      const adap = sd?.adaptiveFormats || [];
      let vStreams = adap.filter((f) => f.url && /video\/mp4/i.test(f.mimeType || '') && /avc1/i.test(f.mimeType || ''));
      if (!vStreams.length) vStreams = adap.filter((f) => f.url && /video\/mp4/i.test(f.mimeType || ''));
      const aStreams = adap.filter((f) => f.url && /audio\/mp4/i.test(f.mimeType || ''))
        .sort((a, b) => ((b.itag === 140 ? 1 : 0) - (a.itag === 140 ? 1 : 0)) || ((b.bitrate || 0) - (a.bitrate || 0)));
      const bestAudio = aStreams[0] || adap.find((f) => f.url && /^audio\//i.test(f.mimeType || ''));
      if (vStreams.length && bestAudio?.url) {
        const sorted = vStreams.sort((a, b) => ((b.height || 0) - (a.height || 0)) || ((b.fps || 0) - (a.fps || 0)) || ((b.bitrate || 0) - (a.bitrate || 0)));
        const [vOk, aOk] = await Promise.all([
          probeMidStreamOk(sorted[0].url, sorted[0].contentLength),
          probeMidStreamOk(bestAudio.url, bestAudio.contentLength)
        ]);
        if (vOk && aOk) {
          const seenQ = new Set();
          const qualities = [];
          sorted.forEach((f) => {
            const label = f.qualityLabel || `${f.height || 360}p`;
            if (seenQ.has(label)) return;
            seenQ.add(label);
            qualities.push({ label, height: Number(f.height) || 0, videoUrl: f.url, audioUrl: bestAudio.url, isHls: false, isAdaptive: true });
          });
          if (qualities.length) {
            return {
              ok: true,
              mode: 'adaptive',
              videoId,
              title: details.title || 'YouTube Video',
              channel: details.author || 'YouTube',
              channelId: details.channelId || '',
              isLive: Boolean(details.isLive),
              durationSec: Number(details.lengthSeconds) || 0,
              thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              audioUrl: bestAudio.url,
              qualities
            };
          }
        }
      }
    } catch {}
  }

  // 2. Try Piped public API fallback (auto-updated list!)
  for (const base of activeRules.pipedInstances) {
    try {
      const p = await httpJson(`${base}/streams/${videoId}`);
      if (p?.hls) {
        return {
          ok: true,
          mode: 'hls',
          videoId,
          title: p.title || fallbackDetails?.title || 'YouTube Video',
          channel: p.uploader || fallbackDetails?.author || 'YouTube',
          isLive: Boolean(p.livestream),
          durationSec: Number(p.duration || fallbackDetails?.lengthSeconds) || 0,
          thumbnail: p.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          qualities: [{ label: p.livestream ? 'LIVE' : 'Auto', videoUrl: p.hls, isHls: true }]
        };
      }
      const audio = (p?.audioStreams || []).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      const v = (p?.videoStreams || []).filter((x) => !x.videoOnly && x.url);
      if (v.length) {
        return {
          ok: true,
          mode: 'mp4',
          videoId,
          title: p.title || fallbackDetails?.title || 'YouTube Video',
          channel: p.uploader || fallbackDetails?.author || 'YouTube',
          isLive: false,
          durationSec: Number(p.duration || fallbackDetails?.lengthSeconds) || 0,
          thumbnail: p.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          qualities: v.map((x) => ({ label: x.quality || '720p', videoUrl: x.url, isHls: false })),
          audioOnlyUrl: audio?.url || ''
        };
      }
    } catch {}
  }

  // 3. ClearTube Custom Overlay backed by YouTube JS API (controls=0, full D-pad & slider control, never 403-freezes!)
  return {
    ok: true,
    mode: 'jsapi',
    videoId,
    title: fallbackDetails?.title || 'YouTube Video',
    channel: fallbackDetails?.author || 'YouTube',
    channelId: fallbackDetails?.channelId || '',
    isLive: Boolean(fallbackDetails?.isLive || fallbackDetails?.isLiveContent),
    durationSec: Number(fallbackDetails?.lengthSeconds) || 0,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    embedUrl: buildJsApiEmbedUrl(videoId, 0),
    qualities: [
      { label: 'Auto', ytQ: 'default' },
      { label: '1080p', ytQ: 'hd1080' },
      { label: '720p', ytQ: 'hd720' },
      { label: '480p', ytQ: 'large' },
      { label: '360p', ytQ: 'medium' }
    ]
  };
}

export async function ytGetAudioUrl(videoId) {
  const s = await ytGetStream(videoId);
  if (s.audioOnlyUrl) return s.audioOnlyUrl;
  if (s.mode === 'mp4' && s.qualities?.length) return s.qualities[s.qualities.length - 1].videoUrl;
  // Also try Piped audio directly
  for (const base of PIPED_FALLBACKS) {
    try {
      const p = await httpJson(`${base}/streams/${videoId}`);
      const best = (p?.audioStreams || []).filter((a) => /mp4|m4a/i.test(a.mimeType || '')).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0]
        || (p?.audioStreams || [])[0];
      if (best?.url) return best.url;
    } catch {}
  }
  return '';
}

export async function getSponsorSegments(videoId) {
  try {
    const cats = encodeURIComponent(JSON.stringify(activeRules.sponsorCategories));
    const data = await httpJson(`https://sponsor.ajay.app/api/skipSegments?videoID=${videoId}&categories=${cats}`);
    return (Array.isArray(data) ? data : []).map((x) => ({ uuid: x.UUID, start: x.segment[0], end: x.segment[1], label: x.category }));
  } catch { return []; }
}

// ---------------- YouTube Music (All Versions!) ----------------
function walkMusicItems(node, out = [], seen = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const x of node) walkMusicItems(x, out, seen); return out; }
  const r = node.musicResponsiveListItemRenderer;
  if (r) {
    const vid = r.playlistItemData?.videoId || r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;
    if (vid && !seen.has(vid)) {
      seen.add(vid);
      const title = extractRuns(r.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
      const sub = extractRuns(r.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text);
      const thumbs = r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
      let thumbUrl = thumbs.slice(-1)[0]?.url || '';
      if (thumbUrl.startsWith('//')) thumbUrl = `https:${thumbUrl}`;
      if (/^https?:\/\/i\.ytimg\.com\/vi\//i.test(thumbUrl)) thumbUrl = `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`;
      else if (/googleusercontent\.com/i.test(thumbUrl)) thumbUrl = thumbUrl.replace(/=w\d+-h\d+/i, '=w120-h120');
      out.push({
        videoId: vid,
        title: title || 'Track',
        artist: sub.split('•')[0]?.trim() || 'Artist',
        thumbnail: thumbUrl || `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`
      });
    }
    return out;
  }
  for (const k of Object.keys(node)) walkMusicItems(node[k], out, seen);
  return out;
}

export async function ytmSearch(query) {
  const cacheKey = `ytm:${query}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;
  const json = await httpJson('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ context: YTM_CTX, query: String(query || 'popular songs') })
  });
  const out = walkMusicItems(json).slice(0, 30);
  if (out.length) cacheSet(cacheKey, out);
  return out;
}

// ---------------- Twitch Public GQL + Ad-Stripped HLS ----------------
async function twitchGql(query, variables = {}) {
  const d = await httpJson('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: { 'Client-ID': TWITCH_CLIENT_ID, 'Content-Type': 'application/json' },
    body: JSON.stringify([{ query, variables }])
  });
  return d?.[0]?.data || {};
}

export async function twitchBrowse(game = '', sort = 'VIEWER_COUNT') {
  const safeSort = sort === 'RECENT' ? 'RECENT' : 'VIEWER_COUNT';
  const cacheKey = `twb:${game || 'all'}:${safeSort}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;
  const [sData, gData] = await Promise.all([
    game
      ? twitchGql(`query($name: String!, $sort: StreamSort!) { game(name: $name) { streams(first: 30, options: { sort: $sort }) { edges { node { id title viewersCount broadcaster { login displayName profileImageURL(width: 70) } game { displayName name } previewImageURL(width: 440, height: 248) } } } } }`, { name: game, sort: safeSort })
      : twitchGql(`query($sort: StreamSort!) { streams(first: 30, options: { sort: $sort }) { edges { node { id title viewersCount broadcaster { login displayName profileImageURL(width: 70) } game { displayName name } previewImageURL(width: 440, height: 248) } } } }`, { sort: safeSort }),
    !game && safeSort === 'VIEWER_COUNT'
      ? twitchGql(`query { games(first: 30) { edges { node { name displayName viewersCount boxArtURL(width: 150, height: 200) } } } }`)
      : Promise.resolve(null)
  ]);
  const edges = (game ? sData?.game?.streams?.edges : sData?.streams?.edges) || [];
  const out = {
    streams: edges.map(({ node }) => ({
      login: node.broadcaster.login,
      displayName: node.broadcaster.displayName || node.broadcaster.login,
      avatar: node.broadcaster.profileImageURL || '',
      title: node.title || '',
      game: node.game?.displayName || node.game?.name || '',
      viewersText: `${fmtCount(node.viewersCount)} watching`,
      thumbnail: node.previewImageURL || '',
      isLive: true
    })),
    categories: (gData?.games?.edges || []).map(({ node }) => ({
      name: node.name,
      displayName: node.displayName || node.name,
      boxArt: node.boxArtURL || ''
    }))
  };
  if (out.streams.length) cacheSet(cacheKey, out);
  return out;
}

export async function twitchSearch(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const d = await twitchGql(
    `query($q: String!) { searchUsers(userQuery: $q, first: 20) { edges { node { login displayName description profileImageURL(width: 150) followers { totalCount } stream { id title viewersCount game { displayName name } previewImageURL(width: 440, height: 248) } } } } }`,
    { q }
  );
  const edges = d?.searchUsers?.edges || [];
  const mapped = edges.map(({ node: c }) => ({
    login: c.login,
    displayName: c.displayName || c.login,
    avatar: c.profileImageURL || '',
    bio: c.description || '',
    followersText: c.followers?.totalCount != null ? `${fmtCount(c.followers.totalCount)} followers` : '',
    title: c.stream?.title || c.description || `${c.displayName || c.login} Profile`,
    game: c.stream?.game?.displayName || c.stream?.game?.name || '',
    viewersText: c.stream ? `${fmtCount(c.stream.viewersCount)} watching` : (c.followers?.totalCount != null ? `${fmtCount(c.followers.totalCount)} followers` : 'Offline'),
    thumbnail: c.stream?.previewImageURL || '',
    isLive: Boolean(c.stream)
  }));
  // Keep exact/prefix login matches and live channels easy to spot
  const ql = q.toLowerCase();
  mapped.sort((a, b) => {
    const ae = a.login === ql ? 2 : a.login.startsWith(ql) ? 1 : 0;
    const be = b.login === ql ? 2 : b.login.startsWith(ql) ? 1 : 0;
    if (ae !== be) return be - ae;
    if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
    return 0;
  });
  return mapped;
}

export async function twitchGetChannel(loginRaw) {
  const login = String(loginRaw || '').trim().toLowerCase().replace(/^.*twitch\.tv\//i, '').replace(/^@/, '').split(/[/?#]/)[0];
  if (!login) throw new Error('Invalid Twitch channel.');
  const d = await twitchGql(
    `query($login:String!){user(login:$login){id login displayName description profileImageURL(width:300) bannerImageURL followers{totalCount} stream{id title viewersCount game{displayName name} previewImageURL(width:640,height:360)} videos(first:12,type:ARCHIVE){edges{node{id title lengthSeconds viewCount publishedAt previewThumbnailURL(width:320,height:180)}}}}}`,
    { login }
  );
  const u = d?.user;
  if (!u) throw new Error(`Twitch channel "${login}" not found.`);
  return {
    login: u.login,
    displayName: u.displayName || u.login,
    bio: u.description || '',
    avatar: u.profileImageURL || '',
    banner: u.bannerImageURL || '',
    followersText: u.followers?.totalCount != null ? `${fmtCount(u.followers.totalCount)} followers` : '',
    isLive: Boolean(u.stream),
    stream: u.stream ? {
      title: u.stream.title || `${u.displayName} Live`,
      game: u.stream.game?.displayName || u.stream.game?.name || '',
      viewersText: `${fmtCount(u.stream.viewersCount)} watching`,
      thumbnail: u.stream.previewImageURL || ''
    } : null,
    vods: (u.videos?.edges || []).map(({ node }) => ({
      id: node.id,
      title: node.title || 'Broadcast',
      duration: node.lengthSeconds ? fmtTime(node.lengthSeconds) : '',
      durationSec: Number(node.lengthSeconds) || 0,
      views: node.viewCount != null ? `${fmtCount(node.viewCount)} views` : '',
      thumbnail: node.previewThumbnailURL || ''
    }))
  };
}

export async function twitchGetVod(vodIdRaw, fallback = {}) {
  const vodId = String(vodIdRaw || '').trim().replace(/^.*twitch\.tv\/videos\//i, '').split(/[/?#]/)[0];
  if (!/^\d+$/.test(vodId)) throw new Error('Invalid Twitch VOD ID.');
  let meta = null;
  try {
    const d = await twitchGql(
      `query($id: ID!) { video(id: $id) { id title lengthSeconds viewCount previewThumbnailURL(width: 640, height: 360) owner { login displayName profileImageURL(width: 100) } game { displayName name } } }`,
      { id: vodId }
    );
    meta = d?.video || null;
  } catch {}

  let tok = null;
  for (const playerType of activeRules.twitchPlayerTypes) {
    try {
      const td = await twitchGql(
        `query($id: ID!, $playerType: String!) { videoPlaybackAccessToken(id: $id, params: { platform: "web", playerBackend: "mediaplayer", playerType: $playerType }) { value signature } }`,
        { id: vodId, playerType }
      );
      if (td?.videoPlaybackAccessToken?.value) { tok = td.videoPlaybackAccessToken; break; }
    } catch {}
  }
  if (!tok) throw new Error('Could not get Twitch VOD playback token.');

  const qs = new URLSearchParams({ allow_source: 'true', allow_audio_only: 'true', p: String(Math.floor(Math.random() * 999999)), player: 'twitchweb', sig: tok.signature, token: tok.value });
  const rawMaster = await httpText(`https://usher.ttvnw.net/vod/${encodeURIComponent(vodId)}.m3u8?${qs}`);
  const lines = rawMaster.split(/\r?\n/);
  const names = new Map();
  const qualities = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (l.startsWith('#EXT-X-MEDIA:')) {
      const g = (l.match(/GROUP-ID="([^"]+)"/) || [])[1];
      const n = (l.match(/NAME="([^"]+)"/) || [])[1];
      if (g && n) names.set(g, n);
    } else if (l.startsWith('#EXT-X-STREAM-INF:')) {
      const url = (lines[i + 1] || '').trim();
      if (!/^https?:\/\//i.test(url)) continue;
      const g = (l.match(/VIDEO="([^"]+)"/) || [])[1] || '';
      const h = Number((l.match(/RESOLUTION=\d+x(\d+)/) || [])[1]) || 0;
      qualities.push({ label: names.get(g) || (h ? `${h}p` : 'Audio'), height: h, videoUrl: url, isHls: true });
    }
  }
  qualities.sort((a, b) => b.height - a.height);
  if (!qualities.length) throw new Error('No playable Twitch VOD qualities found.');

  const owner = meta?.owner || {};
  return {
    ok: true,
    isVod: true,
    isLive: false,
    vodId,
    login: owner.login || fallback.login || '',
    displayName: owner.displayName || fallback.displayName || owner.login || 'Twitch',
    avatar: owner.profileImageURL || fallback.avatar || '',
    title: meta?.title || fallback.title || 'Past Broadcast',
    game: meta?.game?.displayName || meta?.game?.name || '',
    viewersText: meta?.viewCount != null ? `${fmtCount(meta.viewCount)} views` : (fallback.views || 'VOD'),
    durationSec: Number(meta?.lengthSeconds || fallback.durationSec) || 0,
    thumbnail: meta?.previewThumbnailURL || fallback.thumbnail || '',
    qualities
  };
}

export async function twitchGetStream(loginRaw) {
  const login = String(loginRaw || '').trim().toLowerCase().replace(/^.*twitch\.tv\//i, '').split(/[/?#]/)[0];
  const chData = await twitchGql(`query($login: String!) { user(login: $login) { login displayName profileImageURL(width: 100) followers { totalCount } stream { id title viewersCount game { displayName name } previewImageURL(width: 640, height: 360) } } }`, { login });
  const u = chData?.user;
  if (!u?.stream) throw new Error(`${login} is currently offline.`);

  let tok = null;
  for (const playerType of activeRules.twitchPlayerTypes) {
    try {
      const td = await twitchGql(
        `query($login: String!, $playerType: String!) { streamPlaybackAccessToken(channelName: $login, params: { platform: "web", playerBackend: "mediaplayer", playerType: $playerType }) { value signature } }`,
        { login, playerType }
      );
      if (td?.streamPlaybackAccessToken?.value) { tok = td.streamPlaybackAccessToken; break; }
    } catch {}
  }
  if (!tok) throw new Error('Could not get Twitch playback token.');

  const qs = new URLSearchParams({ allow_source: 'true', allow_audio_only: 'true', p: String(Math.floor(Math.random() * 999999)), player: 'twitchweb', sig: tok.signature, token: tok.value });
  const rawMaster = await httpText(`https://usher.ttvnw.net/api/channel/hls/${encodeURIComponent(login)}.m3u8?${qs}`);
  const lines = rawMaster.split(/\r?\n/);
  const names = new Map();
  const qualities = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (l.startsWith('#EXT-X-MEDIA:')) {
      const g = (l.match(/GROUP-ID="([^"]+)"/) || [])[1];
      const n = (l.match(/NAME="([^"]+)"/) || [])[1];
      if (g && n) names.set(g, n);
    } else if (l.startsWith('#EXT-X-STREAM-INF:')) {
      const url = (lines[i + 1] || '').trim();
      if (!/^https?:\/\//i.test(url)) continue;
      const g = (l.match(/VIDEO="([^"]+)"/) || [])[1] || '';
      const h = Number((l.match(/RESOLUTION=\d+x(\d+)/) || [])[1]) || 0;
      qualities.push({ label: names.get(g) || (h ? `${h}p` : 'Audio'), height: h, videoUrl: url, isHls: true });
    }
  }
  qualities.sort((a, b) => b.height - a.height);
  if (!qualities.length) throw new Error('No playable Twitch qualities found.');

  return {
    ok: true,
    login: u.login,
    displayName: u.displayName || u.login,
    avatar: u.profileImageURL || '',
    title: u.stream.title || `${u.displayName} Live`,
    game: u.stream.game?.displayName || u.stream.game?.name || '',
    viewersText: `${fmtCount(u.stream.viewersCount)} watching`,
    thumbnail: u.stream.previewImageURL || '',
    isLive: true,
    qualities
  };
}

export async function twitchCheckFollowedLive(logins = []) {
  const clean = [...new Set((logins || []).map((l) => String(l || '').trim().toLowerCase()).filter(Boolean))].slice(0, 30);
  if (!clean.length) return {};
  try {
    const fields = clean.map((l, i) => `u${i}: user(login: ${JSON.stringify(l)}) { login displayName profileImageURL(width: 150) stream { id title viewersCount game { displayName name } previewImageURL(width: 440, height: 248) } videos(first: 6, type: ARCHIVE) { edges { node { id title lengthSeconds viewCount publishedAt previewThumbnailURL(width: 440, height: 248) } } } }`).join('\n');
    const data = await twitchGql(`query { ${fields} }`);
    const out = {};
    clean.forEach((l, i) => {
      const u = data?.[`u${i}`];
      if (!u) return;
      out[l] = {
        login: u.login,
        displayName: u.displayName || u.login,
        avatar: u.profileImageURL || '',
        isLive: Boolean(u.stream),
        title: u.stream?.title || '',
        game: u.stream?.game?.displayName || u.stream?.game?.name || '',
        viewersText: u.stream ? `${fmtCount(u.stream.viewersCount)} watching` : 'Offline',
        thumbnail: u.stream?.previewImageURL || '',
        vods: (u.videos?.edges || []).map(({ node }) => ({
          id: node.id,
          login: u.login,
          displayName: u.displayName || u.login,
          avatar: u.profileImageURL || '',
          title: node.title || 'Past Broadcast',
          duration: node.lengthSeconds ? fmtTime(node.lengthSeconds) : '',
          durationSec: Number(node.lengthSeconds) || 0,
          views: node.viewCount != null ? `${fmtCount(node.viewCount)} views` : '',
          publishedAt: node.publishedAt || '',
          publishedMs: node.publishedAt ? Date.parse(node.publishedAt) || 0 : 0,
          thumbnail: node.previewThumbnailURL || ''
        }))
      };
    });
    return out;
  } catch { return {}; }
}

// Client-side Twitch Ad-Filter helper for hls.js loader (uses auto-updated rules!)
export function stripTwitchAdLines(m3u8) {
  const drRe = safeRegex(activeRules.twitchAdDateRangeRegex, 'TWITCH-STITCHED-AD|X-TV-TWITCH-AD|AMAZON-ADSYSTEM|STITCHED-AD');
  const eiRe = safeRegex(activeRules.twitchAdExtInfRegex, 'stitched|amazon|commercial');
  const lines = String(m3u8 || '').split(/\r?\n/);
  const out = [];
  let inAd = false;
  let skipNext = false;
  let stripped = 0;
  for (const line of lines) {
    const u = line.toUpperCase();
    if (u.startsWith('#EXT-X-DATERANGE') && drRe.test(line)) { stripped++; continue; }
    if (u.startsWith('#EXT-X-CUE-OUT')) { inAd = true; stripped++; continue; }
    if (u.startsWith('#EXT-X-CUE-IN')) { inAd = false; continue; }
    if (u.startsWith('#EXTINF') && (inAd || eiRe.test(line))) { skipNext = true; stripped++; continue; }
    if (skipNext) { skipNext = false; if (line && !line.startsWith('#')) continue; }
    if (inAd && line && !line.startsWith('#')) continue;
    out.push(line);
  }
  return { text: out.join('\n'), stripped };
}
