const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
  screen,
  Tray,
  Menu,
  nativeImage,
  globalShortcut
} = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const { spawn } = require('child_process');
const {
  loadSettings,
  saveSettings,
  resetSettings,
  getSettingsPath,
  sanitizeSettings
} = require('./settingsStore');
const { LocalAccountStore, resolveChannelFromInput } = require('./localStore');
const ytdlp = require('./ytdlp');
const ytmusic = require('./ytmusic');
const twitch = require('./twitch');
const streamProxy = require('./streamProxy');
const { DownloadsStore } = require('./downloadsStore');
const { buildVideoRecommendationsConfig, buildMusicRecommendationsConfig } = require('./recommender');
const { fetchSponsorSegments, fetchDislikes } = require('./communityApi');

// Guarantee instant autoplay when clicking songs, Skip, Prev, or Autoplay Next
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const isDev = process.argv.includes('--dev');
const UPDATE_MANIFEST_URL = 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/version.json';

function compareSemver(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function fetchJsonFollow(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error('Too many redirects'));
    const req = https.get(url, { headers: { 'User-Agent': 'ClearTube-PC-Updater' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        return resolve(fetchJsonFollow(nextUrl, redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); } catch { reject(new Error('Invalid update manifest')); }
      });
    });
    req.setTimeout(12000, () => { req.destroy(new Error('Update check timed out')); });
    req.on('error', reject);
  });
}

function downloadFileFollow(url, destPath, onProgress, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error('Too many redirects'));
    const req = https.get(url, { headers: { 'User-Agent': 'ClearTube-PC-Updater' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        return resolve(downloadFileFollow(nextUrl, destPath, onProgress, redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Download failed (HTTP ${res.statusCode})`));
      }
      const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
      let received = 0;
      let lastEmit = 0;
      const out = fs.createWriteStream(destPath);
      res.on('data', (chunk) => {
        received += chunk.length;
        const now = Date.now();
        if (onProgress && (now - lastEmit > 120 || received === total)) {
          lastEmit = now;
          onProgress({ received, total, pct: total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0 });
        }
      });
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve(destPath)));
      out.on('error', (err) => {
        try { fs.unlinkSync(destPath); } catch {}
        reject(err);
      });
    });
    req.setTimeout(60000, () => { req.destroy(new Error('Download timed out')); });
    req.on('error', reject);
  });
}

let updateInFlight = false;
let mainWindow = null;
let tray = null;
let localStore = null;
let downloadsStore = null;
let isMiniMode = false;
let isFullScreenMode = false;
let preMiniBounds = null;
let preMiniMax = false;

function isBoundsVisible(bounds) {
  if (typeof bounds.x !== 'number' || typeof bounds.y !== 'number') return false;
  return screen.getAllDisplays().some((d) => {
    const wa = d.workArea;
    return (
      bounds.x < wa.x + wa.width - 80 &&
      bounds.x + bounds.width > wa.x + 80 &&
      bounds.y < wa.y + wa.height - 60 &&
      bounds.y + bounds.height > wa.y + 40
    );
  });
}

function getIconPath() {
  const ico = path.join(__dirname, '..', '..', 'assets', 'icon.ico');
  if (process.platform === 'win32' && fs.existsSync(ico)) return ico;
  const png = path.join(__dirname, '..', '..', 'assets', 'icon.png');
  return fs.existsSync(png) ? png : undefined;
}

function sendToShell(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function setFullScreenMode(nextState) {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const target = typeof nextState === 'boolean' ? nextState : !mainWindow.isFullScreen();
  if (target && isMiniMode) {
    toggleMiniMode();
  }
  mainWindow.setFullScreen(target);
  isFullScreenMode = Boolean(mainWindow.isFullScreen());
  sendToShell('window:fullscreen-changed', isFullScreenMode);
  return isFullScreenMode;
}

function toggleMiniMode() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (!isMiniMode) {
    if (mainWindow.isFullScreen()) {
      mainWindow.setFullScreen(false);
      isFullScreenMode = false;
      sendToShell('window:fullscreen-changed', false);
    }
    preMiniMax = mainWindow.isMaximized();
    preMiniBounds = preMiniMax ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    if (preMiniMax) mainWindow.unmaximize();
    isMiniMode = true;

    const wa = screen.getPrimaryDisplay().workArea;
    const savedMini = loadSettings().miniBounds;
    const w = savedMini?.width || 440;
    const h = savedMini?.height || 250;
    const targetBounds = savedMini && isBoundsVisible(savedMini)
      ? savedMini
      : { x: wa.x + wa.width - w - 20, y: wa.y + wa.height - h - 20, width: w, height: h };
    mainWindow.setMinimumSize(320, 180);
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.setBounds(targetBounds);
  } else {
    if (mainWindow && !mainWindow.isDestroyed()) {
      saveSettings({ miniBounds: mainWindow.getBounds() });
    }
    isMiniMode = false;
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setMinimumSize(860, 580);
    if (preMiniBounds && isBoundsVisible(preMiniBounds)) {
      mainWindow.setBounds(preMiniBounds);
    } else {
      mainWindow.setSize(1360, 860);
      mainWindow.center();
    }
    if (preMiniMax) mainWindow.maximize();
  }
  sendToShell('window:mini-changed', isMiniMode);
  return isMiniMode;
}

function createTray() {
  const iconFile = path.join(__dirname, '..', '..', 'assets', 'icon.png');
  if (!fs.existsSync(iconFile)) return;
  const img = nativeImage.createFromPath(iconFile).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('ClearTube — Ad-Free Player');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Show ClearTube',
      click: () => {
        if (!mainWindow) return;
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    },
    {
      label: 'Play / Pause',
      click: () => sendToShell('media:key', 'toggle')
    },
    {
      label: 'Toggle Mini-Player',
      click: () => toggleMiniMode()
    },
    { type: 'separator' },
    { label: 'Quit ClearTube', click: () => app.quit() }
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.minimize();
    else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function registerMediaKeys() {
  try {
    globalShortcut.register('MediaPlayPause', () => sendToShell('media:key', 'toggle'));
    globalShortcut.register('MediaNextTrack', () => sendToShell('media:key', 'next'));
    globalShortcut.register('MediaPreviousTrack', () => sendToShell('media:key', 'prev'));
  } catch {
    // Some environments lock global media keys
  }
}

function createWindow() {
  const settings = loadSettings();
  const bounds = { ...settings.windowBounds };
  if (!isBoundsVisible(bounds)) {
    delete bounds.x;
    delete bounds.y;
  }

  localStore = new LocalAccountStore();
  downloadsStore = new DownloadsStore(ytdlp.getYtDlpPath, (snap) => sendToShell('downloads:progress', snap));

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 860,
    minHeight: 580,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0b0c0f',
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    if (settings.isMaximized) mainWindow.maximize();
    mainWindow.show();
    if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });
  });

  const emitMaxState = () => {
    sendToShell('window:maximized-changed', Boolean(mainWindow?.isMaximized()));
  };
  mainWindow.on('maximize', emitMaxState);
  mainWindow.on('unmaximize', emitMaxState);
  mainWindow.on('enter-full-screen', () => {
    isFullScreenMode = true;
    sendToShell('window:fullscreen-changed', true);
  });
  mainWindow.on('leave-full-screen', () => {
    isFullScreenMode = false;
    sendToShell('window:fullscreen-changed', false);
  });

  let saveTimer = null;
  const persistBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed() || isFullScreenMode || mainWindow.isFullScreen()) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (isMiniMode) {
        saveSettings({ miniBounds: mainWindow.getBounds() });
        return;
      }
      const isMaximized = mainWindow.isMaximized();
      const windowBounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
      saveSettings({ windowBounds, isMaximized });
    }, 250);
  };
  mainWindow.on('resize', persistBounds);
  mainWindow.on('move', persistBounds);
  mainWindow.on('close', () => {
    if (!mainWindow || mainWindow.isDestroyed() || isMiniMode || isFullScreenMode || mainWindow.isFullScreen()) return;
    const isMaximized = mainWindow.isMaximized();
    const windowBounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    saveSettings({ windowBounds, isMaximized });
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function registerIpc() {
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize-toggle', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:is-maximized', () => Boolean(mainWindow?.isMaximized()));
  ipcMain.handle('window:mini-toggle', () => toggleMiniMode());
  ipcMain.handle('window:is-mini', () => isMiniMode);
  ipcMain.handle('window:fullscreen-toggle', () => setFullScreenMode());
  ipcMain.handle('window:fullscreen-set', (_event, flag) => setFullScreenMode(Boolean(flag)));
  ipcMain.handle('window:is-fullscreen', () => Boolean(mainWindow?.isFullScreen()));

  ipcMain.handle('window:save-png', async (_event, dataUrl) => {
    if (!dataUrl || !mainWindow) return { ok: false };
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Video Screenshot',
      defaultPath: `cleartube-frame-${Date.now()}.png`,
      filters: [{ name: 'PNG Image', extensions: ['png'] }]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    const b64 = String(dataUrl).replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(result.filePath, Buffer.from(b64, 'base64'));
    return { ok: true, filePath: result.filePath };
  });

  // Settings
  ipcMain.handle('settings:load', () => loadSettings());
  ipcMain.handle('settings:save', (_event, partial) => saveSettings(partial));
  ipcMain.handle('settings:reset', () => resetSettings());
  ipcMain.handle('settings:path', () => getSettingsPath());
  ipcMain.handle('settings:export', async (_event, payload) => {
    if (!mainWindow) return { ok: false, canceled: true };
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export ClearTube Profile',
      defaultPath: 'cleartube-profile.json',
      filters: [{ name: 'ClearTube Profile (JSON)', extensions: ['json'] }]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    const exportData = {
      app: 'ClearTube',
      schemaVersion: 5,
      exportedAt: new Date().toISOString(),
      settings: sanitizeSettings(payload)
    };
    delete exportData.settings.windowBounds;
    delete exportData.settings.isMaximized;
    fs.writeFileSync(result.filePath, JSON.stringify(exportData, null, 2), 'utf8');
    return { ok: true, filePath: result.filePath };
  });
  ipcMain.handle('settings:import', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import ClearTube Profile',
      filters: [{ name: 'ClearTube Profile (JSON)', extensions: ['json'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths?.[0]) return { ok: false, canceled: true };
    try {
      const raw = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8'));
      const incoming = raw?.settings ? raw.settings : raw;
      const saved = saveSettings({
        ...incoming,
        windowBounds: loadSettings().windowBounds,
        isMaximized: loadSettings().isMaximized
      });
      return { ok: true, settings: saved };
    } catch (err) {
      return { ok: false, error: err.message || 'Invalid profile JSON.' };
    }
  });

  // yt-dlp + Community APIs
  ipcMain.handle('engine:search', async (_event, query, limit) => {
    try {
      return { ok: true, items: await ytdlp.searchYouTubeFast(query, limit || 20) };
    } catch (err) {
      return { ok: false, items: [], error: err?.message || 'Search failed' };
    }
  });
  ipcMain.handle('engine:search-paged', async (_event, query, options) => {
    try {
      return { ok: true, ...(await ytdlp.searchYouTubePaged(query, options || {})) };
    } catch (err) {
      return { ok: false, items: [], continuation: null, error: err?.message || 'Search failed' };
    }
  });
  ipcMain.handle('engine:search-more', async (_event, continuation) => {
    try {
      return { ok: true, ...(await ytdlp.searchYouTubeMore(continuation || {})) };
    } catch (err) {
      return { ok: false, items: [], continuation: null, error: err?.message };
    }
  });
  ipcMain.handle('engine:stream', async (_event, videoIdOrUrl, forceRefresh) => {
    try {
      const stream = await ytdlp.getStreamInfo(videoIdOrUrl, Boolean(forceRefresh));
      if (stream?.channelId && !stream.avatar) {
        const av = await ytdlp.getAvatarForChannel(stream.channelId);
        if (av) {
          stream.avatar = av;
          localStore?.setAvatar(stream.channelId, av);
        }
      }
      return { ok: true, stream };
    } catch (err) {
      return { ok: false, error: err?.message || 'Could not load video stream' };
    }
  });
  ipcMain.handle('engine:prefetch', (_event, videoIdOrUrl) => {
    ytdlp.prefetchStream(videoIdOrUrl);
    return true;
  });
  ipcMain.handle('engine:channel', async (_event, channelIdOrUrl, tab) => {
    try {
      const page = await ytdlp.getChannelPage(channelIdOrUrl, tab || 'videos');
      if (page?.channelId && page.avatar) {
        localStore?.setAvatar(page.channelId, page.avatar);
      }
      return { ok: true, page };
    } catch (err) {
      return { ok: false, error: err?.message || 'Could not load channel' };
    }
  });
  ipcMain.handle('engine:channel-more', async (_event, payload) => {
    try {
      return { ok: true, ...(await ytdlp.getChannelMore(payload || {})) };
    } catch (err) {
      return { ok: false, items: [], continuation: null, error: err?.message };
    }
  });
  ipcMain.handle('engine:playlist', async (_event, playlistId) => {
    try {
      return { ok: true, playlist: await ytdlp.getPlaylistVideos(playlistId) };
    } catch (err) {
      return { ok: false, error: err?.message || 'Could not load playlist' };
    }
  });
  ipcMain.handle('engine:playlist-more', async (_event, payload) => {
    try {
      return { ok: true, ...(await ytdlp.getPlaylistMore(payload || {})) };
    } catch (err) {
      return { ok: false, items: [], continuation: null };
    }
  });
  ipcMain.handle('engine:comments', async (_event, videoId) => {
    try {
      return { ok: true, ...(await ytdlp.getComments(videoId)) };
    } catch {
      return { ok: false, comments: [], continuation: null };
    }
  });
  ipcMain.handle('engine:comments-more', async (_event, payload) => {
    try {
      return { ok: true, ...(await ytdlp.getCommentsMore(payload || {})) };
    } catch {
      return { ok: false, comments: [], continuation: null };
    }
  });
  ipcMain.handle('engine:subtitle', (_event, url) => ytdlp.fetchSubtitleText(url));
  ipcMain.handle('engine:download', async (_event, { url, title, mode }) => {
    if (!mainWindow || !url) return { ok: false };
    const safeName = String(title || 'cleartube-video').replace(/[<>:"/\\|?*]+/g, '').trim().slice(0, 80) || 'cleartube-video';
    const ext = mode === 'audio' ? 'm4a' : 'mp4';
    const result = await dialog.showSaveDialog(mainWindow, {
      title: mode === 'audio' ? 'Save Audio File' : 'Save Video File',
      defaultPath: `${safeName}.${ext}`,
      filters: [{ name: mode === 'audio' ? 'Audio (M4A)' : 'Video (MP4)', extensions: [ext] }]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    try {
      await ytdlp.downloadToFile(url, result.filePath, mode);
      return { ok: true, filePath: result.filePath };
    } catch (err) {
      return { ok: false, error: err?.message || 'Download failed' };
    }
  });
  ipcMain.handle('engine:avatar', async (_event, channelId) => {
    const avatar = await ytdlp.getAvatarForChannel(channelId);
    if (avatar) localStore?.setAvatar(channelId, avatar);
    return avatar;
  });
  ipcMain.handle('engine:suggest', (_event, query) => ytdlp.getSearchSuggestions(query));
  ipcMain.handle('engine:live-chat-init', (_event, videoId) => ytdlp.initLiveChat(videoId));
  ipcMain.handle('engine:live-chat-poll', (_event, session) => ytdlp.pollLiveChat(session));
  ipcMain.handle('engine:for-you', async (_event, kind = 'home', options = {}) => {
    try {
      const snap = localStore.getSnapshot();
      const cfg = buildVideoRecommendationsConfig(snap);
      const watchedSet = new Set(cfg.watchedIds || []);

      if (kind === 'shorts') {
        const res = await ytdlp.searchYouTubePaged(cfg.shortsQuery, { limit: 20, type: 'short' });
        return { ok: true, items: res.items || [], continuation: res.continuation || null, personalized: cfg.personalized, basis: cfg.basis, dynamicChips: cfg.dynamicChips };
      }
      if (kind === 'live') {
        const res = await ytdlp.searchYouTubePaged(cfg.liveQuery, { limit: 20, type: 'live' });
        return { ok: true, items: res.items || [], continuation: res.continuation || null, personalized: cfg.personalized, basis: cfg.basis, dynamicChips: cfg.dynamicChips };
      }

      // Home: run top personalized queries in parallel, interleave, deduplicate, gently deprioritize already-watched!
      const sort = options?.sort || 'relevance';
      const date = options?.date || 'any';
      const type = options?.type || 'all';
      const results = await Promise.allSettled(
        cfg.homeQueries.map((q) => ytdlp.searchYouTubePaged(q, { limit: 14, sort, date, type }))
      );
      const buckets = results
        .filter((r) => r.status === 'fulfilled' && r.value?.items?.length)
        .map((r) => r.value);

      const seen = new Set();
      const fresh = [];
      const seenWatched = [];
      const maxLen = Math.max(0, ...buckets.map((b) => b.items.length));
      for (let i = 0; i < maxLen; i++) {
        for (const b of buckets) {
          const item = b.items[i];
          if (!item?.videoId || seen.has(item.videoId)) continue;
          seen.add(item.videoId);
          if (watchedSet.has(item.videoId)) seenWatched.push(item);
          else fresh.push(item);
        }
      }
      const items = [...fresh, ...seenWatched];
      const continuation = buckets[0]?.continuation || null;
      return { ok: true, items, continuation, personalized: cfg.personalized, basis: cfg.basis, dynamicChips: cfg.dynamicChips };
    } catch (err) {
      return { ok: false, items: [], continuation: null, personalized: false, basis: [], dynamicChips: [], error: err?.message };
    }
  });
  ipcMain.handle('engine:version', () => ytdlp.getVersion());
  ipcMain.handle('engine:update', async () => {
    try {
      return await ytdlp.updateBinary();
    } catch (err) {
      return { ok: false, error: err?.message || 'Update failed' };
    }
  });
  ipcMain.handle('engine:clear-cache', () => ytdlp.clearStreamCache());
  ipcMain.handle('community:sponsor', (_event, videoId, categories) => {
    const cats = Array.isArray(categories) ? categories : loadSettings().sbCategories;
    return fetchSponsorSegments(videoId, cats);
  });
  ipcMain.handle('community:dislikes', (_event, videoId) => fetchDislikes(videoId));

  // Local Account Mode
  ipcMain.handle('local:get', () => localStore.getSnapshot());
  ipcMain.handle('local:fetch-feed', (_event, force) => localStore.fetchFeed(Boolean(force)));
  ipcMain.handle('local:subscribe', (_event, ch) => localStore.subscribe(ch));
  ipcMain.handle('local:add-channel', async (_event, input, group) => {
    try {
      const ch = await resolveChannelFromInput(input);
      return localStore.subscribe({ ...ch, group: group || 'General' });
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to resolve channel.' };
    }
  });
  ipcMain.handle('local:unsubscribe', (_event, channelId) => localStore.unsubscribe(channelId));
  ipcMain.handle('local:set-channel-group', (_event, channelId, group) => localStore.setChannelGroup(channelId, group));
  ipcMain.handle('local:export-subs-csv', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Subscriptions (CSV)',
      defaultPath: 'cleartube-subscriptions.csv',
      filters: [{ name: 'CSV Files', extensions: ['csv'] }]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(result.filePath, localStore.exportSubscriptionsCsv(), 'utf8');
    return { ok: true, filePath: result.filePath };
  });
  ipcMain.handle('local:import-csv', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import Google Takeout subscriptions.csv',
      filters: [{ name: 'CSV Files', extensions: ['csv'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths?.[0]) return { ok: false, canceled: true };
    const csv = fs.readFileSync(result.filePaths[0], 'utf8');
    return { ok: true, ...localStore.importTakeoutCsv(csv) };
  });
  ipcMain.handle('local:import-history', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import YouTube Watch History (watch-history.json or .html)',
      filters: [{ name: 'YouTube Watch History (JSON / HTML)', extensions: ['json', 'html', 'htm'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths?.[0]) return { ok: false, canceled: true };
    const fp = result.filePaths[0];
    const ext = path.extname(fp);
    const raw = fs.readFileSync(fp, 'utf8');
    return { ok: true, ...localStore.importTakeoutWatchHistory(raw, ext) };
  });
  ipcMain.handle('local:toggle-wl', (_event, entry) => localStore.toggleWatchLater(entry));
  ipcMain.handle('local:add-history', (_event, entry) => localStore.addHistory(entry));
  ipcMain.handle('local:clear-history', () => localStore.clearHistory());
  ipcMain.handle('local:create-playlist', (_event, name) => localStore.createPlaylist(name));
  ipcMain.handle('local:delete-playlist', (_event, id) => localStore.deletePlaylist(id));
  ipcMain.handle('local:add-to-pl', (_event, plId, entry) => localStore.addToPlaylist(plId, entry));
  ipcMain.handle('local:remove-from-pl', (_event, plId, vid) => localStore.removeFromPlaylist(plId, vid));
  ipcMain.handle('local:save-progress', (_event, vid, t, d) => localStore.saveProgress(vid, t, d));
  ipcMain.handle('local:queue-set', (_event, items) => localStore.setQueue(items));
  ipcMain.handle('local:queue-add', (_event, entry, front) => localStore.addToQueue(entry, Boolean(front)));
  ipcMain.handle('local:queue-remove', (_event, vid) => localStore.removeFromQueue(vid));
  ipcMain.handle('local:queue-clear', () => localStore.clearQueue());
  ipcMain.handle('local:export', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export ClearTube Local Library',
      defaultPath: 'cleartube-local-library.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(result.filePath, localStore.exportBackup(), 'utf8');
    return { ok: true, filePath: result.filePath };
  });
  ipcMain.handle('local:merge-cloud', (_event, merged) => ({ ok: true, data: localStore.mergeCloud(merged) }));
  ipcMain.handle('local:import', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import ClearTube Local Library',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths?.[0]) return { ok: false, canceled: true };
    try {
      const data = localStore.importBackup(fs.readFileSync(result.filePaths[0], 'utf8'));
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err?.message || 'Invalid backup file.' };
    }
  });

  // YouTube Music (ad-free InnerTube + yt-dlp audio)
  ipcMain.handle('music:home', async (_event, mood) => {
    try {
      const m = mood || 'Discover';
      const base = await ytmusic.getMusicHome(m);
      const snap = localStore.getSnapshot();
      const mcfg = buildMusicRecommendationsConfig(snap);
      if (m === 'Discover' && mcfg.personalized && mcfg.queries.length) {
        const res = await Promise.allSettled(mcfg.queries.map((q) => ytmusic.searchMusic(q, 'all')));
        const seen = new Set();
        const forYou = [];
        const lists = res.filter((r) => r.status === 'fulfilled' && r.value?.items?.length).map((r) => r.value.items);
        const maxLen = Math.max(0, ...lists.map((l) => l.length));
        for (let i = 0; i < maxLen && forYou.length < 30; i++) {
          for (const l of lists) {
            const item = l[i];
            if (!item?.videoId || seen.has(item.videoId)) continue;
            seen.add(item.videoId);
            forYou.push(item);
          }
        }
        if (forYou.length >= 4) {
          const shelves = [...(base.shelves || [])];
          shelves[0] = { title: `For You · Based on ${mcfg.artists.slice(0, 2).join(', ') || 'Your Listening'}`, items: forYou };
          return { ok: true, mood: m, shelves, continuation: base.continuation || null, personalized: true, basis: mcfg.artists };
        }
      }
      return { ok: true, ...base, personalized: false, basis: [] };
    } catch (err) {
      return { ok: false, shelves: [], error: err?.message || 'Failed to load Music home' };
    }
  });
  ipcMain.handle('music:search', async (_event, query, filter) => {
    try { return { ok: true, ...(await ytmusic.searchMusic(query, filter || 'all')) }; }
    catch (err) { return { ok: false, items: [], continuation: null, error: err?.message || 'Music search failed' }; }
  });
  ipcMain.handle('music:search-more', async (_event, continuation) => {
    try { return { ok: true, ...(await ytmusic.searchMusicMore(continuation)) }; }
    catch (err) { return { ok: false, items: [], continuation: null, error: err?.message }; }
  });
  ipcMain.handle('music:collection', async (_event, browseId) => {
    try { return { ok: true, collection: await ytmusic.getMusicCollection(browseId) }; }
    catch (err) { return { ok: false, error: err?.message || 'Could not load album/playlist' }; }
  });
  ipcMain.handle('music:collection-more', async (_event, continuation) => {
    try { return { ok: true, ...(await ytmusic.getMusicCollectionMore(continuation)) }; }
    catch { return { ok: false, tracks: [], continuation: null }; }
  });
  ipcMain.handle('music:artist', async (_event, channelId) => {
    try { return { ok: true, artist: await ytmusic.getMusicArtist(channelId) }; }
    catch (err) { return { ok: false, error: err?.message || 'Could not load artist' }; }
  });
  ipcMain.handle('music:radio', async (_event, videoId) => {
    try { return { ok: true, ...(await ytmusic.getMusicRadio(videoId)) }; }
    catch { return { ok: false, tracks: [] }; }
  });
  ipcMain.handle('music:lyrics', async (_event, videoId) => {
    try { return { ok: true, ...(await ytmusic.getMusicLyrics(videoId)) }; }
    catch { return { ok: false, found: false, text: '', source: '' }; }
  });
  ipcMain.handle('music:import-playlist', async (_event, urlOrId) => {
    try {
      const pl = await ytmusic.getFullMusicPlaylist(urlOrId, ytdlp);
      const data = localStore.createMusicPlaylist(pl.title, pl.tracks);
      return { ok: true, title: pl.title, count: pl.tracks.length, data };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to import playlist' };
    }
  });
  ipcMain.handle('music:import-playlist-csv', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import YouTube Music Playlist CSV(s)',
      filters: [{ name: 'CSV Files (Google Takeout Playlists)', extensions: ['csv'] }],
      properties: ['openFile', 'multiSelections']
    });
    if (result.canceled || !result.filePaths?.length) return { ok: false, canceled: true };
    let importedPlaylists = 0;
    let totalTracks = 0;
    let data = localStore.getSnapshot();
    const names = [];
    for (const fp of result.filePaths) {
      try {
        const raw = fs.readFileSync(fp, 'utf8');
        const base = path.basename(fp, path.extname(fp)).replace(/-videos$/i, '').replace(/[_-]+/g, ' ').trim();
        const parsed = ytmusic.parseTakeoutPlaylistCsv(raw, base || 'Imported Playlist');
        if (!parsed.tracks.length) continue;
        await ytmusic.hydrateTrackMetadata(parsed.tracks, 80);
        data = localStore.createMusicPlaylist(parsed.name, parsed.tracks);
        importedPlaylists++;
        totalTracks += parsed.tracks.length;
        names.push(`${parsed.name} (${parsed.tracks.length})`);
      } catch {
        // continue with remaining selected CSVs
      }
    }
    if (!importedPlaylists) {
      return { ok: false, error: 'No valid YouTube Video IDs found in the selected CSV file(s).' };
    }
    return { ok: true, importedPlaylists, totalTracks, names, data };
  });
  ipcMain.handle('local:music-like', (_event, track) => localStore.toggleLikedSong(track));
  ipcMain.handle('local:music-history-add', (_event, track) => localStore.addMusicHistory(track));
  ipcMain.handle('local:music-history-clear', () => localStore.clearMusicHistory());
  ipcMain.handle('local:music-pl-create', (_event, name, items) => localStore.createMusicPlaylist(name, items));
  ipcMain.handle('local:music-pl-delete', (_event, id) => localStore.deleteMusicPlaylist(id));
  ipcMain.handle('local:music-pl-add', (_event, plId, track) => localStore.addToMusicPlaylist(plId, track));
  ipcMain.handle('local:music-pl-remove', (_event, plId, vid) => localStore.removeFromMusicPlaylist(plId, vid));
  ipcMain.handle('local:music-mark-unavailable', (_event, vid, reason) => localStore.markTrackUnavailable(vid, reason));
  ipcMain.handle('music:check-playlist-removed', async (_event, plId) => {
    try {
      const snap = localStore.getSnapshot();
      const pl = (snap.musicPlaylists || []).find((p) => p.id === plId);
      if (!pl?.items?.length) return { ok: true, removedCount: 0, data: snap };
      const cloned = pl.items.map((t) => ({ ...t }));
      await ytmusic.hydrateTrackMetadata(cloned, 150, true);
      const removedCount = cloned.filter((t) => t.unavailable).length;
      const data = localStore.updatePlaylistTracks(plId, cloned);
      return { ok: true, removedCount, total: cloned.length, data };
    } catch (err) {
      return { ok: false, error: err?.message || 'Check failed' };
    }
  });
  ipcMain.handle('local:ctab-create', (_event, name, ids) => localStore.createChannelTab(name, ids));
  ipcMain.handle('local:ctab-rename', (_event, tabId, name) => localStore.renameChannelTab(tabId, name));
  ipcMain.handle('local:ctab-delete', (_event, tabId) => localStore.deleteChannelTab(tabId));
  ipcMain.handle('local:ctab-toggle', (_event, tabId, cid) => localStore.toggleChannelInTab(tabId, cid));
  ipcMain.handle('local:ctab-set', (_event, tabId, ids) => localStore.setTabChannels(tabId, ids));
  ipcMain.handle('local:search-add', (_event, q) => localStore.addSearchHistory(q));
  ipcMain.handle('local:search-remove', (_event, q) => localStore.removeSearchHistory(q));
  ipcMain.handle('local:search-clear', () => localStore.clearSearchHistory());
  ipcMain.handle('local:twitch-follow', (_event, ch) => localStore.toggleTwitchFollow(ch));
  ipcMain.handle('local:twitch-unfollow', (_event, login) => localStore.removeTwitchFollow(login));

  // Twitch Add-On (Public GQL + Ad-Stripping Local HLS Proxy)
  ipcMain.handle('twitch:browse', (_event, opts) => twitch.getBrowse(opts));
  ipcMain.handle('twitch:search', (_event, query) => twitch.search(query));
  ipcMain.handle('twitch:channel', (_event, login) => twitch.getChannel(login));
  ipcMain.handle('twitch:stream', (_event, input, filterAds) => twitch.getStream(input, filterAds !== false));
  ipcMain.handle('twitch:check-followed', (_event, logins) => twitch.checkFollowedLive(logins));
  ipcMain.handle('twitch:ads-blocked', () => twitch.getAdsBlockedCount());

  // Offline Downloads Library (local files playable inside ClearTube with zero internet)
  ipcMain.handle('downloads:get', () => downloadsStore?.getSnapshot());
  ipcMain.handle('downloads:start', (_event, meta) => downloadsStore?.startDownload(meta));
  ipcMain.handle('downloads:find', (_event, videoId, preferredKind) => downloadsStore?.findOffline(videoId, preferredKind));
  ipcMain.handle('downloads:cancel', (_event, key) => downloadsStore?.cancel(key));
  ipcMain.handle('downloads:remove', (_event, id) => downloadsStore?.remove(id));
  ipcMain.handle('downloads:open-folder', () => downloadsStore?.openFolder());
  ipcMain.handle('downloads:export-copy', async (_event, id) => {
    if (!mainWindow || !downloadsStore) return { ok: false };
    const snap = downloadsStore.getSnapshot();
    const item = snap.items.find((i) => i.id === id);
    if (!item) return { ok: false, error: 'File not found' };
    const ext = path.extname(item.filePath).replace('.', '') || (item.kind === 'audio' ? 'm4a' : 'mp4');
    const safeName = String(item.title || 'cleartube-offline').replace(/[<>:"/\\|?*]+/g, '').trim().slice(0, 80) || 'cleartube-offline';
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Copy of Offline File',
      defaultPath: `${safeName}.${ext}`,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    const ok = downloadsStore.exportCopy(id, result.filePath);
    return { ok, filePath: result.filePath };
  });

  const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
  ipcMain.handle('app:info', () => ({
    name: 'ClearTube',
    version: app.getVersion(),
    phase: `v${app.getVersion()} — ClearTube Desktop`,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    isPortable
  }));
  ipcMain.handle('app:check-update', async () => {
    const localVersion = app.getVersion();
    try {
      const manifest = await fetchJsonFollow(`${UPDATE_MANIFEST_URL}?t=${Date.now()}`);
      const latestVersion = String(manifest?.pcVersion || localVersion);
      const hasUpdate = compareSemver(latestVersion, localVersion) > 0;
      return {
        ok: true,
        localVersion,
        latestVersion,
        hasUpdate,
        isPortable,
        setupUrl: manifest?.windowsSetupUrl || 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Setup.exe',
        portableUrl: manifest?.windowsPortableUrl || 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Portable.exe',
        androidVersion: manifest?.androidVersion || '',
        tvVersion: manifest?.tvVersion || '',
        iosVersion: manifest?.iosVersion || '',
        urls: {
          android: manifest?.androidUrl || 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Android.apk',
          googleTv: manifest?.googleTvUrl || 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-GoogleTV.apk',
          firestick: manifest?.firestickUrl || 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Firestick.apk',
          ios: manifest?.iosUrl || 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-iOS-Unsigned.ipa',
          windowsSetup: manifest?.windowsSetupUrl || 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Setup.exe',
          windowsPortable: manifest?.windowsPortableUrl || 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Portable.exe',
          releases: 'https://github.com/kraken0200/cleartube-android/releases/tag/android-latest'
        },
        checkedAt: new Date().toISOString()
      };
    } catch (err) {
      return { ok: false, localVersion, latestVersion: localVersion, hasUpdate: false, isPortable, error: err?.message || 'Could not reach GitHub Releases' };
    }
  });
  ipcMain.handle('app:install-update', async (_event, customUrl = '') => {
    if (updateInFlight) return { ok: false, error: 'Update already downloading' };
    updateInFlight = true;
    const emit = (payload) => {
      try { mainWindow?.webContents.send('app:update-progress', payload); } catch {}
    };
    try {
      const targetUrl = (typeof customUrl === 'string' && /^https:\/\/github\.com\//i.test(customUrl))
        ? customUrl
        : (isPortable
            ? 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Portable.exe'
            : 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Setup.exe');
      const fileName = isPortable ? 'ClearTube-Windows-Portable-Update.exe' : 'ClearTube-Windows-Setup-Update.exe';
      const destPath = path.join(app.getPath('temp'), fileName);
      emit({ pct: 0, received: 0, total: 0, status: 'Connecting to GitHub...' });
      await downloadFileFollow(targetUrl, destPath, ({ received, total, pct }) => {
        const mb = (received / 1048576).toFixed(1);
        const totMb = total > 0 ? ` / ${(total / 1048576).toFixed(1)} MB` : ' MB';
        emit({ pct, received, total, status: `Downloading update... ${mb}${totMb} (${pct}%)` });
      });
      emit({ pct: 100, status: isPortable ? 'Replacing Portable EXE & restarting...' : 'Launching installer...', done: true });

      if (isPortable && process.env.PORTABLE_EXECUTABLE_FILE) {
        const currentExe = process.env.PORTABLE_EXECUTABLE_FILE;
        const batPath = path.join(app.getPath('temp'), 'cleartube-portable-update.cmd');
        const script = [
          '@echo off',
          'timeout /t 2 /nobreak >nul',
          `copy /Y "${destPath}" "${currentExe}" >nul`,
          `start "" "${currentExe}"`,
          `del "${destPath}" >nul 2>&1`,
          'del "%~f0" >nul 2>&1'
        ].join('\r\n');
        fs.writeFileSync(batPath, script, 'utf8');
        spawn('cmd.exe', ['/c', batPath], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      } else {
        const err = await shell.openPath(destPath);
        if (err) {
          spawn(destPath, [], { detached: true, stdio: 'ignore' }).unref();
        }
      }
      setTimeout(() => { app.quit(); }, 1100);
      return { ok: true, destPath, isPortable };
    } catch (err) {
      emit({ pct: 0, status: err?.message || 'Update failed', error: true });
      return { ok: false, error: err?.message || 'Update failed' };
    } finally {
      updateInFlight = false;
    }
  });
  ipcMain.handle('app:open-external', async (_event, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
      return true;
    }
    return false;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.cleartube.app');
    registerIpc();
    createWindow();
    createTray();
    registerMediaKeys();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    streamProxy.closeProxy();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
