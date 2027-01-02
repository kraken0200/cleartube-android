import {
  ytSearch, ytSearchWithChannels, ytSuggest, ytGetStream, ytGetAudioUrl, getSponsorSegments, buildJsApiEmbedUrl,
  getRecommendedQueries, fetchForYouFeed, ytmSearch, twitchBrowse, twitchSearch, twitchGetChannel, twitchGetStream, twitchGetVod,
  twitchCheckFollowedLive, stripTwitchAdLines, syncAdblockRules, getAdblockRulesVersion, getAdblockStatus, fmtTime
} from './api.js';
import {
  ytGetChannel, ytGetChannelMore, ytGetPlaylistSeries, fetchSubscribedFeed, fetchMoreSubscribedFeed, parseAnySubsFile, parseTakeoutHistoryJson,
  ytmImportPlaylistByUrl, parseTakeoutMusicCsv, hydrateMusicTracks,
  ytGetWatchMeta, ytGetComments
} from './features.js';
import {
  getCloudConfig, setCloudConfig, isCloudConfigured, getCloudSession,
  cloudSignUp, cloudSignIn, cloudSignOut, cloudSyncNow, cloudPush
} from './cloudSync.js';
import { installSpatialNav, setFocus, focusFirst, getFocused, restoreFocus } from './spatial-nav.js';

const STORE_KEY = 'ct_tv_store_v1';
const THEMES = [
  { id: 'obsidian', name: 'Obsidian' },
  { id: 'amoled', name: 'AMOLED Ink' },
  { id: 'midnight', name: 'Midnight' },
  { id: 'catppuccin', name: 'Catppuccin' },
  { id: 'nord', name: 'Nord' },
  { id: 'daylight', name: 'Daylight' }
];
const YT_CATS = ['All', 'Live', 'Gaming', 'Music', 'Tech', 'Podcasts'];
const QUICK_SEARCHES = ['Markiplier', 'Linus Tech Tips', 'Lofi Girl live', 'Movie Trailers', 'Gaming news', 'Slowed reverb'];
const MUSIC_EDITIONS = ['slowed reverb', 'ultimate version', 'sped up', 'instrumental', 'remix'];
const ACCENTS = ['', '#ff4558', '#5b8cff', '#9147ff', '#22c55e', '#f59e0b', '#ec4899', '#06b6d4'];
const INTEREST_PRESETS = ['Gaming', 'Music', 'Tech', 'Comedy', 'Movies', 'Sports', 'Science', 'Podcasts', 'Vlogs', 'Art', 'Cooking', 'News', 'Anime', 'Cars', 'Fitness'];

const ICONS = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="7 5 19 12 7 19 7 5"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z"/><polyline points="9 12 11 14 15 10"/></svg>',
  vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>',
  mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>',
  rew: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="11 19 2 12 11 5 11 19"/><polygon points="22 19 13 12 22 5 22 19"/></svg>',
  fwd: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="2.6" height="14" rx="1"/><polygon points="19 5 9.5 12 19 19 19 5"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5 5 14.5 12 5 19 5 5"/><rect x="16.4" y="5" width="2.6" height="14" rx="1"/></svg>'
};

const SB_COLORS = { sponsor: '#22c55e', selfpromo: '#f59e0b', intro: '#06b6d4', outro: '#a855f7' };

const defaultStore = {
  theme: 'obsidian', accent: '', corners: 'rounded', density: 'balanced', cards: 'standard', showHero: true, showHomeShorts: false, interests: [],
  ecoMode: false, autoBackup: true, sponsorBlock: true, showChat: true,
  history: [], watchProgress: {}, searchHistory: [], watchLater: [],
  subscriptions: [], subPrefs: { layout: 'grid', showChips: true, sort: 'latest' }, musicPlaylists: [],
  likedSongs: [], musicHistory: [], twitchFollows: []
};
let store = (() => {
  try { return { ...defaultStore, ...JSON.parse(localStorage.getItem(STORE_KEY) || '{}') }; }
  catch { return { ...defaultStore }; }
})();
let backupTimer = null;
let prefsTimer = null;
let cloudPushTimer = null;
let restoreAttempted = false;
const BACKUP_FILE = 'cleartube-tv-backup.json';

let cloudSyncRunning = false;
let cloudSyncQueued = false;
let lastCloudSyncAt = 0;

function scheduleCloudPush() {
  const cfg = getCloudConfig();
  if (!cfg.autoSync || !isCloudConfigured() || !getCloudSession()) return;
  clearTimeout(cloudPushTimer);
  // Always pull + smart-merge before pushing so no device ever wipes another device's playlists!
  cloudPushTimer = setTimeout(() => {
    runCloudSync(false);
  }, 4000);
}

async function runCloudSync(manual = false) {
  if (!isCloudConfigured() || !getCloudSession()) return;
  if (cloudSyncRunning) { cloudSyncQueued = true; return; }
  cloudSyncRunning = true;
  state.cloudBusy = true;
  if (manual && state.tab === 'settings') renderSettings();
  try {
    const r = await cloudSyncNow(store);
    store = { ...defaultStore, ...r.merged };
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
    const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
    if (plugin?.savePrefs) {
      try { plugin.savePrefs({ data: JSON.stringify({ app: 'cleartube-tv', savedAt: new Date().toISOString(), data: store }) }); } catch {}
    }
    applyTheme();
    state.cloudLastSync = r.syncedAt;
    lastCloudSyncAt = Date.now();
    if (state.tab === 'music') renderMusic();
    else if (state.tab === 'subs') renderSubscriptions();
    else if (state.tab === 'library') renderLibrary();
    else if (state.tab === 'twitch') renderTwitch();
    if (manual) toast(`Synced! ${store.musicPlaylists?.length || 0} playlists, ${store.subscriptions?.length || 0} subs`);
  } catch (e) {
    if (manual) toast(`Sync error: ${e.message}`);
  } finally {
    cloudSyncRunning = false;
    state.cloudBusy = false;
    if (state.tab === 'settings') renderSettings();
    if (cloudSyncQueued) {
      cloudSyncQueued = false;
      scheduleCloudPush();
    }
  }
}

function hasUserData(s = store) {
  if (!s || typeof s !== 'object') return false;
  return Boolean(
    (s.subscriptions?.length || 0) > 0 ||
    (s.twitchFollows?.length || 0) > 0 ||
    (s.musicPlaylists?.length || 0) > 0 ||
    (s.likedSongs?.length || 0) > 0 ||
    (s.history?.length || 0) > 0 ||
    (s.watchLater?.length || 0) > 0
  );
}

async function tryAutoRestoreBackup() {
  if (hasUserData(store)) {
    restoreAttempted = true;
    const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
    if (plugin?.savePrefs) {
      try { await plugin.savePrefs({ data: JSON.stringify({ app: 'cleartube-tv', savedAt: new Date().toISOString(), data: store }) }); } catch {}
    }
    return;
  }
  const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
  if (!plugin?.loadBackup) { restoreAttempted = true; return; }
  try {
    const r = await plugin.loadBackup({ fileName: BACKUP_FILE });
    if (r?.found && r?.data) {
      const parsed = JSON.parse(r.data);
      const incoming = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      if (hasUserData(incoming)) {
        store = { ...defaultStore, ...incoming };
        localStorage.setItem(STORE_KEY, JSON.stringify(store));
        applyTheme(); renderSidebarSubs(); renderSidebarTwitch();
        const parts = [];
        if (store.subscriptions?.length) parts.push(`${store.subscriptions.length} subs`);
        if (store.twitchFollows?.length) parts.push(`${store.twitchFollows.length} Twitch`);
        if (store.musicPlaylists?.length) parts.push(`${store.musicPlaylists.length} playlists`);
        if (store.history?.length) parts.push(`${store.history.length} history`);
        toast(`Restored ${parts.join(', ') || 'your saved data'}!`);
      }
    }
  } catch {}
  restoreAttempted = true;
}

async function writeBackupNow(manual = false) {
  if (!manual && !hasUserData(store)) return false;
  const payload = JSON.stringify({ app: 'cleartube-tv', savedAt: new Date().toISOString(), data: store }, null, 2);
  const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
  if (plugin?.saveBackup) {
    try {
      const r = await plugin.saveBackup({ data: payload, fileName: BACKUP_FILE });
      if (manual) toast(`Backup saved to ${r?.location || 'Downloads/ClearTube'}`);
      return true;
    } catch (e) { if (manual) toast(`Backup error: ${e?.message || e}`); }
  }
  if (manual) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    a.download = BACKUP_FILE;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast('Downloaded cleartube-tv-backup.json!');
  }
  return false;
}

async function deleteBackupNow(showToast = true) {
  const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
  if (plugin?.deleteBackup) {
    try { await plugin.deleteBackup({ fileName: BACKUP_FILE }); } catch {}
  }
  if (showToast) toast('Saved uninstall backup deleted');
}

const saveStore = () => {
  localStorage.setItem(STORE_KEY, JSON.stringify(store));
  const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
  if (plugin?.savePrefs && (hasUserData(store) || restoreAttempted)) {
    clearTimeout(prefsTimer);
    prefsTimer = setTimeout(() => {
      const payload = JSON.stringify({ app: 'cleartube-tv', savedAt: new Date().toISOString(), data: store });
      plugin.savePrefs({ data: payload }).catch(() => {});
    }, 600);
  }
  if (store.autoBackup !== false && plugin?.saveBackup && hasUserData(store)) {
    clearTimeout(backupTimer);
    backupTimer = setTimeout(() => writeBackupNow(false), 2500);
  }
  if (hasUserData(store) || restoreAttempted) scheduleCloudPush();
};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const avHtml = (src, name, isTw = false) => {
  const ch = esc((name || 'C').trim().charAt(0).toUpperCase());
  const url = src ? (String(src).startsWith('//') ? `https:${src}` : String(src)) : '';
  return `<span class="tv-av ${isTw ? 'tw' : ''}">${ch}${url ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">` : ''}</span>`;
};

const state = {
  tab: 'home', tabStack: [], homeCat: 'All', homeVideos: [], homeRecs: { personalized: false, basis: [] },
  searchQuery: '', searchResults: [], searchChannels: [], searchSugs: [], shortsVideos: [],
  musicQuery: '', musicTab: 'search', musicTracks: [], musicQueue: [], musicIdx: -1, musicCur: null,
  activePlId: null, channelPage: null, channelTab: 'videos', channelLoading: false,
  subsFeed: [], subsCursors: [], subsFeedLoading: false, subsLoadingMore: false,
  twTab: 'browse', twGame: '', twQuery: '', twStreams: [], twCats: [], twFollowStatuses: {},
  twNextCatIdx: 0, twHasMore: true, twLoadingMore: false, twLoaded: false,
  watchOpen: false, watchSource: 'yt', watchItem: null, watchQIdx: 0,
  hudVisible: true, chatOpen: true, adsStripped: 0,
  localVersion: '2.3.24', localVersionCode: 53, latestVersion: '',
  cloudBusy: false, cloudLastSync: '', cloudShowSetup: false,
  updateChecking: false, updateCheckedAt: '',
  updateInfo: null, updatePct: -1, updateStatus: '',
  pendingUpdatePopup: false, updatePromptDismissed: false
};

const UPDATE_MANIFEST_URL = 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/version.json';

async function loadLocalVersion() {
  const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
  if (!plugin?.getAppVersion) return;
  try {
    const lv = await plugin.getAppVersion();
    if (lv?.versionName) state.localVersion = String(lv.versionName);
    if (lv?.versionCode) state.localVersionCode = Number(lv.versionCode) || state.localVersionCode;
  } catch {}
}

async function checkForUpdate(silent = true) {
  state.updateChecking = true;
  state.updateStatus = 'Checking GitHub...';
  if (state.tab === 'settings') renderSettings();
  try {
    await loadLocalVersion();
    const res = await fetch(`${UPDATE_MANIFEST_URL}?t=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remote = await res.json();
    const localCode = Number(state.localVersionCode) || 0;
    const remoteCode = Number(remote?.tvVersionCode) || 0;
    state.latestVersion = String(remote?.tvVersion || state.localVersion);
    state.updateCheckedAt = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (remoteCode > localCode && remote?.googleTvUrl) {
      state.updateInfo = { version: state.latestVersion, versionCode: remoteCode, url: remote.googleTvUrl, notes: remote.notes || '' };
      state.updateStatus = `Update available: v${state.latestVersion}`;
      if (state.tab === 'home') renderHome();
      if (silent && !state.updatePromptDismissed) showTvUpdatePopup();
    } else {
      state.updateInfo = null;
      state.pendingUpdatePopup = false;
      state.updateStatus = `Up to date (v${state.localVersion})`;
      if (!silent) toast(`You're on the latest version (v${state.localVersion})!`);
    }
  } catch {
    state.updateStatus = 'Could not reach update server';
    if (!silent) toast('Could not check updates right now');
  } finally {
    state.updateChecking = false;
  }
  if (state.tab === 'settings') renderSettings();
}

async function installAvailableUpdate() {
  const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
  const info = state.updateInfo;
  if (!info?.url) return checkForUpdate(false);
  if (!plugin?.downloadAndInstall) {
    toast('Install updates from inside the TV APK');
    return;
  }
  const syncUpdEls = (pct) => {
    const label = pct >= 0 ? `Downloading... ${pct}%` : 'Downloading...';
    const st = document.getElementById('tvl-upd-status');
    const bar = document.getElementById('tvl-upd-fill');
    const btn = document.getElementById('tvl-install-upd');
    const pst = document.getElementById('tv-updp-status');
    const pbar = document.getElementById('tv-updp-fill');
    const pbtn = document.getElementById('tv-updp-now');
    if (st) st.textContent = state.updateStatus;
    if (bar) bar.style.width = `${Math.max(0, state.updatePct)}%`;
    if (btn) btn.textContent = pct >= 0 ? label : state.updatePct >= 100 ? 'Installer Opened' : 'Update Now';
    if (pst) pst.textContent = state.updateStatus;
    if (pbar) pbar.style.width = `${Math.max(0, state.updatePct)}%`;
    if (pbtn) pbtn.textContent = pct >= 0 ? label : state.updatePct >= 100 ? 'Installer Opened' : 'Update Now';
  };
  state.updatePct = 0;
  state.updateStatus = `Downloading v${info.version}... 0%`;
  syncUpdEls(0);
  if (state.tab === 'settings') renderSettings();
  try {
    const listener = await plugin.addListener?.('updateProgress', (ev) => {
      const pct = Number(ev?.percent);
      if (pct >= 0) {
        state.updatePct = pct;
        state.updateStatus = `Downloading v${info.version}... ${pct}%`;
      } else {
        state.updatePct = 15;
        state.updateStatus = `Downloading v${info.version}...`;
      }
      syncUpdEls(pct);
    });
    const r = await plugin.downloadAndInstall({ url: info.url });
    listener?.remove?.();
    if (r?.needsPermission) {
      state.updatePct = -1;
      state.updateStatus = r.message || 'Allow "Install unknown apps", then press Install again.';
      syncUpdEls(-1);
      toast(state.updateStatus);
    } else {
      state.updatePct = 100;
      state.updateStatus = 'Installer opened — press Install to finish!';
      syncUpdEls(-1);
      toast('Press Install to finish updating!');
    }
  } catch (e) {
    state.updatePct = -1;
    state.updateStatus = `Update failed: ${e?.message || e}`;
    syncUpdEls(-1);
    toast(state.updateStatus);
  }
  if (state.tab === 'settings') renderSettings();
}

let hls = null, chatWs = null, hudTimer = null, toastTimer = null, lastFocused = null, sbSegs = [], sbSkipped = new Set(), twObs = null;

function toast(msg) {
  const el = document.getElementById('tv-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
}
const TV_THEME_ACCENTS = { obsidian: '#ff4558', amoled: '#ff3b52', midnight: '#5b8cff', catppuccin: '#cba6f7', nord: '#88c0d0', daylight: '#e11d48' };
function hexToRgbTuple(hex) {
  const m = String(hex || '').trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function applyTheme() {
  const r = document.documentElement;
  const theme = store.theme || 'obsidian';
  r.dataset.theme = theme;
  r.dataset.eco = String(Boolean(store.ecoMode));
  r.dataset.corners = store.corners || 'rounded';
  r.dataset.density = store.density || 'balanced';
  r.dataset.cards = store.cards || 'standard';
  r.dataset.hero = store.showHero === false ? 'hide' : 'show';
  const effAccent = (store.accent && /^#[0-9a-f]{6}$/i.test(store.accent))
    ? store.accent
    : (TV_THEME_ACCENTS[theme] || '#ff4558');
  r.style.setProperty('--ct-accent', effAccent);
  const rgb = hexToRgbTuple(effAccent);
  if (rgb) {
    const [cr, cg, cb] = rgb;
    r.style.setProperty('--ct-accent-soft', `rgba(${cr}, ${cg}, ${cb}, 0.18)`);
    r.style.setProperty('--ct-accent-border', `rgba(${cr}, ${cg}, ${cb}, 0.34)`);
    r.style.setProperty('--ct-accent-glow', `rgba(${cr}, ${cg}, ${cb}, 0.36)`);
  }
}
function musicThumbUrl(track, big = false) {
  if (!track) return './icon.svg';
  const vid = String(track.videoId || '').trim();
  let raw = String(track.thumbnail || '').trim();
  if (raw.startsWith('//')) raw = `https:${raw}`;
  if (raw && /^https?:\/\/i\.ytimg\.com\/vi\/([\w-]+)/i.test(raw)) {
    const id = raw.match(/\/vi\/([\w-]+)/i)?.[1] || vid;
    return `https://i.ytimg.com/vi/${id}/${big ? 'hqdefault' : 'mqdefault'}.jpg`;
  }
  if (raw && /googleusercontent\.com/i.test(raw)) {
    const sz = big ? '360' : '120';
    return raw.replace(/=w\d+-h\d+/i, `=w${sz}-h${sz}`);
  }
  if (raw) return raw;
  return vid ? `https://i.ytimg.com/vi/${vid}/${big ? 'hqdefault' : 'mqdefault'}.jpg` : './icon.svg';
}

function attachMusicImgFallback(img) {
  if (!img) return;
  const big = img.classList.contains('tv-now-art');
  if (img.dataset.fbBound !== '1') {
    img.dataset.fbBound = '1';
    const clearRescue = () => { if (img._fbTimer) { clearTimeout(img._fbTimer); img._fbTimer = null; } };
    const swapFallback = () => {
      clearRescue();
      const vid = String(img.dataset.vid || '').trim();
      const step = Number(img.dataset.fbStep || '0');
      if (vid && step === 0) {
        img.dataset.fbStep = '1';
        img.src = `https://i.ytimg.com/vi/${vid}/${big ? 'hqdefault' : 'mqdefault'}.jpg`;
      } else if (vid && step === 1) {
        img.dataset.fbStep = '2';
        img.src = `https://i.ytimg.com/vi/${vid}/${big ? 'mqdefault' : 'hqdefault'}.jpg`;
      } else {
        img.dataset.fbStep = '3';
        img.src = './icon.svg';
      }
    };
    img._fbClear = clearRescue;
    img._fbSwap = swapFallback;
    img.addEventListener('load', clearRescue);
    img.addEventListener('error', () => {
      if (img.dataset.fbStep === '3') return;
      swapFallback();
    });
  }
  img._fbClear?.();
  const curSrc = img.getAttribute('src') || '';
  if (img.dataset.vid && /googleusercontent\.com/i.test(curSrc) && (!img.complete || img.naturalWidth === 0)) {
    img._fbTimer = setTimeout(() => {
      if (!img.complete || img.naturalWidth === 0) img._fbSwap?.();
    }, 3000);
  }
}

function hideBrokenImgs(root) {
  if (!root) return;
  root.querySelectorAll('img').forEach((img) => {
    if (img.hasAttribute('data-vid')) {
      attachMusicImgFallback(img);
    } else {
      img.addEventListener('error', () => { img.style.display = 'none'; }, { once: true });
    }
  });
}

function isSubscribed(channelId) {
  return Boolean(channelId && (store.subscriptions || []).some((s) => s.channelId === channelId));
}

function toggleSub(ch) {
  if (!ch?.channelId) { toast('Channel ID unavailable'); return false; }
  const idx = (store.subscriptions || []).findIndex((s) => s.channelId === ch.channelId);
  if (idx >= 0) {
    store.subscriptions.splice(idx, 1);
    saveStore();
    renderSidebarSubs();
    toast(`Unsubscribed from ${ch.name || 'channel'}`);
    return false;
  }
  store.subscriptions = [{
    channelId: ch.channelId,
    name: ch.name || 'Channel',
    avatar: ch.avatar || '',
    url: ch.url || `https://www.youtube.com/channel/${ch.channelId}`,
    addedAt: new Date().toISOString()
  }, ...(store.subscriptions || [])];
  saveStore();
  renderSidebarSubs();
  toast(`Subscribed to ${ch.name || 'channel'}!`);
  return true;
}

function renderSidebarSubs() {
  // YouTube subscriptions live exclusively in their own dedicated Subscriptions tab on TV.
}

function renderSidebarTwitch() {
  // Followed Twitch channels live exclusively inside the Twitch -> Following tab on TV.
}

function switchTab(tab, focusContent = false, push = true) {
  if (state.tab === 'shorts' && tab !== 'shorts') {
    stopTvShortIframe();
  }
  if (push && state.tab !== tab) state.tabStack.push(state.tab);
  state.tab = tab;
  document.querySelectorAll('.view-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${tab}`));
  document.querySelectorAll('.sidebar .nav-item[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const scroller = document.getElementById('tv-stage-scroll');
  if (scroller) {
    scroller.style.overflowY = tab === 'shorts' ? 'hidden' : 'auto';
    scroller.scrollTop = 0;
  }
  const backBtn = document.getElementById('tb-back');
  if (backBtn) backBtn.disabled = state.tabStack.length === 0 && !state.watchOpen;

  if (tab === 'shorts') {
    if (!state.shortsVideos.length) loadShorts();
    else { renderTvShorts(); setTimeout(() => setFocus(document.getElementById('tvs-stage-hit'), false), 50); }
    focusContent = false;
  }
  if (tab === 'music' && !state.musicTracks.length) { renderMusic(); loadMusic('popular music hits', false); }
  if (tab === 'twitch' && !state.twLoaded) loadTwitch('');
  if (tab === 'search') renderSearch();
  if (tab === 'subs') {
    renderSubscriptions();
    if ((store.subscriptions || []).length && !state.subsFeedLoading) loadSubsFeed();
  }
  if (tab === 'library') renderLibrary();
  if (tab === 'settings') renderSettings();

  const pill = document.getElementById('tv-music-pill');
  if (pill) pill.style.display = state.musicCur && tab !== 'music' && !state.watchOpen ? 'flex' : 'none';
  if (focusContent) setTimeout(() => focusFirst(document.getElementById(`pane-${tab}`)), 50);
}

// ---------------- HOME ----------------
function ytCardHtml(v) {
  const hasCh = Boolean(v.channelId || v.channel);
  return `
    <div style="display:flex;flex-direction:column;gap:4px">
      <button type="button" class="video-card tv-focusable" data-yt-play="${esc(v.videoId)}" data-yt-t="${esc(v.title)}" data-yt-c="${esc(v.channel)}">
        <div class="thumb">
          <img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async">
          <div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div>
          ${tvResumeOverlayHtml(v.videoId)}
          ${v.duration ? `<span class="thumb-badge ${v.isLive ? 'live-pill' : ''}">${esc(v.duration)}</span>` : ''}
        </div>
        <div class="video-info">
          ${avHtml(v.avatar, v.channel)}
          <div style="min-width:0;flex:1">
            <h3 class="video-title">${esc(v.title)}</h3>
            <div class="video-meta">${esc(v.channel)}${v.views ? ` · ${esc(v.views)}` : ''}</div>
          </div>
        </div>
      </button>
      ${hasCh ? `<div class="yt-card-foot" style="justify-content:flex-start">
        <button type="button" class="yt-ch-chip tv-focusable" data-open-ch="${esc(v.channelId || v.channel)}">${esc(v.channel || 'Channel')}</button>
      </div>` : ''}
    </div>`;
}

function bindYtCards(root) {
  hideBrokenImgs(root);
  root.querySelectorAll('[data-yt-play]').forEach((el) => el.onclick = () => openYtVideo(el.dataset.ytPlay, el.dataset.ytT, el.dataset.ytC));
  root.querySelectorAll('[data-open-ch]').forEach((b) => b.onclick = () => openChannelPage(b.dataset.openCh, 'videos'));
  root.querySelectorAll('[data-yt-sub]').forEach((b) => b.onclick = () => {
    const now = toggleSub({ channelId: b.dataset.ytSub, name: b.dataset.ytSubn, avatar: b.dataset.ytSuba });
    b.classList.toggle('subbed', now);
    b.textContent = now ? 'Subbed ✓' : '+ Sub';
  });
}

let homeObs = null;
function attachHomeObs() {
  if (homeObs) { homeObs.disconnect(); homeObs = null; }
  const sent = document.getElementById('tv-home-sentinel');
  if (!sent || state.tab !== 'home') return;
  homeObs = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && state.tab === 'home') loadMoreHome();
  }, { root: document.getElementById('tv-stage-scroll'), rootMargin: '600px' });
  homeObs.observe(sent);
}

async function loadMoreHome() {
  if (state.homeLoadingMore) return;
  state.homeLoadingMore = true;
  const btn = document.getElementById('tv-home-more-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading more...'; }
  try {
    const seen = new Set((state.homeVideos || []).map((v) => v.videoId));
    let list = [];
    if (state.homeCat === 'All') {
      const r = await fetchForYouFeed(store);
      list = r.videos || [];
    } else {
      const mods = ['new', 'best', 'popular', '2026', 'top', 'highlights'];
      const mod = mods[Math.floor(Math.random() * mods.length)];
      const q = state.homeCat === 'Live' ? 'live stream now' : `${state.homeCat} videos ${mod}`;
      const res = await ytSearch(q, { type: state.homeCat === 'Live' ? 'live' : 'all', limit: 24 });
      list = store.showHomeShorts === true ? res : res.filter((v) => !v?.isShort && v?.duration !== 'SHORT' && !/\/shorts\//i.test(v?.url || ''));
    }
    const fresh = list.filter((v) => v?.videoId && !seen.has(v.videoId));
    if (fresh.length) {
      state.homeVideos = [...state.homeVideos, ...fresh];
      const grid = document.getElementById('tv-home-grid');
      if (grid) {
        const tmp = document.createElement('div');
        tmp.innerHTML = fresh.map(ytCardHtml).join('');
        while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
        bindYtCards(grid);
      }
    }
  } catch {}
  finally {
    state.homeLoadingMore = false;
    const b = document.getElementById('tv-home-more-btn');
    if (b) { b.disabled = false; b.textContent = 'Load More Videos'; }
    attachHomeObs();
  }
}

function renderHome() {
  const pane = document.getElementById('pane-home');
  const rec = state.homeRecs;
  pane.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="hero-eyebrow">ClearTube TV Discovery · Randomized For You</div>
        <h1>${rec.personalized ? 'Fresh For You' : 'Discover New Videos'}</h1>
        <p>${rec.discoveryTopic ? `Blending your taste${rec.basis?.length ? ` (${esc(rec.basis.slice(0, 2).join(', '))})` : ''} + new discovery: ${esc(rec.discoveryTopic)}` : 'Same sleek ClearTube experience on your big screen — D-Pad remote ready.'}</p>
      </div>
      <span class="remote-pill">D-Pad Move · OK Play · Back Exit</span>
    </section>
    ${state.updateInfo ? `<div class="chips-row"><button type="button" class="chip primary tv-focusable" id="tv-home-upd">⬇ Update ClearTube TV to v${esc(state.updateInfo.version)} available — Open Updater</button></div>` : ''}
    <div class="chips-row">
      ${YT_CATS.map((c) => `<button type="button" class="chip tv-focusable ${state.homeCat === c ? 'active' : ''}" data-cat="${c}">${c === 'All' && rec.personalized ? 'For You' : c}</button>`).join('')}
      <button type="button" class="chip dashed tv-focusable" id="tv-home-shuffle">↻ Shuffle New</button>
      ${(rec.basis || []).map((b) => `<button type="button" class="chip dashed tv-focusable" data-hq="${esc(b)}">${esc(b)}</button>`).join('')}
    </div>
    ${state.homeVideos.length ? `<div class="video-grid" id="tv-home-grid">${state.homeVideos.map(ytCardHtml).join('')}</div><div style="text-align:center;padding:24px"><button type="button" class="chip tv-focusable" id="tv-home-more-btn">Load More Videos</button><div id="tv-home-sentinel" style="height:2px"></div></div>` : `<div class="tv-loading"><div class="tv-spinner"></div>Loading ad-free discovery feed...</div>`}
  `;
  bindYtCards(pane);
  pane.querySelector('#tv-home-more-btn')?.addEventListener('click', loadMoreHome);
  attachHomeObs();
  pane.querySelector('#tv-home-upd')?.addEventListener('click', () => switchTab('settings', true));
  pane.querySelector('#tv-home-shuffle')?.addEventListener('click', () => loadHome('All'));
  pane.querySelectorAll('[data-cat]').forEach((b) => b.onclick = () => loadHome(b.dataset.cat));
  pane.querySelectorAll('[data-hq]').forEach((b) => b.onclick = () => { switchTab('search'); runTvSearch(b.dataset.hq); });
}

async function loadHome(cat = 'All') {
  state.homeCat = cat;
  state.homeVideos = [];
  renderHome();
  try {
    if (cat === 'All') {
      const r = await fetchForYouFeed(store);
      state.homeRecs = r.rec;
      state.homeVideos = r.videos;
    } else {
      state.homeRecs = getRecommendedQueries(store);
      const q = cat === 'Live' ? 'live stream now' : `${cat} videos`;
      const list = await ytSearch(q, { type: cat === 'Live' ? 'live' : 'all', limit: 24 });
      state.homeVideos = store.showHomeShorts === true ? list : list.filter((v) => !v?.isShort && v?.duration !== 'SHORT' && !/\/shorts\//i.test(v?.url || ''));
    }
  } catch (e) { toast(`Feed error: ${e.message}`); }
  renderHome();
  if (state.tab === 'home' && !state.watchOpen) setTimeout(() => focusFirst(document.querySelector('#pane-home .video-grid') || document.getElementById('pane-home')), 40);
}

// ---------------- SEARCH ----------------
function closeTvKeyboard(restore = true) {
  const modal = document.getElementById('tv-kbd-modal');
  if (!modal) return;
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  modal.innerHTML = '';
  if (restore && modal._prevFocus) {
    setTimeout(() => setFocus(modal._prevFocus, false), 40);
  }
}

function openTvKeyboard(targetInput, onSubmit, title = 'TV Keyboard') {
  const modal = document.getElementById('tv-kbd-modal');
  if (!modal) return;
  try { window.Capacitor?.Plugins?.ClearTubeUpdater?.hideKeyboard?.(); } catch {}
  modal._prevFocus = getFocused();
  let text = String(targetInput?.value || '');
  let shiftOn = false;
  const isPw = targetInput?.type === 'password';
  const rows = [
    ['1','2','3','4','5','6','7','8','9','0'],
    ['q','w','e','r','t','y','u','i','o','p'],
    ['a','s','d','f','g','h','j','k','l','-'],
    ['z','x','c','v','b','n','m','_','.','/'],
    ['@','!','#','$','%','&','*','+','?','=']
  ];
  modal.innerHTML = `
    <div class="tv-kbd-card">
      <div class="tv-kbd-head">
        <span>${esc(title)}</span>
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="chip tv-focusable" id="tvk-shift" style="padding:4px 12px;font-size:0.8rem">⇧ abc</button>
          <button type="button" class="chip tv-focusable" id="tvk-close" style="padding:4px 12px;font-size:0.8rem">Close</button>
        </div>
      </div>
      <div class="tv-kbd-preview"><span id="tvk-val">${esc(isPw ? '•'.repeat(text.length) : text)}</span><span class="tv-kbd-caret"></span></div>
      ${rows.map((r) => `<div class="tv-kbd-row">${r.map((k) => `<button type="button" class="tv-kbd-key tv-focusable" data-tvk="${esc(k)}">${esc(k)}</button>`).join('')}</div>`).join('')}
      <div class="tv-kbd-actions">
        <button type="button" class="tv-kbd-key tv-focusable" data-tvk-act="space">SPACE</button>
        <button type="button" class="tv-kbd-key tv-focusable" data-tvk-act="back">⌫ Delete</button>
        <button type="button" class="tv-kbd-key tv-focusable" data-tvk-act="clear">Clear</button>
        <button type="button" class="tv-kbd-key go tv-focusable" data-tvk-act="go">${onSubmit ? 'Search ↵' : 'Done ↵'}</button>
      </div>
    </div>`;
  const paintVal = () => {
    const v = modal.querySelector('#tvk-val');
    if (v) v.textContent = isPw ? '•'.repeat(text.length) : text;
    if (targetInput) targetInput.value = text;
  };
  const shiftBtn = modal.querySelector('#tvk-shift');
  const paintKeys = () => {
    modal.querySelectorAll('[data-tvk]').forEach((b) => {
      const k = b.dataset.tvk;
      b.textContent = /^[a-z]$/.test(k) ? (shiftOn ? k.toUpperCase() : k) : k;
    });
    if (shiftBtn) shiftBtn.textContent = shiftOn ? '⇧ ABC' : '⇧ abc';
  };
  if (shiftBtn) shiftBtn.onclick = () => { shiftOn = !shiftOn; paintKeys(); };
  modal.querySelector('#tvk-close').onclick = () => closeTvKeyboard(true);
  modal.querySelectorAll('[data-tvk]').forEach((b) => b.onclick = () => {
    const k = b.dataset.tvk;
    text += /^[a-z]$/.test(k) && shiftOn ? k.toUpperCase() : k;
    paintVal();
  });
  modal.querySelector('[data-tvk-act="space"]').onclick = () => { text += ' '; paintVal(); };
  modal.querySelector('[data-tvk-act="back"]').onclick = () => { text = text.slice(0, -1); paintVal(); };
  modal.querySelector('[data-tvk-act="clear"]').onclick = () => { text = ''; paintVal(); };
  modal.querySelector('[data-tvk-act="go"]').onclick = () => {
    const finalVal = isPw ? text : text.trim();
    if (targetInput) targetInput.value = finalVal;
    closeTvKeyboard(!onSubmit);
    if (onSubmit) onSubmit(finalVal);
  };
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  setTimeout(() => {
    const firstKey = modal.querySelector('[data-tvk="q"]') || modal.querySelector('.tv-kbd-key');
    if (firstKey) setFocus(firstKey, false);
  }, 40);
}

function renderSearch() {
  const pane = document.getElementById('pane-search');
  pane.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="hero-eyebrow">ClearTube Search</div>
        <h1>Search YouTube, Music &amp; Twitch</h1>
        <p>Press <strong>Keys</strong> for the Firestick/TV remote keyboard, or press OK on the box for your device keyboard.</p>
      </div>
    </section>
    <form class="tv-search-row" id="tv-search-form">
      <input type="search" inputmode="search" enterkeyhint="search" class="tv-input tv-focusable" id="tv-search-input" placeholder="Search videos, music, or twitch.tv/..." value="${esc(state.searchQuery)}">
      <button type="button" class="chip tv-focusable" id="tv-search-kbd" style="height:46px;padding:0 18px">⌨ Keys</button>
      <button type="submit" class="chip primary tv-focusable" style="height:46px;padding:0 24px">Search</button>
    </form>
    ${store.searchHistory.length ? `<div class="tv-sec-title">Recent Searches</div><div class="chips-row">${store.searchHistory.slice(0, 8).map((s) => `<button type="button" class="chip tv-focusable" data-sq="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
    <div class="tv-sec-title">Quick Picks</div>
    <div class="chips-row">${QUICK_SEARCHES.map((s) => `<button type="button" class="chip dashed tv-focusable" data-sq="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    ${(state.searchChannels || []).length ? `<div class="tv-sec-title">Channels</div><div class="tv-ch-search-list">${state.searchChannels.map((c) => {
      const subbed = isSubscribed(c.channelId);
      const meta = [c.handle, c.subscribers].filter(Boolean).join(' • ');
      const vBadge = c.verified ? `<svg class="tv-verified" viewBox="0 0 24 24" width="18" height="18" aria-label="Verified"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M9.6 15.8L6.2 12.4l1.4-1.4 2 2 6.8-6.8 1.4 1.4-8.2 8.2z" fill="#0b0d12"/></svg>` : '';
      return `
        <div class="tv-ch-feat-row">
          <button type="button" class="tv-ch-feat-card tv-focusable" data-feat-ch="${esc(c.channelId)}">
            <div class="tv-ch-feat-av">${c.avatar ? `<img src="${esc(c.avatar)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : `<span>${esc((c.name || '?')[0].toUpperCase())}</span>`}</div>
            <div class="tv-ch-feat-info">
              <div class="tv-ch-feat-name">${esc(c.name)}${vBadge}</div>
              ${meta ? `<div class="tv-ch-feat-meta">${esc(meta)}</div>` : ''}
              ${c.description ? `<div class="tv-ch-feat-desc">${esc(c.description)}</div>` : ''}
            </div>
          </button>
          <button type="button" class="tv-ch-feat-sub tv-focusable ${subbed ? 'subbed' : ''}" data-feat-sub="${esc(c.channelId)}">${subbed ? 'Subscribed ✓' : 'Subscribe'}</button>
        </div>`;
    }).join('')}</div>` : ''}
    ${state.searchResults.length ? `<div class="tv-sec-title">Results (${state.searchResults.length})</div><div class="video-grid">${state.searchResults.map(ytCardHtml).join('')}</div>` : ''}
  `;
  bindYtCards(pane);
  pane.querySelectorAll('[data-feat-ch]').forEach((el) => el.onclick = () => openChannelPage(el.dataset.featCh, 'videos'));
  pane.querySelectorAll('[data-feat-sub]').forEach((btn) => btn.onclick = () => {
    const ch = (state.searchChannels || []).find((x) => x.channelId === btn.dataset.featSub);
    if (!ch) return;
    const nowSubbed = toggleSub({ channelId: ch.channelId, name: ch.name, avatar: ch.avatar, handle: ch.handle });
    btn.classList.toggle('subbed', nowSubbed);
    btn.textContent = nowSubbed ? 'Subscribed ✓' : 'Subscribe';
  });
  const inp = pane.querySelector('#tv-search-input');
  pane.querySelector('#tv-search-kbd')?.addEventListener('click', () => openTvKeyboard(inp, (q) => runTvSearch(q), 'Search YouTube, Music & Twitch'));
  pane.querySelector('#tv-search-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (inp) { inp.dataset.kbdActive = '0'; inp.blur(); }
    try { window.Capacitor?.Plugins?.ClearTubeUpdater?.hideKeyboard?.(); } catch {}
    runTvSearch(inp.value);
  });
  pane.querySelectorAll('[data-sq]').forEach((b) => b.onclick = () => runTvSearch(b.dataset.sq));
}

async function runTvSearch(query) {
  const q = String(query || '').trim();
  if (!q) return;
  if (/twitch\.tv\//i.test(q)) { openTwitchStream(q); return; }
  if (/music\.youtube\.com\/playlist\?list=/i.test(q)) { switchTab('music', true); return importMusicPlUrl(q); }
  if (q.startsWith('@') || /youtube\.com\/(channel\/|@)/i.test(q)) { return openChannelPage(q, 'videos'); }
  state.searchQuery = q;
  store.searchHistory = [q, ...store.searchHistory.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12);
  saveStore();
  try {
    const res = await ytSearchWithChannels(q, { limit: 24 });
    state.searchResults = res.videos;
    state.searchChannels = res.channels;
  } catch (e) { toast(e.message); }
  renderSearch();
  setTimeout(() => focusFirst(document.querySelector('#pane-search .tv-ch-search-list') || document.querySelector('#pane-search .video-grid') || document.getElementById('pane-search')), 50);
}

// ---------------- SHORTS (VERTICAL TV VIEWER WITH ARROW SCROLLING) ----------------
let tvShortsIdx = 0;
let tvShortMuted = false;
let tvShortPaused = false;
let tvShortsLoadingMore = false;

function buildTvShortEmbedUrl(videoId, muted = false) {
  const rawOrigin = (typeof window !== 'undefined' && window.location?.origin) ? String(window.location.origin) : '';
  const origin = /^https?:\/\//i.test(rawOrigin)
    ? `&origin=${encodeURIComponent(rawOrigin)}`
    : '';
  const cc = store.showSubtitles === true ? '&cc_load_policy=1&cc_lang_pref=en' : '&cc_load_policy=0';
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&loop=1&playlist=${videoId}&playsinline=1&rel=0&controls=0&disablekb=1&fs=0&iv_load_policy=3${cc}&modestbranding=1&enablejsapi=1&mute=${muted ? 1 : 0}${origin}`;
}

function sendTvShortCmd(func, args = []) {
  try {
    const f = document.getElementById('tv-short-iframe');
    f?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  } catch {}
}

function stopTvShortIframe() {
  const f = document.getElementById('tv-short-iframe');
  if (f) {
    try { f.src = 'about:blank'; } catch {}
    f.remove();
  }
  tvShortPaused = false;
  window.__ctRefreshKeepAwake?.();
}

function toggleTvShortPlayback() {
  const f = document.getElementById('tv-short-iframe');
  if (!f) return;
  tvShortPaused = !tvShortPaused;
  sendTvShortCmd(tvShortPaused ? 'pauseVideo' : 'playVideo');
  const pb = document.getElementById('tvs-play');
  if (pb) pb.innerHTML = tvShortPaused ? `${ICONS.play}<span>Play</span>` : `${ICONS.pause}<span>Pause</span>`;
  const ic = document.getElementById('tvs-state-ic');
  if (ic) {
    ic.innerHTML = tvShortPaused ? ICONS.pause : ICONS.play;
    ic.classList.add('show');
    clearTimeout(ic._t);
    ic._t = setTimeout(() => ic.classList.remove('show'), tvShortPaused ? 900 : 480);
  }
  window.__ctRefreshKeepAwake?.();
}

async function loadMoreTvShorts() {
  if (tvShortsLoadingMore || state.tab !== 'shorts') return;
  tvShortsLoadingMore = true;
  try {
    const pool = ['funny shorts', 'gaming shorts', 'viral shorts', 'amazing shorts', 'tech shorts'];
    const more = await ytSearch(pool[Math.floor(Math.random() * pool.length)], { type: 'short', limit: 20 });
    const seen = new Set(state.shortsVideos.map((x) => x.videoId));
    const fresh = (more || []).filter((x) => x?.videoId && !seen.has(x.videoId));
    if (fresh.length) {
      state.shortsVideos.push(...fresh);
      const cnt = document.getElementById('tvs-count');
      if (cnt) cnt.textContent = `${tvShortsIdx + 1} / ${state.shortsVideos.length}`;
    }
  } catch {} finally {
    tvShortsLoadingMore = false;
  }
}

function updateTvShortView() {
  const v = state.shortsVideos[tvShortsIdx];
  if (!v) return;
  pauseAllTvMusic();
  tvShortPaused = false;
  const frame = document.getElementById('tvs-stage-hit');
  if (!frame) { renderTvShorts(); return; }

  const poster = document.getElementById('tvs-poster');
  if (poster) {
    poster.dataset.fbStep = '0';
    poster.dataset.vid = v.videoId;
    poster.src = v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
    attachMusicImgFallback(poster);
  }
  let iframe = document.getElementById('tv-short-iframe');
  if (iframe) { try { iframe.src = 'about:blank'; } catch {} iframe.remove(); }
  iframe = document.createElement('iframe');
  iframe.id = 'tv-short-iframe';
  iframe.className = 'tv-shorts-iframe';
  iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
  iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  iframe.src = buildTvShortEmbedUrl(v.videoId, tvShortMuted);
  frame.appendChild(iframe);

  const t = document.getElementById('tvs-title'); if (t) t.textContent = v.title || 'Short';
  const c = document.getElementById('tvs-ch'); if (c) c.textContent = v.channel || 'Shorts';
  const cnt = document.getElementById('tvs-count'); if (cnt) cnt.textContent = `${tvShortsIdx + 1} / ${state.shortsVideos.length}`;
  const prevB = document.getElementById('tvs-prev'); if (prevB) prevB.disabled = tvShortsIdx <= 0;
  const pb = document.getElementById('tvs-play'); if (pb) pb.innerHTML = `${ICONS.pause}<span>Pause</span>`;
  const saved = store.watchLater.some((w) => w.videoId === v.videoId);
  const sb = document.getElementById('tvs-save'); if (sb) sb.textContent = saved ? 'Saved ✓' : 'Watch Later';
  const mb = document.getElementById('tvs-mute');
  if (mb) mb.innerHTML = `${tvShortMuted ? ICONS.mute : ICONS.vol}<span>${tvShortMuted ? 'Muted' : 'Sound'}</span>`;
  window.__ctRefreshKeepAwake?.();
  if (tvShortsIdx >= state.shortsVideos.length - 3) loadMoreTvShorts();
}

function goTvShort(delta) {
  const len = state.shortsVideos.length;
  if (!len) return;
  const next = Math.max(0, Math.min(len - 1, tvShortsIdx + delta));
  if (next === tvShortsIdx) {
    if (delta > 0) loadMoreTvShorts();
    return;
  }
  tvShortsIdx = next;
  updateTvShortView();
}

function renderTvShorts() {
  const pane = document.getElementById('pane-shorts');
  if (!pane) return;
  const v = state.shortsVideos[tvShortsIdx];
  if (!v) {
    pane.innerHTML = `<div class="tv-loading">No Shorts found — press Shuffle Shorts to retry.<br><button type="button" class="chip primary tv-focusable" id="tvs-shuffle" style="margin-top:12px">Shuffle Shorts</button></div>`;
    pane.querySelector('#tvs-shuffle')?.addEventListener('click', () => loadShorts(true));
    return;
  }
  const saved = store.watchLater.some((w) => w.videoId === v.videoId);
  const upSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>';
  const downSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
  pane.innerHTML = `
    <div class="tv-shorts-viewer">
      <button type="button" class="tv-shorts-frame tv-focusable" id="tvs-stage-hit" aria-label="Short player">
        <img class="tv-shorts-poster" id="tvs-poster" src="${esc(v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`)}" data-vid="${esc(v.videoId)}" alt="" referrerpolicy="no-referrer" decoding="async">
        <div class="tv-shorts-vignette"></div>
        <div class="tv-shorts-state-ic" id="tvs-state-ic">${ICONS.pause}</div>
        <div class="tv-shorts-meta">
          <div class="tv-shorts-title" id="tvs-title">${esc(v.title)}</div>
          <div class="tv-shorts-ch" id="tvs-ch">${esc(v.channel || 'Shorts')}</div>
        </div>
      </button>
      <div class="tv-shorts-side">
        <div class="tv-shorts-arrows">
          <button type="button" class="tv-shorts-arrow-btn tv-focusable" id="tvs-prev" title="Previous Short" ${tvShortsIdx <= 0 ? 'disabled' : ''}>${upSvg}</button>
          <div class="tv-shorts-count" id="tvs-count">${tvShortsIdx + 1} / ${state.shortsVideos.length}</div>
          <button type="button" class="tv-shorts-arrow-btn tv-focusable" id="tvs-next" title="Next Short">${downSvg}</button>
        </div>
        <button type="button" class="chip primary tv-focusable" id="tvs-play">${ICONS.pause}<span>Pause</span></button>
        <button type="button" class="chip tv-focusable" id="tvs-mute">${tvShortMuted ? ICONS.mute : ICONS.vol}<span>${tvShortMuted ? 'Muted' : 'Sound'}</span></button>
        <button type="button" class="chip tv-focusable" id="tvs-save">${saved ? 'Saved ✓' : 'Watch Later'}</button>
        <button type="button" class="chip tv-focusable" id="tvs-open">Full Player</button>
        <button type="button" class="chip dashed tv-focusable" id="tvs-shuffle">↻ Shuffle Shorts</button>
        <div class="tv-shorts-hint">Use <strong>▲ / ▼</strong> arrows while highlighted on the Short to scroll through Shorts.<br><strong>OK</strong> to Pause/Play · <strong>←</strong> Sidebar.</div>
      </div>
    </div>`;
  hideBrokenImgs(pane);
  pane.querySelector('#tvs-stage-hit')?.addEventListener('click', toggleTvShortPlayback);
  pane.querySelector('#tvs-play')?.addEventListener('click', toggleTvShortPlayback);
  pane.querySelector('#tvs-prev')?.addEventListener('click', () => goTvShort(-1));
  pane.querySelector('#tvs-next')?.addEventListener('click', () => goTvShort(1));
  pane.querySelector('#tvs-mute')?.addEventListener('click', (e) => {
    tvShortMuted = !tvShortMuted;
    sendTvShortCmd(tvShortMuted ? 'mute' : 'unMute');
    e.currentTarget.innerHTML = `${tvShortMuted ? ICONS.mute : ICONS.vol}<span>${tvShortMuted ? 'Muted' : 'Sound'}</span>`;
  });
  pane.querySelector('#tvs-save')?.addEventListener('click', (e) => {
    const cur = state.shortsVideos[tvShortsIdx];
    if (!cur) return;
    const idx = store.watchLater.findIndex((w) => w.videoId === cur.videoId);
    if (idx >= 0) store.watchLater.splice(idx, 1);
    else store.watchLater.unshift({ videoId: cur.videoId, title: cur.title, channel: cur.channel || 'Shorts', thumbnail: cur.thumbnail });
    saveStore();
    e.currentTarget.textContent = idx < 0 ? 'Saved ✓' : 'Watch Later';
    toast(idx < 0 ? 'Saved to Watch Later!' : 'Removed from Watch Later');
  });
  pane.querySelector('#tvs-open')?.addEventListener('click', () => {
    const cur = state.shortsVideos[tvShortsIdx];
    if (cur) { stopTvShortIframe(); openYtVideo(cur.videoId, cur.title, cur.channel || 'Shorts'); }
  });
  pane.querySelector('#tvs-shuffle')?.addEventListener('click', () => loadShorts(true));
  updateTvShortView();
}

async function loadShorts(forceNew = false) {
  stopTvShortIframe();
  const pane = document.getElementById('pane-shorts');
  pane.innerHTML = `<div class="tv-loading"><div class="tv-spinner"></div>Loading Shorts...</div>`;
  try {
    const rec = getRecommendedQueries(store);
    const pool = ['youtube shorts viral', 'funny shorts', 'gaming shorts', 'amazing shorts', 'tech shorts'];
    const base = forceNew
      ? pool[Math.floor(Math.random() * pool.length)]
      : (rec.personalized && rec.basis?.length ? `${rec.basis[0]} shorts` : 'youtube shorts viral');
    state.shortsVideos = await ytSearch(base, { type: 'short', limit: 25 });
    if (!state.shortsVideos.length) {
      state.shortsVideos = await ytSearch('#shorts viral', { limit: 25 });
    }
    tvShortsIdx = 0;
    renderTvShorts();
    if (state.tab === 'shorts') setTimeout(() => setFocus(document.getElementById('tvs-stage-hit'), false), 60);
  } catch (e) { pane.innerHTML = `<div class="tv-loading">${esc(e.message)}</div>`; }
}

// ---------------- CUSTOM CHANNEL PAGE ----------------
let tvChObs = null;
let tvChLoadingMore = false;

function detachTvChObs() {
  if (tvChObs) { tvChObs.disconnect(); tvChObs = null; }
}

function attachTvChObs() {
  detachTvChObs();
  const sent = document.getElementById('tv-ch-sentinel');
  const ch = state.channelPage;
  if (!sent || !ch) return;
  const activeCont = state.activeSeries ? state.activeSeries.continuation : ch.continuation;
  if (!activeCont) return;
  tvChObs = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && state.tab === 'channel') loadMoreTvChannel();
  }, { root: document.getElementById('tv-stage-scroll'), rootMargin: '500px' });
  tvChObs.observe(sent);
}

async function openChannelPage(channelIdOrHandle, tab = 'videos') {
  if (!channelIdOrHandle) return;
  detachTvChObs();
  state.channelTab = tab;
  state.activeSeries = null;
  state.channelLoading = true;
  state.channelPage = null;
  if (state.watchOpen) closeWatch();
  switchTab('channel', true);
  renderChannel();
  try {
    state.channelPage = await ytGetChannel(channelIdOrHandle, tab);
  } catch (e) {
    toast(`Channel error: ${e.message}`);
  } finally {
    state.channelLoading = false;
    renderChannel();
    if (state.tab === 'channel') setTimeout(() => focusFirst(document.getElementById('pane-channel')), 40);
  }
}

async function openTvChannelSeries(playlistId, fallback = {}) {
  const ch = state.channelPage;
  if (!ch || !playlistId) return;
  detachTvChObs();
  state.seriesLoading = true;
  state.activeSeries = { playlistId, title: fallback.title || 'Series', description: '', videoCountText: fallback.videoCountText || '', continuation: null, items: [] };
  renderChannel();
  try {
    const res = await ytGetPlaylistSeries(playlistId, null);
    if (state.channelPage?.channelId !== ch.channelId) return;
    state.activeSeries = {
      playlistId: res.playlistId,
      title: res.title || fallback.title || 'Series',
      description: res.description || '',
      videoCountText: res.videoCountText || fallback.videoCountText || '',
      continuation: res.continuation || null,
      items: res.items || []
    };
  } catch (e) {
    toast(`Couldn't load series: ${e.message}`);
    state.activeSeries = null;
  } finally {
    state.seriesLoading = false;
    renderChannel();
    if (state.tab === 'channel') setTimeout(() => setFocus(document.getElementById('tv-ch-ser-play1') || document.getElementById('tv-ch-ser-back'), false), 40);
  }
}

async function loadMoreTvChannel() {
  const ch = state.channelPage;
  if (tvChLoadingMore || !ch) return;
  const inSeries = Boolean(state.activeSeries);
  const cont = inSeries ? state.activeSeries.continuation : ch.continuation;
  if (!cont) return;
  tvChLoadingMore = true;
  const btn = document.getElementById('tv-ch-load-more');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading more...'; }
  const scroller = document.getElementById('tv-stage-scroll');
  const prevScroll = scroller ? scroller.scrollTop : 0;
  try {
    if (inSeries) {
      const res = await ytGetPlaylistSeries(state.activeSeries.playlistId, cont);
      const seen = new Set(state.activeSeries.items.map((x) => x.videoId));
      const fresh = (res.items || []).filter((x) => x?.videoId && !seen.has(x.videoId));
      state.activeSeries.items.push(...fresh);
      state.activeSeries.continuation = res.continuation || null;
    } else {
      const res = await ytGetChannelMore(cont, state.channelTab, ch);
      const isSeriesTab = state.channelTab === 'series';
      const seen = new Set(ch.items.map((x) => (isSeriesTab ? x.playlistId : x.videoId)));
      const fresh = (res.items || []).filter((x) => {
        const key = isSeriesTab ? x?.playlistId : x?.videoId;
        return key && !seen.has(key);
      });
      ch.items.push(...fresh);
      ch.continuation = res.continuation || null;
    }
    if (state.tab === 'channel') {
      renderChannel();
      if (scroller) scroller.scrollTop = prevScroll;
    }
  } catch (e) {
    toast(`Load more failed: ${e.message}`);
    if (btn) { btn.disabled = false; btn.textContent = 'Load More'; }
  } finally {
    tvChLoadingMore = false;
  }
}

function renderChannel() {
  const pane = document.getElementById('pane-channel');
  if (!pane) return;
  const goBackTab = () => {
    if (state.tabStack.length) switchTab(state.tabStack.pop(), true, false);
    else switchTab('home', true);
  };
  if (state.channelLoading) {
    pane.innerHTML = `<div class="chips-row"><button type="button" class="chip tv-focusable" id="ch-back">← Back</button><button type="button" class="chip tv-focusable" id="ch-home">Home</button></div><div class="tv-loading"><div class="tv-spinner"></div>Loading channel page...</div>`;
    pane.querySelector('#ch-back').onclick = goBackTab;
    pane.querySelector('#ch-home').onclick = () => switchTab('home', true);
    return;
  }
  const ch = state.channelPage;
  if (!ch) {
    pane.innerHTML = `<div class="chips-row"><button type="button" class="chip tv-focusable" id="ch-back">← Back</button><button type="button" class="chip tv-focusable" id="ch-home">Home</button></div><div class="tv-loading">Couldn't load channel.</div>`;
    pane.querySelector('#ch-back').onclick = goBackTab;
    pane.querySelector('#ch-home').onclick = () => switchTab('home', true);
    return;
  }
  const subbed = isSubscribed(ch.channelId);
  const ser = state.activeSeries;
  const isSeriesTab = state.channelTab === 'series';
  const chTabs = [['videos', 'Videos'], ['shorts', 'Shorts'], ['live', 'Live'], ['series', 'Series']];
  let bodyHtml = '';
  if (ser) {
    if (state.seriesLoading) {
      bodyHtml = `<div class="chips-row"><button type="button" class="chip tv-focusable" id="tv-ch-ser-back">← Series</button><span class="tv-sec-title" style="margin:0;line-height:36px">${esc(ser.title)}</span></div><div class="tv-loading"><div class="tv-spinner"></div>Loading series episodes...</div>`;
    } else {
      bodyHtml = `
        <div class="chips-row">
          <button type="button" class="chip tv-focusable" id="tv-ch-ser-back">← Series</button>
          ${ser.items.length ? `<button type="button" class="chip primary tv-focusable" id="tv-ch-ser-play1">${ICONS.play}<span>Play Episode 1</span></button>` : ''}
        </div>
        <div class="tv-sec-title" style="margin-top:0">${esc(ser.title)}${ser.videoCountText ? ` · ${esc(ser.videoCountText)}` : ` (${ser.items.length})`}</div>
        ${ser.description ? `<div style="color:var(--ct-text-muted);font-size:0.88rem;margin:-6px 0 14px;max-width:780px">${esc(ser.description.slice(0, 320))}${ser.description.length > 320 ? '…' : ''}</div>` : ''}
        ${ser.items.length ? `<div class="video-grid">${ser.items.map((v, idx) => `
          <button type="button" class="video-card tv-focusable" data-yt-play="${esc(v.videoId)}" data-yt-t="${esc(v.title)}" data-yt-c="${esc(ch.name)}">
            <div class="thumb">
              <img src="${esc(v.thumbnail)}" data-vid="${esc(v.videoId)}" alt="" referrerpolicy="no-referrer" loading="${idx < 12 ? 'eager' : 'lazy'}" decoding="async">
              <div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div>
              ${tvResumeOverlayHtml(v.videoId)}
              <span class="thumb-badge" style="left:8px;right:auto;background:rgba(0,0,0,0.78)">Ep ${idx + 1}</span>
              ${v.duration ? `<span class="thumb-badge">${esc(v.duration)}</span>` : ''}
            </div>
            <div class="video-info"><div style="min-width:0;flex:1"><h3 class="video-title">${esc(v.title)}</h3><div class="video-meta">${[v.views, v.age].filter(Boolean).map(esc).join(' · ')}</div></div></div>
          </button>`).join('')}</div>` : `<div class="tv-loading">No episodes found in this series.</div>`}
        ${ser.continuation ? `<div style="text-align:center;padding:18px 0 28px"><button type="button" class="chip tv-focusable" id="tv-ch-load-more">Load More Episodes</button><div id="tv-ch-sentinel" style="height:2px"></div></div>` : ''}`;
    }
  } else if (isSeriesTab) {
    bodyHtml = ch.items.length ? `
      <div class="video-grid">${ch.items.map((pl, idx) => `
        <button type="button" class="video-card tv-focusable" data-ch-series="${esc(pl.playlistId)}" data-ser-t="${esc(pl.title)}" data-ser-c="${esc(pl.videoCountText || '')}">
          <div class="thumb">
            <img src="${esc(pl.thumbnail || './icon.svg')}" ${pl.videoId ? `data-vid="${esc(pl.videoId)}"` : ''} alt="" referrerpolicy="no-referrer" loading="${idx < 12 ? 'eager' : 'lazy'}" decoding="async">
            <div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div>
            <span class="thumb-badge" style="background:rgba(12,14,20,0.88);border:1px solid rgba(255,255,255,0.2)">${esc(pl.videoCountText || 'SERIES')}</span>
          </div>
          <div class="video-info"><div style="min-width:0;flex:1"><h3 class="video-title">${esc(pl.title)}</h3><div class="video-meta">${esc(pl.subtitle || pl.videoCountText || 'YouTube Series')}</div></div></div>
        </button>`).join('')}</div>
      ${ch.continuation ? `<div style="text-align:center;padding:18px 0 28px"><button type="button" class="chip tv-focusable" id="tv-ch-load-more">Load More Series</button><div id="tv-ch-sentinel" style="height:2px"></div></div>` : ''}`
      : `<div class="tv-loading">No series or playlists found on this channel.</div>`;
  } else {
    bodyHtml = ch.items.length ? `
      <div class="video-grid">${ch.items.map((v, idx) => `
        <button type="button" class="video-card tv-focusable" data-yt-play="${esc(v.videoId)}" data-yt-t="${esc(v.title)}" data-yt-c="${esc(ch.name)}">
          <div class="thumb">
            <img src="${esc(v.thumbnail)}" data-vid="${esc(v.videoId)}" alt="" referrerpolicy="no-referrer" loading="${idx < 12 ? 'eager' : 'lazy'}" decoding="async">
            <div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div>
            ${tvResumeOverlayHtml(v.videoId)}
            ${v.duration ? `<span class="thumb-badge ${v.isLive ? 'live-pill' : ''}">${esc(v.duration)}</span>` : ''}
          </div>
          <div class="video-info"><div style="min-width:0;flex:1"><h3 class="video-title">${esc(v.title)}</h3><div class="video-meta">${[v.views, v.age].filter(Boolean).map(esc).join(' · ')}</div></div></div>
        </button>`).join('')}</div>
      ${ch.continuation ? `<div style="text-align:center;padding:18px 0 28px"><button type="button" class="chip tv-focusable" id="tv-ch-load-more">Load More</button><div id="tv-ch-sentinel" style="height:2px"></div></div>` : ''}`
      : `<div class="tv-loading">No items on this tab.</div>`;
  }

  pane.innerHTML = `
    <div class="chips-row">
      <button type="button" class="chip tv-focusable" id="ch-back">← Back</button>
      <button type="button" class="chip tv-focusable" id="ch-home">Home</button>
    </div>
    <section class="tv-ch-hero">
      <div class="tv-ch-banner">${ch.banner ? `<img src="${esc(ch.banner)}" alt="" referrerpolicy="no-referrer">` : ''}</div>
      <div class="tv-ch-body">
        <div class="tv-ch-left">
          <span class="tv-ch-big-av">${esc(ch.name.charAt(0).toUpperCase())}${ch.avatar ? `<img src="${esc(ch.avatar)}" alt="" referrerpolicy="no-referrer">` : ''}</span>
          <div style="min-width:0">
            <h1 class="tv-ch-name">${esc(ch.name)}</h1>
            <div class="tv-ch-meta">${[ch.handle, ch.subscribersText, ch.videosCountText].filter(Boolean).map(esc).join(' · ')}</div>
          </div>
        </div>
        <button type="button" class="tv-sub-pill tv-focusable ${subbed ? 'subbed' : ''}" id="ch-sub-btn">${subbed ? 'Subscribed ✓' : 'Subscribe'}</button>
      </div>
      ${ch.description ? `<div class="ch-bio-text tv-focusable" tabindex="0">${esc(ch.description)}</div>` : ''}
      <div class="chips-row" style="padding:0 22px 16px;margin-bottom:0">
        ${chTabs.map(([id, lbl]) => `<button type="button" class="chip tv-focusable ${state.channelTab === id ? 'active' : ''}" data-ch-tab="${id}">${lbl}</button>`).join('')}
      </div>
    </section>
    ${bodyHtml}
  `;
  hideBrokenImgs(pane);
  pane.querySelector('#ch-back').onclick = goBackTab;
  pane.querySelector('#ch-home').onclick = () => switchTab('home', true);
  pane.querySelector('#ch-sub-btn').onclick = () => { toggleSub(ch); renderChannel(); setTimeout(() => setFocus(document.getElementById('ch-sub-btn'), false), 20); };
  pane.querySelectorAll('[data-ch-tab]').forEach((b) => b.onclick = () => openChannelPage(ch.channelId, b.dataset.chTab));
  pane.querySelector('#tv-ch-ser-back')?.addEventListener('click', () => { state.activeSeries = null; renderChannel(); });
  pane.querySelector('#tv-ch-ser-play1')?.addEventListener('click', () => {
    const first = state.activeSeries?.items?.[0];
    if (first) openYtVideo(first.videoId, first.title, ch.name);
  });
  pane.querySelectorAll('[data-ch-series]').forEach((el) => el.onclick = () => openTvChannelSeries(el.dataset.chSeries, { title: el.dataset.serT, videoCountText: el.dataset.serC }));
  pane.querySelectorAll('[data-yt-play]').forEach((el) => el.onclick = () => openYtVideo(el.dataset.ytPlay, el.dataset.ytT, el.dataset.ytC));
  pane.querySelector('#tv-ch-load-more')?.addEventListener('click', loadMoreTvChannel);
  attachTvChObs();
}

function getMusicEndMode() {
  return ['radio', 'loop', 'one'].includes(store.musicEndMode) ? store.musicEndMode : 'radio';
}
function musicEndModeLabel(mode = getMusicEndMode()) {
  return mode === 'one' ? 'Loop Song' : mode === 'loop' ? 'Loop Playlist' : 'Auto: Recommended';
}
function cycleMusicEndMode() {
  const order = ['radio', 'loop', 'one'];
  const next = order[(order.indexOf(getMusicEndMode()) + 1) % order.length];
  store.musicEndMode = next;
  saveStore();
  toast(`After last song: ${musicEndModeLabel(next)}`);
  if (state.tab === 'music') renderMusic();
}
let tvMusicMode = 'audio'; // 'audio' | 'embed'
let tvMusicIframe = null;
let tvMusicMsgHandler = null;
let tvMusicEmbedPaused = true;
let tvMusicEmbedCur = 0;
let tvMusicEmbedDur = 0;
let tvMusicEmbedEndedFired = false;
let tvMusicPlayToken = 0;
let tvMusicSkipStreak = 0;

function sendTvMusicYtCmd(func, args = []) {
  try {
    tvMusicIframe?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  } catch {}
}

function isTvMusicPaused() {
  if (tvMusicMode === 'embed') return tvMusicEmbedPaused;
  const a = document.getElementById('tv-audio-el');
  return !a || a.paused;
}

function syncTvMusicPlayBtns() {
  const btn = document.getElementById('tvm-play');
  if (!btn) return;
  const paused = isTvMusicPaused();
  btn.innerHTML = paused ? `${ICONS.play}<span>Play</span>` : `${ICONS.pause}<span>Pause</span>`;
}

function stopTvMusicEmbed() {
  if (tvMusicMsgHandler) {
    window.removeEventListener('message', tvMusicMsgHandler);
    tvMusicMsgHandler = null;
  }
  if (tvMusicIframe) {
    try { tvMusicIframe.src = 'about:blank'; } catch {}
    tvMusicIframe.remove();
    tvMusicIframe = null;
  }
  tvMusicEmbedPaused = true;
  tvMusicEmbedCur = 0;
  tvMusicEmbedDur = 0;
  tvMusicEmbedEndedFired = false;
}

function pauseAllTvMusic() {
  tvMusicPlayToken++;
  stopTvMusicEmbed();
  const a = document.getElementById('tv-audio-el');
  if (a) {
    a.pause();
    a.removeAttribute('src');
  }
  syncTvMusicPlayBtns();
}

function toggleTvMusicPlayback() {
  if (!state.musicCur) return;
  if (tvMusicMode === 'embed' && tvMusicIframe) {
    if (tvMusicEmbedPaused) {
      sendTvMusicYtCmd('playVideo');
      tvMusicEmbedPaused = false;
    } else {
      sendTvMusicYtCmd('pauseVideo');
      tvMusicEmbedPaused = true;
    }
    syncTvMusicPlayBtns();
    window.__ctRefreshKeepAwake?.();
    return;
  }
  const a = document.getElementById('tv-audio-el');
  if (!a) return;
  if (a.paused) a.play().catch(() => startTvMusicEmbed(state.musicCur, ++tvMusicPlayToken));
  else a.pause();
  syncTvMusicPlayBtns();
  window.__ctRefreshKeepAwake?.();
}

function startTvMusicEmbed(tr, token) {
  if (!tr?.videoId || token !== tvMusicPlayToken) return;
  const a = document.getElementById('tv-audio-el');
  if (a) {
    a.pause();
    a.removeAttribute('src');
  }
  stopTvMusicEmbed();
  tvMusicMode = 'embed';
  tvMusicEmbedPaused = false;
  tvMusicEmbedCur = 0;
  tvMusicEmbedDur = 0;
  tvMusicEmbedEndedFired = false;
  tvMusicSkipStreak = 0;

  const iframe = document.createElement('iframe');
  iframe.id = 'tv-music-iframe';
  iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
  iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  iframe.style.cssText = 'position:fixed;width:1px;height:1px;left:-20px;bottom:0;opacity:0.01;pointer-events:none;border:0;z-index:-1;';
  iframe.src = buildJsApiEmbedUrl(tr.videoId, 0, false);

  const sendListen = () => {
    if (iframe !== tvMusicIframe) return;
    try {
      iframe.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'ct-tv-music' }), '*');
      if (!tvMusicEmbedPaused) sendTvMusicYtCmd('playVideo');
    } catch {}
  };
  iframe.addEventListener('load', () => {
    sendListen();
    setTimeout(sendListen, 600);
    setTimeout(sendListen, 1500);
  });

  tvMusicMsgHandler = (ev) => {
    if (!tvMusicIframe || ev.source !== tvMusicIframe.contentWindow || !ev?.data) return;
    let msg = null;
    try { msg = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.event === 'onError' && tvMusicMode === 'embed' && token === tvMusicPlayToken) {
      if (tvMusicSkipStreak < 3 && state.musicIdx + 1 < state.musicQueue.length) {
        tvMusicSkipStreak++;
        toast('Skipped unavailable track');
        setTimeout(() => advanceTvMusicQueue(false), 450);
      } else {
        tvMusicSkipStreak = 0;
        tvMusicEmbedPaused = true;
        syncTvMusicPlayBtns();
        toast('Track unavailable');
      }
      return;
    }
    if (msg.event === 'infoDelivery' && msg.info) {
      if (Number.isFinite(msg.info.currentTime)) tvMusicEmbedCur = msg.info.currentTime;
      if (Number.isFinite(msg.info.duration) && msg.info.duration > 0) tvMusicEmbedDur = msg.info.duration;
      if (typeof msg.info.playerState === 'number') {
        const ps = msg.info.playerState;
        if (ps === 1) {
          tvMusicEmbedPaused = false;
          tvMusicSkipStreak = 0;
        } else if (ps === 2 || ps === 0) {
          tvMusicEmbedPaused = true;
        }
        syncTvMusicPlayBtns();
        window.__ctRefreshKeepAwake?.();
        if (ps === 0 && !tvMusicEmbedEndedFired) {
          tvMusicEmbedEndedFired = true;
          setTimeout(() => advanceTvMusicQueue(true), 250);
        }
      }
    }
  };
  window.addEventListener('message', tvMusicMsgHandler);
  tvMusicIframe = iframe;
  document.body.appendChild(iframe);
  toast(`Playing: ${tr.title}`);
  syncTvMusicPlayBtns();
  window.__ctRefreshKeepAwake?.();
  if (state.tab === 'music') renderMusic();
}

async function advanceTvMusicQueue(fromAuto = false) {
  const q = state.musicQueue || [];
  if (!q.length) return;
  const mode = getMusicEndMode();
  if (fromAuto && mode === 'one') {
    if (tvMusicMode === 'embed' && tvMusicIframe) {
      tvMusicEmbedCur = 0;
      tvMusicEmbedEndedFired = false;
      tvMusicEmbedPaused = false;
      sendTvMusicYtCmd('seekTo', [0, true]);
      sendTvMusicYtCmd('playVideo');
      syncTvMusicPlayBtns();
    } else {
      const a = document.getElementById('tv-audio-el');
      if (a) { a.currentTime = 0; a.play().catch(() => {}); }
    }
    return;
  }
  if (state.musicIdx + 1 < q.length) {
    playMusic(q, state.musicIdx + 1);
    return;
  }
  if (mode === 'loop') {
    playMusic(q, 0);
    return;
  }
  const seed = q[Math.floor(Math.random() * q.length)] || state.musicCur;
  const seedQuery = seed ? `${seed.artist || ''} ${seed.title || ''}`.replace(/\(.*?\)|\[.*?\]/g, '').trim() : 'popular music mix';
  try {
    toast('Finding recommended songs...');
    const found = await ytmSearch(`${seedQuery} mix`);
    const seen = new Set(q.map((t) => t.videoId));
    const fresh = (found || []).filter((t) => t.videoId && !seen.has(t.videoId) && !t.unavailable);
    if (fresh.length) {
      const nextIdx = q.length;
      state.musicQueue = [...q, ...fresh.slice(0, 12)];
      playMusic(state.musicQueue, nextIdx);
      return;
    }
  } catch {}
  if (mode === 'radio' && q.length) toast('No more recommended songs found — switch to Loop Playlist to repeat.');
}

async function importMusicPlUrl(rawUrl) {
  toast('Importing YouTube Music playlist...');
  try {
    const pl = await ytmImportPlaylistByUrl(rawUrl);
    store.musicPlaylists = [pl, ...(store.musicPlaylists || [])];
    saveStore();
    state.musicTab = 'playlists';
    state.activePlId = pl.id;
    toast(`Imported "${pl.name}" (${pl.items.length} songs)!`);
    renderMusic();
  } catch (e) { toast(e.message); }
}

function createMusicPlaylist(name, initialTrack = null) {
  const clean = String(name || '').trim();
  if (!clean) { toast('Enter a playlist name'); return null; }
  const pl = { id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: clean, items: initialTrack ? [initialTrack] : [], createdAt: new Date().toISOString() };
  store.musicPlaylists = [pl, ...(store.musicPlaylists || [])];
  saveStore();
  return pl;
}

function addTrackToPlaylist(plId, track) {
  const pl = (store.musicPlaylists || []).find((p) => p.id === plId);
  if (!pl || !track?.videoId) return;
  if (pl.items.some((t) => t.videoId === track.videoId)) {
    toast(`Already in "${pl.name}"`);
    return;
  }
  pl.items.push({ videoId: track.videoId, title: track.title, artist: track.artist, thumbnail: track.thumbnail });
  saveStore();
  toast(`Added to "${pl.name}"!`);
}

function openAddToPlaylistModal(track) {
  const ov = document.getElementById('tv-pl-modal');
  if (!ov || !track) return;
  const pls = store.musicPlaylists || [];
  const close = () => { ov.classList.remove('open'); ov.innerHTML = ''; };
  ov.innerHTML = `
    <div class="tv-modal">
      <div class="tv-modal-head">
        <h3>Add to Playlist</h3>
        <button type="button" class="chip tv-focusable" id="tvpl-m-close">Close</button>
      </div>
      <div style="color:var(--ct-text-muted);font-size:0.88rem">${esc(track.title)} · ${esc(track.artist)}</div>
      <form class="tv-search-row" id="tvpl-m-new" style="margin-bottom:4px">
        <input type="text" class="tv-input tv-focusable" id="tvpl-m-name" placeholder="New playlist name...">
        <button type="submit" class="chip primary tv-focusable" style="height:46px;padding:0 20px">Create + Add</button>
      </form>
      <div class="tv-track-list">
        ${pls.length ? pls.map((p) => {
          const has = (p.items || []).some((t) => t.videoId === track.videoId);
          const firstT = p.items?.[0];
          return `<button type="button" class="tv-track-row tv-focusable" data-pick-pl="${esc(p.id)}">
            <img src="${esc(musicThumbUrl(firstT, false))}" data-vid="${esc(firstT?.videoId || '')}" alt="" referrerpolicy="no-referrer" decoding="async">
            <div style="flex:1;min-width:0"><div class="tv-track-title">${esc(p.name)}</div><div class="tv-track-sub">${(p.items || []).length} songs</div></div>
            <span class="chip ${has ? '' : 'primary'}" style="font-size:0.78rem">${has ? 'Added ✓' : '+ Add'}</span>
          </button>`;
        }).join('') : `<div style="color:var(--ct-text-dim);padding:8px 0">No playlists yet — create one above!</div>`}
      </div>
    </div>`;
  hideBrokenImgs(ov);
  ov.classList.add('open');
  ov.onclick = (e) => { if (e.target === ov) close(); };
  ov.querySelector('#tvpl-m-close').onclick = close;
  ov.querySelector('#tvpl-m-new').onsubmit = (e) => {
    e.preventDefault();
    const nm = ov.querySelector('#tvpl-m-name').value.trim();
    const pl = createMusicPlaylist(nm, track);
    if (pl) { toast(`Created "${pl.name}" & added song!`); close(); if (state.tab === 'music') renderMusic(); }
  };
  ov.querySelectorAll('[data-pick-pl]').forEach((b) => b.onclick = () => {
    addTrackToPlaylist(b.dataset.pickPl, track);
    close();
    if (state.tab === 'music') renderMusic();
  });
  setTimeout(() => focusFirst(ov), 40);
}

// ---------------- MUSIC ----------------
function renderMusic() {
  const pane = document.getElementById('pane-music');
  const mTab = state.musicTab || 'search';
  const audio = document.getElementById('tv-audio-el');
  const pls = store.musicPlaylists || [];
  const activePl = mTab === 'playlists' && state.activePlId ? pls.find((p) => p.id === state.activePlId) : null;
  const list = mTab === 'liked' ? store.likedSongs : mTab === 'history' ? store.musicHistory : mTab === 'playlists' ? (activePl?.items || []) : state.musicTracks;
  let bodyHtml = '';
  if (mTab === 'playlists') {
    if (activePl) {
      bodyHtml = `
        <div class="chips-row">
          <button type="button" class="chip tv-focusable" id="tvpl-back">← Playlists</button>
          <button type="button" class="chip primary tv-focusable" id="tvpl-play-all">${ICONS.play}<span>Play All</span></button>
          <button type="button" class="chip tv-focusable" id="tvpl-endmode">${musicEndModeLabel()}</button>
          <button type="button" class="chip tv-focusable" id="tvpl-del">Delete Playlist</button>
        </div>
        <div class="tv-sec-title" style="margin-top:0">${esc(activePl.name)} (${activePl.items.length} songs)</div>
        <div class="tv-track-list">${activePl.items.map((t, i) => `
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" class="tv-track-row tv-focusable ${t.unavailable ? 'm-unavail' : ''}" data-mi="${i}" style="flex:1">
              <img src="${esc(musicThumbUrl(t, false))}" data-vid="${esc(t.videoId || '')}" alt="" referrerpolicy="no-referrer" loading="${i < 12 ? 'eager' : 'lazy'}" decoding="async">
              <div style="flex:1;min-width:0"><div class="tv-track-title">${esc(t.title || t.videoId)}${t.unavailable ? `<span class="m-unavail-badge">${esc(t.unavailableReason || 'REMOVED')}</span>` : ''}</div><div class="tv-track-sub">${esc(t.artist || 'YouTube Music')}</div></div>
            </button>
            <button type="button" class="chip tv-focusable" data-tvpl-rm="${i}" title="Remove track">×</button>
          </div>`).join('')}</div>`;
    } else {
      bodyHtml = `
        <form class="tv-search-row" id="tvpl-new-form" style="margin-bottom:10px">
          <input type="text" class="tv-input tv-focusable" id="tvpl-new-name" placeholder="Create a new playlist (e.g. Late Night)...">
          <button type="submit" class="chip primary tv-focusable" style="height:46px;padding:0 24px">+ Create</button>
        </form>
        <form class="tv-search-row" id="tvpl-imp-form">
          <input type="text" class="tv-input tv-focusable" id="tvpl-imp-url" placeholder="Paste YouTube Music playlist URL or ID...">
          <button type="submit" class="chip tv-focusable" style="height:46px;padding:0 24px">Import URL</button>
        </form>
        <div class="chips-row">
          <label class="tv-file-label tv-focusable" tabindex="0">Import Takeout CSV(s)<input type="file" id="tvpl-csv-file" accept=".csv,.txt" multiple></label>
        </div>
        <div class="tv-track-list">${pls.length ? pls.map((p) => {
          const firstT = p.items?.[0];
          return `
          <button type="button" class="tv-track-row tv-focusable" data-open-pl="${esc(p.id)}">
            <img src="${esc(musicThumbUrl(firstT, false))}" data-vid="${esc(firstT?.videoId || '')}" alt="" referrerpolicy="no-referrer" decoding="async">
            <div style="flex:1;min-width:0"><div class="tv-track-title">${esc(p.name)}</div><div class="tv-track-sub">${(p.items || []).length} songs</div></div>
            <span style="color:var(--ct-text-dim);font-size:0.85rem">Open ›</span>
          </button>`;
        }).join('') : `<div class="tv-loading">No playlists yet — create one above or import from YouTube Music!</div>`}</div>`;
    }
  } else {
    bodyHtml = `
      ${mTab === 'now' && state.musicCur ? `
        <div class="tv-now-panel">
          <img src="${esc(musicThumbUrl(state.musicCur, true))}" data-vid="${esc(state.musicCur.videoId || '')}" alt="" class="tv-now-art" referrerpolicy="no-referrer" decoding="async">
          <div style="flex:1;min-width:0">
            <h2 style="margin:0 0 6px;font-size:1.5rem">${esc(state.musicCur.title)}</h2>
            <div style="font-size:0.95rem;color:var(--ct-text-muted);margin-bottom:16px">${esc(state.musicCur.artist)}</div>
            <div class="chips-row" style="margin-bottom:0">
              <button type="button" class="chip tv-focusable" id="tvm-prev">${ICONS.prev}<span>Prev</span></button>
              <button type="button" class="chip primary tv-focusable" id="tvm-play">${isTvMusicPaused() ? `${ICONS.play}<span>Play</span>` : `${ICONS.pause}<span>Pause</span>`}</button>
              <button type="button" class="chip tv-focusable" id="tvm-next">${ICONS.next}<span>Next</span></button>
              <button type="button" class="chip tv-focusable" id="tvm-rep">${musicEndModeLabel()}</button>
              <button type="button" class="chip tv-focusable" id="tvm-like">${store.likedSongs.some((s) => s.videoId === state.musicCur.videoId) ? '♥ Liked' : '♡ Like'}</button>
              <button type="button" class="chip tv-focusable" id="tvm-add-pl">+ Add to Playlist</button>
            </div>
          </div>
        </div>` : ''}
      ${mTab === 'search' ? `
        <form class="tv-search-row" id="tvm-form">
          <input type="search" inputmode="search" enterkeyhint="search" class="tv-input tv-focusable" id="tvm-input" placeholder="Search song, artist, or slowed + reverb..." value="${esc(state.musicQuery)}">
          <button type="button" class="chip tv-focusable" id="tvm-kbd" style="height:46px;padding:0 18px">⌨ Keys</button>
          <button type="submit" class="chip primary tv-focusable" style="height:46px;padding:0 24px">Search</button>
        </form>
        <div class="chips-row">${MUSIC_EDITIONS.map((e) => `<button type="button" class="chip dashed tv-focusable" data-med="${esc(e)}">+ ${esc(e)}</button>`).join('')}</div>` : ''}
      <div class="tv-track-list">${list.map((t, i) => `
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="tv-track-row tv-focusable" data-mi="${i}" style="flex:1">
            <img src="${esc(musicThumbUrl(t, false))}" data-vid="${esc(t.videoId || '')}" alt="" referrerpolicy="no-referrer" loading="${i < 12 ? 'eager' : 'lazy'}" decoding="async">
            <div style="flex:1;min-width:0"><div class="tv-track-title">${esc(t.title)}</div><div class="tv-track-sub">${esc(t.artist)}</div></div>
          </button>
          <button type="button" class="chip tv-focusable" data-tvm-addpl="${i}" title="Add to Playlist">＋</button>
        </div>`).join('')}</div>`;
  }
  pane.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="hero-eyebrow">ClearTube Music · All Versions · Ad-Free</div>
        <h1>YouTube Music TV</h1>
        <p>Every version: Original, Ultimate, Slowed + Reverb, Sped Up, Instrumental &amp; Playlists.</p>
      </div>
    </section>
    <div class="chips-row">
      <button type="button" class="chip tv-focusable ${mTab === 'search' ? 'active' : ''}" data-mt="search">Search</button>
      <button type="button" class="chip tv-focusable ${mTab === 'playlists' ? 'active' : ''}" data-mt="playlists">Playlists (${pls.length})</button>
      ${state.musicCur ? `<button type="button" class="chip tv-focusable ${mTab === 'now' ? 'active' : ''}" data-mt="now">Now Playing</button>` : ''}
      <button type="button" class="chip tv-focusable ${mTab === 'liked' ? 'active' : ''}" data-mt="liked">Liked (${store.likedSongs.length})</button>
      <button type="button" class="chip tv-focusable ${mTab === 'history' ? 'active' : ''}" data-mt="history">History (${store.musicHistory.length})</button>
    </div>
    ${bodyHtml}
  `;
  hideBrokenImgs(pane);
  pane.querySelectorAll('[data-mt]').forEach((b) => b.onclick = () => { state.musicTab = b.dataset.mt; renderMusic(); });
  pane.querySelector('#tvm-kbd')?.addEventListener('click', () => openTvKeyboard(pane.querySelector('#tvm-input'), (q) => loadMusic(q), 'Search Music'));
  pane.querySelector('#tvm-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const mi = pane.querySelector('#tvm-input');
    if (mi) { mi.dataset.kbdActive = '0'; mi.blur(); }
    try { window.Capacitor?.Plugins?.ClearTubeUpdater?.hideKeyboard?.(); } catch {}
    loadMusic(mi.value);
  });
  pane.querySelector('#tvpl-new-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nm = pane.querySelector('#tvpl-new-name')?.value?.trim() || '';
    const pl = createMusicPlaylist(nm);
    if (pl) { state.activePlId = pl.id; toast(`Created playlist "${pl.name}"!`); renderMusic(); }
  });
  pane.querySelector('#tvpl-imp-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const u = pane.querySelector('#tvpl-imp-url')?.value?.trim() || '';
    if (u) importMusicPlUrl(u);
  });
  pane.querySelector('#tvpl-csv-file')?.addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    if (!files.length) return;
    toast('Reading playlist CSV...');
    let total = 0;
    for (const f of files) {
      const parsed = parseTakeoutMusicCsv(await f.text(), f.name.replace(/\.csv$/i, ''));
      if (parsed.items.length) {
        await hydrateMusicTracks(parsed.items, 80);
        store.musicPlaylists = [{ id: `csv-${Date.now()}-${Math.random()}`, name: parsed.name, items: parsed.items, createdAt: new Date().toISOString() }, ...(store.musicPlaylists || [])];
        total += parsed.items.length;
      }
    }
    saveStore();
    toast(total ? `Imported ${total} songs!` : 'No valid Video IDs found in CSV.');
    renderMusic();
  });
  pane.querySelectorAll('[data-open-pl]').forEach((b) => b.onclick = () => { state.activePlId = b.dataset.openPl; renderMusic(); });
  pane.querySelector('#tvpl-back')?.addEventListener('click', () => { state.activePlId = null; renderMusic(); });
  pane.querySelector('#tvpl-del')?.addEventListener('click', () => {
    store.musicPlaylists = (store.musicPlaylists || []).filter((p) => p.id !== state.activePlId);
    state.activePlId = null; saveStore(); toast('Playlist deleted'); renderMusic();
  });
  pane.querySelector('#tvpl-play-all')?.addEventListener('click', () => { if (activePl?.items?.length) playMusic(activePl.items, 0); });
  pane.querySelectorAll('[data-tvpl-rm]').forEach((b) => b.onclick = () => {
    if (!activePl) return;
    activePl.items.splice(Number(b.dataset.tvplRm), 1);
    saveStore(); renderMusic();
  });
  pane.querySelectorAll('[data-med]').forEach((b) => b.onclick = () => loadMusic(`${state.musicQuery || 'Playboi Carti'} ${b.dataset.med}`));
  pane.querySelectorAll('[data-mi]').forEach((b) => b.onclick = () => playMusic(list, Number(b.dataset.mi)));
  pane.querySelectorAll('[data-tvm-addpl]').forEach((b) => b.onclick = () => openAddToPlaylistModal(list[Number(b.dataset.tvmAddpl)]));
  pane.querySelector('#tvm-add-pl')?.addEventListener('click', () => { if (state.musicCur) openAddToPlaylistModal(state.musicCur); });
  pane.querySelector('#tvm-play')?.addEventListener('click', () => { toggleTvMusicPlayback(); });
  pane.querySelector('#tvm-next')?.addEventListener('click', () => advanceTvMusicQueue(false));
  pane.querySelector('#tvm-rep')?.addEventListener('click', cycleMusicEndMode);
  pane.querySelector('#tvpl-endmode')?.addEventListener('click', cycleMusicEndMode);
  pane.querySelector('#tvm-prev')?.addEventListener('click', () => playMusic(state.musicQueue, (state.musicIdx - 1 + state.musicQueue.length) % state.musicQueue.length));
  pane.querySelector('#tvm-like')?.addEventListener('click', () => {
    const tr = state.musicCur;
    const exists = store.likedSongs.some((s) => s.videoId === tr.videoId);
    store.likedSongs = exists ? store.likedSongs.filter((s) => s.videoId !== tr.videoId) : [tr, ...store.likedSongs];
    saveStore(); renderMusic();
  });
}

async function loadMusic(q, forceSearchTab = true) {
  state.musicQuery = q || 'popular music hits';
  if (forceSearchTab) state.musicTab = 'search';
  try { state.musicTracks = await ytmSearch(state.musicQuery); } catch (e) { toast(e.message); }
  if (state.tab === 'music' && state.musicTab === 'search') renderMusic();
}
async function playMusic(queue, idx) {
  const tr = queue[idx]; if (!tr) return;
  if (tr.unavailable) { toast(`"${tr.title}" is ${tr.unavailableReason || 'unavailable'}`); return; }
  stopTvShortIframe();
  const token = ++tvMusicPlayToken;
  stopTvMusicEmbed();
  tvMusicMode = 'audio';
  state.musicQueue = queue; state.musicIdx = idx; state.musicCur = tr; state.musicTab = 'now';
  store.musicHistory = [tr, ...store.musicHistory.filter((h) => h.videoId !== tr.videoId)].slice(0, 60); saveStore();
  const tmpArt = document.getElementById('tmp-art');
  if (tmpArt) {
    tmpArt.dataset.fbStep = '0';
    tmpArt.dataset.vid = tr.videoId || '';
    tmpArt.src = musicThumbUrl(tr, false);
    attachMusicImgFallback(tmpArt);
  }
  document.getElementById('tmp-title').textContent = tr.title;
  document.getElementById('tmp-artist').textContent = tr.artist;
  const audio = document.getElementById('tv-audio-el');
  audio.pause();
  audio.removeAttribute('src');
  if (state.tab === 'music') renderMusic();
  try {
    const url = await ytGetAudioUrl(tr.videoId);
    if (token !== tvMusicPlayToken) return;
    if (!url) throw new Error('Audio unavailable');
    audio.src = url;
    await audio.play();
    if (token !== tvMusicPlayToken) { audio.pause(); return; }
    tvMusicSkipStreak = 0;
    toast(`Playing: ${tr.title}`);
    syncTvMusicPlayBtns();
    window.__ctRefreshKeepAwake?.();
  } catch {
    if (token !== tvMusicPlayToken) return;
    startTvMusicEmbed(tr, token);
  }
}

// ---------------- TWITCH (EXACT DESKTOP CARDS + INFINITE + FOLLOW!) ----------------
function attachTwObs() {
  if (twObs) { twObs.disconnect(); twObs = null; }
  const sent = document.getElementById('tv-tw-sentinel');
  if (!sent || !state.twHasMore || state.twTab !== 'browse') return;
  twObs = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && state.tab === 'twitch' && state.twTab === 'browse') loadMoreTwitch();
  }, { root: document.getElementById('tv-stage-scroll'), rootMargin: '500px' });
  twObs.observe(sent);
}

function twCardHtml(s) {
  const followed = store.twitchFollows.some((f) => f.login === s.login);
  const live = s.isLive !== false;
  return `
    <div style="display:flex;flex-direction:column;gap:4px">
      <button type="button" class="video-card tw-card tv-focusable" ${live ? `data-tw-play="${esc(s.login)}"` : `data-tw-prof="${esc(s.login)}"`}>
        <div class="thumb" style="${live ? '' : 'background:linear-gradient(135deg,#2d145c,#141024);display:flex;align-items:center;justify-content:center'}">
          ${live && s.thumbnail
            ? `<img src="${esc(s.thumbnail)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div><span class="thumb-badge live-pill">LIVE</span>`
            : `<span class="tv-ch-big-av" style="width:76px;height:76px;border-width:2px;background:linear-gradient(135deg,#9147ff,#5c16c5)">${esc((s.displayName || s.login).charAt(0).toUpperCase())}${s.avatar ? `<img src="${esc(s.avatar)}" alt="" referrerpolicy="no-referrer">` : ''}</span><span class="thumb-badge" style="background:rgba(145,71,255,0.88)">PROFILE</span>`}
        </div>
        <div class="video-info">
          ${avHtml(s.avatar, s.displayName, true)}
          <div style="min-width:0;flex:1">
            <h3 class="video-title">${esc(live ? s.title : s.displayName)}</h3>
            <div class="video-meta">${esc(live ? s.displayName : `@${s.login}`)} · ${esc(s.viewersText || (live ? 'LIVE' : 'Offline'))}</div>
          </div>
        </div>
      </button>
      <div class="tw-card-foot" style="padding:0 10px;justify-content:flex-end">
        <button type="button" class="tw-mini-follow tv-focusable" data-tw-prof="${esc(s.login)}" style="background:var(--ct-surface);border-color:var(--ct-border);color:var(--ct-text-muted)">Profile</button>
      </div>
    </div>`;
}

function fmtAgo(iso) {
  const ms = iso ? Date.parse(iso) : 0;
  if (!ms) return '';
  const diff = Math.max(0, Date.now() - ms);
  const min = Math.floor(diff / 60000);
  if (min < 2) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.floor(hr / 24);
  if (d === 1) return 'Yesterday';
  if (d < 14) return `${d}d ago`;
  return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function renderTwitch() {
  const pane = document.getElementById('pane-twitch');
  const isFol = state.twTab === 'following';
  const sortedFol = [...store.twitchFollows].sort((a, b) => (state.twFollowStatuses[b.login.toLowerCase()]?.isLive ? 1 : 0) - (state.twFollowStatuses[a.login.toLowerCase()]?.isLive ? 1 : 0));
  const liveFol = sortedFol.filter((f) => state.twFollowStatuses[f.login.toLowerCase()]?.isLive);
  const allVods = sortedFol
    .flatMap((f) => state.twFollowStatuses[f.login.toLowerCase()]?.vods || [])
    .sort((a, b) => (b.publishedMs || 0) - (a.publishedMs || 0));
  pane.innerHTML = `
    <section class="hero-banner twitch">
      <div>
        <div class="hero-eyebrow">ClearTube Twitch Add-On · Built-In Ad Blocker</div>
        <h1>ClearTube Twitch</h1>
        <p>Ad-free live streams with the exact ClearTube overlay, Live DVR rewind &amp; real-time chat.</p>
      </div>
      <span class="tw-badge-adfree">${ICONS.shield}<span>Embed + HLS Ad Filter Active</span></span>
    </section>
    <div class="chips-row">
      <button type="button" class="chip tv-focusable ${!isFol ? 'active' : ''}" id="twt-browse">Browse Live</button>
      <button type="button" class="chip tv-focusable ${isFol ? 'active' : ''}" id="twt-follow">Following (${store.twitchFollows.length})</button>
    </div>
    ${isFol ? `
      <form class="tv-search-row" id="twt-add-form">
        <input type="text" class="tv-input tv-focusable" id="twt-add-inp" placeholder="Follow any username (e.g. shroud)...">
        <button type="submit" class="chip tw tv-focusable" style="height:46px;padding:0 24px">+ Follow</button>
        <button type="button" class="chip tv-focusable" id="twt-refresh-fol" style="height:46px;padding:0 18px">↻ Refresh</button>
      </form>
      ${sortedFol.length ? `
        <div class="tv-sub-strip" style="margin-bottom:16px">${sortedFol.map((f) => {
          const st = state.twFollowStatuses[f.login.toLowerCase()];
          const isLive = Boolean(st?.isLive);
          const av = st?.avatar || f.avatar;
          return `<button type="button" class="tv-sub-avatar-btn tv-focusable" ${isLive ? `data-tw-play="${esc(f.login)}"` : `data-tw-prof="${esc(f.login)}"`} title="${esc(f.displayName)}">
            <span class="tv-sub-ring" style="position:relative;${isLive ? 'border:3px solid #eb0400;box-shadow:0 0 0 3px rgba(235,4,0,0.28)' : 'border:2px solid rgba(145,71,255,0.5)'}">${esc((f.displayName || f.login).charAt(0).toUpperCase())}${av ? `<img src="${esc(av)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">` : ''}${isLive ? `<span style="position:absolute;bottom:-3px;left:50%;transform:translateX(-50%);background:#eb0400;color:#fff;font-size:0.62rem;font-weight:800;padding:1px 6px;border-radius:999px;line-height:1.2">LIVE</span>` : ''}</span>
            <span class="tv-sub-name">${esc(f.displayName)}</span>
          </button>`;
        }).join('')}</div>
        <div class="tv-sec-title" style="margin-top:0">Live Now (${liveFol.length})</div>
        ${liveFol.length ? `<div class="video-grid" style="margin-bottom:18px">${liveFol.map((f) => {
          const st = state.twFollowStatuses[f.login.toLowerCase()];
          return `<div style="display:flex;flex-direction:column;gap:4px">
            <button type="button" class="video-card tw-card tv-focusable" data-tw-play="${esc(f.login)}">
              <div class="thumb"><img src="${esc(st.thumbnail || st.avatar || f.avatar)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div><span class="thumb-badge live-pill">LIVE</span><span class="thumb-badge" style="left:8px;right:auto;background:rgba(0,0,0,0.72)">${esc(st.viewersText)}</span></div>
              <div class="video-info">${avHtml(st.avatar || f.avatar, f.displayName, true)}<div style="min-width:0;flex:1"><h3 class="video-title">${esc(st.title || `${f.displayName} Live`)}</h3><div class="video-meta">${esc(f.displayName)}${st.game ? ` · ${esc(st.game)}` : ''}</div></div></div>
            </button>
          </div>`;
        }).join('')}</div>` : `<div style="color:var(--ct-text-dim);margin-bottom:18px;font-size:0.9rem">No followed streamers are live right now.</div>`}
        <div class="tv-sec-title">Recent Past Streams (${allVods.length})</div>
        ${allVods.length ? `<div class="video-grid">${allVods.map((v) => {
          const vp = store.watchProgress?.[`twvod:${v.id}`];
          const vpct = vp?.duration > 0 ? Math.min(100, Math.round((vp.time / vp.duration) * 100)) : 0;
          const vres = getSavedResumeTime(`twvod:${v.id}`);
          return `<button type="button" class="video-card tw-card tv-focusable" data-tw-vod="${esc(v.id)}" data-tw-vl="${esc(v.login)}" data-tw-vdn="${esc(v.displayName)}" data-tw-vav="${esc(v.avatar)}" data-tw-vt="${esc(v.title)}" data-tw-vth="${esc(v.thumbnail)}" data-tw-vd="${esc(v.durationSec || 0)}" data-tw-vv="${esc(v.views)}">
            <div class="thumb"><img src="${esc(v.thumbnail)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div><span class="thumb-badge" style="left:8px;right:auto;background:rgba(145,71,255,0.9)">${vres ? `Resume ${fmtTime(vres)}` : 'VOD'}</span>${v.duration ? `<span class="thumb-badge">${esc(v.duration)}</span>` : ''}${vpct > 0 ? `<div class="tv-prog-track"><div class="tv-prog-fill" style="width:${vpct}%"></div></div>` : ''}</div>
            <div class="video-info">${avHtml(v.avatar, v.displayName, true)}<div style="min-width:0;flex:1"><h3 class="video-title">${esc(v.title)}</h3><div class="video-meta">${esc(v.displayName)}${v.publishedAt ? ` · ${esc(fmtAgo(v.publishedAt))}` : ''}${v.views ? ` · ${esc(v.views)}` : ''}</div></div></div>
          </button>`;
        }).join('')}</div>` : `<div style="color:var(--ct-text-dim);font-size:0.9rem">Loading recent past streams...</div>`}
      ` : `<div class="tv-loading">Follow any streamer on Browse Live or enter a username above.</div>`}
    ` : `
      <form class="tv-search-row" id="twt-search-form">
        <input type="search" inputmode="search" enterkeyhint="search" class="tv-input tv-focusable" id="twt-search-inp" placeholder="Search profiles, streamers or paste twitch.tv/..." value="${esc(state.twQuery)}">
        <button type="button" class="chip tv-focusable" id="twt-search-kbd" style="height:46px;padding:0 18px">⌨ Keys</button>
        <button type="submit" class="chip tw tv-focusable" style="height:46px;padding:0 24px">Find</button>
        ${state.twQuery ? `<button type="button" class="chip tv-focusable" id="twt-clear-btn" style="height:46px">Clear</button>` : ''}
      </form>
      ${state.twCats.length ? `<div class="tv-cat-row">${state.twCats.slice(0, 18).map((c) => `
        <button type="button" class="tv-cat-card tv-focusable ${state.twGame === c.name ? 'active' : ''}" data-tw-g="${esc(c.name)}">
          <img src="${esc(c.boxArt)}" alt="" loading="lazy" decoding="async">
          <div class="tv-cat-name">${esc(c.displayName)}</div>
        </button>`).join('')}</div>` : ''}
      <div class="video-grid" id="tv-tw-grid">${state.twStreams.map(twCardHtml).join('')}</div>
      <div style="text-align:center;padding:24px" id="tv-tw-more">
        ${state.twHasMore && !state.twQuery ? `<button type="button" class="chip tv-focusable" id="tv-tw-more-btn">Load More Streams</button><div id="tv-tw-sentinel" style="height:1px"></div>` : `<span style="color:var(--ct-text-dim)">${state.twStreams.length} ${state.twQuery ? 'profiles/channels found' : 'unique live streams loaded'}</span>`}
      </div>
    `}
  `;
  bindTwItems(pane);
  pane.querySelector('#twt-browse')?.addEventListener('click', () => { state.twTab = 'browse'; renderTwitch(); });
  pane.querySelector('#twt-follow')?.addEventListener('click', async () => {
    state.twTab = 'following'; renderTwitch();
    if (store.twitchFollows.length) {
      state.twFollowStatuses = await twitchCheckFollowedLive(store.twitchFollows.map((f) => f.login));
      if (state.tab === 'twitch' && state.twTab === 'following') renderTwitch();
    }
  });
  pane.querySelector('#twt-refresh-fol')?.addEventListener('click', async () => {
    if (!store.twitchFollows.length) return;
    toast('Refreshing followed channels...');
    state.twFollowStatuses = await twitchCheckFollowedLive(store.twitchFollows.map((f) => f.login));
    if (state.tab === 'twitch' && state.twTab === 'following') renderTwitch();
  });
  pane.querySelectorAll('[data-tw-vod]').forEach((b) => b.onclick = () => openTwitchVod(b.dataset.twVod, {
    login: b.dataset.twVl,
    displayName: b.dataset.twVdn,
    avatar: b.dataset.twVav,
    title: b.dataset.twVt,
    thumbnail: b.dataset.twVth,
    durationSec: Number(b.dataset.twVd) || 0,
    views: b.dataset.twVv
  }));
  pane.querySelector('#twt-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const login = (pane.querySelector('#twt-add-inp').value || '').trim().replace(/^.*twitch\.tv\//i, '').replace(/^@/, '').split(/[/?#]/)[0].toLowerCase();
    if (/^[a-z0-9_]{2,25}$/.test(login) && !store.twitchFollows.some((f) => f.login === login)) {
      store.twitchFollows.unshift({ login, displayName: login, avatar: '' });
      saveStore(); renderSidebarTwitch(); toast(`Following ${login}!`);
    }
    renderTwitch();
  });
  const runTwSearch = async (rawQ) => {
    const q = String(rawQ || '').trim();
    if (!q) return loadTwitch('');
    if (/twitch\.tv\/videos\/\d+/i.test(q)) { openTwitchVod(q); return; }
    if (/twitch\.tv\//i.test(q)) { openTwitchChannel(q); return; }
    state.twQuery = q;
    state.twHasMore = false;
    try { state.twStreams = await twitchSearch(q); renderTwitch(); } catch (err) { toast(err.message); }
  };
  pane.querySelector('#twt-search-kbd')?.addEventListener('click', () => openTvKeyboard(pane.querySelector('#twt-search-inp'), runTwSearch, 'Search Twitch Profiles'));
  pane.querySelector('#twt-search-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ti = pane.querySelector('#twt-search-inp');
    if (ti) { ti.dataset.kbdActive = '0'; ti.blur(); }
    try { window.Capacitor?.Plugins?.ClearTubeUpdater?.hideKeyboard?.(); } catch {}
    runTwSearch(ti.value);
  });
  pane.querySelector('#twt-clear-btn')?.addEventListener('click', () => loadTwitch(''));
  pane.querySelectorAll('[data-tw-g]').forEach((b) => b.onclick = () => loadTwitch(b.dataset.twG === state.twGame ? '' : b.dataset.twG));
  pane.querySelector('#tv-tw-more-btn')?.addEventListener('click', loadMoreTwitch);
  attachTwObs();
}

function bindTwItems(root) {
  hideBrokenImgs(root);
  root.querySelectorAll('[data-tw-prof]').forEach((b) => b.onclick = () => openTwitchChannel(b.dataset.twProf));
  root.querySelectorAll('[data-tw-play]').forEach((b) => b.onclick = () => openTwitchStream(b.dataset.twPlay));
  root.querySelectorAll('[data-tw-f]').forEach((b) => b.onclick = () => {
    const login = b.dataset.twF;
    const idx = store.twitchFollows.findIndex((f) => f.login === login);
    if (idx >= 0) store.twitchFollows.splice(idx, 1);
    else store.twitchFollows.unshift({ login, displayName: b.dataset.twFn || login, avatar: b.dataset.twFa || '' });
    saveStore(); renderSidebarTwitch();
    const now = idx < 0;
    b.classList.toggle('followed', now);
    b.textContent = now ? 'Following ✓' : '+ Follow';
    const ft = document.getElementById('twt-follow');
    if (ft) ft.textContent = `Following (${store.twitchFollows.length})`;
    toast(now ? `Following ${login}!` : `Unfollowed ${login}`);
  });
}

async function loadTwitch(game = '') {
  state.twGame = game; state.twQuery = ''; state.twTab = 'browse'; state.twNextCatIdx = 0; state.twHasMore = true;
  const pane = document.getElementById('pane-twitch');
  pane.innerHTML = `<div class="tv-loading"><div class="tv-spinner"></div>Loading Twitch live streams...</div>`;
  try {
    const r = await twitchBrowse(game, 'VIEWER_COUNT');
    state.twStreams = r.streams;
    if (!game && r.categories?.length) state.twCats = r.categories;
    state.twHasMore = !game && state.twCats.length > 0;
    state.twLoaded = true; renderTwitch();
  } catch (e) { pane.innerHTML = `<div class="tv-loading">${esc(e.message)}</div>`; }
}

async function loadMoreTwitch() {
  if (state.twLoadingMore || !state.twHasMore) return;
  state.twLoadingMore = true;
  try {
    const seen = new Set(state.twStreams.map((s) => s.login));
    let fresh = [];
    while (state.twNextCatIdx < state.twCats.length && !fresh.length) {
      const cat = state.twCats[state.twNextCatIdx++];
      const r = await twitchBrowse(cat.name, 'VIEWER_COUNT');
      fresh = (r.streams || []).filter((s) => !seen.has(s.login));
    }
    if (state.twNextCatIdx >= state.twCats.length) state.twHasMore = false;
    if (fresh.length) {
      state.twStreams.push(...fresh);
      const grid = document.getElementById('tv-tw-grid');
      if (grid) {
        const tmp = document.createElement('div');
        tmp.innerHTML = fresh.map(twCardHtml).join('');
        while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
        bindTwItems(grid);
      }
    }
  } finally { state.twLoadingMore = false; attachTwObs(); }
}

// ---------------- FULL-SCREEN WATCH OVERLAY (100% DESKTOP-MATCHED!) ----------------
function saveWatchProgress(videoId, curTime, dur) {
  if (!videoId || !Number.isFinite(curTime) || curTime < 3) return;
  const map = store.watchProgress || (store.watchProgress = {});
  const d = Number.isFinite(dur) && dur > 0 ? dur : 0;
  if (d > 0 && curTime >= Math.max(d - 10, d * 0.95)) {
    delete map[videoId];
  } else {
    map[videoId] = { time: Math.floor(curTime), duration: Math.floor(d), updatedAt: Date.now() };
    const keys = Object.keys(map);
    if (keys.length > 150) {
      keys.sort((a, b) => (map[a].updatedAt || 0) - (map[b].updatedAt || 0));
      for (let i = 0; i < keys.length - 150; i++) delete map[keys[i]];
    }
  }
  saveStore();
}

function getProgressKey(item, source = state.watchSource) {
  if (!item || item.isLive) return '';
  if (source === 'twitch') return item.isVod && item.vodId ? `twvod:${item.vodId}` : '';
  return item.videoId || '';
}

function getSavedResumeTime(videoId) {
  const p = store.watchProgress?.[videoId];
  if (!p || !p.time || p.time < 5) return 0;
  if (p.duration > 0 && p.time >= Math.max(p.duration - 10, p.duration * 0.95)) return 0;
  return p.time;
}

function tvResumeOverlayHtml(id) {
  if (!id) return '';
  const p = store.watchProgress?.[id];
  const pct = p?.duration > 0 ? Math.min(100, Math.round((p.time / p.duration) * 100)) : 0;
  const resume = getSavedResumeTime(id);
  if (!resume && pct <= 0) return '';
  return `${resume ? `<span class="thumb-badge" style="left:8px;right:auto;background:rgba(220,38,38,0.9)">Resume ${fmtTime(resume)}</span>` : ''}${pct > 0 ? `<div class="tv-prog-track"><div class="tv-prog-fill" style="width:${pct}%"></div></div>` : ''}`;
}

let lastExitTapAt = 0;
let jsApiMsgHandler = null;
function destroyWatchMedia() {
  clearTimeout(hudTimer);
  if (jsApiMsgHandler) { window.removeEventListener('message', jsApiMsgHandler); jsApiMsgHandler = null; }
  const ctl = state.playerCtl;
  const progKey = getProgressKey(state.watchItem, state.watchSource);
  if (ctl && progKey && ctl.getTime() >= 3) {
    saveWatchProgress(progKey, ctl.getTime(), ctl.getDuration() || state.watchItem.durationSec || 0);
  }
  state.playerCtl = null;
  state.scrubPreview = null;
  const v = document.getElementById('tv-video');
  const sa = document.getElementById('tv-sync-audio');
  if (hls) { try { hls.destroy(); } catch {} hls = null; }
  if (chatWs) { try { chatWs.close(); } catch {} chatWs = null; }
  if (sa) { try { sa.pause(); sa.removeAttribute('src'); sa.load(); sa.remove(); } catch {} }
  if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} }
}
function closeWatch() {
  destroyWatchMedia(); state.watchOpen = false;
  const ov = document.getElementById('tv-watch-overlay');
  ov.classList.remove('open'); ov.innerHTML = '';
  window.__ctRefreshKeepAwake?.();
  setTimeout(() => { if (!lastFocused || !setFocus(lastFocused, true)) restoreFocus(); }, 50);
}
function bumpHud(video) {
  const hud = document.getElementById('tv-hud'); if (!hud) return;
  hud.classList.remove('hidden'); state.hudVisible = true;
  clearTimeout(hudTimer);
  if (video && !video.paused) hudTimer = setTimeout(() => { hud.classList.add('hidden'); state.hudVisible = false; }, 4000);
}

async function openYtVideo(videoId, title = '', channel = '') {
  lastFocused = getFocused(); destroyWatchMedia();
  stopTvShortIframe();
  pauseAllTvMusic();
  state.watchOpen = true; state.watchSource = 'yt'; state.infoOpen = false;
  window.__ctRefreshKeepAwake?.();
  const ov = document.getElementById('tv-watch-overlay'); ov.classList.add('open');
  ov.innerHTML = `<div class="tv-player-area" style="display:flex;align-items:center;justify-content:center"><div class="tv-loading"><div class="tv-spinner"></div>Extracting clean ad-free stream...</div></div>`;
  const isGeneric = (x, bad) => !x || bad.includes(String(x).trim().toLowerCase());
  const cleanTitle = !isGeneric(title, ['youtube video', 'video', 'youtube']) ? title : '';
  const cleanCh = !isGeneric(channel, ['youtube', 'shorts']) ? channel : '';
  try {
    const [stream, segs, meta] = await Promise.all([
      ytGetStream(videoId),
      store.sponsorBlock ? getSponsorSegments(videoId) : Promise.resolve([]),
      ytGetWatchMeta(videoId).catch(() => null)
    ]);
    sbSegs = segs || []; sbSkipped = new Set();
    const realTitle = meta?.title || cleanTitle || (!isGeneric(stream.title, ['youtube video']) ? stream.title : 'Video');
    const realChannel = meta?.channel || cleanCh || (!isGeneric(stream.channel, ['youtube']) ? stream.channel : 'Creator');
    const realChId = meta?.channelId || stream.channelId || '';
    store.history = [{ videoId, title: realTitle, channel: realChannel, channelId: realChId, thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` }, ...store.history.filter((h) => h.videoId !== videoId)].slice(0, 120); saveStore();
    const resumeSec = !stream.isLive ? getSavedResumeTime(videoId) : 0;
    const patchedEmbed = stream.mode === 'jsapi'
      ? buildJsApiEmbedUrl(videoId, resumeSec, store.showSubtitles === true)
      : stream.embedUrl && resumeSec > 0 && !/[?&]start=/.test(stream.embedUrl)
        ? `${stream.embedUrl}${stream.embedUrl.includes('?') ? '&' : '?'}start=${resumeSec}`
        : stream.embedUrl;
    state.watchItem = {
      ...stream, embedUrl: patchedEmbed, resumeSec, title: realTitle, channel: realChannel, channelId: realChId,
      avatar: meta?.avatar || stream.avatar || '',
      subscribersText: meta?.subscribersText || '',
      viewsText: meta?.viewsText || '',
      dateText: meta?.dateText || '',
      description: meta?.description || '',
      channelBio: '',
      comments: [],
      commentsLoading: Boolean(meta?.commentsToken)
    };
    state.watchQIdx = 0; renderWatch();
    // Delay comments & channel bio slightly so the first frames of video decode smoothly
    setTimeout(() => {
      if (state.watchItem?.videoId !== videoId) return;
      if (meta?.commentsToken) {
        ytGetComments(meta.commentsToken).then((res) => {
          if (state.watchItem?.videoId !== videoId) return;
          const list = Array.isArray(res) ? res : (res?.comments || []);
          state.watchItem.comments = list;
          state.watchItem.commentsNextToken = Array.isArray(res) ? null : (res?.nextToken || null);
          state.watchItem.commentsLoading = false;
          updateTvCommentsDom(videoId);
        });
      }
      if (realChId) {
        ytGetChannel(realChId, 'videos').then((ch) => {
          if (state.watchItem?.videoId !== videoId || !ch?.description) return;
          state.watchItem.channelBio = ch.description;
          const b = document.getElementById('tv-bio-wrap');
          if (b) { b.style.display = 'block'; b.innerHTML = `<h4>About ${esc(realChannel)}</h4>${esc(ch.description.slice(0, 420))}${ch.description.length > 420 ? '…' : ''}`; }
        }).catch(() => {});
      }
    }, 850);
  } catch (e) { toast(e.message); closeWatch(); }
}

async function openTwitchChannel(login) {
  if (!login) return;
  if (state.watchOpen) closeWatch();
  switchTab('channel', true);
  const pane = document.getElementById('pane-channel');
  const goBackTab = () => { if (state.tabStack.length) switchTab(state.tabStack.pop(), true, false); else switchTab('twitch', true); };
  pane.innerHTML = `<div class="chips-row"><button type="button" class="chip tv-focusable" id="tvtch-back">← Back</button><button type="button" class="chip tv-focusable" id="tvtch-home">Home</button></div><div class="tv-loading"><div class="tv-spinner"></div>Loading Twitch profile...</div>`;
  pane.querySelector('#tvtch-back').onclick = goBackTab;
  pane.querySelector('#tvtch-home').onclick = () => switchTab('home', true);
  try {
    const ch = await twitchGetChannel(login);
    const isFol = store.twitchFollows.some((f) => f.login === ch.login);
    pane.innerHTML = `
      <div class="chips-row">
        <button type="button" class="chip tv-focusable" id="tvtch-back">← Back</button>
        <button type="button" class="chip tv-focusable" id="tvtch-home">Home</button>
      </div>
      <section class="tv-ch-hero" style="border-color:rgba(145,71,255,0.38)">
        <div class="tv-ch-banner">${ch.banner ? `<img src="${esc(ch.banner)}" alt="" referrerpolicy="no-referrer">` : ''}</div>
        <div class="tv-ch-body">
          <div class="tv-ch-left">
            <span class="tv-ch-big-av" style="background:linear-gradient(135deg,#9147ff,#5c16c5)">${esc(ch.displayName.charAt(0).toUpperCase())}${ch.avatar ? `<img src="${esc(ch.avatar)}" alt="">` : ''}</span>
            <div style="min-width:0">
              <h1 class="tv-ch-name">${esc(ch.displayName)} ${ch.isLive ? '<span class="thumb-badge live-pill" style="position:static;margin-left:8px;vertical-align:middle">LIVE</span>' : ''}</h1>
              <div class="tv-ch-meta">${[`@${ch.login}`, ch.followersText].filter(Boolean).map(esc).join(' · ')}</div>
            </div>
          </div>
          <button type="button" class="tv-sub-pill tv-focusable ${isFol ? 'subbed' : ''}" id="tvtch-follow-btn" style="${isFol ? '' : 'background:#9147ff;border-color:#9147ff'}">${isFol ? 'Following ✓' : '+ Follow'}</button>
        </div>
        ${ch.bio ? `<div class="ch-bio-text tv-focusable" tabindex="0">${esc(ch.bio)}</div>` : ''}
      </section>
      ${ch.isLive && ch.stream ? `
        <div class="tv-sec-title" style="margin-top:0">Live Now</div>
        <button type="button" class="video-card tw-card tv-focusable" id="tvtch-watch-live" style="max-width:460px;margin-bottom:18px">
          <div class="thumb"><img src="${esc(ch.stream.thumbnail)}" alt=""><div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div><span class="thumb-badge live-pill">LIVE</span></div>
          <div class="video-info"><div style="min-width:0;flex:1"><h3 class="video-title">${esc(ch.stream.title)}</h3><div class="video-meta">${[ch.stream.game, ch.stream.viewersText].filter(Boolean).map(esc).join(' · ')}</div></div></div>
        </button>` : ''}
      ${ch.vods.length ? `<div class="tv-sec-title">Past Streams / VODs (${ch.vods.length})</div><div class="video-grid">${ch.vods.map((v) => {
        const vp = store.watchProgress?.[`twvod:${v.id}`];
        const vpct = vp?.duration > 0 ? Math.min(100, Math.round((vp.time / vp.duration) * 100)) : 0;
        const vres = getSavedResumeTime(`twvod:${v.id}`);
        return `<button type="button" class="video-card tw-card tv-focusable" data-tw-vod="${esc(v.id)}" data-tw-vt="${esc(v.title)}" data-tw-vth="${esc(v.thumbnail)}" data-tw-vd="${esc(v.durationSec || 0)}" data-tw-vv="${esc(v.views)}"><div class="thumb"><img src="${esc(v.thumbnail)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div><span class="thumb-badge" style="left:8px;right:auto;background:rgba(145,71,255,0.88)">${vres ? `Resume ${fmtTime(vres)}` : 'VOD'}</span>${v.duration ? `<span class="thumb-badge">${esc(v.duration)}</span>` : ''}${vpct > 0 ? `<div class="tv-prog-track"><div class="tv-prog-fill" style="width:${vpct}%"></div></div>` : ''}</div><div class="video-info"><div style="min-width:0;flex:1"><h3 class="video-title">${esc(v.title)}</h3><div class="video-meta">${esc(v.views)} · Watch ad-free</div></div></div></button>`;
      }).join('')}</div>` : `<div style="color:var(--ct-text-dim);padding:12px 0">No saved past streams available for this channel.</div>`}
    `;
    hideBrokenImgs(pane);
    pane.querySelector('#tvtch-back').onclick = goBackTab;
    pane.querySelector('#tvtch-home').onclick = () => switchTab('home', true);
    pane.querySelector('#tvtch-watch-live')?.addEventListener('click', () => openTwitchStream(ch.login));
    pane.querySelectorAll('[data-tw-vod]').forEach((b) => b.onclick = () => openTwitchVod(b.dataset.twVod, {
      login: ch.login,
      displayName: ch.displayName,
      avatar: ch.avatar,
      title: b.dataset.twVt,
      thumbnail: b.dataset.twVth,
      durationSec: Number(b.dataset.twVd) || 0,
      views: b.dataset.twVv
    }));
    pane.querySelector('#tvtch-follow-btn').onclick = (e) => {
      const idx = store.twitchFollows.findIndex((f) => f.login === ch.login);
      if (idx >= 0) store.twitchFollows.splice(idx, 1);
      else store.twitchFollows.unshift({ login: ch.login, displayName: ch.displayName, avatar: ch.avatar });
      saveStore(); renderSidebarTwitch();
      const now = idx < 0;
      e.currentTarget.classList.toggle('subbed', now);
      e.currentTarget.style.background = now ? '' : '#9147ff';
      e.currentTarget.style.borderColor = now ? '' : '#9147ff';
      e.currentTarget.textContent = now ? 'Following ✓' : '+ Follow';
      toast(now ? `Following ${ch.displayName}!` : `Unfollowed ${ch.displayName}`);
    };
    setTimeout(() => focusFirst(pane), 40);
  } catch (e) {
    toast(e.message);
    pane.innerHTML = `<div class="chips-row"><button type="button" class="chip tv-focusable" id="tvtch-back">← Back</button></div><div class="tv-loading">${esc(e.message)}</div>`;
    pane.querySelector('#tvtch-back').onclick = goBackTab;
  }
}

async function openTwitchVod(vodIdOrUrl, fallback = {}) {
  lastFocused = getFocused(); destroyWatchMedia();
  stopTvShortIframe();
  pauseAllTvMusic();
  state.watchOpen = true; state.watchSource = 'twitch'; state.chatOpen = false;
  window.__ctRefreshKeepAwake?.();
  const ov = document.getElementById('tv-watch-overlay'); ov.classList.add('open');
  ov.innerHTML = `<div class="tv-player-area" style="display:flex;align-items:center;justify-content:center"><div class="tv-loading"><div class="tv-spinner"></div>Loading ad-free past stream...</div></div>`;
  try {
    const vodItem = await twitchGetVod(vodIdOrUrl, fallback);
    vodItem.resumeSec = getSavedResumeTime(`twvod:${vodItem.vodId}`);
    state.watchItem = vodItem;
    state.watchQIdx = 0; state.adsStripped = 0; renderWatch();
  } catch (e) {
    ov.innerHTML = `<div class="tv-player-area" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:30px;text-align:center"><div style="font-size:1.1rem;font-weight:700">Could not load this past stream</div><div style="color:var(--ct-text-muted);max-width:520px">${esc(e?.message || 'VOD unavailable')}</div><button type="button" class="chip primary tv-focusable" id="tvw-err-back">← Back</button></div>`;
    const b = ov.querySelector('#tvw-err-back');
    if (b) { b.onclick = closeWatch; setFocus(b, false); }
  }
}

async function openTwitchStream(login) {
  lastFocused = getFocused(); destroyWatchMedia();
  stopTvShortIframe();
  pauseAllTvMusic();
  state.watchOpen = true; state.watchSource = 'twitch'; state.chatOpen = store.showChat;
  window.__ctRefreshKeepAwake?.();
  const ov = document.getElementById('tv-watch-overlay'); ov.classList.add('open');
  ov.innerHTML = `<div class="tv-player-area" style="display:flex;align-items:center;justify-content:center"><div class="tv-loading"><div class="tv-spinner"></div>Connecting ad-free Twitch stream...</div></div>`;
  try {
    state.watchItem = await twitchGetStream(login);
    state.watchQIdx = 0; state.adsStripped = 0; renderWatch();
  } catch (e) { toast(e.message); closeWatch(); }
}

function connectChat(login) {
  const list = document.getElementById('tv-chat-list'), st = document.getElementById('tv-chat-status');
  try {
    const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443'); chatWs = ws;
    ws.onopen = () => {
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws.send(`NICK justinfan${Math.floor(10000 + Math.random() * 89999)}`);
      ws.send(`JOIN #${login.toLowerCase()}`);
      if (st) st.textContent = 'Live';
    };
    ws.onmessage = (ev) => {
      for (const line of String(ev.data || '').split('\r\n')) {
        if (line.startsWith('PING')) { ws.send(line.replace('PING', 'PONG')); continue; }
        if (!line.includes('PRIVMSG')) continue;
        let tags = {}, rest = line;
        if (rest.startsWith('@')) {
          const sp = rest.indexOf(' ');
          for (const p of rest.slice(1, sp).split(';')) { const eq = p.indexOf('='); if (eq >= 0) tags[p.slice(0, eq)] = p.slice(eq + 1); }
          rest = rest.slice(sp + 1);
        }
        const m = rest.match(/:([^!]+)![^\s]+ PRIVMSG #[^\s]+ :(.*)/);
        if (!m || !list) continue;
        const b = tags.badges || '';
        const bHtml = b.includes('broadcaster/') ? '<span class="tv-chat-badge broadcaster">HOST</span>'
          : b.includes('moderator/') ? '<span class="tv-chat-badge mod">MOD</span>'
          : b.includes('subscriber/') ? '<span class="tv-chat-badge sub">SUB</span>' : '';
        const d = document.createElement('div');
        d.innerHTML = `${bHtml}<strong style="color:${esc(tags.color || '#a970ff')}">${esc(tags['display-name'] || m[1])}:</strong> ${esc(m[2])}`;
        list.appendChild(d);
        while (list.children.length > 90) list.removeChild(list.firstElementChild);
        list.scrollTop = list.scrollHeight;
      }
    };
  } catch { if (st) st.textContent = 'Offline'; }
}

function updateTvCommentsDom(videoId) {
  const box = document.getElementById('tv-comments-wrap');
  const head = document.getElementById('tv-comments-head');
  if (!box || !state.watchItem || state.watchItem.videoId !== videoId) return;
  const cmts = state.watchItem.comments || [];
  const nextTok = state.watchItem.commentsNextToken || null;
  if (head) head.textContent = `Comments${cmts.length ? ` (${cmts.length}${nextTok ? '+' : ''})` : ''}`;
  box.innerHTML = cmts.length
    ? cmts.map((c) => `<div class="tv-comment-item tv-focusable" tabindex="0"><strong>${esc(c.author)}</strong><span style="color:var(--ct-text-dim);font-size:0.75rem">${esc(c.time)}</span><div style="margin-top:3px;color:var(--ct-text-muted)">${esc(c.text)}</div></div>`).join('')
      + (nextTok ? `<button type="button" class="chip primary tv-focusable" id="tv-comments-more" style="align-self:center;margin:6px 0">Load More Comments</button>` : '')
    : '<div style="color:var(--ct-text-dim);font-size:0.84rem">No comments available.</div>';
  const moreBtn = document.getElementById('tv-comments-more');
  const scroller = document.querySelector('#tv-info-panel .tv-info-scroll');
  const loadMore = async () => {
    const tok = state.watchItem?.commentsNextToken;
    if (!tok || state.watchItem.commentsFetchingMore) return;
    state.watchItem.commentsFetchingMore = true;
    if (moreBtn) { moreBtn.disabled = true; moreBtn.textContent = 'Loading...'; }
    try {
      const res = await ytGetComments(tok);
      if (state.watchItem?.videoId !== videoId) return;
      const fresh = Array.isArray(res) ? res : (res?.comments || []);
      state.watchItem.comments = [...(state.watchItem.comments || []), ...fresh];
      state.watchItem.commentsNextToken = Array.isArray(res) ? null : (res?.nextToken || null);
    } finally {
      if (state.watchItem?.videoId === videoId) {
        state.watchItem.commentsFetchingMore = false;
        updateTvCommentsDom(videoId);
      }
    }
  };
  moreBtn?.addEventListener('click', loadMore);
  if (scroller && !scroller.dataset.cBound) {
    scroller.dataset.cBound = '1';
    scroller.addEventListener('scroll', () => {
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 140) loadMore();
    }, { passive: true });
  }
}

function renderWatch() {
  const ov = document.getElementById('tv-watch-overlay');
  const s = state.watchItem; if (!s) return;
  const isTw = state.watchSource === 'twitch';
  const isJsApi = s.mode === 'jsapi';
  const activeQ = s.qualities?.[state.watchQIdx] || s.qualities?.[0];
  const isFol = isTw && store.twitchFollows.some((f) => f.login === s.login);
  const dur = s.durationSec || 1;
  const sbHtml = !s.isLive ? sbSegs.map((seg) => {
    const l = Math.max(0, Math.min(100, (seg.start / dur) * 100));
    const w = Math.max(0.6, Math.min(100 - l, ((seg.end - seg.start) / dur) * 100));
    return `<div class="scrub-sponsor" style="left:${l.toFixed(2)}%;width:${w.toFixed(2)}%;background:${SB_COLORS[seg.label] || '#22c55e'}"></div>`;
  }).join('') : '';

  ov.innerHTML = `
    <div class="tv-player-area">
      ${isJsApi
        ? `<iframe id="tv-yt-iframe" src="${esc(s.embedUrl)}" referrerpolicy="strict-origin-when-cross-origin" style="pointer-events:none;border:0;width:100%;height:100%;background:#000" allowfullscreen allow="autoplay; encrypted-media; picture-in-picture"></iframe><div class="tv-jsapi-mask" id="tv-jsapi-mask"></div><div class="tv-jsapi-top-strip show" id="tv-jsapi-top"></div>`
        : s.mode === 'embed'
          ? `<iframe src="${esc(s.embedUrl)}" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen allow="autoplay; encrypted-media"></iframe>`
          : `<video id="tv-video" poster="${esc(s.thumbnail)}" playsinline autoplay></video>`}
      ${s.mode !== 'embed' ? `<div class="tv-buf-ov show" id="tv-buf-ov"><div class="tv-spinner"></div><span>${isTw ? (s.isVod ? 'Loading past stream...' : 'Loading stream...') : 'Loading video...'}</span></div>` : ''}
      <div class="tv-hud" id="tv-hud">
        <div class="tv-hud-top">
          <div>
            <div class="page-nav-bar" style="flex-wrap:wrap">
              <button type="button" class="page-nav-btn tv-focusable" id="tvw-back">${ICONS.back}<span>Back</span></button>
              <button type="button" class="page-nav-btn tv-focusable" id="tvw-home">${ICONS.home}<span>Home</span></button>
              <span class="tw-badge-adfree" id="tv-ad-badge">${ICONS.shield}<span>${isTw ? (s.isVod ? 'VOD Ad-Free' : 'Ad-Free Active') : s.mode === 'embed' ? 'Privacy Embed' : isJsApi ? `Overlay · ${esc(activeQ?.label || 'HD')}` : `Ad-Free · ${esc(activeQ?.label || 'Direct')}`}</span></span>
              ${s.mode === 'embed' && !isTw ? `
                <button type="button" class="page-nav-btn tv-focusable" id="tvw-info">${state.infoOpen ? 'Hide Info' : 'Info & Comments'}</button>
                <button type="button" class="page-nav-btn tv-focusable" id="tvw-save">${store.watchLater.some((w) => w.videoId === s.videoId) ? 'Saved ✓' : 'Watch Later'}</button>
                ${(s.channelId || s.channel) ? `<button type="button" class="page-nav-btn tv-focusable" id="tvw-channel">Channel</button>` : ''}
                ${s.channelId ? `<button type="button" class="page-nav-btn tv-focusable" id="tvw-sub" style="${isSubscribed(s.channelId) ? '' : 'background:var(--ct-accent);border-color:var(--ct-accent)'}">${isSubscribed(s.channelId) ? 'Subscribed ✓' : 'Subscribe'}</button>` : ''}
              ` : ''}
            </div>
            <h2 class="tv-hud-title">${esc(s.title)}</h2>
            <div class="tv-hud-sub">${esc(isTw ? `${s.displayName} · ${s.viewersText}` : [s.channel, s.subscribersText, s.viewsText, s.dateText].filter(Boolean).join(' · '))}</div>
          </div>
        </div>
        ${s.mode !== 'embed' ? `<div class="player-controls">
          <div class="scrub-track tv-focusable" id="tv-scrub-btn" tabindex="0" role="slider" aria-label="Seek timeline">${sbHtml}<div class="scrub-fill ${isTw ? 'tw' : ''}" id="tv-fill" style="width:${s.isLive ? '100%' : '0%'}"></div><div class="scrub-knob" id="tv-knob" style="left:${s.isLive ? '100%' : '0%'}"></div><div class="scrub-tip" id="tv-scrub-tip">0:00</div></div>
          <div class="ctrl-row">
            <div class="ctrl-left">
              <button type="button" class="p-btn tv-focusable" id="tvw-play"><span>Loading...</span></button>
              <button type="button" class="p-btn tv-focusable" id="tvw-r30">${ICONS.rew}<span>30s</span></button>
              <button type="button" class="p-btn tv-focusable" id="tvw-r10">${ICONS.rew}<span>10s</span></button>
              <button type="button" class="p-btn tv-focusable" id="tvw-f10"><span>10s</span>${ICONS.fwd}</button>
              <button type="button" class="p-btn tv-focusable" id="tvw-mute">${ICONS.vol}</button>
              <button type="button" class="p-btn tv-focusable" id="tvw-cc" style="opacity:${store.showSubtitles === true ? '1' : '0.55'};${store.showSubtitles === true ? 'border-color:var(--ct-accent);' : ''}">CC</button>
              ${s.isLive ? `<button type="button" class="p-btn live-pill tv-focusable" id="tvw-live">● LIVE</button>` : `<span class="p-time" id="tvw-time">0:00</span>`}
            </div>
            <div class="ctrl-right">
              ${!isTw ? `<button type="button" class="p-btn tv-focusable" id="tvw-info">${state.infoOpen ? 'Hide Info' : 'Info & Comments'}</button>` : ''}
              ${!isTw ? `<button type="button" class="p-btn tv-focusable" id="tvw-save">${store.watchLater.some((w) => w.videoId === s.videoId) ? 'Saved ✓' : 'Watch Later'}</button>` : ''}
              ${!isTw && (s.channelId || s.channel) ? `<button type="button" class="p-btn tv-focusable" id="tvw-channel">Channel</button>` : ''}
              ${!isTw && s.channelId ? `<button type="button" class="p-btn ${isSubscribed(s.channelId) ? '' : 'tw'} tv-focusable" id="tvw-sub" style="${isSubscribed(s.channelId) ? '' : 'background:var(--ct-accent);border-color:var(--ct-accent)'}">${isSubscribed(s.channelId) ? 'Subscribed ✓' : 'Subscribe'}</button>` : ''}
              ${s.qualities?.length > 1 ? `<button type="button" class="p-btn tv-focusable" id="tvw-quality">Quality: ${esc(activeQ?.label || 'Auto')}</button>` : ''}
              ${isTw ? `<button type="button" class="p-btn tv-focusable" id="tvw-tw-prof">Profile</button>` : ''}
              ${isTw ? `<button type="button" class="p-btn ${isFol ? '' : 'tw'} tv-focusable" id="tvw-follow">${isFol ? 'Following ✓' : '+ Follow'}</button>` : ''}
              ${isTw && !s.isVod ? `<button type="button" class="p-btn tv-focusable" id="tvw-chat">${state.chatOpen ? 'Hide Chat' : 'Show Chat'}</button>` : ''}
            </div>
          </div>
          ${sbSegs.length ? `<div class="sb-legend"><span><i class="sb-dot" style="background:#22c55e"></i>Sponsor</span><span><i class="sb-dot" style="background:#f59e0b"></i>Self-Promo</span><span><i class="sb-dot" style="background:#06b6d4"></i>Intro</span><span><i class="sb-dot" style="background:#a855f7"></i>Outro</span></div>` : ''}
        </div>` : ''}
      </div>
    </div>
    ${!isTw ? `<aside class="tv-info-panel ${state.infoOpen ? '' : 'collapsed'}" id="tv-info-panel">
      <div class="lc-head"><span>Details &amp; Comments</span><button type="button" class="chip tv-focusable" id="tvw-info-x" style="padding:3px 10px;font-size:0.78rem">Close</button></div>
      <div class="tv-info-scroll">
        <div class="tv-info-block"><h4>Description</h4>${esc(s.description || 'No description provided.')}</div>
        <div class="tv-info-block" id="tv-bio-wrap" style="display:${s.channelBio ? 'block' : 'none'}">${s.channelBio ? `<h4>About ${esc(s.channel)}</h4>${esc(s.channelBio.slice(0, 420))}` : ''}</div>
        <h4 id="tv-comments-head" style="margin:4px 0 0;font-size:0.9rem">Comments${s.comments?.length ? ` (${s.comments.length}${s.commentsNextToken ? '+' : ''})` : ''}</h4>
        <div id="tv-comments-wrap" style="display:flex;flex-direction:column;gap:8px">${s.commentsLoading ? '<div style="color:var(--ct-text-dim);font-size:0.84rem">Loading comments...</div>' : ''}</div>
      </div>
    </aside>` : ''}
    ${isTw && !s.isVod ? `<aside class="live-chat-panel ${state.chatOpen ? '' : 'collapsed'}" id="tv-chat-panel"><div class="lc-head"><span><span class="live-chat-dot"></span>Twitch Chat</span><span id="tv-chat-status" style="color:var(--ct-text-dim);font-size:0.8rem">Connecting...</span></div><div class="lc-list" id="tv-chat-list"></div></aside>` : ''}
  `;

  ov.querySelector('#tvw-back').onclick = closeWatch;
  ov.querySelector('#tvw-home').onclick = () => { closeWatch(); switchTab('home', true); };
  ov.querySelector('#tvw-info')?.addEventListener('click', (e) => {
    state.infoOpen = !state.infoOpen;
    document.getElementById('tv-info-panel')?.classList.toggle('collapsed', !state.infoOpen);
    e.currentTarget.textContent = state.infoOpen ? 'Hide Info' : 'Info & Comments';
  });
  ov.querySelector('#tvw-info-x')?.addEventListener('click', () => {
    state.infoOpen = false;
    document.getElementById('tv-info-panel')?.classList.add('collapsed');
    const b = document.getElementById('tvw-info'); if (b) b.textContent = 'Info & Comments';
  });
  ov.querySelector('#tvw-save')?.addEventListener('click', (e) => {
    const idx = store.watchLater.findIndex((w) => w.videoId === s.videoId);
    if (idx >= 0) store.watchLater.splice(idx, 1);
    else store.watchLater.unshift({ videoId: s.videoId, title: s.title, channel: s.channel, channelId: s.channelId, thumbnail: s.thumbnail });
    saveStore();
    e.currentTarget.textContent = idx < 0 ? 'Saved ✓' : 'Watch Later';
    toast(idx < 0 ? 'Saved to Watch Later!' : 'Removed from Watch Later');
  });
  ov.querySelector('#tvw-channel')?.addEventListener('click', () => { if (!isTw) openChannelPage(s.channelId || s.channel, 'videos'); });
  ov.querySelector('#tvw-sub')?.addEventListener('click', (e) => {
    const now = toggleSub({ channelId: s.channelId, name: s.channel, avatar: s.avatar });
    e.currentTarget.style.background = now ? '' : 'var(--ct-accent)';
    e.currentTarget.style.borderColor = now ? '' : 'var(--ct-accent)';
    e.currentTarget.textContent = now ? 'Subscribed ✓' : 'Subscribe';
  });
  ov.querySelector('#tvw-quality')?.addEventListener('click', () => {
    if (!s.qualities?.length) return;
    const prevTime = state.playerCtl?.getTime?.() || document.getElementById('tv-video')?.currentTime || 0;
    state.watchQIdx = (state.watchQIdx + 1) % s.qualities.length;
    const nextQ = s.qualities[state.watchQIdx];
    toast(`Quality: ${nextQ.label}`);
    if (isJsApi && state.playerCtl?.setQuality) {
      state.playerCtl.setQuality(state.watchQIdx);
      const qb = document.getElementById('tvw-quality');
      if (qb) qb.textContent = `Quality: ${nextQ.label}`;
      const ab = document.getElementById('tv-ad-badge');
      if (ab) ab.innerHTML = `${ICONS.shield}<span>Overlay · ${esc(nextQ.label)}</span>`;
      return;
    }
    renderWatch();
    if (!s.isLive && prevTime > 1) {
      const nv = document.getElementById('tv-video');
      nv?.addEventListener('loadedmetadata', () => { try { nv.currentTime = prevTime; } catch {} }, { once: true });
    }
  });
  ov.querySelector('#tvw-tw-prof')?.addEventListener('click', () => openTwitchChannel(s.login));
  ov.querySelector('#tvw-follow')?.addEventListener('click', (e) => {
    const idx = store.twitchFollows.findIndex((f) => f.login === s.login);
    if (idx >= 0) store.twitchFollows.splice(idx, 1);
    else store.twitchFollows.unshift({ login: s.login, displayName: s.displayName, avatar: s.avatar });
    saveStore(); renderSidebarTwitch();
    e.currentTarget.classList.toggle('tw', idx >= 0);
    e.currentTarget.textContent = idx < 0 ? 'Following ✓' : '+ Follow';
    toast(idx < 0 ? `Following ${s.displayName}!` : `Unfollowed ${s.displayName}`);
  });
  ov.querySelector('#tvw-chat')?.addEventListener('click', (e) => {
    state.chatOpen = !state.chatOpen; store.showChat = state.chatOpen; saveStore();
    document.getElementById('tv-chat-panel')?.classList.toggle('collapsed', !state.chatOpen);
    e.currentTarget.textContent = state.chatOpen ? 'Hide Chat' : 'Show Chat';
  });

  if (!isTw && !s.commentsLoading) updateTvCommentsDom(s.videoId);
  if (s.mode === 'embed') { setFocus(ov.querySelector('#tvw-back'), false); return; }

  const fallbackToJsApi = (atTime = 0) => {
    if (isTw || s.mode === 'jsapi') return;
    toast('Switching to ClearTube Overlay stream...');
    state.watchItem = {
      ...s,
      mode: 'jsapi',
      resumeSec: Math.max(0, Math.floor(atTime || s.resumeSec || 0)),
      embedUrl: buildJsApiEmbedUrl(s.videoId, atTime || s.resumeSec || 0, store.showSubtitles === true),
      qualities: [
        { label: 'Auto', ytQ: 'default' },
        { label: '1080p', ytQ: 'hd1080' },
        { label: '720p', ytQ: 'hd720' },
        { label: '480p', ytQ: 'large' },
        { label: '360p', ytQ: 'medium' }
      ]
    };
    state.watchQIdx = 0;
    renderWatch();
  };

  let curTime = s.resumeSec || 0;
  let totalDur = s.durationSec || 1;
  let paused = false;
  let muted = false;
  let lastSavedAt = 0;
  let ctl = null;
  let tvBuffering = true;
  const tvBufEl = document.getElementById('tv-buf-ov');
  const setTvBuf = (on, label = '') => {
    tvBuffering = Boolean(on);
    tvBufEl?.classList.toggle('show', tvBuffering);
    if (tvBuffering && label && tvBufEl) {
      const sp = tvBufEl.querySelector('span');
      if (sp) sp.textContent = label;
    }
    const pb = document.getElementById('tvw-play');
    if (pb) {
      if (tvBuffering) {
        pb.innerHTML = '<span>Loading...</span>';
        pb.style.opacity = '0.7';
      } else {
        pb.innerHTML = `${paused ? ICONS.play : ICONS.pause}<span>${paused ? 'Play' : 'Pause'}</span>`;
        pb.style.opacity = '';
      }
    }
  };
  const syncDom = () => {
    const pb = document.getElementById('tvw-play');
    if (pb && !tvBuffering) pb.innerHTML = `${paused ? ICONS.play : ICONS.pause}<span>${paused ? 'Play' : 'Pause'}</span>`;
    const fill = document.getElementById('tv-fill'), knob = document.getElementById('tv-knob'), tip = document.getElementById('tv-scrub-tip');
    let pct = 100;
    if (s.isLive) {
      const vEl = document.getElementById('tv-video');
      const has = vEl?.seekable?.length > 0;
      const st = has ? vEl.seekable.start(0) : 0, en = has ? vEl.seekable.end(vEl.seekable.length - 1) : (curTime || 1);
      pct = Math.max(0, Math.min(100, ((curTime - st) / Math.max(1, en - st)) * 100));
      const lb = document.getElementById('tvw-live'), behind = Math.max(0, en - curTime);
      if (lb) { lb.classList.toggle('behind', behind > 22); lb.textContent = behind > 22 ? `-${fmtTime(behind)} · GO LIVE` : '● LIVE'; }
    } else {
      const d = Math.max(1, totalDur || s.durationSec || 1);
      pct = Math.max(0, Math.min(100, (curTime / d) * 100));
      const tm = document.getElementById('tvw-time'); if (tm) tm.textContent = `${fmtTime(curTime)} / ${fmtTime(d)}`;
      if (store.sponsorBlock && !paused && ctl) {
        for (const seg of sbSegs) {
          if (curTime >= seg.start && curTime < seg.end - 0.5 && !sbSkipped.has(seg.uuid)) {
            sbSkipped.add(seg.uuid); ctl.seekTo(seg.end); toast(`Skipped ${seg.label}`);
          }
        }
      }
    }
    if (state.scrubPreview == null) {
      if (fill) fill.style.width = `${pct}%`;
      if (knob) knob.style.left = `${pct}%`;
      if (tip) {
        tip.style.left = `${Math.max(9, Math.min(91, pct))}%`;
        tip.textContent = s.isLive ? 'LIVE · ← / → rewind' : `${fmtTime(curTime)} · ← / → slide, OK jump`;
      }
    }
  };
  const fakeVid = { get paused() { return paused; } };

  if (isJsApi) {
    const iframe = document.getElementById('tv-yt-iframe');
    const maskEl = document.getElementById('tv-jsapi-mask');
    const topStrip = document.getElementById('tv-jsapi-top');
    let topStripTimer = null;
    const flashTopStrip = (ms = 2400) => {
      if (!topStrip) return;
      topStrip.classList.add('show');
      clearTimeout(topStripTimer);
      topStripTimer = setTimeout(() => { if (!paused) topStrip.classList.remove('show'); }, ms);
    };
    const updateMask = (pState) => {
      if (!maskEl) return;
      maskEl.classList.toggle('ended', pState === 0);
      maskEl.classList.toggle('paused', pState === 2 || pState === -1);
      if (pState === 1) flashTopStrip(1400);
      else topStrip?.classList.add('show');
    };
    flashTopStrip(2800);
    const ytCmd = (func, args = []) => {
      try {
        iframe?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
      } catch {}
    };
    const applySubs = (on) => {
      if (on) {
        ytCmd('loadModule', ['captions']);
        ytCmd('setOption', ['captions', 'track', { languageCode: 'en' }]);
      } else {
        ytCmd('setOption', ['captions', 'track', {}]);
        ytCmd('unloadModule', ['captions']);
        ytCmd('unloadModule', ['cc']);
      }
    };
    let gotInfoDelivery = false;
    let subsClearedOnce = false;
    const sendListen = (isRetry = false) => {
      if (isRetry && gotInfoDelivery) return;
      try {
        iframe?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
      } catch {}
    };
    iframe?.addEventListener('load', () => {
      sendListen(false);
      setTimeout(() => sendListen(true), 700);
      setTimeout(() => sendListen(true), 1600);
    });
    if (jsApiMsgHandler) window.removeEventListener('message', jsApiMsgHandler);
    let jsapiResumed = !(s.resumeSec > 2);
    jsApiMsgHandler = (ev) => {
      if (!ev?.data) return;
      let msg = null;
      try { msg = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.event === 'infoDelivery' && msg.info) {
        gotInfoDelivery = true;
        if (Number.isFinite(msg.info.currentTime)) curTime = msg.info.currentTime;
        if (Number.isFinite(msg.info.duration) && msg.info.duration > 0) totalDur = msg.info.duration;
        if (typeof msg.info.playerState === 'number') {
          paused = msg.info.playerState === 2 || msg.info.playerState === 0 || msg.info.playerState === -1;
          updateMask(msg.info.playerState);
          if (msg.info.playerState === 3 || msg.info.playerState === -1) {
            setTvBuf(true, 'Buffering...');
          } else if (msg.info.playerState === 1 || msg.info.playerState === 2 || msg.info.playerState === 0) {
            setTvBuf(false);
          }
          if (msg.info.playerState === 1) {
            if (!subsClearedOnce) {
              subsClearedOnce = true;
              if (store.showSubtitles !== true) applySubs(false);
            }
            if (!jsapiResumed && s.resumeSec > 2) {
              if (curTime < s.resumeSec - 4) ytCmd('seekTo', [s.resumeSec, true]);
              jsapiResumed = true;
              toast(`Resumed at ${fmtTime(s.resumeSec)}`);
            }
          }
          if (msg.info.playerState === 0 && !s.isLive && s.videoId && store.watchProgress?.[s.videoId]) {
            delete store.watchProgress[s.videoId];
            saveStore();
          }
        }
        if (typeof msg.info.muted === 'boolean') muted = msg.info.muted;
        syncDom();
        if (!s.isLive && jsapiResumed && Date.now() - lastSavedAt > 4000 && curTime > 3) {
          lastSavedAt = Date.now();
          saveWatchProgress(s.videoId, curTime, totalDur);
        }
      }
    };
    window.addEventListener('message', jsApiMsgHandler);
    ctl = {
      getTime: () => curTime,
      getDuration: () => totalDur,
      isPaused: () => paused,
      play: () => { ytCmd('playVideo'); paused = false; updateMask(1); syncDom(); bumpHud(fakeVid); },
      pause: () => { ytCmd('pauseVideo'); paused = true; updateMask(2); syncDom(); bumpHud(fakeVid); saveWatchProgress(s.videoId, curTime, totalDur); },
      toggle: () => { if (paused) ctl.play(); else ctl.pause(); },
      seekTo: (sec) => {
        const d = Math.max(1, totalDur || s.durationSec || sec + 10);
        curTime = Math.max(0, Math.min(d, sec));
        ytCmd('seekTo', [curTime, true]);
        flashTopStrip(2200);
        syncDom();
        bumpHud(fakeVid);
      },
      seekBy: (d) => ctl.seekTo(curTime + d),
      setMuted: (m) => { muted = !!m; ytCmd(muted ? 'mute' : 'unMute'); },
      isMuted: () => muted,
      setSubtitles: (on) => applySubs(!!on),
      setQuality: (idx) => { const q = s.qualities?.[idx]?.ytQ || 'default'; ytCmd('setPlaybackQuality', [q]); }
    };
    state.playerCtl = ctl;
    syncDom();
  } else {
    if (!activeQ?.videoUrl) { fallbackToJsApi(0); return; }
    const video = document.getElementById('tv-video');
    let syncAudio = null;
    if (activeQ.isAdaptive && activeQ.audioUrl) {
      syncAudio = document.createElement('audio');
      syncAudio.id = 'tv-sync-audio';
      syncAudio.src = activeQ.audioUrl;
      syncAudio.preload = 'auto';
      syncAudio.style.display = 'none';
      ov.querySelector('.tv-player-area')?.appendChild(syncAudio);
      video.muted = true;
      let lastAlignAt = 0;
      let playStartedAt = 0;
      const alignAudio = (force = false) => {
        if (!syncAudio) return;
        const now = Date.now();
        if (!force && (now - playStartedAt < 900 || now - lastAlignAt < 1800)) return;
        const threshold = force ? 0.25 : 0.4;
        if (Math.abs(syncAudio.currentTime - video.currentTime) > threshold) {
          lastAlignAt = now;
          try { syncAudio.currentTime = video.currentTime; } catch {}
        }
      };
      video.addEventListener('play', () => { playStartedAt = Date.now(); alignAudio(true); syncAudio?.play().catch(() => {}); });
      video.addEventListener('playing', () => { if (Date.now() - playStartedAt > 1200) alignAudio(false); syncAudio?.play().catch(() => {}); });
      video.addEventListener('pause', () => syncAudio?.pause());
      video.addEventListener('waiting', () => syncAudio?.pause());
      video.addEventListener('ended', () => syncAudio?.pause());
      video.addEventListener('seeked', () => { alignAudio(true); if (!video.paused) syncAudio?.play().catch(() => {}); });
      video.addEventListener('ratechange', () => { if (syncAudio) syncAudio.playbackRate = video.playbackRate; });
      video.addEventListener('timeupdate', () => { if (!video.paused) alignAudio(false); });
      syncAudio.addEventListener('error', () => { if (!isTw) fallbackToJsApi(video.currentTime); });
    }
    let triedNative = false;
    let triedHls = false;
    let hlsNetErrs = 0;
    let hlsMediaErrs = 0;
    const canNativeHls = Boolean(activeQ.isHls && video.canPlayType?.('application/vnd.apple.mpegurl'));

    const startNativeSrc = () => {
      triedNative = true;
      if (hls) { try { hls.destroy(); } catch {} hls = null; }
      video.src = activeQ.videoUrl;
      video.load();
      video.play().catch(() => { paused = true; syncDom(); });
    };

    const startHlsJs = () => {
      if (!activeQ.isHls || !window.Hls?.isSupported()) {
        if (!triedNative) startNativeSrc();
        return;
      }
      triedHls = true;
      hlsNetErrs = 0;
      hlsMediaErrs = 0;
      const cfg = store.ecoMode
        ? { enableWorker: false, lowLatencyMode: false, startFragPrefetch: true, maxBufferHole: 0.5, abrEwmaDefaultEstimate: 800000, maxBufferLength: 12, maxMaxBufferLength: 20, backBufferLength: 60, maxBufferSize: 16 * 1000 * 1000, capLevelToPlayerSize: true }
        : { enableWorker: true, lowLatencyMode: false, startFragPrefetch: true, maxBufferHole: 0.5, abrEwmaDefaultEstimate: 2500000, maxBufferLength: 20, maxMaxBufferLength: 40, backBufferLength: 300, maxBufferSize: 35 * 1000 * 1000, capLevelToPlayerSize: true };
      if (isTw && !s.isVod && window.Hls.DefaultConfig?.loader) {
        const BaseLoader = window.Hls.DefaultConfig.loader;
        cfg.loader = class AdStripLoader extends BaseLoader {
          load(ctx, config, cbs) {
            const orig = cbs.onSuccess;
            cbs.onSuccess = (resp, stats, c, net) => {
              if (typeof resp?.data === 'string' && resp.data.includes('#EXTM3U')) {
                const cleaned = stripTwitchAdLines(resp.data);
                resp.data = cleaned.text;
                if (cleaned.stripped > 0) {
                  state.adsStripped += cleaned.stripped;
                  const b = document.getElementById('tv-ad-badge');
                  if (b) b.innerHTML = `${ICONS.shield}<span>Ad-Free · ${state.adsStripped} blocked</span>`;
                }
              }
              orig(resp, stats, c, net);
            };
            super.load(ctx, config, cbs);
          }
        };
      }
      hls = new window.Hls(cfg); hls.loadSource(activeQ.videoUrl); hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => { paused = true; syncDom(); }));
      hls.on(window.Hls.Events.ERROR, (_ev, data) => {
        if (!data?.fatal) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && hlsNetErrs < 2) {
          hlsNetErrs += 1;
          try { hls.startLoad(); } catch {}
        } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && hlsMediaErrs < 2) {
          hlsMediaErrs += 1;
          try { hls.recoverMediaError(); } catch {}
        } else {
          try { hls.destroy(); } catch {}
          hls = null;
          if (!triedNative) startNativeSrc();
          else toast(isTw ? 'Could not play this VOD — try another quality.' : 'Playback error.');
        }
      });
    };

    if (isTw && s.isVod && canNativeHls) startNativeSrc();
    else if (activeQ.isHls && window.Hls?.isSupported()) startHlsJs();
    else startNativeSrc();

    video.addEventListener('error', () => {
      if (!isTw) { fallbackToJsApi(video.currentTime); return; }
      if (hls) return;
      if (!triedHls && activeQ.isHls && window.Hls?.isSupported()) {
        setTvBuf(true, 'Retrying stream...');
        startHlsJs();
      } else {
        setTvBuf(false);
        toast('Could not play this Twitch video — try another quality.');
      }
    });
    const progKey = getProgressKey(s, state.watchSource);
    let directResumed = !(progKey && s.resumeSec > 2);
    let resumeSeekSent = false;
    let resumeToastShown = false;
    if (progKey && s.resumeSec > 2) {
      const applyResume = () => {
        if (!resumeSeekSent && video.currentTime < s.resumeSec - 2) {
          resumeSeekSent = true;
          try {
            video.currentTime = s.resumeSec;
            if (!resumeToastShown) { resumeToastShown = true; toast(`Resumed at ${fmtTime(s.resumeSec)}`); }
          } catch {}
        }
        if (resumeSeekSent || video.currentTime >= s.resumeSec - 2) directResumed = true;
      };
      if (video.readyState >= 1) applyResume();
      video.addEventListener('loadedmetadata', applyResume);
      video.addEventListener('canplay', applyResume, { once: true });
    }
    video.addEventListener('loadstart', () => setTvBuf(true, isTw && s.isVod ? 'Loading past stream...' : 'Loading stream...'));
    video.addEventListener('waiting', () => setTvBuf(true, 'Buffering...'));
    video.addEventListener('stalled', () => { if (!video.paused && !video.ended) setTvBuf(true, 'Buffering...'); });
    video.addEventListener('seeking', () => setTvBuf(true, 'Seeking...'));
    video.addEventListener('playing', () => { paused = false; setTvBuf(false); syncDom(); bumpHud(fakeVid); });
    video.addEventListener('seeked', () => { if (!video.paused || video.readyState >= 3) setTvBuf(false); });
    video.addEventListener('timeupdate', () => {
      curTime = video.currentTime;
      totalDur = video.duration || s.durationSec || totalDur;
      paused = video.paused;
      if (tvBuffering && !video.paused && video.readyState >= 3 && curTime > 0) setTvBuf(false);
      syncDom();
      if (progKey && directResumed && Date.now() - lastSavedAt > 4000 && curTime > 3) {
        lastSavedAt = Date.now();
        saveWatchProgress(progKey, curTime, totalDur);
      }
    });
    video.addEventListener('play', () => { paused = false; if (video.readyState < 3) setTvBuf(true, 'Buffering...'); syncDom(); bumpHud(fakeVid); });
    video.addEventListener('pause', () => {
      paused = true; setTvBuf(false); syncDom(); bumpHud(fakeVid);
      if (progKey && directResumed && video.currentTime > 3) saveWatchProgress(progKey, video.currentTime, video.duration || s.durationSec || 0);
    });
    video.addEventListener('ended', () => {
      setTvBuf(false);
      if (progKey && store.watchProgress?.[progKey]) { delete store.watchProgress[progKey]; saveStore(); }
    });
    const applyVideoSubs = (on) => {
      try {
        const tracks = video.textTracks;
        if (tracks) {
          let shown = false;
          for (let i = 0; i < tracks.length; i++) {
            if (on && !shown && (tracks[i].kind === 'subtitles' || tracks[i].kind === 'captions')) {
              tracks[i].mode = 'showing';
              shown = true;
            } else {
              tracks[i].mode = 'disabled';
            }
          }
        }
        if (hls && hls.subtitleTracks?.length) hls.subtitleTrack = on ? 0 : -1;
      } catch {}
    };
    applyVideoSubs(store.showSubtitles === true);
    video.addEventListener('loadedmetadata', () => applyVideoSubs(store.showSubtitles === true));
    video.textTracks?.addEventListener?.('addtrack', () => applyVideoSubs(store.showSubtitles === true));
    ctl = {
      getTime: () => video.currentTime || 0,
      getDuration: () => video.duration || s.durationSec || 1,
      isPaused: () => video.paused,
      play: () => { video.play().catch(() => {}); bumpHud(fakeVid); },
      pause: () => { video.pause(); bumpHud(fakeVid); },
      toggle: () => { if (video.paused) ctl.play(); else ctl.pause(); },
      seekTo: (sec) => {
        const st = video.seekable?.length ? video.seekable.start(0) : 0;
        const en = video.seekable?.length ? video.seekable.end(video.seekable.length - 1) - 0.5 : (video.duration || s.durationSec || sec + 10);
        try { video.currentTime = Math.max(st, Math.min(en, sec)); } catch {}
        curTime = video.currentTime || sec;
        syncDom();
        bumpHud(fakeVid);
      },
      seekBy: (d) => ctl.seekTo((video.currentTime || 0) + d),
      setMuted: (m) => {
        muted = !!m;
        if (syncAudio) syncAudio.muted = muted;
        else video.muted = muted;
      },
      isMuted: () => (syncAudio ? syncAudio.muted : video.muted),
      setSubtitles: (on) => applyVideoSubs(!!on),
      setQuality: null
    };
    state.playerCtl = ctl;
    syncDom();
    ov.querySelector('#tvw-live')?.addEventListener('click', () => {
      if (video.seekable?.length) { video.currentTime = Math.max(0, video.seekable.end(video.seekable.length - 1) - 1); video.play().catch(() => {}); }
      bumpHud(fakeVid);
    });
    if (isTw && !s.isVod && state.chatOpen) connectChat(s.login);
  }

  ov.querySelector('#tvw-play').onclick = () => ctl?.toggle();
  ov.querySelector('#tvw-r30').onclick = () => ctl?.seekBy(-30);
  ov.querySelector('#tvw-r10').onclick = () => ctl?.seekBy(-10);
  ov.querySelector('#tvw-f10').onclick = () => ctl?.seekBy(10);
  ov.querySelector('#tvw-mute').onclick = (e) => {
    const nm = !ctl?.isMuted();
    ctl?.setMuted(nm);
    e.currentTarget.innerHTML = nm ? ICONS.mute : ICONS.vol;
    bumpHud(fakeVid);
  };
  ov.querySelector('#tvw-cc')?.addEventListener('click', (e) => {
    store.showSubtitles = store.showSubtitles !== true;
    saveStore();
    ctl?.setSubtitles?.(store.showSubtitles);
    e.currentTarget.style.opacity = store.showSubtitles ? '1' : '0.55';
    e.currentTarget.style.borderColor = store.showSubtitles ? 'var(--ct-accent)' : '';
    toast(store.showSubtitles ? 'Subtitles ON' : 'Subtitles OFF');
    bumpHud(fakeVid);
  });

  // Drag + touch scrub on the timeline bar (also D-pad focusable via #tv-scrub-btn!)
  const tvScrub = ov.querySelector('#tv-scrub-btn');
  if (tvScrub) {
    let scrubbing = false;
    const scrubTv = (clientX, commit = false) => {
      const rect = tvScrub.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const fill = document.getElementById('tv-fill');
      const knob = document.getElementById('tv-knob');
      if (fill) fill.style.width = `${pct * 100}%`;
      if (knob) knob.style.left = `${pct * 100}%`;
      const vEl = document.getElementById('tv-video');
      const target = s.isLive && vEl?.seekable?.length
        ? vEl.seekable.start(0) + pct * Math.max(1, vEl.seekable.end(vEl.seekable.length - 1) - vEl.seekable.start(0))
        : pct * Math.max(1, ctl?.getDuration?.() || s.durationSec || 1);
      if (commit) ctl?.seekTo(target);
      bumpHud(fakeVid);
    };
    tvScrub.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); scrubbing = true; tvScrub.setPointerCapture?.(ev.pointerId); scrubTv(ev.clientX, false); });
    tvScrub.addEventListener('pointermove', (ev) => { if (!scrubbing) return; ev.stopPropagation(); scrubTv(ev.clientX, false); });
    const endTvScrub = (ev) => { if (!scrubbing) return; ev.stopPropagation(); scrubbing = false; tvScrub.releasePointerCapture?.(ev.pointerId); scrubTv(ev.clientX, true); };
    tvScrub.addEventListener('pointerup', endTvScrub);
    tvScrub.addEventListener('pointercancel', endTvScrub);
  }
  setFocus(ov.querySelector('#tvw-play'), false);
  bumpHud(fakeVid);
}

// ---------------- SUBSCRIPTIONS TAB ----------------
let tvSubsObs = null;

function attachTvSubsObs() {
  if (tvSubsObs) { tvSubsObs.disconnect(); tvSubsObs = null; }
  const sent = document.getElementById('tvs-sentinel');
  if (!sent || !(state.subsCursors || []).length || state.tab !== 'subs') return;
  tvSubsObs = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && state.tab === 'subs') loadMoreSubsFeed();
  }, { root: document.getElementById('tv-stage-scroll'), rootMargin: '650px' });
  tvSubsObs.observe(sent);
}

async function loadSubsFeed() {
  if (!(store.subscriptions || []).length) { toast('Subscribe to a channel or import first!'); return; }
  state.subsFeedLoading = true;
  if (state.tab === 'subs') renderSubscriptions();
  try {
    const res = await fetchSubscribedFeed(store.subscriptions, 10);
    state.subsFeed = Array.isArray(res) ? res : (res?.items || []);
    state.subsCursors = Array.isArray(res) ? [] : (res?.cursors || []);
    let updated = false;
    for (const c of (state.subsCursors || [])) {
      if (!c.avatar) continue;
      const sub = (store.subscriptions || []).find((s) => s.channelId === c.channelId);
      if (sub && !sub.avatar) { sub.avatar = c.avatar; updated = true; }
    }
    if (updated) { saveStore(); renderSidebarSubs(); }
  } finally {
    state.subsFeedLoading = false;
    if (state.tab === 'subs') renderSubscriptions();
  }
}

async function loadMoreSubsFeed() {
  if (state.subsLoadingMore || !(state.subsCursors || []).length) return;
  state.subsLoadingMore = true;
  const btn = document.getElementById('tvs-more-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading older videos...'; }
  try {
    const seen = new Set((state.subsFeed || []).map((v) => v.videoId));
    const res = await fetchMoreSubscribedFeed(state.subsCursors, seen);
    state.subsCursors = res.cursors || [];
    if (res.items?.length) {
      state.subsFeed = [...(state.subsFeed || []), ...res.items];
      const grid = document.getElementById('tvs-feed-grid');
      if (grid) {
        const tmp = document.createElement('div');
        tmp.innerHTML = res.items.map(ytCardHtml).join('');
        while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
        bindYtCards(grid);
      }
    }
  } finally {
    state.subsLoadingMore = false;
    const foot = document.getElementById('tvs-more-wrap');
    if (foot) {
      foot.innerHTML = (state.subsCursors || []).length
        ? `<button type="button" class="chip tv-focusable" id="tvs-more-btn">Load Older Videos</button><div id="tvs-sentinel" style="height:2px"></div>`
        : `<span style="color:var(--ct-text-dim)">Reached the end (${state.subsFeed.length} videos loaded)</span>`;
      foot.querySelector('#tvs-more-btn')?.addEventListener('click', loadMoreSubsFeed);
    }
    attachTvSubsObs();
  }
}

function renderSubscriptions() {
  const pane = document.getElementById('pane-subs');
  if (!pane) return;
  const sp = store.subPrefs || { layout: 'grid', showChips: true, sort: 'latest' };
  let subs = [...(store.subscriptions || [])];
  let feed = [...(state.subsFeed || [])];
  if (sp.sort === 'name') {
    subs.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    feed.sort((a, b) => String(a.channel || '').localeCompare(String(b.channel || '')));
  }
  pane.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="hero-eyebrow">YouTube Subscriptions Only · FreeTube &amp; Takeout Ready</div>
        <h1>Your Subscriptions</h1>
        <p>Clean feed strictly from YouTube channels you subscribe to — customizable &amp; ad-free.</p>
      </div>
      <button type="button" class="chip primary tv-focusable" id="tvs-load-feed">↻ Refresh Feed</button>
    </section>
    <div class="chips-row">
      <button type="button" class="chip tv-focusable ${sp.layout === 'grid' ? 'active' : ''}" data-sp-lay="grid">Grid</button>
      <button type="button" class="chip tv-focusable ${sp.layout === 'list' ? 'active' : ''}" data-sp-lay="list">List</button>
      <button type="button" class="chip tv-focusable ${sp.sort === 'latest' ? 'active' : ''}" data-sp-sort="latest">Latest</button>
      <button type="button" class="chip tv-focusable ${sp.sort === 'name' ? 'active' : ''}" data-sp-sort="name">A–Z</button>
      <button type="button" class="chip tv-focusable ${sp.showChips !== false ? 'active' : ''}" id="tvsp-tog-chips">Channels Bar</button>
      <label class="tv-file-label primary tv-focusable" tabindex="0">Import CSV / FreeTube / OPML<input type="file" id="tvs-imp-csv" accept=".csv,.txt,.json,.db,.opml,.xml"></label>
    </div>
    <form class="tv-search-row" id="tvs-add-ch-form">
      <input type="text" class="tv-input tv-focusable" id="tvs-add-ch-inp" placeholder="Add YouTube channel by @handle or URL...">
      <button type="submit" class="chip primary tv-focusable" style="height:46px;padding:0 24px">Subscribe</button>
    </form>
    ${sp.showChips !== false ? (subs.length ? `<div class="tv-sub-strip">${subs.map((s) => `<button type="button" class="tv-sub-avatar-btn tv-focusable" data-sub-ch="${esc(s.channelId)}" title="${esc(s.name)}"><span class="tv-sub-ring">${esc((s.name || 'C').trim().charAt(0).toUpperCase())}${s.avatar ? `<img src="${esc(s.avatar)}" alt="" loading="lazy" decoding="async">` : ''}</span><span class="tv-sub-name">${esc(s.name)}</span></button>`).join('')}</div>` : `<div style="color:var(--ct-text-dim);margin-bottom:12px;font-size:0.9rem">Subscribe on any YouTube video/channel, or import Google Takeout CSV / FreeTube .db / .json / OPML above.</div>`) : ''}
    ${state.subsFeedLoading && !feed.length ? `<div class="tv-loading"><div class="tv-spinner"></div>Refreshing latest uploads...</div>` : feed.length ? `<div class="tv-sec-title">${state.subsFeedLoading ? 'Refreshing...' : 'Latest Uploads'} (${feed.length})</div><div class="${sp.layout === 'list' ? 'tv-subs-list' : 'video-grid'}" id="tvs-feed-grid">${feed.map(ytCardHtml).join('')}</div><div id="tvs-more-wrap" style="text-align:center;padding:24px">${(state.subsCursors || []).length ? `<button type="button" class="chip tv-focusable" id="tvs-more-btn">Load Older Videos</button><div id="tvs-sentinel" style="height:2px"></div>` : `<span style="color:var(--ct-text-dim)">Showing ${feed.length} videos</span>`}</div>` : ''}
  `;
  const saveSP = (patch) => { store.subPrefs = { ...sp, ...patch }; saveStore(); renderSubscriptions(); };
  pane.querySelector('#tvs-load-feed')?.addEventListener('click', loadSubsFeed);
  pane.querySelectorAll('[data-sp-lay]').forEach((b) => b.onclick = () => saveSP({ layout: b.dataset.spLay }));
  pane.querySelectorAll('[data-sp-sort]').forEach((b) => b.onclick = () => saveSP({ sort: b.dataset.spSort }));
  pane.querySelector('#tvsp-tog-chips')?.addEventListener('click', () => saveSP({ showChips: sp.showChips === false }));
  pane.querySelector('#tvs-imp-csv')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const imported = parseAnySubsFile(await f.text(), f.name);
    const seen = new Set((store.subscriptions || []).map((s) => s.channelId));
    const fresh = imported.filter((s) => !seen.has(s.channelId));
    store.subscriptions = [...fresh, ...(store.subscriptions || [])];
    saveStore(); renderSidebarSubs(); toast(`Imported ${fresh.length} YouTube channels (${store.subscriptions.length} total)!`); renderSubscriptions();
  });
  pane.querySelector('#tvs-add-ch-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = pane.querySelector('#tvs-add-ch-inp')?.value?.trim(); if (!raw) return;
    try {
      const ch = await ytGetChannel(raw, 'videos');
      if (!isSubscribed(ch.channelId)) toggleSub(ch);
      else toast(`Already subscribed to ${ch.name}`);
      openChannelPage(ch.channelId, 'videos');
    } catch (err) { toast(err.message); }
  });
  pane.querySelectorAll('[data-sub-ch]').forEach((b) => b.onclick = () => openChannelPage(b.dataset.subCh, 'videos'));
  pane.querySelector('#tvs-more-btn')?.addEventListener('click', loadMoreSubsFeed);
  bindYtCards(pane);
  attachTvSubsObs();
}

// ---------------- LIBRARY (WATCH LATER & WATCH HISTORY) ----------------
function renderLibrary() {
  const pane = document.getElementById('pane-library');
  pane.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="hero-eyebrow">Your Library · Local Mode</div>
        <h1>Watch Later &amp; Watch History</h1>
        <p>Your saved videos and viewing history — 100% private on this device.</p>
      </div>
      <div class="chips-row" style="margin-bottom:0">
        <button type="button" class="chip primary tv-focusable" id="tvl-open-subs">Subscriptions</button>
        <button type="button" class="chip tv-focusable" id="tvl-open-set">⚙ Settings</button>
      </div>
    </section>
    <div class="tv-sec-title" style="margin-top:0">Watch Later (${store.watchLater.length})</div>
    ${store.watchLater.length ? `<div class="tv-hist-grid">${store.watchLater.map((v) => {
      const p = store.watchProgress?.[v.videoId];
      const pct = p?.duration > 0 ? Math.min(100, Math.round((p.time / p.duration) * 100)) : 0;
      const resume = getSavedResumeTime(v.videoId);
      return `<button type="button" class="video-card tv-focusable" data-yt-play="${esc(v.videoId)}" data-yt-t="${esc(v.title)}" data-yt-c="${esc(v.channel)}"><div class="tv-hist-thumb"><img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async"><div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div>${resume ? `<span class="thumb-badge">Resume ${fmtTime(resume)}</span>` : ''}${pct > 0 ? `<div class="tv-prog-track"><div class="tv-prog-fill" style="width:${pct}%"></div></div>` : ''}</div><div style="padding:2px 2px 0"><h3 class="video-title">${esc(v.title)}</h3><div class="video-meta">${esc(v.channel)}</div></div></button>`;
    }).join('')}</div>` : `<div style="color:var(--ct-text-dim);margin-bottom:14px;font-size:0.9rem">Saved Watch Later videos will appear here.</div>`}
    <div class="tv-sec-title">Watch History (${store.history.length})</div>
    <div class="chips-row">
      <label class="tv-file-label tv-focusable" tabindex="0">Import History (.json)<input type="file" id="tvl-imp-hist" accept=".json"></label>
      <button type="button" class="chip tv-focusable" id="tvl-clear-hist">Clear Watch History</button>
    </div>
    ${store.history.length ? `<div class="tv-hist-grid">${store.history.slice(0, 30).map((v) => {
      const p = store.watchProgress?.[v.videoId];
      const pct = p?.duration > 0 ? Math.min(100, Math.round((p.time / p.duration) * 100)) : 0;
      const resume = getSavedResumeTime(v.videoId);
      return `<button type="button" class="video-card tv-focusable" data-yt-play="${esc(v.videoId)}" data-yt-t="${esc(v.title)}" data-yt-c="${esc(v.channel)}"><div class="tv-hist-thumb"><img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async"><div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div>${resume ? `<span class="thumb-badge">Resume ${fmtTime(resume)}</span>` : ''}${pct > 0 ? `<div class="tv-prog-track"><div class="tv-prog-fill" style="width:${pct}%"></div></div>` : ''}</div><div style="padding:2px 2px 0"><h3 class="video-title">${esc(v.title)}</h3><div class="video-meta">${esc(v.channel)}</div></div></button>`;
    }).join('')}</div>` : `<div style="color:var(--ct-text-dim);font-size:0.9rem">Videos you watch appear here automatically with your saved timestamp.</div>`}
  `;
  pane.querySelector('#tvl-open-subs')?.addEventListener('click', () => switchTab('subs', true));
  pane.querySelector('#tvl-open-set')?.addEventListener('click', () => switchTab('settings', true));
  pane.querySelector('#tvl-clear-hist')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.dataset.arm !== '1') {
      btn.dataset.arm = '1';
      btn.textContent = 'Press OK Again to Clear';
      btn.style.background = '#dc2626'; btn.style.borderColor = '#dc2626'; btn.style.color = '#fff';
      setTimeout(() => {
        if (btn.dataset.arm === '1') {
          btn.dataset.arm = '0';
          btn.textContent = 'Clear Watch History';
          btn.style.background = ''; btn.style.borderColor = ''; btn.style.color = '';
        }
      }, 4000);
      return;
    }
    store.history = [];
    store.watchProgress = {};
    saveStore();
    renderLibrary();
    toast('Watch history & resume progress cleared!');
  });
  pane.querySelector('#tvl-imp-hist')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const imported = parseTakeoutHistoryJson(await f.text());
    const seen = new Set((store.history || []).map((h) => h.videoId));
    const fresh = imported.filter((h) => !seen.has(h.videoId));
    store.history = [...fresh, ...(store.history || [])].slice(0, 200);
    saveStore(); toast(`Imported ${fresh.length} watched videos! For You updated.`); renderLibrary();
  });
  bindYtCards(pane);
}

// ---------------- SETTINGS (THEME, LAYOUT, DISCOVERY & UPDATES) ----------------
function renderSettings() {
  const pane = document.getElementById('pane-settings');
  if (!pane) return;
  const interests = store.interests || [];
  const allTopics = [...new Set([...INTEREST_PRESETS, ...interests])];
  pane.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="hero-eyebrow">Settings · Customization Studio</div>
        <h1>Theme, Layout &amp; Discovery</h1>
        <p>Customize ClearTube TV's look, layout density, and what new videos show up on For You.</p>
      </div>
    </section>

    <div class="tv-set-card">
      <div class="tv-set-title">Theme Preset</div>
      <div class="chips-row" style="margin-bottom:4px">${THEMES.map((t) => `<button type="button" class="chip tv-focusable ${store.theme === t.id ? 'active' : ''}" data-th="${t.id}">${t.name}</button>`).join('')}</div>
      <div class="tv-set-title">Accent Color</div>
      <div class="tv-swatches">
        ${ACCENTS.map((c) => `<button type="button" class="tv-swatch tv-focusable ${(store.accent || '') === c ? 'active' : ''}" data-ac="${c}" style="background:${c || 'linear-gradient(135deg,#ff4558,#6366f1)'}" title="${c || 'Theme Default'}"></button>`).join('')}
      </div>
      <div class="tv-set-title">Corner Style</div>
      <div class="chips-row" style="margin-bottom:0">
        ${['sharp', 'rounded', 'soft'].map((x) => `<button type="button" class="chip tv-focusable ${(store.corners || 'rounded') === x ? 'active' : ''}" data-co="${x}">${x[0].toUpperCase() + x.slice(1)}</button>`).join('')}
      </div>
    </div>

    <div class="tv-set-card">
      <div class="tv-set-title">Layout</div>
      <div class="tv-set-sub">Grid Density (Home &amp; Search)</div>
      <div class="chips-row" style="margin-bottom:4px">
        <button type="button" class="chip tv-focusable ${store.density === 'cozy' ? 'active' : ''}" data-dn="cozy">Cozy (2 cols)</button>
        <button type="button" class="chip tv-focusable ${(store.density || 'balanced') === 'balanced' ? 'active' : ''}" data-dn="balanced">Balanced (3 cols)</button>
        <button type="button" class="chip tv-focusable ${store.density === 'compact' ? 'active' : ''}" data-dn="compact">Compact (4 cols)</button>
      </div>
      <div class="tv-set-sub">Card Style &amp; Banner</div>
      <div class="chips-row" style="margin-bottom:0">
        <button type="button" class="chip tv-focusable ${(store.cards || 'standard') === 'standard' ? 'active' : ''}" data-cd="standard">Standard Cards</button>
        <button type="button" class="chip tv-focusable ${store.cards === 'minimal' ? 'active' : ''}" data-cd="minimal">Minimal Cards</button>
        <button type="button" class="chip tv-focusable ${store.showHero !== false ? 'primary' : ''}" id="tvs-hero">Home Banner: ${store.showHero !== false ? 'ON' : 'OFF'}</button>
        <button type="button" class="chip tv-focusable ${store.showHomeShorts === true ? 'primary' : ''}" id="tvs-home-shorts">Shorts on Home: ${store.showHomeShorts === true ? 'ON' : 'OFF'}</button>
      </div>
    </div>

    <div class="tv-set-card">
      <div class="tv-set-title">For You Preferences (${interests.length})</div>
      <div class="tv-set-sub">Home randomly blends these topics, your watch/search history &amp; fresh discoveries outside your subscriptions!</div>
      <div class="chips-row" style="margin-bottom:4px">
        ${allTopics.map((t) => `<button type="button" class="chip tv-focusable ${interests.includes(t) ? 'active' : ''}" data-int="${esc(t)}">${esc(t)}</button>`).join('')}
      </div>
      <form class="tv-search-row" id="tvs-int-form" style="margin-bottom:4px">
        <input type="text" class="tv-input tv-focusable" id="tvs-int-inp" placeholder="Add custom topic (e.g. woodworking)...">
        <button type="submit" class="chip primary tv-focusable" style="height:46px;padding:0 24px">Add Topic</button>
      </form>
      <div class="chips-row" style="margin-bottom:0">
        <button type="button" class="chip primary tv-focusable" id="tvs-shuffle-go">↻ Generate Fresh For You Feed</button>
      </div>
    </div>

    <div class="tv-update-card ${state.updateInfo ? 'has-update' : ''}">
      <div class="tv-upd-row">
        <div>
          <div class="tv-upd-ver">ClearTube TV v${esc(state.localVersion)} <span style="color:var(--ct-text-dim);font-size:0.85rem">(build ${state.localVersionCode})</span></div>
          <div class="tv-upd-meta" id="tvl-upd-status">${esc(state.updateStatus || (state.latestVersion ? `Latest: v${state.latestVersion}` : 'Press Check for Updates to check GitHub Releases'))}${state.updateCheckedAt ? ` · Checked ${esc(state.updateCheckedAt)}` : ''}</div>
        </div>
        <span class="tv-upd-badge ${state.updateInfo ? 'new' : state.latestVersion ? 'ok' : ''}">${state.updateChecking ? 'Checking...' : state.updateInfo ? `v${esc(state.updateInfo.version)} Available` : state.latestVersion ? 'Up to date ✓' : 'Installed'}</span>
      </div>
      ${state.updatePct >= 0 ? `<div class="tv-upd-bar"><div id="tvl-upd-fill" style="width:${state.updatePct}%"></div></div>` : ''}
      <div class="chips-row" style="margin-bottom:0">
        <button type="button" class="chip tv-focusable" id="tvl-check-upd" ${state.updateChecking ? 'disabled' : ''}>${state.updateChecking ? 'Checking...' : 'Check for Updates'}</button>
        <button type="button" class="chip tv-focusable" id="tvl-whats-new">What's New</button>
        ${state.updateInfo ? `<button type="button" class="chip primary tv-focusable" id="tvl-install-upd">${state.updatePct >= 0 && state.updatePct < 100 ? `Downloading... ${state.updatePct}%` : `⬇ Download & Install v${esc(state.updateInfo.version)}`}</button>` : ''}
      </div>
    </div>

    <div class="tv-set-card">
      ${(() => {
        const ab = getAdblockStatus();
        const badgeCls = !ab.working ? 'new' : ab.status === 'fallback' ? 'warn' : 'ok';
        const badgeTxt = !ab.working ? 'Error' : ab.status === 'updating' ? 'Updating...' : ab.status === 'fallback' ? 'Fallback Active' : 'Working ✓';
        return `
          <div class="tv-upd-row">
            <div>
              <div class="tv-set-title">Ad-Blocker &amp; Protection</div>
              <div class="tv-upd-meta">Rules v${esc(ab.version)} · Auto-updates daily &amp; every 6h${ab.lastCheckedAt ? ` · Checked ${esc(ab.lastCheckedAt)}` : ''}</div>
            </div>
            <span class="tv-upd-badge ${badgeCls}">${badgeTxt}</span>
          </div>
          <div>
            <div class="tv-ab-row"><span><i class="tv-ab-dot ${ab.working ? '' : 'off'}"></i>Twitch HLS Ad-Filter</span><strong>${ab.working ? `Working${state.adsStripped ? ` (${state.adsStripped} blocked)` : ''}` : 'Error'}</strong></div>
            <div class="tv-ab-row"><span><i class="tv-ab-dot"></i>YouTube Privacy / Ad-Free</span><strong>Working (${ab.pipedCount} servers)</strong></div>
            <div class="tv-ab-row"><span><i class="tv-ab-dot ${store.sponsorBlock ? '' : 'warn'}"></i>SponsorBlock Auto-Skip</span><strong>${store.sponsorBlock ? 'Working' : 'Paused (OFF)'}</strong></div>
          </div>
          ${ab.lastError ? `<div style="color:#fbbf24;font-size:0.8rem">${esc(ab.lastError)} — built-in rules still protecting you.</div>` : ''}
        `;
      })()}
      <div class="chips-row" style="margin-bottom:0">
        <button type="button" class="chip primary tv-focusable" id="tvl-adblock">Update Rules Now</button>
        <button type="button" class="chip tv-focusable ${store.ecoMode ? 'primary' : ''}" id="tvl-eco">Firestick Eco: ${store.ecoMode ? 'ON' : 'OFF'}</button>
        <button type="button" class="chip tv-focusable ${store.sponsorBlock ? 'primary' : ''}" id="tvl-sb">SponsorBlock: ${store.sponsorBlock ? 'ON' : 'OFF'}</button>
        <button type="button" class="chip tv-focusable ${store.showSubtitles === true ? 'primary' : ''}" id="tvl-subs">Subtitles: ${store.showSubtitles === true ? 'ON' : 'OFF'}</button>
        <button type="button" class="chip tv-focusable" id="tvs-reset-layout">Reset Layout</button>
      </div>
    </div>

    <div class="tv-set-card">
      ${(() => {
        const cfg = getCloudConfig();
        const sess = getCloudSession();
        const configured = isCloudConfigured();
        if (sess) {
          return `
            <div class="tv-upd-row">
              <div>
                <div class="tv-set-title">ClearTube Account</div>
                <div class="tv-upd-meta">Signed in as <strong>${esc(sess.user.email)}</strong>${state.cloudLastSync ? ` · Synced ${esc(state.cloudLastSync)}` : ''}</div>
              </div>
              <span class="tv-upd-badge ok">Connected</span>
            </div>
            <div class="chips-row" style="margin-bottom:0">
              <button type="button" class="chip primary tv-focusable" id="tvcta-sync-now" ${state.cloudBusy ? 'disabled' : ''}>${state.cloudBusy ? 'Syncing...' : 'Sync Now'}</button>
              <button type="button" class="chip tv-focusable ${cfg.autoSync ? 'primary' : ''}" id="tvcta-auto-sync">Auto-Sync: ${cfg.autoSync ? 'ON' : 'OFF'}</button>
              <button type="button" class="chip tv-focusable" id="tvcta-signout">Sign Out</button>
            </div>`;
        }
        return `
          <div class="tv-upd-row">
            <div>
              <div class="tv-set-title">ClearTube Account (Cross-Device Sync)</div>
              <div class="tv-upd-meta">${configured ? 'Sign in to sync subs, Twitch follows, playlists, history &amp; settings across TV, Phone, iOS &amp; PC.' : 'Connect your free Supabase project once to enable cloud accounts across all devices.'}</div>
            </div>
            <span class="tv-upd-badge ${configured ? 'ok' : 'warn'}">${configured ? 'Ready' : 'Setup Needed'}</span>
          </div>
          ${configured ? `
            <form id="tvcta-auth-form" style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
              <div class="tv-search-row" style="margin:0"><input type="text" readonly data-tv-kbd="1" class="tv-input tv-focusable" id="tvcta-email" placeholder="Email address (press OK to type)" value="${esc(state.cloudDraftEmail || '')}"><button type="button" class="chip tv-focusable" id="tvcta-email-kbd" style="height:46px">⌨ Keys</button></div>
              <div class="tv-search-row" style="margin:0"><input type="password" readonly data-tv-kbd="1" class="tv-input tv-focusable" id="tvcta-pass" placeholder="Password (6+ characters, press OK)"><button type="button" class="chip tv-focusable" id="tvcta-pass-kbd" style="height:46px">⌨ Keys</button></div>
              <div class="chips-row" style="margin-bottom:0">
                <button type="submit" class="chip primary tv-focusable" id="tvcta-signin" ${state.cloudBusy ? 'disabled' : ''}>Sign In</button>
                <button type="button" class="chip tv-focusable" id="tvcta-signup" ${state.cloudBusy ? 'disabled' : ''}>Create Account</button>
                <button type="button" class="chip tv-focusable" id="tvcta-tog-setup">${state.cloudShowSetup ? 'Hide Server' : 'Server Settings'}</button>
              </div>
            </form>` : ''}
          ${!configured || state.cloudShowSetup ? `
            <form id="tvcta-cfg-form" style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
              <div class="tv-search-row" style="margin:0"><input type="text" readonly data-tv-kbd="1" class="tv-input tv-focusable" id="tvcta-url" placeholder="Supabase Project URL (https://xxxx.supabase.co)" value="${esc(cfg.url)}"><button type="button" class="chip tv-focusable" id="tvcta-url-kbd" style="height:46px">⌨ Keys</button></div>
              <div class="tv-search-row" style="margin:0"><input type="text" readonly data-tv-kbd="1" class="tv-input tv-focusable" id="tvcta-key" placeholder="Supabase public anon key" value="${esc(cfg.anonKey)}"><button type="button" class="chip tv-focusable" id="tvcta-key-kbd" style="height:46px">⌨ Keys</button></div>
              <div class="chips-row" style="margin-bottom:0"><button type="submit" class="chip primary tv-focusable">Save Server</button></div>
            </form>` : ''}`;
      })()}
    </div>

    <div class="tv-set-card">
      <div class="tv-upd-row">
        <div>
          <div class="tv-set-title">Backup &amp; Keep Data on Uninstall</div>
          <div class="tv-upd-meta">Auto-saves subs, history, progress, playlists &amp; settings to Downloads/ClearTube/cleartube-tv-backup.json</div>
        </div>
        <button type="button" class="chip tv-focusable ${store.autoBackup !== false ? 'primary' : ''}" id="tvs-auto-bak">${store.autoBackup !== false ? 'ON' : 'OFF'}</button>
      </div>
      <div class="chips-row" style="margin-bottom:0">
        <button type="button" class="chip primary tv-focusable" id="tvs-bak-now">Back Up Now</button>
        <label class="tv-file-label tv-focusable" tabindex="0">Restore Backup (.json)<input type="file" id="tvs-bak-restore" accept=".json"></label>
        <button type="button" class="chip tv-focusable" id="tvs-clear-hist">Clear Watch History (${store.history.length})</button>
        <button type="button" class="chip tv-focusable" id="tvs-bak-del">Delete Saved Backup</button>
      </div>
    </div>
  `;
  pane.querySelectorAll('[data-th]').forEach((b) => b.onclick = () => { store.theme = b.dataset.th; store.accent = ''; saveStore(); applyTheme(); renderSettings(); toast(`Theme: ${b.textContent}`); });
  pane.querySelectorAll('[data-ac]').forEach((b) => b.onclick = () => { store.accent = b.dataset.ac; saveStore(); applyTheme(); renderSettings(); });
  pane.querySelectorAll('[data-co]').forEach((b) => b.onclick = () => { store.corners = b.dataset.co; saveStore(); applyTheme(); renderSettings(); });
  pane.querySelectorAll('[data-dn]').forEach((b) => b.onclick = () => { store.density = b.dataset.dn; saveStore(); applyTheme(); renderSettings(); });
  pane.querySelectorAll('[data-cd]').forEach((b) => b.onclick = () => { store.cards = b.dataset.cd; saveStore(); applyTheme(); renderSettings(); });
  pane.querySelector('#tvs-hero')?.addEventListener('click', () => { store.showHero = store.showHero === false; saveStore(); applyTheme(); renderSettings(); });
  pane.querySelector('#tvs-home-shorts')?.addEventListener('click', () => {
    store.showHomeShorts = store.showHomeShorts !== true;
    saveStore(); renderSettings();
    toast(store.showHomeShorts ? 'Shorts ON for Home' : 'Shorts hidden from Home');
    loadHome(state.homeCat || 'All');
  });
  pane.querySelectorAll('[data-int]').forEach((b) => b.onclick = () => {
    const t = b.dataset.int;
    store.interests = interests.includes(t) ? interests.filter((x) => x !== t) : [...interests, t];
    saveStore(); renderSettings();
  });
  pane.querySelector('#tvs-int-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = pane.querySelector('#tvs-int-inp')?.value?.trim();
    if (!t) return;
    if (!interests.includes(t)) { store.interests = [...interests, t]; saveStore(); }
    toast(`Added "${t}" to For You!`); renderSettings();
  });
  pane.querySelector('#tvs-shuffle-go')?.addEventListener('click', () => { switchTab('home', true); loadHome('All'); });
  pane.querySelector('#tvl-check-upd')?.addEventListener('click', () => checkForUpdate(false));
  pane.querySelector('#tvl-whats-new')?.addEventListener('click', () => showTvWhatsNew(true));
  pane.querySelector('#tvl-install-upd')?.addEventListener('click', installAvailableUpdate);
  pane.querySelector('#tvl-adblock').onclick = async () => {
    const r = await syncAdblockRules();
    paintTvAdblockPill();
    toast(r.ok ? `Ad-Blocker rules updated (v${r.version})!` : `Using saved rules (v${r.version})`);
    renderSettings();
  };
  pane.querySelector('#tvl-eco').onclick = () => { store.ecoMode = !store.ecoMode; saveStore(); applyTheme(); renderSettings(); toast(store.ecoMode ? 'Firestick Eco Mode ON' : 'Balanced Mode ON'); };
  pane.querySelector('#tvl-sb').onclick = () => { store.sponsorBlock = !store.sponsorBlock; saveStore(); renderSettings(); };
  pane.querySelector('#tvl-subs')?.addEventListener('click', () => {
    store.showSubtitles = store.showSubtitles !== true;
    saveStore(); renderSettings();
    toast(store.showSubtitles ? 'Subtitles ON' : 'Subtitles OFF');
  });
  pane.querySelector('#tvcta-tog-setup')?.addEventListener('click', () => { state.cloudShowSetup = !state.cloudShowSetup; renderSettings(); });
  const bindKbdInp = (inpSel, btnSel, title) => {
    const inp = pane.querySelector(inpSel);
    const open = () => { if (inp) openTvKeyboard(inp, null, title); };
    inp?.addEventListener('click', open);
    pane.querySelector(btnSel)?.addEventListener('click', open);
  };
  bindKbdInp('#tvcta-email', '#tvcta-email-kbd', 'Email Address');
  bindKbdInp('#tvcta-pass', '#tvcta-pass-kbd', 'Password');
  bindKbdInp('#tvcta-url', '#tvcta-url-kbd', 'Supabase Project URL');
  bindKbdInp('#tvcta-key', '#tvcta-key-kbd', 'Supabase Public Anon Key');
  pane.querySelector('#tvcta-cfg-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = pane.querySelector('#tvcta-url')?.value?.trim() || '';
    const anonKey = pane.querySelector('#tvcta-key')?.value?.trim() || '';
    if (!url.startsWith('https://') || anonKey.length < 20) { toast('Enter a valid https:// Supabase URL and public anon key.'); return; }
    setCloudConfig({ url, anonKey });
    state.cloudShowSetup = false;
    toast('Cloud server saved! You can now Create Account or Sign In.');
    renderSettings();
  });
  pane.querySelector('#tvcta-auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = pane.querySelector('#tvcta-email')?.value?.trim() || '';
    const pass = pane.querySelector('#tvcta-pass')?.value || '';
    state.cloudDraftEmail = email;
    state.cloudBusy = true; renderSettings();
    try {
      await cloudSignIn(email, pass);
      state.cloudDraftEmail = '';
      toast('Signed in! Syncing your library...');
      await runCloudSync(true);
    } catch (err) { toast(err.message); }
    finally { state.cloudBusy = false; renderSettings(); }
  });
  pane.querySelector('#tvcta-signup')?.addEventListener('click', async () => {
    const email = pane.querySelector('#tvcta-email')?.value?.trim() || '';
    const pass = pane.querySelector('#tvcta-pass')?.value || '';
    state.cloudDraftEmail = email;
    state.cloudBusy = true; renderSettings();
    try {
      const r = await cloudSignUp(email, pass);
      if (r.needsConfirm) toast(r.message);
      else { state.cloudDraftEmail = ''; toast('Account created & signed in!'); await runCloudSync(true); }
    } catch (err) { toast(err.message); }
    finally { state.cloudBusy = false; renderSettings(); }
  });
  pane.querySelector('#tvcta-sync-now')?.addEventListener('click', () => runCloudSync(true));
  pane.querySelector('#tvcta-auto-sync')?.addEventListener('click', () => {
    const c = getCloudConfig(); setCloudConfig({ autoSync: !c.autoSync });
    toast(!c.autoSync ? 'Cloud Auto-Sync ON' : 'Cloud Auto-Sync OFF'); renderSettings();
  });
  pane.querySelector('#tvcta-signout')?.addEventListener('click', async () => {
    await cloudSignOut(); state.cloudLastSync = ''; toast('Signed out (local data kept safe).'); renderSettings();
  });
  pane.querySelector('#tvs-auto-bak')?.addEventListener('click', async () => {
    store.autoBackup = store.autoBackup === false;
    saveStore();
    if (store.autoBackup) { await writeBackupNow(true); }
    else { await deleteBackupNow(false); toast('Auto-backup OFF — uninstall backup deleted'); }
    renderSettings();
  });
  pane.querySelector('#tvs-bak-now')?.addEventListener('click', () => writeBackupNow(true));
  pane.querySelector('#tvs-bak-restore')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      const incoming = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      store = { ...defaultStore, ...incoming };
      saveStore(); applyTheme(); renderSidebarSubs(); renderSidebarTwitch(); renderSettings();
      toast('Backup restored! Subs, history & playlists loaded.');
    } catch { toast('Invalid backup JSON file'); }
  });
  pane.querySelector('#tvs-clear-hist')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.dataset.arm !== '1') {
      btn.dataset.arm = '1';
      btn.textContent = 'Press OK Again to Clear';
      btn.style.background = '#dc2626'; btn.style.borderColor = '#dc2626'; btn.style.color = '#fff';
      setTimeout(() => { if (btn.dataset.arm === '1') { btn.dataset.arm = '0'; renderSettings(); } }, 4000);
      return;
    }
    store.history = [];
    store.watchProgress = {};
    saveStore();
    renderSettings();
    toast('Watch history & resume progress cleared!');
  });
  pane.querySelector('#tvs-bak-del')?.addEventListener('click', () => deleteBackupNow(true));
  pane.querySelector('#tvs-reset-layout')?.addEventListener('click', () => {
    store.theme = 'obsidian'; store.accent = ''; store.corners = 'rounded'; store.density = 'balanced'; store.cards = 'standard'; store.showHero = true;
    saveStore(); applyTheme(); renderSettings(); toast('Layout reset to default');
  });
}

// ---------------- INIT ----------------
function init() {
  applyTheme();
  renderSidebarSubs();
  renderSidebarTwitch();
  document.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => switchTab(b.dataset.tab, true));
  document.getElementById('tb-home').onclick = () => switchTab('home', true);
  document.getElementById('tb-back').onclick = () => {
    if (state.watchOpen) closeWatch();
    else if (state.tabStack.length) switchTab(state.tabStack.pop(), true, false);
    else switchTab('home', true);
  };
  document.getElementById('tv-music-pill').onclick = () => { state.musicTab = 'now'; switchTab('music', true); renderMusic(); };

  let lastBackAt = 0;
  const handleTvBack = () => {
    const now = Date.now();
    if (now - lastBackAt < 180) return;
    lastBackAt = now;
    const kbd = document.getElementById('tv-kbd-modal');
    if (kbd && kbd.classList.contains('open')) { closeTvKeyboard(true); return; }
    const wn = document.getElementById('tv-whatsnew-modal');
    if (wn && wn.classList.contains('open')) {
      (wn.querySelector('#tv-updp-later') || wn.querySelector('#tv-ap-guest') || wn.querySelector('#tv-wn-close'))?.click();
      return;
    }
    if (state.watchOpen) { closeWatch(); return; }
    if (state.tabStack.length) { switchTab(state.tabStack.pop(), true, false); return; }
    if (state.tab !== 'home') { switchTab('home', true); return; }
    // On Home: require double-press Back within 2.2s to exit the app!
    if (now - lastExitTapAt < 2200) {
      if (window.Capacitor?.Plugins?.ClearTubeUpdater?.exitApp) {
        window.Capacitor.Plugins.ClearTubeUpdater.exitApp();
      } else {
        window.Capacitor?.Plugins?.App?.exitApp?.();
      }
      return;
    }
    lastExitTapAt = now;
    toast('Press Back again to exit ClearTube');
  };
  window.__ctOnBack = handleTvBack;

  let scrubStreak = 0;
  let lastScrubKeyAt = 0;
  const clearScrubPreview = () => {
    state.scrubPreview = null;
    scrubStreak = 0;
    document.getElementById('tv-scrub-btn')?.classList.remove('scrubbing');
  };
  installSpatialNav({
    isWatchOpen: () => state.watchOpen,
    onShortsArrow: (key, focusedEl) => {
      if (state.tab !== 'shorts' || !state.shortsVideos.length) return false;
      if (focusedEl?.id === 'tvs-stage-hit') {
        goTvShort(key === 'ArrowDown' ? 1 : -1);
        return true;
      }
      return false;
    },
    onWatchArrow: (key) => {
      const ctl = state.playerCtl; if (!ctl) return false;
      const focused = getFocused();
      // Smooth D-pad slider scrubbing with hold/tap acceleration + OK to jump!
      if (focused?.id === 'tv-scrub-btn') {
        const dur = Math.max(1, ctl.getDuration() || state.watchItem?.durationSec || 1);
        if (key === 'ArrowLeft' || key === 'ArrowRight') {
          const now = Date.now();
          if (now - lastScrubKeyAt < 340) scrubStreak = Math.min(scrubStreak + 1, 20);
          else scrubStreak = 0;
          lastScrubKeyAt = now;
          const pctStep = scrubStreak >= 10 ? 0.08 : scrubStreak >= 5 ? 0.05 : scrubStreak >= 2 ? 0.025 : 0.012;
          const secStep = Math.max(10, Math.round(dur * pctStep));
          const base = state.scrubPreview != null ? state.scrubPreview : ctl.getTime();
          const target = Math.max(0, Math.min(dur, base + (key === 'ArrowRight' ? secStep : -secStep)));
          state.scrubPreview = target;
          const pct = Math.max(0, Math.min(100, (target / dur) * 100));
          const bar = document.getElementById('tv-scrub-btn');
          const fill = document.getElementById('tv-fill');
          const knob = document.getElementById('tv-knob');
          const tip = document.getElementById('tv-scrub-tip');
          bar?.classList.add('scrubbing');
          if (fill) fill.style.width = `${pct}%`;
          if (knob) knob.style.left = `${pct}%`;
          if (tip) {
            tip.style.left = `${Math.max(9, Math.min(91, pct))}%`;
            tip.textContent = `${fmtTime(target)} / ${fmtTime(dur)} (${Math.round(pct)}%) · OK to jump`;
          }
          bumpHud({ get paused() { return true; } });
          return true;
        }
        if ((key === 'Enter' || key === ' ') && state.scrubPreview != null) {
          const goTo = state.scrubPreview;
          clearScrubPreview();
          ctl.seekTo(goTo);
          ctl.play();
          toast(`Jumped to ${fmtTime(goTo)}`);
          return true;
        }
        clearScrubPreview();
        bumpHud({ get paused() { return ctl.isPaused(); } });
        return false;
      }
      if (!state.hudVisible) {
        if (key === 'ArrowLeft') { ctl.seekBy(-10); toast('-10s'); return true; }
        if (key === 'ArrowRight') { ctl.seekBy(10); toast('+10s'); return true; }
        bumpHud({ get paused() { return ctl.isPaused(); } });
        setFocus(document.getElementById('tvw-play'), false);
        return true;
      }
      bumpHud({ get paused() { return ctl.isPaused(); } });
      return false;
    },
    onBack: handleTvBack,
    onMediaKey: (k) => {
      const ctl = state.playerCtl, a = document.getElementById('tv-audio-el');
      if (state.watchOpen && ctl) {
        if (k === 'MediaPlayPause') ctl.toggle();
        else if (k === 'MediaPlay') ctl.play();
        else if (k === 'MediaPause') ctl.pause();
        else if (k === 'MediaRewind') ctl.seekBy(-10);
        else if (k === 'MediaFastForward') ctl.seekBy(10);
      } else if (state.musicCur) {
        if (k === 'MediaPlayPause') toggleTvMusicPlayback();
        else if (k === 'MediaTrackNext') advanceTvMusicQueue(false);
        else if (k === 'MediaTrackPrevious') playMusic(state.musicQueue, (state.musicIdx - 1 + state.musicQueue.length) % state.musicQueue.length);
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && chatWs) { try { chatWs.close(); } catch {} chatWs = null; }
    else if (!document.hidden && state.watchOpen && state.watchSource === 'twitch' && state.chatOpen && state.watchItem?.login) connectChat(state.watchItem.login);
  });

  if (window.Capacitor?.Plugins?.App?.addListener) {
    window.Capacitor.Plugins.App.addListener('backButton', handleTvBack);
  }

  // Keep Google TV / Firestick awake while watching or for 30 min after last remote press
  let lastActivityAt = Date.now();
  let lastKeepOn = null;
  const TV_IDLE_MS = 30 * 60 * 1000;
  const isTvPlaying = () => {
    if (state.watchOpen) {
      const v = document.getElementById('tv-video');
      if (v) return !v.paused && !v.ended;
      // Custom jsapi / embed iframe player stays awake while open
      if (document.getElementById('tv-yt-iframe')) return true;
      return true;
    }
    if (state.tab === 'shorts' && document.getElementById('tv-short-iframe') && !tvShortPaused) return true;
    if (tvMusicMode === 'embed' && tvMusicIframe && !tvMusicEmbedPaused) return true;
    const a = document.getElementById('tv-audio-el');
    if (a && !a.paused && !a.ended) return true;
    return false;
  };
  const refreshTvKeepAwake = () => {
    const shouldStayOn = isTvPlaying() || (Date.now() - lastActivityAt) < TV_IDLE_MS;
    if (shouldStayOn === lastKeepOn) return;
    lastKeepOn = shouldStayOn;
    try { window.Capacitor?.Plugins?.ClearTubeUpdater?.setKeepScreenOn?.({ on: shouldStayOn }); } catch {}
  };
  window.__ctRefreshKeepAwake = () => { lastKeepOn = null; lastActivityAt = Date.now(); refreshTvKeepAwake(); };
  window.__ctMarkTvActive = () => { lastActivityAt = Date.now(); refreshTvKeepAwake(); };
  ['keydown', 'pointerdown', 'touchstart', 'wheel'].forEach((ev) => {
    document.addEventListener(ev, () => { lastActivityAt = Date.now(); if (lastKeepOn === false) refreshTvKeepAwake(); }, { passive: true });
  });
  refreshTvKeepAwake();
  setInterval(refreshTvKeepAwake, 60 * 1000);

  const tvAudio = document.getElementById('tv-audio-el');
  tvAudio?.addEventListener('ended', () => { if (tvMusicMode === 'audio') advanceTvMusicQueue(true); });
  tvAudio?.addEventListener('error', () => {
    if (tvMusicMode === 'audio' && state.musicCur && tvAudio.getAttribute('src')) {
      startTvMusicEmbed(state.musicCur, tvMusicPlayToken);
    }
  });
  setTimeout(() => document.getElementById('ct-intro')?.remove(), 1600);
  loadLocalVersion();
  setTimeout(() => showTvWhatsNew(false), 1650);
  tryAutoRestoreBackup().finally(() => {
    renderSidebarSubs();
    renderSidebarTwitch();
    loadHome('All');
    if (getCloudConfig().autoSync && getCloudSession()) runCloudSync(false);
  });
  const runAutoSync = async () => {
    await syncAdblockRules();
    paintTvAdblockPill();
    if (state.tab === 'settings') renderSettings();
  };
  setTimeout(() => { checkForUpdate(true); }, 1800);
  setTimeout(() => { runAutoSync(); }, 3500);
  setInterval(runAutoSync, 6 * 60 * 60 * 1000);
}

const TV_SEEN_VER_KEY = 'ct_tv_seen_ver_v1';
const TV_GUEST_VER_KEY = 'ct_tv_guest_ver_v1';
const TV_WHATS_NEW = {
  version: '2.3.24',
  headline: "What's New in ClearTube TV",
  added: [
    'Series tab on every YouTube channel (next to Videos, Shorts & Live) — browse all series/playlists with infinite scroll & full numbered episode viewer',
    'Loading spinner overlay on Twitch VODs, Twitch Live, and YouTube videos — shows Loading/Buffering instead of Play/Pause until playback actually begins',
    'Real vertical YouTube Shorts viewer on TV — press Up/Down arrows on the Short (or the ▲/▼ buttons) to scroll through Shorts effortlessly',
    'Faster, reliable song thumbnails — strips expiring links, skips referrer blocking, and auto-rescues slow/broken covers',
    'Clean SVG music player controls (Play, Pause, Prev, Next) matching the video player style',
    'Infinite scrolling restored on Home — keeps loading fresh videos as you scroll down',
    'Fixed scrolling back up on Twitch pages & profiles (D-pad Up stays inside the page so Following / Back / Follow are always reachable)',
    'Simplified Twitch stream cards — single clean Profile button under each stream to visit their channel & follow',
    'Redesigned Twitch Following — big horizontal avatar row, Live Now section & Recent Past Streams auto-sorted newest first',
    'Fixed Cloud Sync — playlists, songs, subs & history now merge safely across Tablet, Phone, iOS, TV & PC without overwriting',
    'Music Playlist End Mode — plays recommended songs after the last track, or toggle to Loop Playlist / Loop Song',
    'Subtitles / Captions toggle (OFF by default) — CC button right in the player & in Settings',
    'Resume anywhere — progress bars & Resume timestamps now appear on Home, Search, Channel pages, Subscriptions & Twitch VODs',
    'TV Keep-Awake — stays awake continuously while watching & for 30 min after last remote press',
    'Featured big channel cards in YouTube search results (avatar, verified badge, subscribers, bio & Subscribe button)',
    'Auto update check every time you open with an Update Now / Later popup',
    'First-launch Welcome screen — Sign In, Create Account, or Continue as Guest right on startup',
    'ClearTube Account & Cloud Sync — sync subs, Twitch follows, playlists, history, resume points & settings across TV, Phone & iOS',
    'Smooth D-pad timeline slider — press Up from Pause, hold Left/Right to glide to 50%, and press OK to jump',
    'Built-in D-pad Keys keyboard on YouTube, Music, Twitch & Account inputs',
    'Twitch old streams (VODs) ad-free + profile search for offline creators',
    '2-press Clear Watch History button in Library and Settings'
  ],
  fixed: [
    'Fixed Google TV startup crash so Home, tabs, Shorts, Music, Twitch & Settings all load and respond immediately',
    'Fixed invalid non-HTTPS origin parameter in YouTube embed URLs',
    'Fixed accent colors — tinted button fills, hero banners, active nav items, and glows now match the selected colorway instead of staying red',
    'Smoother video start — eliminated initial stutter caused by repeated startup seeks, main-thread HLS parsing, and background comment/channel loads',
    'Music playback fixed — automatic ad-free YouTube audio bridge fallback whenever direct audio streams are blocked',
    'Clicking Email / Password boxes directly now opens the built-in TV keyboard (no logo jump!)',
    'Pressing Search / Go / Enter on the keyboard submits search automatically (keeps Search button too)',
    'D-pad highlight stays on your button instead of jumping back to the top-left ClearTube logo',
    'Hovering over the search bar with the D-pad no longer auto-opens the keyboard — press OK to type',
    'TV Keys keyboard now includes @ / symbols, Shift case toggle, masked password dots & Back support',
    'Hardware Back button steps back one screen and asks to press Back again on Home before exiting',
    'YouTube "More on YouTube" & top link popups shielded inside our custom overlay player',
    'Removed cluttering + Sub button from YouTube cards & upgraded D-pad remote movement',
    'Live Twitch Following channels sorted first — press OK straight into the stream',
    'Fixed Firestick search keyboard & triple-layer data persistence across updates'
  ]
};

function showTvUpdatePopup() {
  if (!state.updateInfo || state.updatePromptDismissed) return;
  const modal = document.getElementById('tv-whatsnew-modal');
  if (!modal) return;
  if (modal.classList.contains('open')) {
    state.pendingUpdatePopup = true;
    return;
  }
  state.pendingUpdatePopup = false;
  const info = state.updateInfo;
  const prev = getFocused();
  modal.innerHTML = `
    <div class="tv-modal" style="max-width:560px;background:var(--ct-surface);border:1.5px solid var(--ct-border-strong);padding:26px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px">
        <div>
          <div class="hero-eyebrow" style="margin-bottom:2px">Update Available</div>
          <h2 style="margin:0;font-size:1.5rem">ClearTube TV v${esc(info.version)} is Ready</h2>
        </div>
        <span class="tv-upd-badge new">v${esc(info.version)}</span>
      </div>
      <p style="margin:0 0 14px;font-size:0.92rem;line-height:1.42;color:var(--ct-text-muted)">You're on <strong>v${esc(state.localVersion)}</strong>. Update now to get the latest fixes and features — or choose Later and update anytime in <strong>Settings</strong>.</p>
      <div class="tv-upd-progress" style="margin:0 0 8px"><div class="tv-upd-fill" id="tv-updp-fill" style="width:${Math.max(0, state.updatePct)}%"></div></div>
      <div id="tv-updp-status" style="font-size:0.84rem;color:var(--ct-text-dim);margin-bottom:16px">${esc(state.updateStatus || `Ready to download v${info.version}`)}</div>
      <div class="chips-row" style="margin:0;justify-content:stretch">
        <button type="button" class="chip primary tv-focusable" id="tv-updp-now" style="flex:1;justify-content:center;height:46px;font-size:0.98rem">Update Now</button>
        <button type="button" class="chip tv-focusable" id="tv-updp-later" style="flex:1;justify-content:center;height:46px;font-size:0.95rem">Later (in Settings)</button>
      </div>
    </div>`;
  const close = () => {
    state.updatePromptDismissed = true;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = '';
    if (prev) setTimeout(() => setFocus(prev, false), 40);
  };
  const nowBtn = modal.querySelector('#tv-updp-now');
  nowBtn.onclick = () => { installAvailableUpdate(); };
  modal.querySelector('#tv-updp-later').onclick = () => {
    close();
    toast('You can update anytime later in Settings.');
  };
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  setTimeout(() => setFocus(nowBtn, false), 50);
}

function showTvAuthPrompt(force = false) {
  if (!isCloudConfigured() || getCloudSession()) {
    if (state.pendingUpdatePopup) setTimeout(() => showTvUpdatePopup(), 120);
    return;
  }
  const ver = state.localVersion || TV_WHATS_NEW.version;
  if (!force && localStorage.getItem(TV_GUEST_VER_KEY) === ver) {
    if (state.pendingUpdatePopup) setTimeout(() => showTvUpdatePopup(), 120);
    return;
  }
  const modal = document.getElementById('tv-whatsnew-modal');
  if (!modal) return;
  const prev = getFocused();
  modal.innerHTML = `
    <div class="tv-modal" style="max-width:580px;background:var(--ct-surface);border:1.5px solid var(--ct-border-strong);padding:24px">
      <div class="hero-eyebrow" style="margin-bottom:4px">ClearTube Account · Optional Cloud Sync</div>
      <h2 style="margin:0 0 6px;font-size:1.45rem">Sign In or Create Account</h2>
      <p style="margin:0 0 14px;font-size:0.88rem;line-height:1.4;color:var(--ct-text-muted)">Sync your subscriptions, Twitch follows, playlists, history &amp; settings across your TV, Phone &amp; iPhone. You can always create an account later in <strong>Settings</strong>.</p>
      <form id="tv-ap-form" style="display:flex;flex-direction:column;gap:9px">
        <div class="tv-search-row" style="margin:0"><input type="text" readonly data-tv-kbd="1" class="tv-input tv-focusable" id="tv-ap-email" placeholder="Email address (press OK to type)"><button type="button" class="chip tv-focusable" id="tv-ap-email-kbd" style="height:46px">⌨ Keys</button></div>
        <div class="tv-search-row" style="margin:0"><input type="password" readonly data-tv-kbd="1" class="tv-input tv-focusable" id="tv-ap-pass" placeholder="Password (6+ characters, press OK)"><button type="button" class="chip tv-focusable" id="tv-ap-pass-kbd" style="height:46px">⌨ Keys</button></div>
        <div id="tv-ap-err" style="display:none;color:#fb7185;font-size:0.84rem"></div>
        <div class="chips-row" style="margin:6px 0 0;justify-content:stretch">
          <button type="submit" class="chip primary tv-focusable" id="tv-ap-signin" style="flex:1;justify-content:center;height:44px">Sign In</button>
          <button type="button" class="chip tv-focusable" id="tv-ap-signup" style="flex:1;justify-content:center;height:44px">Create Account</button>
        </div>
        <button type="button" class="chip tv-focusable" id="tv-ap-guest" style="width:100%;justify-content:center;height:42px">Continue as Guest</button>
      </form>
    </div>`;
  const close = (markGuest = false) => {
    if (markGuest) localStorage.setItem(TV_GUEST_VER_KEY, ver);
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = '';
    if (state.pendingUpdatePopup && !state.updatePromptDismissed) {
      setTimeout(() => showTvUpdatePopup(), 120);
      return;
    }
    if (prev) setTimeout(() => setFocus(prev, false), 40);
  };
  const showErr = (msg) => {
    const el = modal.querySelector('#tv-ap-err');
    if (el) { el.textContent = msg; el.style.display = msg ? 'block' : 'none'; }
  };
  const openApEmail = () => openTvKeyboard(modal.querySelector('#tv-ap-email'), null, 'Email Address');
  const openApPass = () => openTvKeyboard(modal.querySelector('#tv-ap-pass'), null, 'Password');
  modal.querySelector('#tv-ap-email').onclick = openApEmail;
  modal.querySelector('#tv-ap-email-kbd').onclick = openApEmail;
  modal.querySelector('#tv-ap-pass').onclick = openApPass;
  modal.querySelector('#tv-ap-pass-kbd').onclick = openApPass;
  modal.querySelector('#tv-ap-form').onsubmit = async (e) => {
    e.preventDefault(); showErr('');
    try {
      await cloudSignIn(modal.querySelector('#tv-ap-email').value.trim(), modal.querySelector('#tv-ap-pass').value);
      localStorage.setItem(TV_GUEST_VER_KEY, ver);
      close(false);
      toast('Signed in! Syncing your library...');
      await runCloudSync(true);
    } catch (err) { showErr(err.message); }
  };
  modal.querySelector('#tv-ap-signup').onclick = async () => {
    showErr('');
    try {
      const r = await cloudSignUp(modal.querySelector('#tv-ap-email').value.trim(), modal.querySelector('#tv-ap-pass').value);
      if (r.needsConfirm) { showErr(r.message); }
      else {
        localStorage.setItem(TV_GUEST_VER_KEY, ver);
        close(false);
        toast('Account created & signed in!');
        await runCloudSync(true);
      }
    } catch (err) { showErr(err.message); }
  };
  const gBtn = modal.querySelector('#tv-ap-guest');
  gBtn.onclick = () => {
    close(true);
    toast('Continuing as Guest — sign in anytime in Settings!');
  };
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  setTimeout(() => setFocus(gBtn, false), 50);
}

function showTvWhatsNew(force = false) {
  const ver = state.localVersion || TV_WHATS_NEW.version;
  if (!force && localStorage.getItem(TV_SEEN_VER_KEY) === ver) {
    showTvAuthPrompt(false);
    return;
  }
  const modal = document.getElementById('tv-whatsnew-modal');
  if (!modal) return;
  const prev = getFocused();
  modal.innerHTML = `
    <div class="tv-modal" style="max-width:600px;background:var(--ct-surface);border:1.5px solid var(--ct-border-strong);padding:24px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px">
        <div>
          <div class="hero-eyebrow" style="margin-bottom:2px">Updated to v${esc(ver)}</div>
          <h2 style="margin:0;font-size:1.45rem">${esc(TV_WHATS_NEW.headline)}</h2>
        </div>
        <span class="tv-upd-badge ok">v${esc(ver)}</span>
      </div>
      <div style="font-size:0.82rem;font-weight:800;color:var(--ct-accent);margin:12px 0 6px;text-transform:uppercase;letter-spacing:0.04em">New</div>
      <ul style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px;font-size:0.9rem;line-height:1.38;color:var(--ct-text-muted)">
        ${TV_WHATS_NEW.added.map((x) => `<li>${esc(x)}</li>`).join('')}
      </ul>
      <div style="font-size:0.82rem;font-weight:800;color:#4ade80;margin:14px 0 6px;text-transform:uppercase;letter-spacing:0.04em">Fixed &amp; Improved</div>
      <ul style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px;font-size:0.9rem;line-height:1.38;color:var(--ct-text-muted)">
        ${TV_WHATS_NEW.fixed.map((x) => `<li>${esc(x)}</li>`).join('')}
      </ul>
      <button type="button" class="chip primary tv-focusable" id="tv-wn-close" style="width:100%;justify-content:center;height:46px;margin-top:18px;font-size:1rem">${!force && !getCloudSession() && isCloudConfigured() ? 'Next: Account Setup' : 'Got It — Start Watching'}</button>
    </div>`;
  const close = () => {
    localStorage.setItem(TV_SEEN_VER_KEY, ver);
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = '';
    if (!force && !getCloudSession() && isCloudConfigured()) {
      setTimeout(() => showTvAuthPrompt(false), 120);
      return;
    }
    if (state.pendingUpdatePopup && !state.updatePromptDismissed) {
      setTimeout(() => showTvUpdatePopup(), 120);
      return;
    }
    if (prev) setTimeout(() => setFocus(prev, false), 40);
  };
  const btn = modal.querySelector('#tv-wn-close');
  btn.onclick = close;
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  setTimeout(() => setFocus(btn, false), 50);
}

function paintTvAdblockPill() {
  const pill = document.querySelector('.shield-pill');
  if (!pill) return;
  const ab = getAdblockStatus();
  const label = pill.querySelector('span:not(.shield-dot)');
  const dot = pill.querySelector('.shield-dot');
  if (label) label.textContent = !ab.working ? 'Adblock Error' : ab.status === 'fallback' ? 'Fallback OK' : 'Ad-Free ✓';
  if (dot) {
    const col = !ab.working ? '#ef4444' : ab.status === 'fallback' ? '#f59e0b' : '#22c55e';
    dot.style.background = col;
    dot.style.boxShadow = `0 0 8px ${col}`;
  }
}
init();
