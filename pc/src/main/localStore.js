const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');

const STORE_FILENAME = 'local-account.json';
const MAX_HISTORY = 2000;

const DEFAULT_DATA = {
  version: 5,
  subscriptions: [], // { channelId, name, url, avatar, group, addedAt }
  channelTabs: [],   // { id, name, channelIds: [], createdAt }
  searchHistory: [], // ['markiplier', ...]
  watchLater: [],    // { videoId, title, channel, thumbnail, url, addedAt }
  history: [],       // { videoId, title, channel, thumbnail, url, watchedAt }
  progress: {},      // { [videoId]: { time, duration, updatedAt } }
  queue: [],         // [{ videoId, title, channel, thumbnail, url, duration }]
  playlists: [
    { id: 'favorites', name: 'Favorites', items: [], createdAt: new Date().toISOString() }
  ],
  likedSongs: [],    // [{ videoId, title, artist, artistId, album, duration, thumbnail, url, likedAt }]
  musicHistory: [],  // [{ videoId, title, artist, artistId, album, duration, thumbnail, url, playedAt }]
  musicPlaylists: [
    { id: 'music-favs', name: 'Chill Mix', items: [], createdAt: new Date().toISOString() }
  ],
  twitchFollows: []  // [{ login, displayName, avatar, addedAt }]
};

function getStorePath() {
  return path.join(app.getPath('userData'), STORE_FILENAME);
}

function loadData() {
  try {
    const p = getStorePath();
    if (!fs.existsSync(p)) return structuredClone(DEFAULT_DATA);
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return {
      version: 5,
      subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
      channelTabs: Array.isArray(parsed.channelTabs) ? parsed.channelTabs : [],
      searchHistory: Array.isArray(parsed.searchHistory) ? parsed.searchHistory : [],
      watchLater: Array.isArray(parsed.watchLater) ? parsed.watchLater : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      progress: parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
      queue: Array.isArray(parsed.queue) ? parsed.queue : [],
      playlists: Array.isArray(parsed.playlists) && parsed.playlists.length
        ? parsed.playlists
        : structuredClone(DEFAULT_DATA.playlists),
      likedSongs: Array.isArray(parsed.likedSongs) ? parsed.likedSongs : [],
      musicHistory: Array.isArray(parsed.musicHistory) ? parsed.musicHistory : [],
      musicPlaylists: Array.isArray(parsed.musicPlaylists) && parsed.musicPlaylists.length
        ? parsed.musicPlaylists
        : structuredClone(DEFAULT_DATA.musicPlaylists),
      twitchFollows: Array.isArray(parsed.twitchFollows) ? parsed.twitchFollows : []
    };
  } catch {
    return structuredClone(DEFAULT_DATA);
  }
}

function saveData(data) {
  const p = getStorePath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2), 'utf8');
  return data;
}

function extractVideoId(url) {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1).split('/')[0] || '';
    if (u.pathname.startsWith('/shorts/')) return u.pathname.split('/')[2] || '';
    return u.searchParams.get('v') || '';
  } catch {
    return '';
  }
}

function thumbnailFor(videoId) {
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
}

function decodeXml(str) {
  return String(str ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseCsvLine(line) {
  const cols = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
}

async function resolveChannelFromInput(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) throw new Error('Enter a YouTube channel URL, @handle, or channel ID.');

  // Direct UC... channel ID
  if (/^UC[\w-]{20,}$/.test(input)) {
    const url = `https://www.youtube.com/channel/${input}`;
    const info = await fetchChannelMeta(url);
    return { channelId: input, name: info.name || input, url };
  }

  let url = input;
  if (input.startsWith('@')) {
    url = `https://www.youtube.com/${input}`;
  } else if (!/^https?:\/\//i.test(input)) {
    url = `https://www.youtube.com/@${input.replace(/^@/, '')}`;
  }

  const directMatch = url.match(/youtube\.com\/channel\/(UC[\w-]{20,})/i);
  if (directMatch) {
    const info = await fetchChannelMeta(url);
    return { channelId: directMatch[1], name: info.name || directMatch[1], url };
  }

  const info = await fetchChannelMeta(url);
  if (!info.channelId) {
    throw new Error('Could not find channel ID from that URL/handle.');
  }
  return info;
}

async function fetchChannelMeta(url) {
  const res = await net.fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} loading channel page.`);
  const html = await res.text();
  const idMatch =
    html.match(/"externalId":"(UC[\w-]{20,})"/) ||
    html.match(/<meta itemprop="identifier" content="(UC[\w-]{20,})"/) ||
    html.match(/youtube\.com\/channel\/(UC[\w-]{20,})/);
  const nameMatch =
    html.match(/<meta property="og:title" content="([^"]+)"/) ||
    html.match(/"ownerChannelName":"([^"]+)"/);
  const avatarMatch =
    html.match(/<link itemprop="thumbnailUrl" href="([^"]+)"/) ||
    html.match(/"avatar":\{"thumbnails":\[\{"url":"([^"]+)"/);

  return {
    channelId: idMatch ? idMatch[1] : '',
    name: nameMatch ? decodeXml(nameMatch[1]) : 'YouTube Channel',
    avatar: avatarMatch ? decodeXml(avatarMatch[1]) : '',
    url: idMatch ? `https://www.youtube.com/channel/${idMatch[1]}` : url
  };
}

function parseRssFeed(xml, sub) {
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
  let m;
  while ((m = entryRegex.exec(xml)) !== null) {
    const block = m[1];
    const vid = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] || '';
    if (!vid) continue;
    const title = decodeXml(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || 'Untitled');
    const published = block.match(/<published>([^<]+)<\/published>/)?.[1] || '';
    const views = Number(block.match(/<media:statistics views="(\d+)"/)?.[1] || 0);
    const author = decodeXml(block.match(/<name>([^<]+)<\/name>/)?.[1] || sub.name);
    entries.push({
      videoId: vid,
      title,
      channel: author,
      channelId: sub.channelId,
      group: sub.group || 'General',
      published,
      views,
      thumbnail: thumbnailFor(vid),
      url: `https://www.youtube.com/watch?v=${vid}`
    });
  }
  return entries;
}

function parseChannelVideosHtml(html, sub) {
  const entries = [];
  const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!match) return entries;
  try {
    const data = JSON.parse(match[1]);
    const seen = new Set();
    const walk = (node) => {
      if (!node || typeof node !== 'object' || entries.length >= 8) return;
      if (node.lockupViewModel?.contentId && /^[\w-]{11}$/.test(node.lockupViewModel.contentId)) {
        const vm = node.lockupViewModel;
        const vid = vm.contentId;
        if (!seen.has(vid)) {
          seen.add(vid);
          const title =
            vm.metadata?.lockupMetadataViewModel?.title?.content ||
            'YouTube Video';
          entries.push({
            videoId: vid,
            title,
            channel: sub.name,
            channelId: sub.channelId,
            group: sub.group || 'General',
            published: new Date(Date.now() - entries.length * 86400000).toISOString(),
            views: 0,
            thumbnail: thumbnailFor(vid),
            url: `https://www.youtube.com/watch?v=${vid}`
          });
        }
        return;
      }
      if (node.videoRenderer?.videoId) {
        const v = node.videoRenderer;
        if (!seen.has(v.videoId)) {
          seen.add(v.videoId);
          const title =
            v.title?.runs?.map((r) => r.text).join('') ||
            v.title?.simpleText ||
            'YouTube Video';
          entries.push({
            videoId: v.videoId,
            title,
            channel: sub.name,
            channelId: sub.channelId,
            group: sub.group || 'General',
            published: new Date(Date.now() - entries.length * 86400000).toISOString(),
            views: 0,
            thumbnail: thumbnailFor(v.videoId),
            url: `https://www.youtube.com/watch?v=${v.videoId}`
          });
        }
        return;
      }
      if (Array.isArray(node)) {
        for (const item of node) walk(item);
      } else {
        for (const key of Object.keys(node)) walk(node[key]);
      }
    };
    walk(data);
  } catch {
    // ignore malformed JSON
  }
  return entries;
}

class LocalAccountStore {
  constructor() {
    this.data = loadData();
    this._feedCache = { at: 0, items: [] };
  }

  getSnapshot() {
    return {
      ...this.data,
      feed: this._feedCache.items,
      feedUpdatedAt: this._feedCache.at || null
    };
  }

  subscribe(channel) {
    const channelId = String(channel?.channelId || '').trim();
    if (!channelId) return { ok: false, error: 'Missing channel ID' };
    const existing = this.data.subscriptions.find((s) => s.channelId === channelId);
    if (existing) {
      if (channel.name) existing.name = channel.name;
      if (channel.group) existing.group = channel.group;
      if (channel.avatar) existing.avatar = channel.avatar;
    } else {
      this.data.subscriptions.unshift({
        channelId,
        name: String(channel.name || 'YouTube Channel').slice(0, 120),
        url: channel.url || `https://www.youtube.com/channel/${channelId}`,
        avatar: channel.avatar || '',
        group: String(channel.group || 'General').slice(0, 40),
        addedAt: new Date().toISOString()
      });
    }
    saveData(this.data);
    this._feedCache.at = 0;
    return { ok: true, data: this.getSnapshot() };
  }

  setAvatar(channelId, avatar) {
    const sub = this.data.subscriptions.find((s) => s.channelId === channelId);
    if (sub && avatar && sub.avatar !== avatar) {
      sub.avatar = avatar;
      saveData(this.data);
    }
    return this.getSnapshot();
  }

  unsubscribe(channelId) {
    this.data.subscriptions = this.data.subscriptions.filter((s) => s.channelId !== channelId);
    this._feedCache.items = this._feedCache.items.filter((i) => i.channelId !== channelId);
    saveData(this.data);
    return this.getSnapshot();
  }

  setChannelGroup(channelId, group) {
    const sub = this.data.subscriptions.find((s) => s.channelId === channelId);
    if (sub) {
      sub.group = String(group || 'General').trim().slice(0, 40) || 'General';
      saveData(this.data);
    }
    return this.getSnapshot();
  }

  importTakeoutCsv(csvText) {
    const clean = String(csvText || '').replace(/^\uFEFF/, '');
    const lines = clean.split(/\r?\n/).filter((l) => l.trim());
    let imported = 0;
    for (const line of lines) {
      const cols = parseCsvLine(line);
      if (cols.length < 2) continue;
      const channelId = cols[0].trim();
      if (!/^UC[\w-]{20,}$/.test(channelId)) continue;
      const url = (cols[1] || `https://www.youtube.com/channel/${channelId}`).trim();
      const name = (cols[2] || channelId).trim();
      if (!this.data.subscriptions.some((s) => s.channelId === channelId)) {
        this.data.subscriptions.push({
          channelId,
          name,
          url,
          avatar: '',
          group: 'Imported',
          addedAt: new Date().toISOString()
        });
        imported++;
      }
    }
    saveData(this.data);
    this._feedCache.at = 0;
    return { imported, data: this.getSnapshot() };
  }

  importTakeoutWatchHistory(rawText, fileExt = '') {
    const text = String(rawText || '').replace(/^\uFEFF/, '');
    const ext = String(fileExt || '').toLowerCase();
    const incoming = [];

    const parseHtmlFallback = () => {
      // Matches Google Takeout watch-history.html entries
      const blockRegex = /<div class="content-cell[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
      let bm;
      while ((bm = blockRegex.exec(text)) !== null) {
        const block = bm[1];
        const links = [...block.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
        if (!links.length) continue;
        const vidUrl = decodeXml(links[0][1]);
        const videoId = extractVideoId(vidUrl);
        if (!videoId) continue;
        const title = decodeXml(links[0][2].replace(/<[^>]+>/g, '')).trim();
        const channel = links[1] ? decodeXml(links[1][2].replace(/<[^>]+>/g, '')).trim() : '';
        const dateMatch = block.match(/<br\s*\/?>\s*([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}[^<]*)/);
        const parsedDate = dateMatch ? new Date(dateMatch[1].replace(/[^\x20-\x7E]/g, ' ')) : null;
        const watchedAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : new Date().toISOString();
        incoming.push({
          videoId,
          title: title || 'YouTube Video',
          channel,
          thumbnail: thumbnailFor(videoId),
          url: `https://www.youtube.com/watch?v=${videoId}`,
          watchedAt
        });
      }
    };

    if (ext === '.json' || text.trim().startsWith('[')) {
      try {
        const arr = JSON.parse(text);
        if (Array.isArray(arr)) {
          for (const item of arr) {
            if (!item?.titleUrl) continue;
            const videoId = extractVideoId(item.titleUrl);
            if (!videoId) continue;
            const rawTitle = String(item.title || 'YouTube Video').replace(/^Watched\s+/i, '').trim();
            if (/^a video that has been removed$/i.test(rawTitle)) continue;
            const channel = item.subtitles?.[0]?.name || '';
            const watchedAt = item.time ? new Date(item.time).toISOString() : new Date().toISOString();
            incoming.push({
              videoId,
              title: rawTitle || 'YouTube Video',
              channel,
              thumbnail: thumbnailFor(videoId),
              url: `https://www.youtube.com/watch?v=${videoId}`,
              watchedAt
            });
          }
        }
      } catch {
        parseHtmlFallback();
      }
    } else {
      parseHtmlFallback();
    }

    // Merge newest-first and deduplicate by videoId
    const mergedMap = new Map();
    for (const h of this.data.history) {
      if (h.videoId) mergedMap.set(h.videoId, h);
    }
    let imported = 0;
    for (const item of incoming) {
      const prev = mergedMap.get(item.videoId);
      if (!prev) {
        mergedMap.set(item.videoId, item);
        imported++;
      } else if (new Date(item.watchedAt).getTime() > new Date(prev.watchedAt).getTime()) {
        mergedMap.set(item.videoId, item);
      }
    }

    this.data.history = Array.from(mergedMap.values())
      .sort((a, b) => new Date(b.watchedAt).getTime() - new Date(a.watchedAt).getTime())
      .slice(0, MAX_HISTORY);

    saveData(this.data);
    return { imported, total: this.data.history.length, data: this.getSnapshot() };
  }

  async fetchFeed(force = false) {
    if (!force && this._feedCache.at && Date.now() - this._feedCache.at < 3 * 60 * 1000) {
      return this.getSnapshot();
    }

    const subs = this.data.subscriptions.slice(0, 150);
    if (!subs.length) {
      this._feedCache = { at: Date.now(), items: [] };
      return this.getSnapshot();
    }

    const results = [];
    const batchSize = 8;
    for (let i = 0; i < subs.length; i += batchSize) {
      const batch = subs.slice(i, i + batchSize);
      const chunks = await Promise.allSettled(
        batch.map(async (sub) => {
          try {
            const res = await net.fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(sub.channelId)}`);
            if (res.ok) {
              const xml = await res.text();
              const parsed = parseRssFeed(xml, sub).slice(0, 6);
              if (parsed.length) return parsed;
            }
          } catch {
            // Fall through to channel HTML parser
          }
          // Fallback: parse latest uploads directly from public channel /videos page
          const htmlRes = await net.fetch(`https://www.youtube.com/channel/${encodeURIComponent(sub.channelId)}/videos`, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36' }
          });
          if (!htmlRes.ok) return [];
          return parseChannelVideosHtml(await htmlRes.text(), sub).slice(0, 6);
        })
      );
      for (const c of chunks) {
        if (c.status === 'fulfilled') results.push(...c.value);
      }
    }

    results.sort((a, b) => new Date(b.published).getTime() - new Date(a.published).getTime());
    this._feedCache = { at: Date.now(), items: results.slice(0, 120) };
    return this.getSnapshot();
  }

  addHistory(entry) {
    const videoId = entry?.videoId || extractVideoId(entry?.url || '');
    if (!videoId) return this.getSnapshot();
    const cleanTitle = String(entry?.title || 'YouTube Video').replace(/\s*-\s*YouTube\s*$/i, '').trim();
    this.data.history = this.data.history.filter((h) => h.videoId !== videoId);
    this.data.history.unshift({
      videoId,
      title: cleanTitle || 'YouTube Video',
      channel: String(entry?.channel || '').trim(),
      thumbnail: thumbnailFor(videoId),
      url: `https://www.youtube.com/watch?v=${videoId}`,
      watchedAt: new Date().toISOString()
    });
    if (this.data.history.length > MAX_HISTORY) {
      this.data.history = this.data.history.slice(0, MAX_HISTORY);
    }
    saveData(this.data);
    return this.getSnapshot();
  }

  clearHistory() {
    this.data.history = [];
    saveData(this.data);
    return this.getSnapshot();
  }

  toggleWatchLater(entry) {
    const videoId = entry?.videoId || extractVideoId(entry?.url || '');
    if (!videoId) return { saved: false, data: this.getSnapshot() };
    const idx = this.data.watchLater.findIndex((i) => i.videoId === videoId);
    let saved = false;
    if (idx >= 0) {
      this.data.watchLater.splice(idx, 1);
    } else {
      saved = true;
      this.data.watchLater.unshift({
        videoId,
        title: String(entry?.title || 'YouTube Video').replace(/\s*-\s*YouTube\s*$/i, '').trim(),
        channel: String(entry?.channel || '').trim(),
        thumbnail: thumbnailFor(videoId),
        url: `https://www.youtube.com/watch?v=${videoId}`,
        addedAt: new Date().toISOString()
      });
    }
    saveData(this.data);
    return { saved, data: this.getSnapshot() };
  }

  createPlaylist(name) {
    const clean = String(name || '').trim().slice(0, 60);
    if (!clean) return this.getSnapshot();
    this.data.playlists.push({
      id: `pl-${Date.now()}`,
      name: clean,
      items: [],
      createdAt: new Date().toISOString()
    });
    saveData(this.data);
    return this.getSnapshot();
  }

  deletePlaylist(id) {
    this.data.playlists = this.data.playlists.filter((p) => p.id !== id);
    saveData(this.data);
    return this.getSnapshot();
  }

  addToPlaylist(playlistId, entry) {
    const pl = this.data.playlists.find((p) => p.id === playlistId);
    const videoId = entry?.videoId || extractVideoId(entry?.url || '');
    if (!pl || !videoId) return this.getSnapshot();
    if (!pl.items.some((i) => i.videoId === videoId)) {
      pl.items.unshift({
        videoId,
        title: String(entry?.title || 'YouTube Video').replace(/\s*-\s*YouTube\s*$/i, '').trim(),
        channel: String(entry?.channel || '').trim(),
        thumbnail: thumbnailFor(videoId),
        url: `https://www.youtube.com/watch?v=${videoId}`,
        addedAt: new Date().toISOString()
      });
      saveData(this.data);
    }
    return this.getSnapshot();
  }

  removeFromPlaylist(playlistId, videoId) {
    const pl = this.data.playlists.find((p) => p.id === playlistId);
    if (pl) {
      pl.items = pl.items.filter((i) => i.videoId !== videoId);
      saveData(this.data);
    }
    return this.getSnapshot();
  }

  saveProgress(videoId, time, duration) {
    const id = String(videoId || '').trim();
    const t = Number(time) || 0;
    const d = Number(duration) || 0;
    if (!id || !Number.isFinite(t) || !Number.isFinite(d) || d < 30) return this.data.progress;
    // Clear progress when finished (>95%)
    if (t >= d * 0.95 || t < 5) {
      if (this.data.progress[id]) {
        delete this.data.progress[id];
        saveData(this.data);
      }
      return this.data.progress;
    }
    this.data.progress[id] = { time: Math.floor(t), duration: Math.floor(d), updatedAt: new Date().toISOString() };
    // Keep map bounded to latest 500 entries
    const keys = Object.keys(this.data.progress);
    if (keys.length > 500) {
      const sorted = keys.sort((a, b) => new Date(this.data.progress[a].updatedAt) - new Date(this.data.progress[b].updatedAt));
      for (const oldKey of sorted.slice(0, keys.length - 500)) delete this.data.progress[oldKey];
    }
    saveData(this.data);
    return this.data.progress;
  }

  setQueue(items) {
    this.data.queue = Array.isArray(items) ? items.slice(0, 200) : [];
    saveData(this.data);
    return this.getSnapshot();
  }

  addToQueue(entry, front = false) {
    const videoId = entry?.videoId || extractVideoId(entry?.url || '');
    if (!videoId) return this.getSnapshot();
    this.data.queue = this.data.queue.filter((i) => i.videoId !== videoId);
    const item = {
      videoId,
      title: String(entry?.title || 'YouTube Video').trim(),
      channel: String(entry?.channel || '').trim(),
      duration: String(entry?.duration || '').trim(),
      thumbnail: entry?.thumbnail || thumbnailFor(videoId),
      url: entry?.url || `https://www.youtube.com/watch?v=${videoId}`
    };
    if (front) this.data.queue.unshift(item);
    else this.data.queue.push(item);
    saveData(this.data);
    return this.getSnapshot();
  }

  removeFromQueue(videoId) {
    this.data.queue = this.data.queue.filter((i) => i.videoId !== videoId);
    saveData(this.data);
    return this.getSnapshot();
  }

  clearQueue() {
    this.data.queue = [];
    saveData(this.data);
    return this.getSnapshot();
  }

  // ---- Local YouTube Music Library ----
  _normalizeTrack(track) {
    const videoId = track?.videoId || extractVideoId(track?.url || '');
    if (!videoId) return null;
    return {
      videoId,
      title: String(track?.title || 'Untitled Track').trim().slice(0, 140),
      artist: String(track?.artist || track?.channel || 'YouTube Music').trim().slice(0, 120),
      artistId: String(track?.artistId || '').trim(),
      album: String(track?.album || '').trim().slice(0, 120),
      duration: String(track?.duration || '').trim(),
      thumbnail: track?.thumbnail || thumbnailFor(videoId),
      url: `https://music.youtube.com/watch?v=${videoId}`,
      unavailable: Boolean(track?.unavailable),
      unavailableReason: String(track?.unavailableReason || '').trim()
    };
  }

  markTrackUnavailable(videoId, reason = 'Removed') {
    const vid = String(videoId || '').trim();
    if (!vid) return this.getSnapshot();
    let changed = false;
    const tag = (arr) => {
      for (const t of arr || []) {
        if (t.videoId === vid && (!t.unavailable || t.unavailableReason !== reason)) {
          t.unavailable = true;
          t.unavailableReason = reason;
          changed = true;
        }
      }
    };
    tag(this.data.likedSongs);
    tag(this.data.musicHistory);
    for (const pl of this.data.musicPlaylists || []) tag(pl.items);
    if (changed) saveData(this.data);
    return this.getSnapshot();
  }

  updatePlaylistTracks(playlistId, tracks) {
    const pl = (this.data.musicPlaylists || []).find((p) => p.id === playlistId);
    if (pl && Array.isArray(tracks)) {
      pl.items = tracks.map((t) => this._normalizeTrack(t)).filter(Boolean);
      saveData(this.data);
    }
    return this.getSnapshot();
  }

  toggleLikedSong(track) {
    const norm = this._normalizeTrack(track);
    if (!norm) return { liked: false, data: this.getSnapshot() };
    const idx = this.data.likedSongs.findIndex((s) => s.videoId === norm.videoId);
    let liked = false;
    if (idx >= 0) {
      this.data.likedSongs.splice(idx, 1);
    } else {
      liked = true;
      this.data.likedSongs.unshift({ ...norm, likedAt: new Date().toISOString() });
    }
    saveData(this.data);
    return { liked, data: this.getSnapshot() };
  }

  addMusicHistory(track) {
    const norm = this._normalizeTrack(track);
    if (!norm) return this.getSnapshot();
    this.data.musicHistory = this.data.musicHistory.filter((s) => s.videoId !== norm.videoId);
    this.data.musicHistory.unshift({ ...norm, playedAt: new Date().toISOString() });
    if (this.data.musicHistory.length > 500) this.data.musicHistory = this.data.musicHistory.slice(0, 500);
    saveData(this.data);
    return this.getSnapshot();
  }

  clearMusicHistory() {
    this.data.musicHistory = [];
    saveData(this.data);
    return this.getSnapshot();
  }

  createMusicPlaylist(name, items = []) {
    const clean = String(name || '').trim().slice(0, 80);
    if (!clean) return this.getSnapshot();
    const normItems = (Array.isArray(items) ? items : []).map((t) => this._normalizeTrack(t)).filter(Boolean);
    this.data.musicPlaylists.push({
      id: `mpl-${Date.now()}`,
      name: clean,
      items: normItems,
      createdAt: new Date().toISOString()
    });
    saveData(this.data);
    return this.getSnapshot();
  }

  deleteMusicPlaylist(id) {
    this.data.musicPlaylists = this.data.musicPlaylists.filter((p) => p.id !== id);
    saveData(this.data);
    return this.getSnapshot();
  }

  addToMusicPlaylist(playlistId, track) {
    const pl = this.data.musicPlaylists.find((p) => p.id === playlistId);
    const norm = this._normalizeTrack(track);
    if (!pl || !norm) return this.getSnapshot();
    if (!pl.items.some((i) => i.videoId === norm.videoId)) {
      pl.items.push({ ...norm, addedAt: new Date().toISOString() });
      saveData(this.data);
    }
    return this.getSnapshot();
  }

  removeFromMusicPlaylist(playlistId, videoId) {
    const pl = this.data.musicPlaylists.find((p) => p.id === playlistId);
    if (pl) {
      pl.items = pl.items.filter((i) => i.videoId !== videoId);
      saveData(this.data);
    }
    return this.getSnapshot();
  }

  // ---- Custom Library Channel Tabs ----
  createChannelTab(name, channelIds = []) {
    const clean = String(name || '').trim().slice(0, 50);
    if (!clean) return this.getSnapshot();
    const ids = [...new Set((Array.isArray(channelIds) ? channelIds : []).filter(Boolean))];
    this.data.channelTabs.push({
      id: `ctab-${Date.now()}`,
      name: clean,
      channelIds: ids,
      createdAt: new Date().toISOString()
    });
    saveData(this.data);
    return this.getSnapshot();
  }

  renameChannelTab(tabId, name) {
    const clean = String(name || '').trim().slice(0, 50);
    const tab = this.data.channelTabs.find((t) => t.id === tabId);
    if (tab && clean) {
      tab.name = clean;
      saveData(this.data);
    }
    return this.getSnapshot();
  }

  deleteChannelTab(tabId) {
    this.data.channelTabs = this.data.channelTabs.filter((t) => t.id !== tabId);
    saveData(this.data);
    return this.getSnapshot();
  }

  toggleChannelInTab(tabId, channelId) {
    const tab = this.data.channelTabs.find((t) => t.id === tabId);
    const cid = String(channelId || '').trim();
    if (!tab || !cid) return this.getSnapshot();
    if (tab.channelIds.includes(cid)) {
      tab.channelIds = tab.channelIds.filter((id) => id !== cid);
    } else {
      tab.channelIds.push(cid);
    }
    saveData(this.data);
    return this.getSnapshot();
  }

  setTabChannels(tabId, channelIds) {
    const tab = this.data.channelTabs.find((t) => t.id === tabId);
    if (tab) {
      tab.channelIds = [...new Set((Array.isArray(channelIds) ? channelIds : []).filter(Boolean))];
      saveData(this.data);
    }
    return this.getSnapshot();
  }

  // ---- Small Search History (latest 15 queries) ----
  addSearchHistory(query) {
    const clean = String(query || '').trim().slice(0, 100);
    if (!clean || /^https?:\/\//i.test(clean)) return this.getSnapshot();
    this.data.searchHistory = (this.data.searchHistory || []).filter((q) => q.toLowerCase() !== clean.toLowerCase());
    this.data.searchHistory.unshift(clean);
    if (this.data.searchHistory.length > 15) this.data.searchHistory = this.data.searchHistory.slice(0, 15);
    saveData(this.data);
    return this.getSnapshot();
  }

  removeSearchHistory(query) {
    const target = String(query || '').toLowerCase();
    this.data.searchHistory = (this.data.searchHistory || []).filter((q) => q.toLowerCase() !== target);
    saveData(this.data);
    return this.getSnapshot();
  }

  clearSearchHistory() {
    this.data.searchHistory = [];
    saveData(this.data);
    return this.getSnapshot();
  }

  // ---- Local Followed Twitch Channels ----
  toggleTwitchFollow(channel) {
    const login = String(channel?.login || '').trim().toLowerCase();
    if (!login) return { ok: false, followed: false, data: this.getSnapshot() };
    this.data.twitchFollows = Array.isArray(this.data.twitchFollows) ? this.data.twitchFollows : [];
    const idx = this.data.twitchFollows.findIndex((f) => f.login.toLowerCase() === login);
    let followed = false;
    if (idx >= 0) {
      this.data.twitchFollows.splice(idx, 1);
    } else {
      this.data.twitchFollows.unshift({
        login,
        displayName: String(channel.displayName || login),
        avatar: String(channel.avatar || ''),
        addedAt: new Date().toISOString()
      });
      followed = true;
    }
    saveData(this.data);
    return { ok: true, followed, data: this.getSnapshot() };
  }

  removeTwitchFollow(login) {
    const target = String(login || '').trim().toLowerCase();
    this.data.twitchFollows = (this.data.twitchFollows || []).filter((f) => f.login.toLowerCase() !== target);
    saveData(this.data);
    return this.getSnapshot();
  }

  exportSubscriptionsCsv() {
    const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = ['Channel Id,Channel Url,Channel Title'];
    for (const s of this.data.subscriptions) {
      rows.push([csvCell(s.channelId), csvCell(s.url || `https://www.youtube.com/channel/${s.channelId}`), csvCell(s.name)].join(','));
    }
    return rows.join('\n');
  }

  exportBackup() {
    return JSON.stringify({ app: 'ClearTube', kind: 'local-account', exportedAt: new Date().toISOString(), ...this.data }, null, 2);
  }

  importBackup(rawJson) {
    const parsed = JSON.parse(rawJson);
    const src = parsed || {};
    if (Array.isArray(src.subscriptions)) this.data.subscriptions = src.subscriptions;
    if (Array.isArray(src.channelTabs)) this.data.channelTabs = src.channelTabs;
    if (Array.isArray(src.watchLater)) this.data.watchLater = src.watchLater;
    if (Array.isArray(src.history)) this.data.history = src.history;
    if (Array.isArray(src.playlists) && src.playlists.length) this.data.playlists = src.playlists;
    if (Array.isArray(src.likedSongs)) this.data.likedSongs = src.likedSongs;
    if (Array.isArray(src.musicHistory)) this.data.musicHistory = src.musicHistory;
    if (Array.isArray(src.musicPlaylists) && src.musicPlaylists.length) this.data.musicPlaylists = src.musicPlaylists;
    saveData(this.data);
    this._feedCache.at = 0;
    return this.getSnapshot();
  }

  mergeCloud(src) {
    if (!src || typeof src !== 'object') return this.getSnapshot();
    if (Array.isArray(src.subscriptions)) this.data.subscriptions = src.subscriptions;
    if (Array.isArray(src.twitchFollows)) this.data.twitchFollows = src.twitchFollows;
    if (Array.isArray(src.watchLater)) this.data.watchLater = src.watchLater;
    if (Array.isArray(src.history)) this.data.history = src.history;
    if (Array.isArray(src.searchHistory)) this.data.searchHistory = src.searchHistory;
    if (Array.isArray(src.likedSongs)) this.data.likedSongs = src.likedSongs;
    if (Array.isArray(src.musicHistory)) this.data.musicHistory = src.musicHistory;
    if (Array.isArray(src.musicPlaylists) && src.musicPlaylists.length) this.data.musicPlaylists = src.musicPlaylists;
    if (src.progress && typeof src.progress === 'object') this.data.progress = src.progress;
    else if (src.watchProgress && typeof src.watchProgress === 'object') this.data.progress = src.watchProgress;
    saveData(this.data);
    this._feedCache.at = 0;
    return this.getSnapshot();
  }
}

module.exports = {
  LocalAccountStore,
  resolveChannelFromInput,
  extractVideoId
};
