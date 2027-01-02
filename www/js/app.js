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

const M_ICONS = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="7 5 19 12 7 19 7 5"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>',
  rew: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="11 19 2 12 11 5 11 19"/><polygon points="22 19 13 12 22 5 22 19"/></svg>',
  fwd: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/></svg>',
  vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>',
  mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>',
  fs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>',
  save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="2.6" height="14" rx="1"/><polygon points="19 5 9.5 12 19 19 19 5"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5 5 14.5 12 5 19 5 5"/><rect x="16.4" y="5" width="2.6" height="14" rx="1"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
};

const STORE_KEY = 'ct_mobile_store_v1';
const THEMES = ['obsidian', 'midnight', 'violet', 'emerald', 'sunset', 'frost'];
const YT_CATS = ['All', 'Live', 'Gaming', 'Music', 'Tech', 'Podcasts'];
const MUSIC_EDITIONS = ['+ slowed reverb', '+ ultimate', '+ sped up', '+ instrumental', '+ remix'];
const ACCENTS = ['', '#ff4558', '#5b8cff', '#9147ff', '#22c55e', '#f59e0b', '#ec4899', '#06b6d4'];
const INTEREST_PRESETS = ['Gaming', 'Music', 'Tech', 'Comedy', 'Movies', 'Sports', 'Science', 'Podcasts', 'Vlogs', 'Art', 'Cooking', 'News', 'Anime', 'Cars', 'Fitness'];

const defaultStore = {
  theme: 'obsidian',
  accent: '',
  corners: 'rounded',
  density: 'balanced',
  cards: 'standard',
  showHero: true,
  showHomeShorts: false,
  interests: [],
  ecoMode: false,
  autoBackup: true,
  autoPlay: true,
  showSubtitles: false,
  sponsorBlock: true,
  history: [],
  watchProgress: {},
  searchHistory: [],
  watchLater: [],
  subscriptions: [],
  subPrefs: { layout: 'grid', showChips: true, sort: 'latest', activeGroup: '' },
  subGroups: [],
  musicPlaylists: [],
  likedSongs: [],
  musicHistory: [],
  twitchFollows: []
};

function loadStore() {
  try { return { ...defaultStore, ...JSON.parse(localStorage.getItem(STORE_KEY) || '{}') }; }
  catch { return { ...defaultStore }; }
}
let store = loadStore();
let backupTimer = null;
let prefsTimer = null;
let cloudPushTimer = null;
let restoreAttempted = false;
const BACKUP_FILE = 'cleartube-backup.json';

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
      try { plugin.savePrefs({ data: JSON.stringify({ app: 'cleartube-android', savedAt: new Date().toISOString(), data: store }) }); } catch {}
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
    // Ensure native SharedPreferences has the current data mirrored immediately
    const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
    if (plugin?.savePrefs) {
      try { await plugin.savePrefs({ data: JSON.stringify({ app: 'cleartube-android', savedAt: new Date().toISOString(), data: store }) }); } catch {}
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
        applyTheme();
        const parts = [];
        if (store.subscriptions?.length) parts.push(`${store.subscriptions.length} subs`);
        if (store.twitchFollows?.length) parts.push(`${store.twitchFollows.length} Twitch`);
        if (store.musicPlaylists?.length) parts.push(`${store.musicPlaylists.length} playlists`);
        if (store.history?.length) parts.push(`${store.history.length} history`);
        toast(`Restored ${parts.join(', ') || 'your saved data'}!`);
        if (state.tab === 'home') loadHome(state.homeCat || 'All');
        else if (state.tab === 'settings') renderSettings();
        else if (state.tab === 'subs') renderSubscriptions();
      }
    }
  } catch {}
  restoreAttempted = true;
}

async function writeBackupNow(manual = false) {
  if (!manual && !hasUserData(store)) return false;
  const payload = JSON.stringify({ app: 'cleartube-android', savedAt: new Date().toISOString(), data: store }, null, 2);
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
    toast('Downloaded cleartube-backup.json!');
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
  // Layer 2: always mirror into Android native SharedPreferences (survives updates & WebView clears)
  if (plugin?.savePrefs && (hasUserData(store) || restoreAttempted)) {
    clearTimeout(prefsTimer);
    prefsTimer = setTimeout(() => {
      const payload = JSON.stringify({ app: 'cleartube-android', savedAt: new Date().toISOString(), data: store });
      plugin.savePrefs({ data: payload }).catch(() => {});
    }, 600);
  }
  // Layer 3: mirror into Downloads/ClearTube/ (NEVER overwrite existing backup with an empty store!)
  if (store.autoBackup !== false && plugin?.saveBackup && hasUserData(store)) {
    clearTimeout(backupTimer);
    backupTimer = setTimeout(() => writeBackupNow(false), 2500);
  }
  // Layer 4: optional ClearTube Account cloud sync across Phone, iOS, TV & PC!
  if (hasUserData(store) || restoreAttempted) scheduleCloudPush();
};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const avHtml = (src, name, isTw = false) => {
  const ch = esc((name || 'C').trim().charAt(0).toUpperCase());
  const url = src ? (String(src).startsWith('//') ? `https:${src}` : String(src)) : '';
  return `<span class="m-av ${isTw ? 'tw' : ''}">${ch}${url ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">` : ''}</span>`;
};
const editionBadge = (title) => {
  const s = String(title || '').toLowerCase();
  if (/slowed|reverb/.test(s)) return '<span class="m-ed-badge">SLOWED</span>';
  if (/ultimate|extended/.test(s)) return '<span class="m-ed-badge">ULTIMATE</span>';
  if (/sped up|nightcore/.test(s)) return '<span class="m-ed-badge">SPED UP</span>';
  if (/remix/.test(s)) return '<span class="m-ed-badge">REMIX</span>';
  if (/instrumental/.test(s)) return '<span class="m-ed-badge">INST</span>';
  return '';
};

const state = {
  tab: 'home',
  stack: [],
  homeCat: 'All',
  homeQuery: '',
  homeVideos: [],
  searchChannels: [],
  homeRecs: { personalized: false, basis: [] },
  homeLoading: false,
  shortsVideos: [],
  musicQuery: '',
  musicTab: 'search', // search | playlists | liked | history | now
  musicTracks: [],
  activePlId: null,
  channelPage: null,
  channelTab: 'videos',
  channelLoading: false,
  subsFeed: [],
  subsCursors: [],
  subsFeedLoading: false,
  subsLoadingMore: false,
  musicQueue: [],
  musicIdx: -1,
  musicCur: null,
  musicShuffle: false,
  musicRepeat: false,
  twGame: '',
  twQuery: '',
  twTab: 'browse', // browse | following
  twStreams: [],
  twCats: [],
  twFollowStatuses: {},
  twLoaded: false,
  twNextCatIdx: 0,
  twHasMore: true,
  twLoadingMore: false,
  twSingleSortDone: false,
  watchItem: null,
  watchSource: 'yt', // yt | twitch
  watchMini: false,
  watchQualityIdx: 0,
  adsStripped: 0,
  localVersion: '2.6.25',
  localVersionCode: 53,
  offlineList: [],
  offlineDownloadingId: '',
  offlinePct: -1,
  cloudBusy: false,
  cloudLastSync: '',
  cloudShowSetup: false,
  latestVersion: '',
  updateChecking: false,
  updatePct: -1,
  updateCheckedAt: '',
  updateInfo: null,
  updateStatus: '',
  pendingUpdatePopup: false,
  updatePromptDismissed: false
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
    const remoteCode = Number(remote?.androidVersionCode) || 0;
    state.latestVersion = String(remote?.androidVersion || state.localVersion);
    state.updateCheckedAt = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (remoteCode > localCode && remote?.androidUrl) {
      state.updateInfo = { version: state.latestVersion, versionCode: remoteCode, url: remote.androidUrl };
      state.updateStatus = `Update available: v${state.latestVersion}`;
      if (state.tab === 'home') renderHome();
      if (silent && !state.updatePromptDismissed) showUpdatePopup();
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
    const onIos = (window.Capacitor?.getPlatform?.() || '') === 'ios' || /iPhone|iPad|iPod/i.test(navigator.userAgent);
    toast(onIos ? 'Download the newest .ipa from GitHub Releases and re-sideload via AltStore / Sideloadly.' : 'Install updates from inside the Android APK');
    return;
  }
  const syncUpdEls = (pct) => {
    const label = pct >= 0 ? `Downloading... ${pct}%` : 'Downloading...';
    const st = document.getElementById('lib-upd-status');
    const bar = document.getElementById('lib-upd-fill');
    const btn = document.getElementById('lib-install-upd');
    const pst = document.getElementById('m-updp-status');
    const pbar = document.getElementById('m-updp-fill');
    const pbtn = document.getElementById('m-updp-now');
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
      state.updateStatus = r.message || 'Allow "Install unknown apps", then tap Install again.';
      syncUpdEls(-1);
      toast(state.updateStatus);
    } else {
      state.updatePct = 100;
      state.updateStatus = 'Installer opened — tap Update/Install to finish!';
      syncUpdEls(-1);
      toast('Tap Install to finish updating!');
    }
  } catch (e) {
    state.updatePct = -1;
    state.updateStatus = `Update failed: ${e?.message || e}`;
    syncUpdEls(-1);
    toast(state.updateStatus);
  }
  if (state.tab === 'settings') renderSettings();
}

let hls = null;
let chatWs = null;
let toastTimer = null;
let sugTimer = null;
let ctrlHideTimer = null;
let musicSkipStreak = 0;
let musicMode = 'audio'; // 'audio' | 'embed'
let musicIframe = null;
let musicMsgHandler = null;
let musicEmbedPaused = true;
let musicEmbedCur = 0;
let musicEmbedDur = 0;
let musicEmbedEndedFired = false;
let musicPlayToken = 0;
let sbSegs = [];
let sbSkipped = new Set();

function sendMusicYtCmd(func, args = []) {
  try {
    musicIframe?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  } catch {}
}

function isMusicPaused() {
  if (musicMode === 'embed') return musicEmbedPaused;
  const audio = document.getElementById('m-audio-el');
  return !audio || audio.paused;
}

function getMusicTimeDur() {
  if (musicMode === 'embed') return { cur: musicEmbedCur || 0, dur: musicEmbedDur || 0 };
  const audio = document.getElementById('m-audio-el');
  return { cur: audio?.currentTime || 0, dur: audio?.duration || 0 };
}

function syncMusicPlayBtns() {
  const paused = isMusicPaused();
  const svg = paused ? M_ICONS.play : M_ICONS.pause;
  const mm = document.getElementById('mm-play');
  if (mm) mm.innerHTML = svg;
  const mn = document.getElementById('mn-play');
  if (mn) mn.innerHTML = svg;
}

function updateMusicProgressUI(cur, dur) {
  const f = document.getElementById('m-now-fill');
  const k = document.getElementById('m-now-knob');
  const c = document.getElementById('m-now-cur');
  const d = document.getElementById('m-now-dur');
  if (dur > 0 && f && k) {
    const pct = Math.max(0, Math.min(100, (cur / dur) * 100));
    f.style.width = `${pct}%`;
    k.style.left = `${pct}%`;
  }
  if (c) c.textContent = fmtTime(cur);
  if (d && dur > 0) d.textContent = fmtTime(dur);
}

function stopMusicEmbed() {
  if (musicMsgHandler) {
    window.removeEventListener('message', musicMsgHandler);
    musicMsgHandler = null;
  }
  if (musicIframe) {
    try { musicIframe.src = 'about:blank'; } catch {}
    musicIframe.remove();
    musicIframe = null;
  }
  musicEmbedPaused = true;
  musicEmbedCur = 0;
  musicEmbedDur = 0;
  musicEmbedEndedFired = false;
}

function pauseAllMusic() {
  musicPlayToken++;
  stopMusicEmbed();
  const audio = document.getElementById('m-audio-el');
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
  }
  syncMusicPlayBtns();
}

function toggleMusicPlayback() {
  if (!state.musicCur) return;
  if (musicMode === 'embed' && musicIframe) {
    if (musicEmbedPaused) {
      sendMusicYtCmd('playVideo');
      musicEmbedPaused = false;
    } else {
      sendMusicYtCmd('pauseVideo');
      musicEmbedPaused = true;
    }
    syncMusicPlayBtns();
    return;
  }
  const audio = document.getElementById('m-audio-el');
  if (!audio) return;
  if (audio.paused) audio.play().catch(() => startMusicEmbed(state.musicCur, ++musicPlayToken));
  else audio.pause();
  syncMusicPlayBtns();
}

function seekMusicTo(sec) {
  const { dur } = getMusicTimeDur();
  if (!(dur > 0)) return;
  const clamped = Math.max(0, Math.min(dur, sec));
  if (musicMode === 'embed' && musicIframe) {
    musicEmbedCur = clamped;
    sendMusicYtCmd('seekTo', [clamped, true]);
    updateMusicProgressUI(clamped, dur);
  } else {
    const audio = document.getElementById('m-audio-el');
    if (audio) audio.currentTime = clamped;
  }
}

function startMusicEmbed(tr, token) {
  if (!tr?.videoId || token !== musicPlayToken) return;
  const audio = document.getElementById('m-audio-el');
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
  }
  stopMusicEmbed();
  musicMode = 'embed';
  musicEmbedPaused = false;
  musicEmbedCur = 0;
  musicEmbedDur = 0;
  musicEmbedEndedFired = false;
  musicSkipStreak = 0;

  const iframe = document.createElement('iframe');
  iframe.id = 'm-music-iframe';
  iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
  iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  iframe.style.cssText = 'position:fixed;width:1px;height:1px;left:-20px;bottom:0;opacity:0.01;pointer-events:none;border:0;z-index:-1;';
  iframe.src = buildJsApiEmbedUrl(tr.videoId, 0, false);

  const sendListen = () => {
    if (iframe !== musicIframe) return;
    try {
      iframe.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'ct-music' }), '*');
      if (!musicEmbedPaused) sendMusicYtCmd('playVideo');
    } catch {}
  };
  iframe.addEventListener('load', () => {
    sendListen();
    setTimeout(sendListen, 600);
    setTimeout(sendListen, 1500);
  });

  musicMsgHandler = (ev) => {
    if (!musicIframe || ev.source !== musicIframe.contentWindow || !ev?.data) return;
    let msg = null;
    try { msg = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.event === 'onError' && musicMode === 'embed' && token === musicPlayToken) {
      if (musicSkipStreak < 3 && state.musicIdx + 1 < state.musicQueue.length) {
        musicSkipStreak++;
        document.getElementById('mm-artist').textContent = 'Unavailable — skipping';
        toast('Skipped unavailable track');
        setTimeout(() => advanceMusicQueue(false), 450);
      } else {
        musicSkipStreak = 0;
        document.getElementById('mm-artist').textContent = 'Track unavailable';
        musicEmbedPaused = true;
        syncMusicPlayBtns();
      }
      return;
    }
    if (msg.event === 'infoDelivery' && msg.info) {
      if (Number.isFinite(msg.info.currentTime)) musicEmbedCur = msg.info.currentTime;
      if (Number.isFinite(msg.info.duration) && msg.info.duration > 0) musicEmbedDur = msg.info.duration;
      if (typeof msg.info.playerState === 'number') {
        const ps = msg.info.playerState;
        if (ps === 1) {
          musicEmbedPaused = false;
          musicSkipStreak = 0;
        } else if (ps === 2 || ps === 0) {
          musicEmbedPaused = true;
        }
        syncMusicPlayBtns();
        if (ps === 0 && !musicEmbedEndedFired) {
          musicEmbedEndedFired = true;
          setTimeout(() => advanceMusicQueue(true), 250);
        }
      }
      updateMusicProgressUI(musicEmbedCur, musicEmbedDur);
    }
  };
  window.addEventListener('message', musicMsgHandler);
  musicIframe = iframe;
  document.body.appendChild(iframe);

  const artistEl = document.getElementById('mm-artist');
  if (artistEl) artistEl.textContent = tr.artist || 'YouTube Music';
  syncMusicPlayBtns();
  if (state.tab === 'music') renderMusic();
}

function toast(msg) {
  const el = document.getElementById('m-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

const THEME_ACCENTS = { obsidian: '#ff4558', midnight: '#5b8cff', violet: '#a855f7', emerald: '#10b981', sunset: '#f97316', frost: '#e11d48' };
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
    : (THEME_ACCENTS[theme] || '#ff4558');
  r.style.setProperty('--ct-accent', effAccent);
  const rgb = hexToRgbTuple(effAccent);
  if (rgb) {
    const [cr, cg, cb] = rgb;
    r.style.setProperty('--ct-accent-soft', `rgba(${cr}, ${cg}, ${cb}, 0.18)`);
    r.style.setProperty('--ct-accent-border', `rgba(${cr}, ${cg}, ${cb}, 0.34)`);
    r.style.setProperty('--ct-accent-glow', `rgba(${cr}, ${cg}, ${cb}, 0.36)`);
  }
}

function saveWatchProgress(videoId, curTime, dur) {
  if (!videoId || !Number.isFinite(curTime) || curTime < 3) return;
  const map = store.watchProgress || (store.watchProgress = {});
  const d = Number.isFinite(dur) && dur > 0 ? dur : 0;
  // Clear finished videos (>95% watched) so next open starts fresh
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

function resumeOverlayHtml(id) {
  if (!id) return '';
  const p = store.watchProgress?.[id];
  const pct = p?.duration > 0 ? Math.min(100, Math.round((p.time / p.duration) * 100)) : 0;
  const resume = getSavedResumeTime(id);
  if (!resume && pct <= 0) return '';
  return `${resume ? `<span class="m-badge" style="left:8px;right:auto;background:rgba(220,38,38,0.9)">Resume ${fmtTime(resume)}</span>` : ''}${pct > 0 ? `<div class="m-prog-track"><div class="m-prog-fill" style="width:${pct}%"></div></div>` : ''}`;
}

let mobileJsApiMsg = null;
function destroyMedia() {
  if (mobileJsApiMsg) { window.removeEventListener('message', mobileJsApiMsg); mobileJsApiMsg = null; }
  const ctl = state.mobileCtl;
  const progKey = getProgressKey(state.watchItem, state.watchSource);
  if (ctl && progKey && ctl.getTime() >= 3) {
    saveWatchProgress(progKey, ctl.getTime(), ctl.getDuration() || state.watchItem.durationSec || 0);
  }
  state.mobileCtl = null;
  state.watchMini = false;
  const wp = document.getElementById('pane-watch');
  if (wp) {
    wp.classList.remove('m-mini-mode', 'dragging');
    wp.style.transform = '';
    wp.style.opacity = '';
  }
  const v = document.getElementById('w-video');
  const sa = document.getElementById('w-sync-audio');
  if (hls) { try { hls.destroy(); } catch {} hls = null; }
  if (chatWs) { try { chatWs.close(); } catch {} chatWs = null; }
  if (sa) { try { sa.pause(); sa.removeAttribute('src'); sa.load(); sa.remove(); } catch {} }
  if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} }
}

function minimizeWatch() {
  if (!state.watchItem) return;
  const wp = document.getElementById('pane-watch');
  if (!wp) return;
  state.watchMini = true;
  wp.classList.add('m-mini-mode');
  wp.style.transform = '';
  wp.style.opacity = '';
}

function expandWatch() {
  if (!state.watchItem) return;
  const wp = document.getElementById('pane-watch');
  if (wp) {
    wp.classList.remove('m-mini-mode', 'dragging');
    wp.style.transform = '';
    wp.style.opacity = '';
  }
  state.watchMini = false;
  switchTab('watch', true);
}

function closeMiniPlayer() {
  const wp = document.getElementById('pane-watch');
  destroyMedia();
  state.watchItem = null;
  if (wp) wp.innerHTML = '';
}

function playNextVideo() {
  if (store.autoPlay === false) return;
  const curId = state.watchItem?.videoId;
  const pool = [...(state.homeVideos || []), ...(state.subsFeed || [])].filter((v) => v?.videoId && v.videoId !== curId);
  if (!pool.length) return;
  const recent = new Set((store.history || []).slice(0, 4).map((h) => h.videoId));
  const next = pool.find((v) => !recent.has(v.videoId)) || pool[0];
  if (!next) return;
  toast(`Up Next: ${next.title}`);
  openYtVideo(next.videoId, next.title, next.channel, { keepMini: state.watchMini });
}

function updateBackBtn() {
  const b = document.getElementById('btn-top-back');
  if (b) b.disabled = state.stack.length === 0;
}

function switchTab(tab, push = true) {
  if (state.tab === 'shorts' && tab !== 'shorts') {
    stopActiveShort();
  }
  if (state.tab === 'watch' && tab !== 'watch' && state.watchItem) {
    minimizeWatch();
  }
  if (tab === 'watch') {
    state.watchMini = false;
    const wp = document.getElementById('pane-watch');
    if (wp) { wp.classList.remove('m-mini-mode', 'dragging'); wp.style.transform = ''; wp.style.opacity = ''; }
  }
  if (push && state.tab !== tab) {
    state.stack.push(state.tab);
    if (state.stack.length > 25) state.stack.shift();
  }
  state.tab = tab;
  document.querySelectorAll('.m-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${tab}`));
  document.querySelectorAll('.m-nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const stage = document.getElementById('m-stage');
  if (stage) {
    stage.style.overflowY = tab === 'shorts' ? 'hidden' : 'auto';
    stage.scrollTop = 0;
  }
  updateBackBtn();

  if (tab === 'shorts') {
    if (!state.shortsVideos.length) loadShorts();
    else setTimeout(() => activateShortSlide(shortsActiveIdx), 60);
  }
  if (tab === 'music' && !state.musicTracks.length) { renderMusic(); loadMusic('popular music hits', false); }
  if (tab === 'twitch' && !state.twLoaded) loadTwitch('');
  if (tab === 'subs') {
    renderSubscriptions();
    if ((store.subscriptions || []).length && !state.subsFeedLoading) loadSubsFeed();
  }
  if (tab === 'library') renderLibrary();
  if (tab === 'settings') renderSettings();
}

function goBack() {
  if (state.tab === 'watch' && state.watchItem) {
    minimizeWatch();
    if (state.stack.length) {
      let prev = state.stack.pop();
      if (prev === 'watch') prev = 'home';
      switchTab(prev, false);
    } else {
      switchTab('home', false);
    }
    return;
  }
  if (state.stack.length) {
    switchTab(state.stack.pop(), false);
  } else {
    goHome();
  }
}

function goHome() {
  if (state.tab === 'watch' && state.watchItem) minimizeWatch();
  document.getElementById('m-suggest-drop')?.classList.remove('open');
  state.homeQuery = '';
  state.homeCat = 'All';
  state.searchChannels = [];
  document.getElementById('m-search-input').value = '';
  state.stack = [];
  switchTab('home', false);
  loadHome('All');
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
  const big = img.classList.contains('m-now-art');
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

let homeObs = null;
function attachHomeObs() {
  if (homeObs) { homeObs.disconnect(); homeObs = null; }
  const sent = document.getElementById('home-sentinel');
  if (!sent || state.tab !== 'home' || state.homeLoading || state.homeQuery) return;
  homeObs = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && state.tab === 'home' && !state.homeQuery) loadMoreHome();
  }, { root: document.getElementById('m-stage'), rootMargin: '600px' });
  homeObs.observe(sent);
}

function mobileHomeCardHtml(v) {
  return `
        <article class="m-card" data-yt-play="${esc(v.videoId)}" data-yt-title="${esc(v.title)}" data-yt-ch="${esc(v.channel)}">
          <div class="m-thumb">
            <img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async">
            ${resumeOverlayHtml(v.videoId)}
            ${v.duration ? `<span class="m-badge ${v.isLive ? 'live' : ''}">${esc(v.duration)}</span>` : ''}
          </div>
          <div class="m-card-info">
            <button type="button" class="m-ch-link" data-open-ch="${esc(v.channelId || v.channel)}" aria-label="${esc(v.channel)}">${avHtml(v.avatar, v.channel)}</button>
            <div style="min-width:0;flex:1">
              <h3 class="m-card-title">${esc(v.title)}</h3>
              <div class="m-card-meta"><button type="button" class="m-ch-link" data-open-ch="${esc(v.channelId || v.channel)}">${esc(v.channel)}</button>${v.views ? ` · ${esc(v.views)}` : ''}${v.age ? ` · ${esc(v.age)}` : ''}</div>
            </div>
          </div>
        </article>`;
}

function bindHomeCards(root) {
  if (!root) return;
  hideBrokenImgs(root);
  root.querySelectorAll('[data-open-ch]').forEach((el) => el.onclick = (e) => { e.stopPropagation(); openChannelPage(el.dataset.openCh); });
  root.querySelectorAll('[data-yt-play]').forEach((el) => el.onclick = (e) => {
    if (e.target.closest('[data-open-ch]')) return;
    openYtVideo(el.dataset.ytPlay, el.dataset.ytTitle, el.dataset.ytCh);
  });
}

async function loadMoreHome() {
  if (state.homeLoadingMore || state.homeLoading || state.homeQuery) return;
  state.homeLoadingMore = true;
  const btn = document.getElementById('home-load-more');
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
      const grid = document.getElementById('home-videos-grid');
      if (grid) {
        const tmp = document.createElement('div');
        tmp.innerHTML = fresh.map(mobileHomeCardHtml).join('');
        while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
        bindHomeCards(grid);
      }
    }
  } catch {}
  finally {
    state.homeLoadingMore = false;
    const b = document.getElementById('home-load-more');
    if (b) { b.disabled = false; b.textContent = 'Load More Videos'; }
    attachHomeObs();
  }
}

// ---------------- HOME ----------------
function renderHome() {
  const pane = document.getElementById('pane-home');
  const rec = state.homeRecs;
  const chips = [
    ...YT_CATS.map((c) => `<button type="button" class="m-chip ${!state.homeQuery && state.homeCat === c ? 'active' : ''}" data-cat="${c}">${c === 'All' && rec.personalized ? 'For You' : c}</button>`),
    `<button type="button" class="m-chip dashed" id="home-shuffle">↻ Shuffle New</button>`,
    ...(rec.basis || []).map((b) => `<button type="button" class="m-chip dashed" data-q="${esc(b)}">${esc(b)}</button>`)
  ].join('');

  pane.innerHTML = `
    ${state.homeQuery ? `<div style="display:flex;gap:8px;margin-bottom:10px"><button type="button" class="m-pill-btn" id="home-back">← Back</button><button type="button" class="m-pill-btn" id="home-reset">Home</button></div>` : ''}
    <div class="m-hero">
      <div class="m-hero-eyebrow">ClearTube Discovery · Randomized For You</div>
      <h1>${state.homeQuery ? `Results: "${esc(state.homeQuery)}"` : rec.personalized ? 'Fresh For You' : 'Discover New Videos'}</h1>
      <p>${rec.discoveryTopic ? `Blending your taste${rec.basis?.length ? ` (${esc(rec.basis.slice(0, 2).join(', '))})` : ''} + new discovery: ${esc(rec.discoveryTopic)}` : 'Ad-free YouTube, Music & Twitch in one customizable Android app.'}</p>
      ${state.updateInfo ? `<button type="button" class="m-pill-btn primary" id="home-upd-btn" style="margin-top:10px">⬇ Update to v${esc(state.updateInfo.version)} available</button>` : ''}
    </div>
    <div class="m-chips">${chips}</div>
    ${state.homeLoading ? `<div class="m-loading"><div class="m-spinner"></div>Loading videos...</div>` : `
      ${state.homeQuery && (state.searchChannels || []).length ? `<div class="m-ch-search-list">${state.searchChannels.map((c) => {
        const subbed = isSubscribed(c.channelId);
        const meta = [c.handle, c.subscribers].filter(Boolean).join(' • ');
        const vBadge = c.verified ? `<svg class="m-verified" viewBox="0 0 24 24" width="15" height="15" aria-label="Verified"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M9.6 15.8L6.2 12.4l1.4-1.4 2 2 6.8-6.8 1.4 1.4-8.2 8.2z" fill="#0b0d12"/></svg>` : '';
        return `
          <div class="m-ch-feat-card" data-feat-ch="${esc(c.channelId)}">
            <div class="m-ch-feat-av">${c.avatar ? `<img src="${esc(c.avatar)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : `<span>${esc((c.name || '?')[0].toUpperCase())}</span>`}</div>
            <div class="m-ch-feat-info">
              <div class="m-ch-feat-name">${esc(c.name)}${vBadge}</div>
              ${meta ? `<div class="m-ch-feat-meta">${esc(meta)}</div>` : ''}
              ${c.description ? `<div class="m-ch-feat-desc">${esc(c.description)}</div>` : ''}
            </div>
            <button type="button" class="m-ch-feat-sub ${subbed ? 'subbed' : ''}" data-feat-sub="${esc(c.channelId)}">${subbed ? 'Subscribed ✓' : 'Subscribe'}</button>
          </div>`;
      }).join('')}</div>` : ''}
      <div class="m-grid" id="home-videos-grid">${state.homeVideos.map(mobileHomeCardHtml).join('')}</div>
      ${!state.homeQuery && state.homeVideos.length ? `<div style="text-align:center;padding:16px 0 24px"><button type="button" class="m-pill-btn" id="home-load-more">Load More Videos</button><div id="home-sentinel" style="height:2px"></div></div>` : ''}`}
  `;
  hideBrokenImgs(pane);
  pane.querySelector('#home-load-more')?.addEventListener('click', loadMoreHome);
  attachHomeObs();
  pane.querySelector('#home-back')?.addEventListener('click', goBack);
  pane.querySelector('#home-reset')?.addEventListener('click', goHome);
  pane.querySelector('#home-upd-btn')?.addEventListener('click', () => switchTab('settings'));
  pane.querySelector('#home-shuffle')?.addEventListener('click', () => loadHome('All'));
  pane.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => loadHome(b.dataset.cat)));
  pane.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => searchHome(b.dataset.q)));
  pane.querySelectorAll('[data-feat-sub]').forEach((btn) => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const ch = (state.searchChannels || []).find((x) => x.channelId === btn.dataset.featSub);
    if (!ch) return;
    const nowSubbed = toggleSub({ channelId: ch.channelId, name: ch.name, avatar: ch.avatar, handle: ch.handle });
    btn.classList.toggle('subbed', nowSubbed);
    btn.textContent = nowSubbed ? 'Subscribed ✓' : 'Subscribe';
  }));
  pane.querySelectorAll('[data-feat-ch]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('[data-feat-sub]')) return;
    openChannelPage(el.dataset.featCh);
  }));
  pane.querySelectorAll('[data-open-ch]').forEach((el) => el.addEventListener('click', (e) => { e.stopPropagation(); openChannelPage(el.dataset.openCh); }));
  pane.querySelectorAll('[data-yt-play]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-ch]')) return;
    openYtVideo(el.dataset.ytPlay, el.dataset.ytTitle, el.dataset.ytCh);
  }));
}

async function loadHome(cat = 'All') {
  state.homeCat = cat;
  state.homeQuery = '';
  state.searchChannels = [];
  state.homeLoading = true;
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
  } catch (e) {
    toast(`Couldn't load feed: ${e.message}`);
  } finally {
    state.homeLoading = false;
    renderHome();
  }
}

async function searchHome(query) {
  const q = String(query || '').trim();
  if (!q) return goHome();
  if (/twitch\.tv\//i.test(q)) return openTwitchStream(q);
  if (/music\.youtube\.com\/playlist\?list=/i.test(q)) { switchTab('music'); return importMusicPlUrl(q); }
  if (q.startsWith('@') || /youtube\.com\/(channel\/|@)/i.test(q)) return openChannelPage(q);
  store.searchHistory = [q, ...(store.searchHistory || []).filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12);
  saveStore();
  state.homeQuery = q;
  state.searchChannels = [];
  state.homeLoading = true;
  switchTab('home');
  renderHome();
  try {
    const res = await ytSearchWithChannels(q, { limit: 24 });
    state.homeVideos = res.videos;
    state.searchChannels = res.channels;
  }
  catch (e) { toast(`Search error: ${e.message}`); }
  finally { state.homeLoading = false; renderHome(); }
}

// ---------------- SHORTS (VERTICAL SNAP-SCROLL FEED) ----------------
let shortsActiveIdx = 0;
let shortsMuted = false;
let shortsPaused = false;
let shortsObs = null;
let shortsLoadingMore = false;
let shortsActiveIframe = null;

let shortsActiveMedia = null;
let shortsActiveToken = 0;
let shortsScrollTimer = null;
let shortsTouchTimers = [];

function clearShortsTimers() {
  if (shortsScrollTimer) { clearTimeout(shortsScrollTimer); shortsScrollTimer = null; }
  while (shortsTouchTimers.length) clearTimeout(shortsTouchTimers.pop());
}

function getVisibleShortIdx(feed) {
  if (!feed) return shortsActiveIdx;
  const h = feed.clientHeight || 0;
  if (h > 0) {
    const raw = Math.round(feed.scrollTop / h);
    return Math.max(0, Math.min(state.shortsVideos.length - 1, raw));
  }
  const fRect = feed.getBoundingClientRect();
  const mid = fRect.top + fRect.height / 2;
  let bestIdx = shortsActiveIdx;
  let bestDist = Infinity;
  feed.querySelectorAll('.m-short-slide').forEach((el) => {
    const r = el.getBoundingClientRect();
    const d = Math.abs((r.top + r.height / 2) - mid);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = Number(el.dataset.shortSlide) || 0;
    }
  });
  return bestIdx;
}

function teardownShortMedia() {
  if (shortsActiveMedia) {
    try { shortsActiveMedia.pause(); shortsActiveMedia.removeAttribute('src'); shortsActiveMedia.load?.(); } catch {}
    shortsActiveMedia.remove();
    shortsActiveMedia = null;
  }
  if (shortsActiveIframe) {
    try { shortsActiveIframe.src = 'about:blank'; } catch {}
    shortsActiveIframe.remove();
    shortsActiveIframe = null;
  }
}

function buildShortEmbedUrl(videoId, muted = false) {
  const rawOrigin = (typeof window !== 'undefined' && window.location?.origin) ? String(window.location.origin) : '';
  // Never pass capacitor:// or file:// as YouTube origin (causes Error 153 on iOS WKWebView)
  const origin = /^https?:\/\//i.test(rawOrigin)
    ? `&origin=${encodeURIComponent(rawOrigin)}`
    : '';
  const cc = store.showSubtitles === true ? '&cc_load_policy=1&cc_lang_pref=en' : '&cc_load_policy=0';
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&loop=1&playlist=${videoId}&playsinline=1&rel=0&controls=0&disablekb=1&fs=0&iv_load_policy=3${cc}&modestbranding=1&enablejsapi=1&mute=${muted ? 1 : 0}${origin}`;
}

function sendShortCmd(func, args = []) {
  if (shortsActiveMedia && shortsActiveMedia.tagName === 'VIDEO') {
    if (func === 'playVideo') shortsActiveMedia.play().catch(() => {});
    else if (func === 'pauseVideo') shortsActiveMedia.pause();
    else if (func === 'mute') shortsActiveMedia.muted = true;
    else if (func === 'unMute') shortsActiveMedia.muted = false;
    return;
  }
  try { shortsActiveIframe?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*'); } catch {}
}

function stopActiveShort() {
  shortsActiveToken++;
  clearShortsTimers();
  if (shortsObs) { shortsObs.disconnect(); shortsObs = null; }
  teardownShortMedia();
  shortsPaused = false;
}

function shortSlideHtml(v, i, total) {
  const saved = store.watchLater.some((w) => w.videoId === v.videoId);
  return `
    <div class="m-short-slide" data-short-slide="${i}">
      <div class="m-short-frame">
        <img class="m-short-poster" src="${esc(v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`)}" data-vid="${esc(v.videoId)}" alt="" referrerpolicy="no-referrer" loading="${i < 3 ? 'eager' : 'lazy'}" decoding="async">
        <div class="m-short-vignette"></div>
        <div class="m-short-shield" data-short-tap="${i}"></div>
        <div class="m-short-state-ic" data-short-ic="${i}">${M_ICONS.pause}</div>
        <div class="m-short-meta">
          <div class="m-short-title">${esc(v.title)}</div>
          <div class="m-short-ch">
            <span>${esc(v.channel || 'Shorts')}</span>
            <span class="m-short-idx">${i + 1} / ${total}</span>
          </div>
        </div>
        <div class="m-short-rail">
          <div class="m-short-act-wrap">
            <button type="button" class="m-short-act ${shortsMuted ? 'active' : ''}" data-short-mute aria-label="Mute/Unmute">${shortsMuted ? M_ICONS.mute : M_ICONS.vol}</button>
            <div class="m-short-act-lbl">${shortsMuted ? 'Muted' : 'Sound'}</div>
          </div>
          <div class="m-short-act-wrap">
            <button type="button" class="m-short-act ${saved ? 'active' : ''}" data-short-save="${i}" aria-label="Save">${M_ICONS.save}</button>
            <div class="m-short-act-lbl">${saved ? 'Saved' : 'Save'}</div>
          </div>
          <div class="m-short-act-wrap">
            <button type="button" class="m-short-act" data-short-open="${i}" aria-label="Full Player">${M_ICONS.fs}</button>
            <div class="m-short-act-lbl">Full</div>
          </div>
          <div class="m-short-act-wrap">
            <button type="button" class="m-short-act" data-short-shuf aria-label="Shuffle">${M_ICONS.shuffle}</button>
            <div class="m-short-act-lbl">Shuffle</div>
          </div>
        </div>
      </div>
    </div>`;
}

function bindShortSlide(slide, i) {
  hideBrokenImgs(slide);
  slide.querySelector('[data-short-tap]')?.addEventListener('click', () => {
    if (i !== shortsActiveIdx || (!shortsActiveIframe && !shortsActiveMedia)) { activateShortSlide(i); return; }
    shortsPaused = !shortsPaused;
    sendShortCmd(shortsPaused ? 'pauseVideo' : 'playVideo');
    const ic = slide.querySelector('[data-short-ic]');
    if (ic) {
      ic.innerHTML = shortsPaused ? M_ICONS.pause : M_ICONS.play;
      ic.classList.add('show');
      clearTimeout(ic._t);
      ic._t = setTimeout(() => ic.classList.remove('show'), shortsPaused ? 900 : 480);
    }
  });
  slide.querySelector('[data-short-mute]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    shortsMuted = !shortsMuted;
    sendShortCmd(shortsMuted ? 'mute' : 'unMute');
    document.querySelectorAll('#pane-shorts [data-short-mute]').forEach((b) => {
      b.classList.toggle('active', shortsMuted);
      b.innerHTML = shortsMuted ? M_ICONS.mute : M_ICONS.vol;
      const lbl = b.nextElementSibling;
      if (lbl) lbl.textContent = shortsMuted ? 'Muted' : 'Sound';
    });
  });
  slide.querySelector('[data-short-save]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const v = state.shortsVideos[i];
    if (!v) return;
    const idx = store.watchLater.findIndex((w) => w.videoId === v.videoId);
    if (idx >= 0) store.watchLater.splice(idx, 1);
    else store.watchLater.unshift({ videoId: v.videoId, title: v.title, channel: v.channel || 'Shorts', thumbnail: v.thumbnail });
    saveStore();
    const now = idx < 0;
    e.currentTarget.classList.toggle('active', now);
    const lbl = e.currentTarget.nextElementSibling;
    if (lbl) lbl.textContent = now ? 'Saved' : 'Save';
    toast(now ? 'Saved to Watch Later!' : 'Removed from Watch Later');
  });
  slide.querySelector('[data-short-open]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const v = state.shortsVideos[i];
    if (v) openYtVideo(v.videoId, v.title, v.channel || 'Shorts');
  });
  slide.querySelector('[data-short-shuf]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    loadShorts(true);
  });
}

async function activateShortSlide(idx) {
  if (state.tab !== 'shorts') return;
  const v = state.shortsVideos[idx];
  if (!v) return;
  const feed = document.getElementById('m-shorts-feed');
  const slide = feed?.querySelector(`[data-short-slide="${idx}"]`);
  const frame = slide?.querySelector('.m-short-frame');
  if (!frame) return;
  const existing = shortsActiveMedia || shortsActiveIframe;
  if (existing && shortsActiveIdx === idx && frame.contains(existing)) return;

  pauseAllMusic();
  document.getElementById('m-mini-music').style.display = 'none';
  teardownShortMedia();
  const token = ++shortsActiveToken;
  shortsActiveIdx = idx;
  shortsPaused = false;

  const isIos = (window.Capacitor?.getPlatform?.() || '') === 'ios' || /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const mountIframe = () => {
    if (token !== shortsActiveToken || state.tab !== 'shorts') return;
    const iframe = document.createElement('iframe');
    iframe.className = 'm-short-iframe';
    iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.addEventListener('load', () => {
      if (iframe !== shortsActiveIframe || token !== shortsActiveToken) return;
      try {
        iframe.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'ct-short' }), '*');
        if (shortsMuted) iframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [] }), '*');
        if (!shortsPaused) iframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
      } catch {}
    });
    iframe.src = buildShortEmbedUrl(v.videoId, shortsMuted);
    frame.appendChild(iframe);
    shortsActiveIframe = iframe;
  };

  if (isIos) {
    // On iOS WKWebView, native HLS/MP4 in <video> avoids YouTube Error 153 completely
    try {
      const s = await ytGetStream(v.videoId);
      if (token !== shortsActiveToken || state.tab !== 'shorts') return;
      const directQ = s?.qualities?.[0];
      if ((s?.mode === 'hls' || s?.mode === 'mp4') && directQ?.videoUrl) {
        const vidEl = document.createElement('video');
        vidEl.className = 'm-short-iframe';
        vidEl.style.objectFit = 'cover';
        vidEl.setAttribute('playsinline', '');
        vidEl.setAttribute('webkit-playsinline', '');
        vidEl.loop = true;
        vidEl.autoplay = true;
        vidEl.muted = shortsMuted;
        vidEl.src = directQ.videoUrl;
        vidEl.addEventListener('error', () => {
          if (shortsActiveMedia === vidEl) {
            vidEl.remove();
            shortsActiveMedia = null;
            mountIframe();
          }
        }, { once: true });
        frame.appendChild(vidEl);
        shortsActiveMedia = vidEl;
        vidEl.play().catch(() => {
          // If iOS blocks unmuted autoplay on scroll, retry muted so playback starts automatically
          if (!vidEl.muted && token === shortsActiveToken) {
            vidEl.muted = true;
            shortsMuted = true;
            document.querySelectorAll('#pane-shorts [data-short-mute]').forEach((b) => {
              b.classList.add('active');
              b.innerHTML = M_ICONS.mute;
              const lbl = b.nextElementSibling;
              if (lbl) lbl.textContent = 'Muted';
            });
            vidEl.play().catch(() => {});
          }
        });
      } else {
        mountIframe();
      }
    } catch {
      mountIframe();
    }
  } else {
    mountIframe();
  }

  if (idx >= state.shortsVideos.length - 3) loadMoreShorts();
}

async function loadMoreShorts() {
  if (shortsLoadingMore || state.tab !== 'shorts') return;
  shortsLoadingMore = true;
  try {
    const pool = ['funny shorts', 'gaming shorts', 'viral shorts', 'amazing shorts', 'tech shorts', 'music shorts'];
    const q = pool[Math.floor(Math.random() * pool.length)];
    const more = await ytSearch(q, { type: 'short', limit: 20 });
    const seen = new Set(state.shortsVideos.map((x) => x.videoId));
    const fresh = (more || []).filter((x) => x?.videoId && !seen.has(x.videoId));
    if (!fresh.length || state.tab !== 'shorts') return;
    const startIdx = state.shortsVideos.length;
    state.shortsVideos.push(...fresh);
    const total = state.shortsVideos.length;
    const feed = document.getElementById('m-shorts-feed');
    if (!feed) return;
    feed.querySelectorAll('.m-short-idx').forEach((el, i) => { el.textContent = `${i + 1} / ${total}`; });
    fresh.forEach((v, k) => {
      const wrap = document.createElement('div');
      wrap.innerHTML = shortSlideHtml(v, startIdx + k, total);
      const slide = wrap.firstElementChild;
      if (slide) {
        feed.appendChild(slide);
        bindShortSlide(slide, startIdx + k);
        shortsObs?.observe(slide);
      }
    });
  } catch {} finally {
    shortsLoadingMore = false;
  }
}

function attachShortsObserver() {
  clearShortsTimers();
  if (shortsObs) { shortsObs.disconnect(); shortsObs = null; }
  const feed = document.getElementById('m-shorts-feed');
  if (!feed) return;

  const syncVisibleShort = () => {
    if (state.tab !== 'shorts' || !state.shortsVideos.length) return;
    const idx = getVisibleShortIdx(feed);
    if (idx !== shortsActiveIdx || (!shortsActiveIframe && !shortsActiveMedia)) {
      activateShortSlide(idx);
    }
  };

  if (!feed.dataset.scrollBound) {
    feed.dataset.scrollBound = '1';
    feed.addEventListener('scroll', () => {
      if (state.tab !== 'shorts') return;
      const idx = getVisibleShortIdx(feed);
      // Immediately stop the previous Short as soon as you scroll onto a new slide
      if (idx !== shortsActiveIdx && (shortsActiveIframe || shortsActiveMedia)) {
        shortsActiveToken++;
        teardownShortMedia();
      }
      if (shortsScrollTimer) clearTimeout(shortsScrollTimer);
      shortsScrollTimer = setTimeout(syncVisibleShort, 120);
    }, { passive: true });
    feed.addEventListener('scrollend', syncVisibleShort, { passive: true });
    const onTouchDone = () => {
      shortsTouchTimers.push(setTimeout(syncVisibleShort, 240));
      shortsTouchTimers.push(setTimeout(syncVisibleShort, 520));
    };
    feed.addEventListener('touchend', onTouchDone, { passive: true });
    feed.addEventListener('pointerup', onTouchDone, { passive: true });
  }

  shortsObs = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting && e.intersectionRatio >= 0.5) {
        syncVisibleShort();
        return;
      }
    }
  }, { root: feed, threshold: [0.5, 0.75] });
  feed.querySelectorAll('.m-short-slide').forEach((el) => shortsObs.observe(el));
}

async function loadShorts(forceNew = false) {
  stopActiveShort();
  const pane = document.getElementById('pane-shorts');
  pane.innerHTML = `<div class="m-loading"><div class="m-spinner"></div>Loading Shorts...</div>`;
  try {
    const rec = getRecommendedQueries(store);
    const pool = ['youtube shorts viral', 'funny shorts', 'gaming shorts', 'amazing shorts', 'tech shorts'];
    const base = forceNew
      ? pool[Math.floor(Math.random() * pool.length)]
      : (rec.personalized && rec.basis?.length ? `${rec.basis[0]} shorts` : 'youtube shorts viral');
    state.shortsVideos = await ytSearch(base, { type: 'short', limit: 24 });
    if (!state.shortsVideos.length) {
      state.shortsVideos = await ytSearch('#shorts viral', { limit: 24 });
    }
    if (!state.shortsVideos.length) {
      pane.innerHTML = `<div class="m-loading">No Shorts found — tap Shuffle Shorts to retry.<br><button type="button" class="m-pill-btn primary" id="shorts-shuffle" style="margin-top:12px">Shuffle Shorts</button></div>`;
      pane.querySelector('#shorts-shuffle')?.addEventListener('click', () => loadShorts(true));
      return;
    }
    shortsActiveIdx = 0;
    const total = state.shortsVideos.length;
    pane.innerHTML = `<div class="m-shorts-feed" id="m-shorts-feed">${state.shortsVideos.map((v, i) => shortSlideHtml(v, i, total)).join('')}</div>`;
    pane.querySelectorAll('.m-short-slide').forEach((slide, i) => bindShortSlide(slide, i));
    attachShortsObserver();
    if (state.tab === 'shorts') setTimeout(() => activateShortSlide(0), 40);
  } catch (e) { pane.innerHTML = `<div class="m-loading">Couldn't load Shorts: ${esc(e.message)}</div>`; }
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
    toast(`Unsubscribed from ${ch.name || 'channel'}`);
    return false;
  }
  store.subscriptions = [{ channelId: ch.channelId, name: ch.name || 'Channel', avatar: ch.avatar || '', url: ch.url || `https://www.youtube.com/channel/${ch.channelId}`, addedAt: new Date().toISOString() }, ...(store.subscriptions || [])];
  saveStore();
  toast(`Subscribed to ${ch.name || 'channel'}!`);
  return true;
}

let chObs = null;
let chLoadingMore = false;

function detachChObs() {
  if (chObs) { chObs.disconnect(); chObs = null; }
}

function attachChObs() {
  detachChObs();
  const sent = document.getElementById('ch-sentinel');
  const ch = state.channelPage;
  if (!sent || !ch) return;
  const activeCont = state.activeSeries ? state.activeSeries.continuation : ch.continuation;
  if (!activeCont) return;
  chObs = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && state.tab === 'channel') loadMoreChannel();
  }, { root: document.getElementById('m-stage'), rootMargin: '420px' });
  chObs.observe(sent);
}

async function openChannelPage(channelIdOrHandle, tab = 'videos') {
  if (!channelIdOrHandle) return;
  detachChObs();
  state.channelTab = tab;
  state.activeSeries = null;
  state.channelLoading = true;
  state.channelPage = null;
  switchTab('channel');
  renderChannel();
  try {
    state.channelPage = await ytGetChannel(channelIdOrHandle, tab);
  } catch (e) {
    toast(`Channel error: ${e.message}`);
  } finally {
    state.channelLoading = false;
    renderChannel();
  }
}

async function openChannelSeries(playlistId, fallback = {}) {
  const ch = state.channelPage;
  if (!ch || !playlistId) return;
  detachChObs();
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
  }
}

async function loadMoreChannel() {
  const ch = state.channelPage;
  if (chLoadingMore || !ch) return;
  const inSeries = Boolean(state.activeSeries);
  const cont = inSeries ? state.activeSeries.continuation : ch.continuation;
  if (!cont) return;
  chLoadingMore = true;
  const btn = document.getElementById('ch-load-more');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading more...'; }
  const stage = document.getElementById('m-stage');
  const prevScroll = stage ? stage.scrollTop : 0;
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
      if (stage) stage.scrollTop = prevScroll;
    }
  } catch (e) {
    toast(`Load more failed: ${e.message}`);
    if (btn) { btn.disabled = false; btn.textContent = 'Load More'; }
  } finally {
    chLoadingMore = false;
  }
}

function renderChannel() {
  const pane = document.getElementById('pane-channel');
  if (!pane) return;
  if (state.channelLoading) {
    pane.innerHTML = `<div style="display:flex;gap:8px;margin-bottom:10px"><button type="button" class="m-pill-btn" id="ch-back">← Back</button><button type="button" class="m-pill-btn" id="ch-home">Home</button></div><div class="m-loading"><div class="m-spinner"></div>Loading channel page...</div>`;
    pane.querySelector('#ch-back').onclick = goBack;
    pane.querySelector('#ch-home').onclick = goHome;
    return;
  }
  const ch = state.channelPage;
  if (!ch) {
    pane.innerHTML = `<div style="display:flex;gap:8px;margin-bottom:10px"><button type="button" class="m-pill-btn" id="ch-back">← Back</button><button type="button" class="m-pill-btn" id="ch-home">Home</button></div><div class="m-loading">Couldn't load channel.</div>`;
    pane.querySelector('#ch-back').onclick = goBack;
    pane.querySelector('#ch-home').onclick = goHome;
    return;
  }
  const subbed = isSubscribed(ch.channelId);
  const ser = state.activeSeries;
  const isSeriesTab = state.channelTab === 'series';
  const chTabs = [['videos', 'Videos'], ['shorts', 'Shorts'], ['live', 'Live'], ['series', 'Series']];
  let bodyHtml = '';
  if (ser) {
    if (state.seriesLoading) {
      bodyHtml = `<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><button type="button" class="m-pill-btn" id="ch-ser-back">← Series</button><span style="font-weight:800">${esc(ser.title)}</span></div><div class="m-loading"><div class="m-spinner"></div>Loading series episodes...</div>`;
    } else {
      bodyHtml = `
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
          <button type="button" class="m-pill-btn" id="ch-ser-back">← Series</button>
          ${ser.items.length ? `<button type="button" class="m-pill-btn primary" id="ch-ser-play1">${M_ICONS.play}<span>Play Episode 1</span></button>` : ''}
        </div>
        <div class="m-sec-head" style="margin-top:0"><span>${esc(ser.title)}${ser.videoCountText ? ` · ${esc(ser.videoCountText)}` : ` (${ser.items.length})`}</span></div>
        ${ser.description ? `<div class="m-card-meta" style="margin:-4px 0 10px;line-height:1.35">${esc(ser.description.slice(0, 260))}${ser.description.length > 260 ? '…' : ''}</div>` : ''}
        ${ser.items.length ? `<div class="m-grid">${ser.items.map((v, idx) => `
          <article class="m-card" data-yt-play="${esc(v.videoId)}" data-yt-title="${esc(v.title)}" data-yt-ch="${esc(ch.name)}">
            <div class="m-thumb"><img src="${esc(v.thumbnail)}" data-vid="${esc(v.videoId)}" alt="" referrerpolicy="no-referrer" loading="${idx < 10 ? 'eager' : 'lazy'}" decoding="async">${resumeOverlayHtml(v.videoId)}<span class="m-badge" style="left:8px;right:auto;background:rgba(0,0,0,0.75)">Ep ${idx + 1}</span>${v.duration ? `<span class="m-badge">${esc(v.duration)}</span>` : ''}</div>
            <div class="m-card-info"><div style="min-width:0"><h3 class="m-card-title">${esc(v.title)}</h3><div class="m-card-meta">${[v.views, v.age].filter(Boolean).map(esc).join(' · ')}</div></div></div>
          </article>`).join('')}</div>` : `<div class="m-loading">No episodes found in this series.</div>`}
        ${ser.continuation ? `<div style="text-align:center;padding:16px 0 24px"><button type="button" class="m-pill-btn" id="ch-load-more">Load More Episodes</button><div id="ch-sentinel" style="height:2px"></div></div>` : ''}`;
    }
  } else if (isSeriesTab) {
    bodyHtml = ch.items.length ? `
      <div class="m-grid">${ch.items.map((pl, idx) => `
        <article class="m-card" data-ch-series="${esc(pl.playlistId)}" data-ser-t="${esc(pl.title)}" data-ser-c="${esc(pl.videoCountText || '')}">
          <div class="m-thumb">
            <img src="${esc(pl.thumbnail || './icon.svg')}" ${pl.videoId ? `data-vid="${esc(pl.videoId)}"` : ''} alt="" referrerpolicy="no-referrer" loading="${idx < 10 ? 'eager' : 'lazy'}" decoding="async">
            <span class="m-badge" style="background:rgba(12,14,20,0.88);border:1px solid rgba(255,255,255,0.2)">${esc(pl.videoCountText || 'SERIES')}</span>
          </div>
          <div class="m-card-info"><div style="min-width:0"><h3 class="m-card-title">${esc(pl.title)}</h3><div class="m-card-meta">${esc(pl.subtitle || pl.videoCountText || 'YouTube Series')}</div></div></div>
        </article>`).join('')}</div>
      ${ch.continuation ? `<div style="text-align:center;padding:16px 0 24px"><button type="button" class="m-pill-btn" id="ch-load-more">Load More Series</button><div id="ch-sentinel" style="height:2px"></div></div>` : ''}`
      : `<div class="m-loading">No series or playlists found on this channel.</div>`;
  } else {
    bodyHtml = ch.items.length ? `
      <div class="m-grid">${ch.items.map((v, idx) => `
        <article class="m-card" data-yt-play="${esc(v.videoId)}" data-yt-title="${esc(v.title)}" data-yt-ch="${esc(ch.name)}">
          <div class="m-thumb"><img src="${esc(v.thumbnail)}" data-vid="${esc(v.videoId)}" alt="" referrerpolicy="no-referrer" loading="${idx < 10 ? 'eager' : 'lazy'}" decoding="async">${resumeOverlayHtml(v.videoId)}${v.duration ? `<span class="m-badge ${v.isLive ? 'live' : ''}">${esc(v.duration)}</span>` : ''}</div>
          <div class="m-card-info"><div style="min-width:0"><h3 class="m-card-title">${esc(v.title)}</h3><div class="m-card-meta">${[v.views, v.age].filter(Boolean).map(esc).join(' · ')}</div></div></div>
        </article>`).join('')}</div>
      ${ch.continuation ? `<div style="text-align:center;padding:16px 0 24px"><button type="button" class="m-pill-btn" id="ch-load-more">Load More</button><div id="ch-sentinel" style="height:2px"></div></div>` : ''}`
      : `<div class="m-loading">No items on this tab.</div>`;
  }

  pane.innerHTML = `
    <div style="display:flex;gap:8px;margin-bottom:10px">
      <button type="button" class="m-pill-btn" id="ch-back">← Back</button>
      <button type="button" class="m-pill-btn" id="ch-home">Home</button>
    </div>
    <section class="m-ch-hero">
      <div class="m-ch-banner">${ch.banner ? `<img src="${esc(ch.banner)}" alt="" referrerpolicy="no-referrer">` : ''}</div>
      <div class="m-ch-body">
        <div class="m-ch-left">
          <span class="m-ch-big-av">${esc(ch.name.charAt(0).toUpperCase())}${ch.avatar ? `<img src="${esc(ch.avatar)}" alt="" referrerpolicy="no-referrer">` : ''}</span>
          <div style="min-width:0">
            <div style="font-size:1.1rem;font-weight:800">${esc(ch.name)}</div>
            <div class="m-card-meta">${[ch.handle, ch.subscribersText, ch.videosCountText].filter(Boolean).map(esc).join(' · ')}</div>
          </div>
        </div>
        <button type="button" class="m-sub-pill ${subbed ? 'subbed' : ''}" id="ch-sub-btn">${subbed ? 'Subscribed ✓' : 'Subscribe'}</button>
      </div>
      ${ch.description ? `<div class="m-ch-bio">${esc(ch.description)}</div>` : ''}
      <div class="m-chips" style="padding:0 12px 10px">
        ${chTabs.map(([id, lbl]) => `<button type="button" class="m-chip ${state.channelTab === id ? 'active' : ''}" data-ch-tab="${id}">${lbl}</button>`).join('')}
      </div>
    </section>
    ${bodyHtml}
  `;
  hideBrokenImgs(pane);
  pane.querySelector('#ch-back').onclick = goBack;
  pane.querySelector('#ch-home').onclick = goHome;
  pane.querySelector('#ch-sub-btn').onclick = () => { toggleSub(ch); renderChannel(); };
  pane.querySelectorAll('[data-ch-tab]').forEach((b) => b.onclick = () => openChannelPage(ch.channelId, b.dataset.chTab));
  pane.querySelector('#ch-ser-back')?.addEventListener('click', () => { state.activeSeries = null; renderChannel(); });
  pane.querySelector('#ch-ser-play1')?.addEventListener('click', () => {
    const first = state.activeSeries?.items?.[0];
    if (first) openYtVideo(first.videoId, first.title, ch.name);
  });
  pane.querySelectorAll('[data-ch-series]').forEach((el) => el.onclick = () => openChannelSeries(el.dataset.chSeries, { title: el.dataset.serT, videoCountText: el.dataset.serC }));
  pane.querySelectorAll('[data-yt-play]').forEach((el) => el.onclick = () => openYtVideo(el.dataset.ytPlay, el.dataset.ytTitle, el.dataset.ytCh));
  pane.querySelector('#ch-load-more')?.addEventListener('click', loadMoreChannel);
  attachChObs();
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
async function advanceMusicQueue(fromAuto = false) {
  const q = state.musicQueue || [];
  if (!q.length) return;
  const mode = getMusicEndMode();
  if (fromAuto && mode === 'one') {
    if (musicMode === 'embed' && musicIframe) {
      musicEmbedCur = 0;
      musicEmbedEndedFired = false;
      musicEmbedPaused = false;
      sendMusicYtCmd('seekTo', [0, true]);
      sendMusicYtCmd('playVideo');
      syncMusicPlayBtns();
    } else {
      const audio = document.getElementById('m-audio-el');
      if (audio) { audio.currentTime = 0; audio.play().catch(() => {}); }
    }
    return;
  }
  if (state.musicShuffle && q.length > 1) {
    let pick = Math.floor(Math.random() * q.length);
    if (pick === state.musicIdx) pick = (pick + 1) % q.length;
    playMusicTrack(q, pick);
    return;
  }
  if (state.musicIdx + 1 < q.length) {
    playMusicTrack(q, state.musicIdx + 1);
    return;
  }
  if (mode === 'loop') {
    playMusicTrack(q, 0);
    return;
  }
  // Auto-radio: play recommended songs based on the playlist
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
      playMusicTrack(state.musicQueue, nextIdx);
      return;
    }
  } catch {}
  if (mode === 'radio' && q.length) toast('No more recommended songs found — tap Loop Playlist to repeat.');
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
  const ov = document.getElementById('m-pl-modal');
  if (!ov || !track) return;
  const pls = store.musicPlaylists || [];
  const close = () => { ov.classList.remove('open'); ov.innerHTML = ''; };
  ov.innerHTML = `
    <div class="m-modal">
      <div class="m-modal-head">
        <h3>Add to Playlist</h3>
        <button type="button" class="m-icon-btn" id="mpl-m-close">×</button>
      </div>
      <div class="m-card-meta" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(track.title)} · ${esc(track.artist)}</div>
      <form class="m-search-form" id="mpl-m-new" style="height:38px">
        <input type="text" id="mpl-m-name" placeholder="Create new playlist name...">
        <button type="submit" class="m-pill-btn primary" style="height:28px">Create + Add</button>
      </form>
      <div style="display:flex;flex-direction:column;gap:6px">
        ${pls.length ? pls.map((p) => {
          const has = (p.items || []).some((t) => t.videoId === track.videoId);
          const firstT = p.items?.[0];
          return `<div class="m-track-row" data-pick-pl="${esc(p.id)}">
            <img src="${esc(musicThumbUrl(firstT, false))}" data-vid="${esc(firstT?.videoId || '')}" alt="" class="m-track-art" referrerpolicy="no-referrer" decoding="async">
            <div style="flex:1;min-width:0"><div class="m-track-title">${esc(p.name)}</div><div class="m-track-sub">${(p.items || []).length} songs</div></div>
            <span class="m-pill-btn ${has ? '' : 'primary'}" style="height:26px;font-size:0.72rem">${has ? 'Added ✓' : '+ Add'}</span>
          </div>`;
        }).join('') : `<div class="m-card-meta" style="text-align:center;padding:8px 0">No playlists yet — create one above!</div>`}
      </div>
    </div>`;
  hideBrokenImgs(ov);
  ov.classList.add('open');
  ov.onclick = (e) => { if (e.target === ov) close(); };
  ov.querySelector('#mpl-m-close').onclick = close;
  ov.querySelector('#mpl-m-new').onsubmit = (e) => {
    e.preventDefault();
    const nm = ov.querySelector('#mpl-m-name').value.trim();
    const pl = createMusicPlaylist(nm, track);
    if (pl) { toast(`Created "${pl.name}" & added song!`); close(); if (state.tab === 'music') renderMusic(); }
  };
  ov.querySelectorAll('[data-pick-pl]').forEach((row) => row.onclick = () => {
    addTrackToPlaylist(row.dataset.pickPl, track);
    close();
    if (state.tab === 'music') renderMusic();
  });
}

// ---------------- MUSIC ----------------
function renderMusic() {
  const pane = document.getElementById('pane-music');
  const likedIds = new Set((store.likedSongs || []).map((s) => s.videoId));
  const mTab = state.musicTab || 'search';
  const audio = document.getElementById('m-audio-el');

  let bodyHtml = '';
  if (mTab === 'now' && state.musicCur) {
    const cur = state.musicCur;
    const isLiked = likedIds.has(cur.videoId);
    const { cur: curSec, dur: rawDur } = getMusicTimeDur();
    const dur = rawDur || 1;
    const pct = rawDur ? Math.max(0, Math.min(100, (curSec / dur) * 100)) : 0;
    bodyHtml = `
      <div class="m-now-card">
        <img src="${esc(musicThumbUrl(cur, true))}" data-vid="${esc(cur.videoId || '')}" alt="" class="m-now-art" referrerpolicy="no-referrer" decoding="async">
        <div class="m-now-title">${esc(cur.title)}</div>
        <div class="m-now-artist">${esc(cur.artist)}</div>
        <div class="m-scrub" id="m-now-scrub" style="margin:12px 0 4px">
          <div class="m-scrub-track">
            <div class="m-scrub-fill" id="m-now-fill" style="width:${pct}%"></div>
            <div class="m-scrub-knob" id="m-now-knob" style="left:${pct}%"></div>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:var(--ct-text-dim);margin-bottom:12px">
          <span id="m-now-cur">${fmtTime(curSec)}</span>
          <span id="m-now-dur">${fmtTime(rawDur)}</span>
        </div>
        <div class="m-now-ctrls">
          <button type="button" class="m-icon-btn ${state.musicShuffle ? 'active' : ''}" id="mn-shuf" title="Shuffle" aria-label="Shuffle">${M_ICONS.shuffle}</button>
          <button type="button" class="m-icon-btn" id="mn-prev" title="Previous" aria-label="Previous">${M_ICONS.prev}</button>
          <button type="button" class="m-now-play" id="mn-play" aria-label="Play/Pause">${isMusicPaused() ? M_ICONS.play : M_ICONS.pause}</button>
          <button type="button" class="m-icon-btn" id="mn-next" title="Next" aria-label="Next">${M_ICONS.next}</button>
          <button type="button" class="m-icon-btn ${getMusicEndMode() !== 'radio' ? 'active' : ''}" id="mn-rep" title="${musicEndModeLabel()}" style="font-size:0.68rem;width:auto;padding:0 10px;border-radius:999px">${musicEndModeLabel()}</button>
        </div>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px">
          <button type="button" class="m-pill-btn ${isLiked ? 'primary' : ''}" id="mn-like">${isLiked ? '♥ Liked' : '♡ Like Song'}</button>
          <button type="button" class="m-pill-btn" id="mn-add-pl">+ Add to Playlist</button>
        </div>
      </div>
      <div class="m-sec-head"><span>Queue (${state.musicQueue.length})</span></div>
      <div>${state.musicQueue.slice(0, 25).map((t, i) => `
        <div class="m-track-row ${i === state.musicIdx ? 'active-row' : ''}" data-mq-idx="${i}">
          <img src="${esc(musicThumbUrl(t, false))}" data-vid="${esc(t.videoId || '')}" alt="" class="m-track-art" referrerpolicy="no-referrer" loading="${i < 12 ? 'eager' : 'lazy'}" decoding="async">
          <div style="flex:1;min-width:0"><div class="m-track-title">${esc(t.title)}</div><div class="m-track-sub">${esc(t.artist)}</div></div>
        </div>`).join('')}</div>
    `;
  } else if (mTab === 'playlists') {
    const pls = store.musicPlaylists || [];
    const activePl = state.activePlId ? pls.find((p) => p.id === state.activePlId) : null;
    if (activePl) {
      bodyHtml = `
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap">
          <button type="button" class="m-pill-btn" id="mpl-back">← Playlists</button>
          <button type="button" class="m-pill-btn primary" id="mpl-play-all">${M_ICONS.play}<span>Play All</span></button>
          <button type="button" class="m-pill-btn" id="mpl-endmode">${musicEndModeLabel()}</button>
          <button type="button" class="m-pill-btn" id="mpl-del">Delete</button>
        </div>
        <div class="m-sec-head" style="margin-top:0"><span>${esc(activePl.name)} (${activePl.items.length})</span></div>
        <div>${activePl.items.map((t, i) => `
          <div class="m-track-row ${t.unavailable ? 'm-unavail' : ''}" data-pl-idx="${i}">
            <img src="${esc(musicThumbUrl(t, false))}" data-vid="${esc(t.videoId || '')}" alt="" class="m-track-art" referrerpolicy="no-referrer" loading="${i < 12 ? 'eager' : 'lazy'}" decoding="async">
            <div style="flex:1;min-width:0">
              <div class="m-track-title">${esc(t.title || t.videoId)}${t.unavailable ? `<span class="m-unavail-badge">${esc(t.unavailableReason || 'REMOVED')}</span>` : ''}</div>
              <div class="m-track-sub">${esc(t.artist || 'YouTube Music')}</div>
            </div>
            <button type="button" class="m-icon-btn" data-pl-rm="${i}">×</button>
          </div>`).join('')}</div>
      `;
    } else {
      bodyHtml = `
        <form class="m-search-form" id="mpl-new-form" style="margin-bottom:8px;height:38px">
          <input type="text" id="mpl-new-name" placeholder="New playlist name (e.g. Late Night)...">
          <button type="submit" class="m-pill-btn primary" style="height:28px">+ Create</button>
        </form>
        <form class="m-search-form" id="mpl-imp-form" style="margin-bottom:8px;height:38px">
          <input type="text" id="mpl-imp-url" placeholder="Paste YouTube Music playlist URL or ID...">
          <button type="submit" class="m-pill-btn" style="height:28px">Import</button>
        </form>
        <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap">
          <label class="m-file-label">Import Takeout CSV(s)<input type="file" id="mpl-csv-file" accept=".csv,.txt" multiple></label>
        </div>
        ${pls.length ? pls.map((p) => {
          const firstT = p.items?.[0];
          return `
          <div class="m-track-row" data-open-pl="${esc(p.id)}">
            <img src="${esc(musicThumbUrl(firstT, false))}" data-vid="${esc(firstT?.videoId || '')}" alt="" class="m-track-art" referrerpolicy="no-referrer" decoding="async">
            <div style="flex:1;min-width:0">
              <div class="m-track-title">${esc(p.name)}</div>
              <div class="m-track-sub">${(p.items || []).length} songs</div>
            </div>
            <span class="m-card-meta">Open ›</span>
          </div>`;
        }).join('') : `<div class="m-loading">No playlists yet — create one above or import from YouTube Music!</div>`}
      `;
    }
  } else {
    const list = mTab === 'liked' ? (store.likedSongs || []) : mTab === 'history' ? (store.musicHistory || []) : state.musicTracks;
    bodyHtml = `
      ${mTab === 'search' ? `
        <form class="m-search-form" id="music-form" style="margin-bottom:10px;height:38px">
          <input type="search" id="music-input" placeholder="Search song, artist, or slowed + reverb..." value="${esc(state.musicQuery)}">
          <button type="submit" class="m-pill-btn primary" style="height:28px">Search</button>
        </form>
        <div class="m-chips">${MUSIC_EDITIONS.map((ed) => `<button type="button" class="m-chip dashed" data-ed="${esc(ed)}">${esc(ed)}</button>`).join('')}</div>
      ` : ''}
      ${list.length ? `<div>${list.map((t, i) => `
        <div class="m-track-row ${state.musicCur?.videoId === t.videoId ? 'active-row' : ''}" data-m-idx="${i}">
          <img src="${esc(musicThumbUrl(t, false))}" data-vid="${esc(t.videoId || '')}" alt="" class="m-track-art" referrerpolicy="no-referrer" loading="${i < 12 ? 'eager' : 'lazy'}" decoding="async">
          <div style="flex:1;min-width:0">
            <div class="m-track-title">${esc(t.title)}${editionBadge(t.title)}</div>
            <div class="m-track-sub">${esc(t.artist)}</div>
          </div>
          <button type="button" class="m-icon-btn" data-m-addpl="${i}" aria-label="Add to Playlist" title="Add to Playlist">＋</button>
          <button type="button" class="m-icon-btn" data-m-like="${i}" aria-label="Like">${likedIds.has(t.videoId) ? '♥' : '♡'}</button>
        </div>`).join('')}</div>` : `<div class="m-loading">No tracks here yet.</div>`}
    `;
  }

  pane.innerHTML = `
    <div class="m-hero">
      <div class="m-hero-eyebrow">ClearTube Music · All Versions · Ad-Free</div>
      <h1>YouTube Music</h1>
      <p>Search any song, ultimate edition, slowed + reverb, sped up, or remix — zero audio ads.</p>
    </div>
    <div class="m-chips" style="padding-bottom:8px">
      <button type="button" class="m-chip ${mTab === 'search' ? 'active' : ''}" data-mtab="search">Search</button>
      <button type="button" class="m-chip ${mTab === 'playlists' ? 'active' : ''}" data-mtab="playlists">Playlists (${(store.musicPlaylists || []).length})</button>
      ${state.musicCur ? `<button type="button" class="m-chip ${mTab === 'now' ? 'active' : ''}" data-mtab="now">Now Playing</button>` : ''}
      <button type="button" class="m-chip ${mTab === 'liked' ? 'active' : ''}" data-mtab="liked">Liked (${(store.likedSongs || []).length})</button>
      <button type="button" class="m-chip ${mTab === 'history' ? 'active' : ''}" data-mtab="history">History (${(store.musicHistory || []).length})</button>
    </div>
    ${bodyHtml}
  `;
  hideBrokenImgs(pane);
  pane.querySelectorAll('[data-mtab]').forEach((b) => b.addEventListener('click', () => { state.musicTab = b.dataset.mtab; renderMusic(); }));
  pane.querySelector('#music-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadMusic(pane.querySelector('#music-input').value.trim());
  });
  pane.querySelector('#mpl-new-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nm = pane.querySelector('#mpl-new-name')?.value?.trim() || '';
    const pl = createMusicPlaylist(nm);
    if (pl) { state.activePlId = pl.id; toast(`Created playlist "${pl.name}"!`); renderMusic(); }
  });
  pane.querySelector('#mpl-imp-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const u = pane.querySelector('#mpl-imp-url')?.value?.trim() || '';
    if (u) importMusicPlUrl(u);
  });
  pane.querySelector('#mpl-csv-file')?.addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    if (!files.length) return;
    toast('Reading playlist CSV...');
    let total = 0;
    for (const f of files) {
      const txt = await f.text();
      const parsed = parseTakeoutMusicCsv(txt, f.name.replace(/\.csv$/i, ''));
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
  pane.querySelectorAll('[data-open-pl]').forEach((el) => el.addEventListener('click', () => { state.activePlId = el.dataset.openPl; renderMusic(); }));
  pane.querySelector('#mpl-back')?.addEventListener('click', () => { state.activePlId = null; renderMusic(); });
  pane.querySelector('#mpl-del')?.addEventListener('click', () => {
    store.musicPlaylists = (store.musicPlaylists || []).filter((p) => p.id !== state.activePlId);
    state.activePlId = null; saveStore(); toast('Playlist deleted'); renderMusic();
  });
  const activePlObj = state.activePlId ? (store.musicPlaylists || []).find((p) => p.id === state.activePlId) : null;
  pane.querySelector('#mpl-play-all')?.addEventListener('click', () => {
    if (activePlObj?.items?.length) playMusicTrack(activePlObj.items, 0);
  });
  pane.querySelectorAll('[data-pl-idx]').forEach((row) => row.addEventListener('click', (e) => {
    if (e.target.closest('[data-pl-rm]')) return;
    if (activePlObj?.items) playMusicTrack(activePlObj.items, Number(row.dataset.plIdx));
  }));
  pane.querySelectorAll('[data-pl-rm]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!activePlObj) return;
    activePlObj.items.splice(Number(b.dataset.plRm), 1);
    saveStore(); renderMusic();
  }));
  pane.querySelectorAll('[data-ed]').forEach((b) => b.addEventListener('click', () => {
    const base = (pane.querySelector('#music-input')?.value || state.musicQuery || 'Playboi Carti').trim();
    loadMusic(`${base} ${b.dataset.ed.replace(/^\+\s*/, '')}`);
  }));
  const list = mTab === 'liked' ? (store.likedSongs || []) : mTab === 'history' ? (store.musicHistory || []) : state.musicTracks;
  pane.querySelectorAll('[data-m-idx]').forEach((row) => row.addEventListener('click', (e) => {
    if (e.target.closest('[data-m-like], [data-m-addpl]')) return;
    playMusicTrack(list, Number(row.dataset.mIdx));
  }));
  pane.querySelectorAll('[data-m-addpl]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    openAddToPlaylistModal(list[Number(b.dataset.mAddpl)]);
  }));
  pane.querySelector('#mn-add-pl')?.addEventListener('click', () => { if (state.musicCur) openAddToPlaylistModal(state.musicCur); });
  pane.querySelectorAll('[data-mq-idx]').forEach((row) => row.addEventListener('click', () => playMusicTrack(state.musicQueue, Number(row.dataset.mqIdx))));
  pane.querySelectorAll('[data-m-like]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const tr = list[Number(b.dataset.mLike)];
    const exists = store.likedSongs.some((s) => s.videoId === tr.videoId);
    store.likedSongs = exists ? store.likedSongs.filter((s) => s.videoId !== tr.videoId) : [tr, ...store.likedSongs];
    saveStore();
    toast(exists ? 'Removed from Liked' : 'Liked song!');
    renderMusic();
  }));
  // Now Playing bindings
  pane.querySelector('#mn-play')?.addEventListener('click', () => document.getElementById('mm-play').click());
  pane.querySelector('#mn-next')?.addEventListener('click', () => document.getElementById('mm-next').click());
  pane.querySelector('#mn-prev')?.addEventListener('click', () => {
    if (!state.musicQueue.length) return;
    playMusicTrack(state.musicQueue, (state.musicIdx - 1 + state.musicQueue.length) % state.musicQueue.length);
  });
  pane.querySelector('#mn-shuf')?.addEventListener('click', () => { state.musicShuffle = !state.musicShuffle; toast(state.musicShuffle ? 'Shuffle ON' : 'Shuffle OFF'); renderMusic(); });
  pane.querySelector('#mn-rep')?.addEventListener('click', cycleMusicEndMode);
  pane.querySelector('#mpl-endmode')?.addEventListener('click', cycleMusicEndMode);
  pane.querySelector('#mn-like')?.addEventListener('click', () => {
    const tr = state.musicCur; if (!tr) return;
    const exists = store.likedSongs.some((s) => s.videoId === tr.videoId);
    store.likedSongs = exists ? store.likedSongs.filter((s) => s.videoId !== tr.videoId) : [tr, ...store.likedSongs];
    saveStore();
    toast(exists ? 'Removed from Liked' : 'Liked song!');
    renderMusic();
  });
  pane.querySelector('#m-now-scrub')?.addEventListener('pointerdown', (ev) => {
    const { dur } = getMusicTimeDur();
    if (!(dur > 0)) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    seekMusicTo(Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)) * dur);
  });
}

async function loadMusic(q, forceSearchTab = true) {
  state.musicQuery = q || 'popular music hits';
  if (forceSearchTab) state.musicTab = 'search';
  const pane = document.getElementById('pane-music');
  if (state.musicTab === 'search') pane.innerHTML = `<div class="m-loading"><div class="m-spinner"></div>Searching all versions...</div>`;
  try {
    state.musicTracks = await ytmSearch(state.musicQuery);
    if (state.tab === 'music' && state.musicTab === 'search') renderMusic();
  } catch (e) {
    if (state.musicTab === 'search') pane.innerHTML = `<div class="m-loading">Music error: ${esc(e.message)}</div>`;
  }
}

async function playMusicTrack(queue, idx) {
  const tr = queue[idx];
  if (!tr) return;
  if (tr.unavailable) {
    toast(`"${tr.title || 'Track'}" is ${tr.unavailableReason || 'removed'} — skipping`);
    if (musicSkipStreak < 5 && idx + 1 < queue.length) {
      musicSkipStreak++;
      setTimeout(() => playMusicTrack(queue, idx + 1), 350);
    } else musicSkipStreak = 0;
    return;
  }
  if (state.watchMini) closeMiniPlayer();
  stopActiveShort();
  const token = ++musicPlayToken;
  stopMusicEmbed();
  musicMode = 'audio';
  state.musicQueue = queue;
  state.musicIdx = idx;
  state.musicCur = tr;
  store.musicHistory = [tr, ...(store.musicHistory || []).filter((h) => h.videoId !== tr.videoId)].slice(0, 60);
  saveStore();
  const bar = document.getElementById('m-mini-music');
  bar.style.display = 'flex';
  const mmArt = document.getElementById('mm-art');
  if (mmArt) {
    mmArt.dataset.fbStep = '0';
    mmArt.dataset.vid = tr.videoId || '';
    mmArt.src = musicThumbUrl(tr, false);
    attachMusicImgFallback(mmArt);
  }
  document.getElementById('mm-title').textContent = tr.title;
  document.getElementById('mm-artist').textContent = 'Loading stream...';
  const audio = document.getElementById('m-audio-el');
  audio.pause();
  audio.removeAttribute('src');
  try {
    const url = await ytGetAudioUrl(tr.videoId);
    if (token !== musicPlayToken) return;
    if (!url) throw new Error('Direct audio unavailable');
    audio.src = url;
    await audio.play();
    if (token !== musicPlayToken) { audio.pause(); return; }
    musicSkipStreak = 0;
    document.getElementById('mm-artist').textContent = tr.artist;
    syncMusicPlayBtns();
    if (state.tab === 'music') renderMusic();
  } catch {
    if (token !== musicPlayToken) return;
    // Automatic hidden youtube-nocookie audio bridge when InnerTube blocks direct streams
    startMusicEmbed(tr, token);
  }
}

// ---------------- TWITCH ----------------
let twObs = null;
function attachTwInfinite() {
  if (twObs) { twObs.disconnect(); twObs = null; }
  const sent = document.getElementById('m-tw-sentinel');
  if (!sent || !state.twHasMore || state.twTab !== 'browse' || state.twQuery) return;
  twObs = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && state.tab === 'twitch' && state.twTab === 'browse') loadMoreTwitch();
  }, { root: document.getElementById('m-stage'), rootMargin: '420px' });
  twObs.observe(sent);
}

function twCardHtml(s) {
  const followed = store.twitchFollows.some((f) => f.login === s.login);
  const live = s.isLive !== false;
  return `
    <article class="m-card" ${live ? `data-tw-play="${esc(s.login)}"` : `data-tw-prof="${esc(s.login)}"`}>
      <div class="m-thumb" style="${live ? '' : 'background:linear-gradient(135deg,#2d145c,#141024);display:flex;align-items:center;justify-content:center'}">
        ${live && s.thumbnail
          ? `<img src="${esc(s.thumbnail)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><span class="m-badge live">LIVE</span>`
          : `<span class="m-ch-big-av" style="width:68px;height:68px;border-width:2px;background:linear-gradient(135deg,#9147ff,#5c16c5)">${esc((s.displayName || s.login).charAt(0).toUpperCase())}${s.avatar ? `<img src="${esc(s.avatar)}" alt="" referrerpolicy="no-referrer">` : ''}</span><span class="m-badge" style="background:rgba(145,71,255,0.85)">PROFILE</span>`}
      </div>
      <div class="m-card-info">
        <button type="button" class="m-ch-link" data-tw-prof="${esc(s.login)}" aria-label="${esc(s.displayName)} profile">${avHtml(s.avatar, s.displayName, true)}</button>
        <div style="min-width:0;flex:1">
          <h3 class="m-card-title">${esc(live ? s.title : s.displayName)}</h3>
          <div class="m-card-meta"><button type="button" class="m-ch-link" data-tw-prof="${esc(s.login)}">${esc(live ? s.displayName : `@${s.login}`)}</button> · ${esc(s.viewersText || (live ? 'LIVE' : 'Offline'))}</div>
          <div style="display:flex;align-items:center;gap:6px;margin-top:5px">
            <button type="button" class="m-mini-follow" data-tw-prof="${esc(s.login)}" style="border-color:var(--ct-border);color:var(--ct-text-muted);background:var(--ct-surface-2)">Profile</button>
          </div>
        </div>
      </div>
    </article>`;
}

function bindTwCards(root) {
  hideBrokenImgs(root);
  root.querySelectorAll('[data-tw-prof]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('[data-tw-unfollow], button[data-tw-play]')) return;
    e.stopPropagation();
    openTwitchChannel(el.dataset.twProf);
  }));
  root.querySelectorAll('[data-tw-play]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('[data-tw-f], [data-tw-prof]')) return;
    openTwitchStream(el.dataset.twPlay);
  }));
  root.querySelectorAll('[data-tw-f]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const login = b.dataset.twF;
    const idx = store.twitchFollows.findIndex((f) => f.login === login);
    if (idx >= 0) store.twitchFollows.splice(idx, 1);
    else store.twitchFollows.unshift({ login, displayName: b.dataset.twFn || login, avatar: b.dataset.twFa || '' });
    saveStore();
    toast(idx >= 0 ? `Unfollowed ${login}` : `Following ${b.dataset.twFn || login}!`);
    const now = idx < 0;
    document.querySelectorAll(`[data-tw-f="${CSS.escape(login)}"]`).forEach((btn) => {
      btn.classList.toggle('followed', now);
      btn.textContent = now ? 'Following ✓' : '+ Follow';
    });
    const fChip = document.getElementById('m-tw-tab-follow');
    if (fChip) fChip.textContent = `Following (${store.twitchFollows.length})`;
  }));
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
  const isFollowing = state.twTab === 'following';
  const sortedFollows = [...store.twitchFollows].sort((a, b) => (state.twFollowStatuses[b.login.toLowerCase()]?.isLive ? 1 : 0) - (state.twFollowStatuses[a.login.toLowerCase()]?.isLive ? 1 : 0));
  const liveFollows = sortedFollows.filter((f) => state.twFollowStatuses[f.login.toLowerCase()]?.isLive);
  const allVods = sortedFollows
    .flatMap((f) => state.twFollowStatuses[f.login.toLowerCase()]?.vods || [])
    .sort((a, b) => (b.publishedMs || 0) - (a.publishedMs || 0));
  pane.innerHTML = `
    <div class="m-hero twitch">
      <div class="m-hero-eyebrow">ClearTube Twitch · Built-In Ad Blocker</div>
      <h1>Twitch Live</h1>
      <p>Ad-free live streams with custom frosted overlay, Live DVR rewind &amp; real-time anonymous chat.</p>
    </div>
    <div class="m-chips" style="padding-bottom:8px">
      <button type="button" class="m-chip ${!isFollowing ? 'active' : ''}" id="m-tw-tab-browse">Browse Live</button>
      <button type="button" class="m-chip ${isFollowing ? 'active' : ''}" id="m-tw-tab-follow">Following (${store.twitchFollows.length})</button>
    </div>
    ${isFollowing ? `
      <form class="m-search-form" id="tw-add-follow-form" style="margin-bottom:10px;height:38px">
        <input type="text" id="tw-add-follow-input" placeholder="Follow Twitch username (e.g. shroud)...">
        <button type="submit" class="m-pill-btn tw" style="height:28px">+ Follow</button>
      </form>
      ${sortedFollows.length ? `
        <div class="m-sub-strip" style="margin-bottom:12px">${sortedFollows.map((f) => {
          const st = state.twFollowStatuses[f.login.toLowerCase()];
          const isLive = Boolean(st?.isLive);
          const av = st?.avatar || f.avatar;
          return `<button type="button" class="m-sub-avatar-btn" ${isLive ? `data-tw-play="${esc(f.login)}"` : `data-tw-prof="${esc(f.login)}"`} title="${esc(f.displayName)}">
            <span class="m-sub-ring" style="${isLive ? 'border:2.5px solid #eb0400;box-shadow:0 0 0 2px rgba(235,4,0,0.28)' : 'border:2px solid rgba(145,71,255,0.45)'}">${esc((f.displayName || f.login).charAt(0).toUpperCase())}${av ? `<img src="${esc(av)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">` : ''}${isLive ? `<span style="position:absolute;bottom:-2px;left:50%;transform:translateX(-50%);background:#eb0400;color:#fff;font-size:0.52rem;font-weight:800;padding:1px 5px;border-radius:999px;line-height:1.2">LIVE</span>` : ''}</span>
            <span class="m-sub-name">${esc(f.displayName)}</span>
          </button>`;
        }).join('')}</div>
        <div class="m-sec-head" style="margin-top:0"><span>Live Now (${liveFollows.length})</span><button type="button" class="m-pill-btn" id="m-tw-refresh-fol" style="height:26px">Refresh</button></div>
        ${liveFollows.length ? `<div class="m-grid" style="margin-bottom:14px">${liveFollows.map((f) => {
          const st = state.twFollowStatuses[f.login.toLowerCase()];
          return `<article class="m-card" data-tw-play="${esc(f.login)}">
            <div class="m-thumb"><img src="${esc(st.thumbnail || st.avatar || f.avatar)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><span class="m-badge live">LIVE</span><span class="m-badge" style="left:8px;right:auto;background:rgba(0,0,0,0.72)">${esc(st.viewersText)}</span></div>
            <div class="m-card-info">${avHtml(st.avatar || f.avatar, f.displayName, true)}<div style="min-width:0;flex:1"><h3 class="m-card-title">${esc(st.title || `${f.displayName} Live`)}</h3><div class="m-card-meta">${esc(f.displayName)}${st.game ? ` · ${esc(st.game)}` : ''}</div></div><button type="button" class="m-pill-btn" data-tw-prof="${esc(f.login)}" style="height:26px">Profile</button></div>
          </article>`;
        }).join('')}</div>` : `<div class="m-card-meta" style="margin-bottom:14px">No followed streamers are live right now.</div>`}
        <div class="m-sec-head"><span>Recent Past Streams (${allVods.length})</span></div>
        ${allVods.length ? `<div class="m-grid">${allVods.map((v) => {
          const vp = store.watchProgress?.[`twvod:${v.id}`];
          const vpct = vp?.duration > 0 ? Math.min(100, Math.round((vp.time / vp.duration) * 100)) : 0;
          const vres = getSavedResumeTime(`twvod:${v.id}`);
          return `<article class="m-card" data-tw-vod="${esc(v.id)}" data-tw-vl="${esc(v.login)}" data-tw-vdn="${esc(v.displayName)}" data-tw-vav="${esc(v.avatar)}" data-tw-vt="${esc(v.title)}" data-tw-vth="${esc(v.thumbnail)}" data-tw-vd="${esc(v.durationSec || 0)}" data-tw-vv="${esc(v.views)}">
            <div class="m-thumb"><img src="${esc(v.thumbnail)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><span class="m-badge" style="left:8px;right:auto;background:rgba(145,71,255,0.9)">${vres ? `Resume ${fmtTime(vres)}` : 'VOD'}</span>${v.duration ? `<span class="m-badge">${esc(v.duration)}</span>` : ''}${vpct > 0 ? `<div class="m-prog-track"><div class="m-prog-fill" style="width:${vpct}%"></div></div>` : ''}</div>
            <div class="m-card-info">${avHtml(v.avatar, v.displayName, true)}<div style="min-width:0;flex:1"><h3 class="m-card-title">${esc(v.title)}</h3><div class="m-card-meta">${esc(v.displayName)}${v.publishedAt ? ` · ${esc(fmtAgo(v.publishedAt))}` : ''}${v.views ? ` · ${esc(v.views)}` : ''}</div></div></div>
          </article>`;
        }).join('')}</div>` : `<div class="m-card-meta">Loading recent past streams...</div>`}
      ` : `<div class="m-card-meta">Tap + Follow on any Twitch stream or enter a username above.</div>`}
    ` : `
      <form class="m-search-form" id="tw-form" style="margin-bottom:10px;height:38px">
        <input type="search" id="tw-input" placeholder="Search profiles, streamers or paste twitch.tv/..." value="${esc(state.twQuery)}">
        <button type="submit" class="m-pill-btn tw" style="height:28px">Find</button>
      </form>
      ${state.twCats.length ? `<div class="m-cat-strip">${state.twCats.map((c) => `
        <button type="button" class="m-cat-card ${state.twGame === c.name ? 'active' : ''}" data-tw-g="${esc(c.name)}">
          <img src="${esc(c.boxArt)}" alt="" loading="lazy" decoding="async">
          <div class="m-cat-name">${esc(c.displayName)}</div>
        </button>`).join('')}</div>` : ''}
      <div class="m-grid" id="m-tw-grid">${state.twStreams.map(twCardHtml).join('')}</div>
      <div id="m-tw-more-bar" style="text-align:center;padding:16px 0">
        ${state.twHasMore && !state.twQuery ? `<button type="button" class="m-pill-btn" id="m-tw-more-btn">Load More Streams</button><div id="m-tw-sentinel" style="height:1px"></div>` : `<span class="m-card-meta">${state.twStreams.length} ${state.twQuery ? 'profiles/channels found' : 'live streams loaded'}</span>`}
      </div>
    `}
  `;
  pane.querySelector('#m-tw-tab-browse')?.addEventListener('click', () => { state.twTab = 'browse'; renderTwitch(); });
  pane.querySelector('#m-tw-tab-follow')?.addEventListener('click', async () => {
    state.twTab = 'following';
    renderTwitch();
    if (store.twitchFollows.length) {
      state.twFollowStatuses = await twitchCheckFollowedLive(store.twitchFollows.map((f) => f.login));
      if (state.tab === 'twitch' && state.twTab === 'following') renderTwitch();
    }
  });
  pane.querySelector('#m-tw-refresh-fol')?.addEventListener('click', async () => {
    if (!store.twitchFollows.length) return;
    toast('Refreshing followed channels...');
    state.twFollowStatuses = await twitchCheckFollowedLive(store.twitchFollows.map((f) => f.login));
    if (state.tab === 'twitch' && state.twTab === 'following') renderTwitch();
  });
  pane.querySelectorAll('[data-tw-vod]').forEach((el) => el.addEventListener('click', () => {
    openTwitchVod(el.dataset.twVod, {
      login: el.dataset.twVl,
      displayName: el.dataset.twVdn,
      avatar: el.dataset.twVav,
      title: el.dataset.twVt,
      thumbnail: el.dataset.twVth,
      durationSec: Number(el.dataset.twVd) || 0,
      views: el.dataset.twVv
    });
  }));
  pane.querySelector('#tw-add-follow-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = pane.querySelector('#tw-add-follow-input').value.trim();
    const login = raw.replace(/^.*twitch\.tv\//i, '').replace(/^@/, '').split(/[/?#]/)[0].toLowerCase();
    if (!/^[a-z0-9_]{2,25}$/.test(login)) { toast('Enter a valid username'); return; }
    if (!store.twitchFollows.some((f) => f.login === login)) {
      store.twitchFollows.unshift({ login, displayName: login, avatar: '' });
      saveStore();
      toast(`Following ${login}!`);
    }
    renderTwitch();
  });
  pane.querySelectorAll('[data-tw-unfollow]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    store.twitchFollows = store.twitchFollows.filter((f) => f.login !== b.dataset.twUnfollow);
    saveStore();
    renderTwitch();
  }));
  pane.querySelector('#tw-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = pane.querySelector('#tw-input').value.trim();
    if (!q) return loadTwitch('');
    if (/twitch\.tv\/videos\/\d+/i.test(q)) return openTwitchVod(q);
    if (/twitch\.tv\//i.test(q)) return openTwitchChannel(q);
    state.twQuery = q;
    state.twHasMore = false;
    try { state.twStreams = await twitchSearch(q); renderTwitch(); } catch (err) { toast(err.message); }
  });
  pane.querySelectorAll('[data-tw-g]').forEach((b) => b.addEventListener('click', () => loadTwitch(b.dataset.twG === state.twGame ? '' : b.dataset.twG)));
  pane.querySelector('#m-tw-more-btn')?.addEventListener('click', loadMoreTwitch);
  bindTwCards(pane);
  attachTwInfinite();
}

async function loadTwitch(game = '') {
  state.twGame = game;
  state.twQuery = '';
  state.twTab = 'browse';
  state.twNextCatIdx = 0;
  state.twSingleSortDone = false;
  state.twHasMore = true;
  const pane = document.getElementById('pane-twitch');
  pane.innerHTML = `<div class="m-loading"><div class="m-spinner"></div>Loading Twitch live streams...</div>`;
  try {
    const res = await twitchBrowse(game, 'VIEWER_COUNT');
    state.twStreams = res.streams;
    if (!game && res.categories?.length) state.twCats = res.categories;
    state.twHasMore = game ? true : state.twCats.length > 0;
    state.twLoaded = true;
    renderTwitch();
  } catch (e) { pane.innerHTML = `<div class="m-loading">Twitch error: ${esc(e.message)}</div>`; }
}

async function loadMoreTwitch() {
  if (state.twLoadingMore || !state.twHasMore || state.twQuery) return;
  state.twLoadingMore = true;
  const btn = document.getElementById('m-tw-more-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading...'; }
  try {
    const seen = new Set(state.twStreams.map((s) => s.login));
    let fresh = [];
    if (state.twGame) {
      if (!state.twSingleSortDone) {
        state.twSingleSortDone = true;
        const r = await twitchBrowse(state.twGame, 'RECENT');
        fresh = (r.streams || []).filter((s) => !seen.has(s.login));
      }
      state.twHasMore = false;
    } else {
      while (state.twNextCatIdx < state.twCats.length && !fresh.length) {
        const cat = state.twCats[state.twNextCatIdx++];
        const r = await twitchBrowse(cat.name, 'VIEWER_COUNT');
        fresh = (r.streams || []).filter((s) => !seen.has(s.login));
      }
      if (state.twNextCatIdx >= state.twCats.length) state.twHasMore = false;
    }
    if (fresh.length) {
      state.twStreams.push(...fresh);
      const grid = document.getElementById('m-tw-grid');
      if (grid) {
        const tmp = document.createElement('div');
        tmp.innerHTML = fresh.map(twCardHtml).join('');
        while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
        bindTwCards(grid);
      }
    }
  } finally {
    state.twLoadingMore = false;
    const bar = document.getElementById('m-tw-more-bar');
    if (bar) {
      bar.innerHTML = state.twHasMore ? `<button type="button" class="m-pill-btn" id="m-tw-more-btn">Load More Streams</button><div id="m-tw-sentinel" style="height:1px"></div>` : `<span class="m-card-meta">${state.twStreams.length} live streams loaded</span>`;
      bar.querySelector('#m-tw-more-btn')?.addEventListener('click', loadMoreTwitch);
      attachTwInfinite();
    }
  }
}

// ---------------- WATCH OVERLAY (YouTube & Twitch + Live DVR!) ----------------
async function loadOfflineList() {
  const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
  if (!plugin?.listOffline) return;
  try {
    const r = await plugin.listOffline();
    state.offlineList = Array.isArray(r?.items) ? r.items : [];
  } catch {}
}

function findOfflineVideo(videoId) {
  return (state.offlineList || []).find((x) => x.videoId === videoId) || null;
}

function fmtBytesMb(bytes) {
  const mb = (Number(bytes) || 0) / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round((Number(bytes) || 0) / 1024))} KB`;
}

async function startOfflineDownload(s) {
  const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
  if (!plugin?.downloadOffline) {
    toast('Offline downloads work inside the Android Phone / Tablet APK.');
    return;
  }
  if (!s?.videoId) return;
  const existing = findOfflineVideo(s.videoId);
  if (existing) { toast('Already saved offline! Open Library to watch or delete.'); return; }
  if (state.offlineDownloadingId) { toast('Another download is already running...'); return; }

  const pickDirectMp4 = (qs = []) => qs.find((q) => q?.videoUrl && q.videoUrl.startsWith('https://') && !q.isHls && !q.isAdaptive && (q.height || 0) <= 720)
    || qs.find((q) => q?.videoUrl && q.videoUrl.startsWith('https://') && !q.isHls && !q.isAdaptive);

  let targetQ = pickDirectMp4(s.qualities || []);
  if (!targetQ) {
    toast('Preparing offline video...');
    try {
      const fresh = await ytGetStream(s.videoId);
      targetQ = pickDirectMp4(fresh?.qualities || []);
    } catch {}
  }
  if (!targetQ?.videoUrl) {
    toast('This video cannot be downloaded directly (protected stream).');
    return;
  }

  state.offlineDownloadingId = s.videoId;
  state.offlinePct = 0;
  const btn = document.getElementById('w-dl');
  if (btn) btn.innerHTML = `${M_ICONS.download}<span>0%</span>`;
  let listener = null;
  try {
    listener = await plugin.addListener?.('offlineProgress', (ev) => {
      if (ev?.videoId !== s.videoId) return;
      state.offlinePct = Number(ev.percent) || 0;
      const b = document.getElementById('w-dl');
      if (b) b.innerHTML = `${M_ICONS.download}<span>${state.offlinePct}%</span>`;
    });
    const r = await plugin.downloadOffline({
      videoId: s.videoId,
      url: targetQ.videoUrl,
      title: s.title || 'Video',
      channel: s.channel || '',
      thumbnail: s.thumbnail || `https://i.ytimg.com/vi/${s.videoId}/mqdefault.jpg`,
      duration: s.durationSec ? fmtTime(s.durationSec) : '',
      durationSec: Math.floor(Number(s.durationSec) || 0)
    });
    if (r?.ok) {
      await loadOfflineList();
      toast('Saved offline! Watch anytime in Library.');
    }
  } catch (e) {
    toast(e?.message || 'Offline download failed.');
  } finally {
    listener?.remove?.();
    state.offlineDownloadingId = '';
    state.offlinePct = -1;
    const b = document.getElementById('w-dl');
    if (b) {
      const saved = Boolean(findOfflineVideo(s.videoId));
      b.classList.toggle('primary', saved);
      b.innerHTML = `${M_ICONS.download}<span>${saved ? 'Saved Offline ✓' : 'Download'}</span>`;
    }
    if (state.tab === 'library') renderLibrary();
  }
}

async function openYtVideo(videoId, title = '', channel = '', opts = {}) {
  const keepMini = Boolean(opts?.keepMini);
  destroyMedia();
  pauseAllMusic();
  document.getElementById('m-mini-music').style.display = 'none';
  if (keepMini) {
    state.watchMini = true;
    document.getElementById('pane-watch')?.classList.add('m-mini-mode');
  } else {
    switchTab('watch');
  }
  const pane = document.getElementById('pane-watch');
  pane.innerHTML = `<div class="m-player-nav"><button type="button" class="m-pill-btn" id="w-back">${M_ICONS.back}<span>Back</span></button><button type="button" class="m-pill-btn" id="w-home">${M_ICONS.home}<span>Home</span></button><span class="m-ad-pill">Ad-Free</span></div><div class="m-loading"><div class="m-spinner"></div>Extracting clean ad-free stream...</div>`;
  pane.querySelector('#w-back').onclick = goBack;
  pane.querySelector('#w-home').onclick = goHome;

  const isGeneric = (x, bad) => !x || bad.includes(String(x).trim().toLowerCase());
  const cleanTitle = !isGeneric(title, ['youtube video', 'video', 'youtube']) ? title : '';
  const cleanCh = !isGeneric(channel, ['youtube', 'shorts']) ? channel : '';

  const offlineHit = findOfflineVideo(videoId);
  if (offlineHit?.filePath && window.Capacitor?.convertFileSrc) {
    const localUrl = window.Capacitor.convertFileSrc(offlineHit.filePath);
    const resumeSec = getSavedResumeTime(videoId);
    state.watchItem = {
      videoId,
      title: offlineHit.title || cleanTitle || 'Offline Video',
      channel: offlineHit.channel || cleanCh || 'Saved Offline',
      channelId: '',
      thumbnail: offlineHit.thumbnail || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      durationSec: Number(offlineHit.durationSec) || 0,
      resumeSec,
      isLive: false,
      isOffline: true,
      mode: 'direct',
      qualities: [{ label: 'Offline', videoUrl: localUrl, isHls: false, isAdaptive: false }],
      description: 'Playing locally from ClearTube Offline Downloads — zero internet needed!',
      comments: [],
      commentsLoading: false
    };
    state.watchSource = 'yt';
    state.watchQualityIdx = 0;
    renderWatch();
    return;
  }

  try {
    const [stream, segs, meta] = await Promise.all([
      ytGetStream(videoId),
      store.sponsorBlock ? getSponsorSegments(videoId) : Promise.resolve([]),
      ytGetWatchMeta(videoId).catch(() => null)
    ]);
    sbSegs = segs || [];
    sbSkipped = new Set();

    const realTitle = meta?.title || cleanTitle || (!isGeneric(stream.title, ['youtube video']) ? stream.title : 'Video');
    const realChannel = meta?.channel || cleanCh || (!isGeneric(stream.channel, ['youtube']) ? stream.channel : 'Creator');
    const realChId = meta?.channelId || stream.channelId || '';

    store.history = [{
      videoId, title: realTitle, channel: realChannel, channelId: realChId,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`
    }, ...store.history.filter((h) => h.videoId !== videoId)].slice(0, 120);
    saveStore();

    const resumeSec = !stream.isLive ? getSavedResumeTime(videoId) : 0;
    const patchedEmbed = stream.mode === 'jsapi'
      ? buildJsApiEmbedUrl(videoId, resumeSec, store.showSubtitles === true)
      : stream.embedUrl && resumeSec > 0 && !/[?&]start=/.test(stream.embedUrl)
        ? `${stream.embedUrl}${stream.embedUrl.includes('?') ? '&' : '?'}start=${resumeSec}`
        : stream.embedUrl;

    state.watchItem = {
      ...stream,
      embedUrl: patchedEmbed,
      resumeSec,
      title: realTitle,
      channel: realChannel,
      channelId: realChId,
      avatar: meta?.avatar || stream.avatar || '',
      subscribersText: meta?.subscribersText || '',
      viewsText: meta?.viewsText || '',
      dateText: meta?.dateText || '',
      description: meta?.description || '',
      channelBio: '',
      comments: [],
      commentsLoading: Boolean(meta?.commentsToken),
      descExpanded: false
    };
    state.watchSource = 'yt';
    const qList = stream.qualities || [];
    const ecoIdx = store.ecoMode ? qList.findIndex((q) => (q.height || 9999) <= 480) : -1;
    state.watchQualityIdx = ecoIdx >= 0 ? ecoIdx : (store.ecoMode && qList.length ? qList.length - 1 : 0);
    renderWatch();

    // Load comments & channel bio slightly after playback starts to prevent initial frame stutter
    const asyncMetaTimer = setTimeout(() => {
      if (state.watchItem?.videoId !== videoId) return;
      if (meta?.commentsToken) {
        ytGetComments(meta.commentsToken).then((res) => {
          if (state.watchItem?.videoId !== videoId) return;
          const list = Array.isArray(res) ? res : (res?.comments || []);
          state.watchItem.comments = list;
          state.watchItem.commentsNextToken = Array.isArray(res) ? null : (res?.nextToken || null);
          state.watchItem.commentsLoading = false;
          updateMobileCommentsDom(videoId);
        });
      }
      if (realChId) {
        ytGetChannel(realChId, 'videos').then((ch) => {
          if (state.watchItem?.videoId !== videoId) return;
          if (ch?.avatar && !state.watchItem.avatar) {
            state.watchItem.avatar = ch.avatar;
            const avWrap = document.getElementById('w-open-ch');
            if (avWrap) avWrap.innerHTML = avHtml(ch.avatar, realChannel, false);
          }
          if (!ch?.description) return;
          state.watchItem.channelBio = ch.description;
          const bio = document.getElementById('w-bio-wrap');
          if (bio) {
            bio.style.display = 'block';
            bio.innerHTML = `<strong style="color:var(--ct-text);display:block;margin-bottom:4px">About ${esc(realChannel)}</strong>${esc(ch.description.slice(0, 420))}${ch.description.length > 420 ? '…' : ''}`;
          }
        }).catch(() => {});
      }
    }, 850);
    void asyncMetaTimer;
  } catch (e) {
    pane.innerHTML += `<div class="m-loading">Error: ${esc(e.message)}</div>`;
  }
}

function updateMobileCommentsDom(videoId) {
  const box = document.getElementById('w-comments-wrap');
  const head = document.getElementById('w-comments-head');
  if (!box || !state.watchItem || state.watchItem.videoId !== videoId) return;
  const cmts = state.watchItem.comments || [];
  const nextTok = state.watchItem.commentsNextToken || null;
  if (head) head.textContent = `Comments${cmts.length ? ` (${cmts.length}${nextTok ? '+' : ''})` : ''}`;
  box.innerHTML = renderCommentsHtml(cmts, nextTok);
  const moreBtn = document.getElementById('w-comments-more');
  const scroller = box.querySelector('.m-comment-list');
  const loadMore = async () => {
    const tok = state.watchItem?.commentsNextToken;
    if (!tok || state.watchItem.commentsFetchingMore) return;
    state.watchItem.commentsFetchingMore = true;
    if (moreBtn) { moreBtn.disabled = true; moreBtn.textContent = 'Loading more comments...'; }
    try {
      const res = await ytGetComments(tok);
      if (state.watchItem?.videoId !== videoId) return;
      const fresh = Array.isArray(res) ? res : (res?.comments || []);
      state.watchItem.comments = [...(state.watchItem.comments || []), ...fresh];
      state.watchItem.commentsNextToken = Array.isArray(res) ? null : (res?.nextToken || null);
    } finally {
      if (state.watchItem?.videoId === videoId) {
        state.watchItem.commentsFetchingMore = false;
        updateMobileCommentsDom(videoId);
      }
    }
  };
  moreBtn?.addEventListener('click', loadMore);
  scroller?.addEventListener('scroll', () => {
    if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 120) loadMore();
  }, { passive: true });
}

function renderCommentsHtml(comments = [], nextToken = null) {
  if (!comments.length) return `<div class="m-card-meta" style="padding:0 12px 14px">No comments available.</div>`;
  return `<div class="m-comment-list">${comments.map((c) => `
    <div class="m-comment-row">
      ${avHtml(c.avatar, c.author)}
      <div class="m-comment-body">
        <div class="m-comment-head"><strong>${esc(c.author)}</strong>${esc(c.time)}</div>
        <div>${esc(c.text)}</div>
        ${c.likes ? `<div class="m-card-meta" style="margin-top:4px">${esc(c.likes)} likes</div>` : ''}
      </div>
    </div>`).join('')}
    ${nextToken ? `<button type="button" class="m-pill-btn primary" id="w-comments-more" style="align-self:center;margin:4px 0 8px">Load More Comments</button>` : ''}
  </div>`;
}

async function openTwitchChannel(login) {
  if (!login) return;
  destroyMedia();
  switchTab('channel');
  const pane = document.getElementById('pane-channel');
  pane.innerHTML = `<div style="display:flex;gap:8px;margin-bottom:10px"><button type="button" class="m-pill-btn" id="tch-back">${M_ICONS.back}<span>Back</span></button><button type="button" class="m-pill-btn" id="tch-home">${M_ICONS.home}<span>Home</span></button></div><div class="m-loading"><div class="m-spinner"></div>Loading Twitch profile...</div>`;
  pane.querySelector('#tch-back').onclick = goBack;
  pane.querySelector('#tch-home').onclick = goHome;
  try {
    const ch = await twitchGetChannel(login);
    const isFol = store.twitchFollows.some((f) => f.login === ch.login);
    pane.innerHTML = `
      <div style="display:flex;gap:8px;margin-bottom:10px">
        <button type="button" class="m-pill-btn" id="tch-back">${M_ICONS.back}<span>Back</span></button>
        <button type="button" class="m-pill-btn" id="tch-home">${M_ICONS.home}<span>Home</span></button>
      </div>
      <section class="m-ch-hero" style="border-color:rgba(145,71,255,0.35)">
        <div class="m-ch-banner">${ch.banner ? `<img src="${esc(ch.banner)}" alt="" referrerpolicy="no-referrer">` : ''}</div>
        <div class="m-ch-body">
          <div class="m-ch-left">
            <span class="m-ch-big-av" style="background:linear-gradient(135deg,#9147ff,#5c16c5)">${esc(ch.displayName.charAt(0).toUpperCase())}${ch.avatar ? `<img src="${esc(ch.avatar)}" alt="">` : ''}</span>
            <div style="min-width:0">
              <div style="font-size:1.15rem;font-weight:800">${esc(ch.displayName)} ${ch.isLive ? '<span class="m-badge live" style="position:static;margin-left:6px">LIVE</span>' : ''}</div>
              <div class="m-card-meta">${[`@${ch.login}`, ch.followersText].filter(Boolean).map(esc).join(' · ')}</div>
            </div>
          </div>
          <button type="button" class="m-sub-pill ${isFol ? 'subbed' : ''}" id="tch-follow-btn" style="${isFol ? '' : 'background:#9147ff;border-color:#9147ff'}">${isFol ? 'Following ✓' : '+ Follow'}</button>
        </div>
        ${ch.bio ? `<div class="m-ch-bio">${esc(ch.bio)}</div>` : ''}
      </section>
      ${ch.isLive && ch.stream ? `
        <div class="m-sec-head" style="margin-top:0"><span>Live Now</span></div>
        <article class="m-card" id="tch-watch-live" style="margin-bottom:14px">
          <div class="m-thumb"><img src="${esc(ch.stream.thumbnail)}" alt=""><span class="m-badge live">LIVE</span></div>
          <div class="m-card-info"><div style="min-width:0;flex:1"><h3 class="m-card-title">${esc(ch.stream.title)}</h3><div class="m-card-meta">${[ch.stream.game, ch.stream.viewersText].filter(Boolean).map(esc).join(' · ')}</div></div><button type="button" class="m-btn tw">Watch Live</button></div>
        </article>` : ''}
      ${ch.vods.length ? `<div class="m-sec-head"><span>Past Streams / VODs (${ch.vods.length})</span></div><div class="m-grid">${ch.vods.map((v) => {
        const vp = store.watchProgress?.[`twvod:${v.id}`];
        const vpct = vp?.duration > 0 ? Math.min(100, Math.round((vp.time / vp.duration) * 100)) : 0;
        const vres = getSavedResumeTime(`twvod:${v.id}`);
        return `<article class="m-card" data-tw-vod="${esc(v.id)}" data-tw-vt="${esc(v.title)}" data-tw-vth="${esc(v.thumbnail)}" data-tw-vd="${esc(v.durationSec || 0)}" data-tw-vv="${esc(v.views)}"><div class="m-thumb"><img src="${esc(v.thumbnail)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><span class="m-badge" style="left:8px;right:auto;background:rgba(145,71,255,0.88)">${vres ? `Resume ${fmtTime(vres)}` : 'VOD'}</span>${v.duration ? `<span class="m-badge">${esc(v.duration)}</span>` : ''}${vpct > 0 ? `<div class="m-prog-track"><div class="m-prog-fill" style="width:${vpct}%"></div></div>` : ''}</div><div class="m-card-info"><div style="min-width:0;flex:1"><h3 class="m-card-title">${esc(v.title)}</h3><div class="m-card-meta">${esc(v.views)} · Tap to watch ad-free</div></div></div></article>`;
      }).join('')}</div>` : `<div class="m-card-meta" style="padding:12px 0">No saved past streams available for this channel.</div>`}
    `;
    hideBrokenImgs(pane);
    pane.querySelector('#tch-back').onclick = goBack;
    pane.querySelector('#tch-home').onclick = goHome;
    pane.querySelector('#tch-watch-live')?.addEventListener('click', () => openTwitchStream(ch.login));
    pane.querySelectorAll('[data-tw-vod]').forEach((el) => el.addEventListener('click', () => {
      openTwitchVod(el.dataset.twVod, {
        login: ch.login,
        displayName: ch.displayName,
        avatar: ch.avatar,
        title: el.dataset.twVt,
        thumbnail: el.dataset.twVth,
        durationSec: Number(el.dataset.twVd) || 0,
        views: el.dataset.twVv
      });
    }));
    pane.querySelector('#tch-follow-btn').onclick = (e) => {
      const idx = store.twitchFollows.findIndex((f) => f.login === ch.login);
      if (idx >= 0) store.twitchFollows.splice(idx, 1);
      else store.twitchFollows.unshift({ login: ch.login, displayName: ch.displayName, avatar: ch.avatar });
      saveStore();
      const now = idx < 0;
      e.currentTarget.classList.toggle('subbed', now);
      e.currentTarget.style.background = now ? '' : '#9147ff';
      e.currentTarget.style.borderColor = now ? '' : '#9147ff';
      e.currentTarget.textContent = now ? 'Following ✓' : '+ Follow';
      toast(now ? `Following ${ch.displayName}!` : `Unfollowed ${ch.displayName}`);
    };
  } catch (e) {
    toast(e.message);
    pane.innerHTML = `<div style="display:flex;gap:8px;margin-bottom:10px"><button type="button" class="m-pill-btn" id="tch-back">${M_ICONS.back}<span>Back</span></button></div><div class="m-loading">${esc(e.message)}</div>`;
    pane.querySelector('#tch-back').onclick = goBack;
  }
}

async function openTwitchVod(vodIdOrUrl, fallback = {}) {
  destroyMedia();
  pauseAllMusic();
  document.getElementById('m-mini-music').style.display = 'none';
  switchTab('watch');
  const pane = document.getElementById('pane-watch');
  pane.innerHTML = `<div class="m-player-nav"><button type="button" class="m-pill-btn" id="w-back">${M_ICONS.back}<span>Back</span></button><button type="button" class="m-pill-btn" id="w-home">${M_ICONS.home}<span>Home</span></button><span class="m-ad-pill">Twitch VOD Ad-Free</span></div><div class="m-loading"><div class="m-spinner"></div>Loading ad-free past stream...</div>`;
  pane.querySelector('#w-back').onclick = goBack;
  pane.querySelector('#w-home').onclick = goHome;

  try {
    const stream = await twitchGetVod(vodIdOrUrl, fallback);
    stream.resumeSec = getSavedResumeTime(`twvod:${stream.vodId}`);
    state.watchItem = stream;
    state.watchSource = 'twitch';
    const qList = stream.qualities || [];
    const ecoIdx = store.ecoMode ? qList.findIndex((q) => (q.height || 0) > 0 && q.height <= 480) : -1;
    state.watchQualityIdx = ecoIdx >= 0 ? ecoIdx : 0;
    state.adsStripped = 0;
    renderWatch();
  } catch (e) {
    pane.innerHTML = `<div class="m-player-nav"><button type="button" class="m-pill-btn" id="w-back">${M_ICONS.back}<span>Back</span></button><button type="button" class="m-pill-btn" id="w-home">${M_ICONS.home}<span>Home</span></button></div><div class="m-loading">${esc(e.message)}</div>`;
    pane.querySelector('#w-back').onclick = goBack;
    pane.querySelector('#w-home').onclick = goHome;
  }
}

async function openTwitchStream(loginOrUrl) {
  destroyMedia();
  pauseAllMusic();
  document.getElementById('m-mini-music').style.display = 'none';
  switchTab('watch');
  const pane = document.getElementById('pane-watch');
  pane.innerHTML = `<div class="m-player-nav"><button type="button" class="m-pill-btn" id="w-back">← Back</button><button type="button" class="m-pill-btn" id="w-home">Home</button><span class="m-ad-pill">Twitch Ad-Free</span></div><div class="m-loading"><div class="m-spinner"></div>Connecting to ad-free Twitch stream...</div>`;
  pane.querySelector('#w-back').onclick = goBack;
  pane.querySelector('#w-home').onclick = goHome;

  try {
    const stream = await twitchGetStream(loginOrUrl);
    state.watchItem = stream;
    state.watchSource = 'twitch';
    const qList = stream.qualities || [];
    const ecoIdx = store.ecoMode ? qList.findIndex((q) => (q.height || 0) > 0 && q.height <= 480) : -1;
    state.watchQualityIdx = ecoIdx >= 0 ? ecoIdx : 0;
    state.adsStripped = 0;
    renderWatch();
  } catch (e) {
    pane.innerHTML = `<div class="m-player-nav"><button type="button" class="m-pill-btn" id="w-back">← Back</button><button type="button" class="m-pill-btn" id="w-home">Home</button></div><div class="m-loading">${esc(e.message)}</div>`;
    pane.querySelector('#w-back').onclick = goBack;
    pane.querySelector('#w-home').onclick = goHome;
  }
}

function connectTwitchChat(login) {
  if (chatWs) { try { chatWs.close(); } catch {} chatWs = null; }
  const list = document.getElementById('w-chat-list');
  const status = document.getElementById('w-chat-status');
  try {
    const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    chatWs = ws;
    ws.onopen = () => {
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws.send(`NICK justinfan${Math.floor(10000 + Math.random() * 89999)}`);
      ws.send(`JOIN #${login.toLowerCase()}`);
      if (status) status.textContent = 'Live';
    };
    ws.onmessage = (ev) => {
      for (const line of String(ev.data || '').split('\r\n')) {
        if (line.startsWith('PING')) { ws.send(line.replace('PING', 'PONG')); continue; }
        if (!line.includes('PRIVMSG')) continue;
        let tags = {}, rest = line;
        if (rest.startsWith('@')) {
          const sp = rest.indexOf(' ');
          for (const p of rest.slice(1, sp).split(';')) {
            const eq = p.indexOf('=');
            if (eq >= 0) tags[p.slice(0, eq)] = p.slice(eq + 1);
          }
          rest = rest.slice(sp + 1);
        }
        const m = rest.match(/:([^!]+)![^\s]+ PRIVMSG #[^\s]+ :(.*)/);
        if (!m || !list) continue;
        const b = tags.badges || '';
        const bHtml = b.includes('broadcaster/') ? '<span class="m-chat-badge broadcaster">HOST</span>'
          : b.includes('moderator/') ? '<span class="m-chat-badge mod">MOD</span>'
          : b.includes('subscriber/') ? '<span class="m-chat-badge sub">SUB</span>' : '';
        const row = document.createElement('div');
        row.innerHTML = `${bHtml}<strong style="color:${esc(tags.color || '#a970ff')}">${esc(tags['display-name'] || m[1])}:</strong> ${esc(m[2])}`;
        list.appendChild(row);
        while (list.children.length > 100) list.removeChild(list.firstElementChild);
        list.scrollTop = list.scrollHeight;
      }
    };
  } catch { if (status) status.textContent = 'Offline'; }
}

function renderWatch() {
  const pane = document.getElementById('pane-watch');
  const s = state.watchItem;
  if (!s) return;
  const isTw = state.watchSource === 'twitch';
  const isJsApi = s.mode === 'jsapi';
  const activeQ = s.qualities?.[state.watchQualityIdx] || s.qualities?.[0];
  const isFollowed = isTw && store.twitchFollows.some((f) => f.login === s.login);
  const isSaved = !isTw && store.watchLater.some((w) => w.videoId === s.videoId);

  pane.innerHTML = `
    <div class="m-player-nav">
      <button type="button" class="m-pill-btn" id="w-back">${M_ICONS.back}<span>Back</span></button>
      <button type="button" class="m-pill-btn" id="w-home">${M_ICONS.home}<span>Home</span></button>
      <span class="m-ad-pill" id="w-ad-pill">${isTw ? (s.isVod ? 'Twitch VOD Ad-Free' : 'Twitch Ad-Free') : s.mode === 'embed' ? 'Privacy Embed' : isJsApi ? `Overlay · ${esc(activeQ?.label || 'HD')}` : `Ad-Free · ${esc(activeQ?.label || 'Direct')}`}</span>
    </div>
    <div class="m-player-box">
      ${s.mode === 'embed' ? `<iframe src="${esc(s.embedUrl)}" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen allow="autoplay; encrypted-media; picture-in-picture"></iframe>` : `
        ${isJsApi
          ? `<iframe id="w-yt-iframe" src="${esc(s.embedUrl)}" referrerpolicy="strict-origin-when-cross-origin" style="pointer-events:none;border:0;width:100%;height:100%;background:#000" allowfullscreen allow="autoplay; encrypted-media; picture-in-picture"></iframe><div class="m-jsapi-mask" id="w-jsapi-mask"></div><div class="m-jsapi-top-strip show" id="w-jsapi-top"></div>`
          : `<video id="w-video" poster="${esc(s.thumbnail)}" playsinline webkit-playsinline preload="auto" autoplay></video>`}
        <div class="m-buf-ov show" id="w-buf-ov"><div class="m-spinner"></div><span>${isTw ? (s.isVod ? 'Loading past stream...' : 'Loading stream...') : 'Loading video...'}</span></div>
        <button type="button" class="m-center-play hidden" id="w-center-play" aria-label="Play or Pause">${M_ICONS.pause}</button>
        <div class="m-seek-flash left" id="w-flash-l">« 10s</div>
        <div class="m-seek-flash right" id="w-flash-r">10s »</div>
        <div class="m-player-controls">
          <div class="m-scrub" id="w-scrub">
            <div class="m-scrub-track">
              <div class="m-scrub-fill ${isTw ? 'tw' : ''}" id="w-fill" style="width:${s.isLive ? '100%' : '0%'}"></div>
              <div class="m-scrub-knob" id="w-knob" style="left:${s.isLive ? '100%' : '0%'}"></div>
            </div>
          </div>
          <div class="m-ctrl-row">
            <button type="button" class="m-pbtn" id="w-play" aria-label="Play/Pause">${M_ICONS.pause}</button>
            <button type="button" class="m-pbtn" id="w-rew" aria-label="Back 10s">${M_ICONS.rew}<span>10s</span></button>
            <button type="button" class="m-pbtn" id="w-fwd" aria-label="Forward 10s"><span>10s</span>${M_ICONS.fwd}</button>
            <button type="button" class="m-pbtn" id="w-mute" aria-label="Mute">${M_ICONS.vol}</button>
            ${s.isLive
              ? `<button type="button" class="m-live-btn" id="w-live">● LIVE</button>`
              : `<span style="font-size:0.7rem;color:#fff" id="w-time">0:00</span>`}
            ${s.qualities?.length > 1 ? `<select class="m-q-sel" id="w-q">${s.qualities.map((q, i) => `<option value="${i}" ${i === state.watchQualityIdx ? 'selected' : ''}>${esc(q.label)}</option>`).join('')}</select>` : ''}
            <button type="button" class="m-pbtn" id="w-cc" aria-label="Subtitles" style="opacity:${store.showSubtitles === true ? '1' : '0.55'};${store.showSubtitles === true ? 'border-bottom:2px solid var(--ct-accent);' : ''}">CC</button>
            <button type="button" class="m-pbtn" id="w-fs" aria-label="Fullscreen">${M_ICONS.fs}</button>
          </div>
        </div>`}
    </div>
      <div class="m-watch-meta">
      <h2 class="m-watch-title">${esc(s.title)}</h2>
      <div class="m-mini-sub">${esc(isTw ? s.displayName : s.channel)}</div>
      <div class="m-watch-ch-row">
        <button type="button" class="m-ch-link" id="w-open-ch">${avHtml(s.avatar, isTw ? s.displayName : s.channel, isTw)}</button>
        <div style="flex:1;min-width:0">
          <button type="button" class="m-ch-link" id="w-open-ch-name" style="font-weight:700;font-size:0.92rem">${esc(isTw ? s.displayName : s.channel)}</button>
          <div class="m-card-meta">${esc(isTw ? `${s.viewersText}${s.game ? ` · ${s.game}` : ''}` : [s.subscribersText, s.isLive ? 'LIVE' : ''].filter(Boolean).join(' · ') || 'YouTube Creator')}</div>
        </div>
        ${!isTw && s.channelId ? `<button type="button" class="m-sub-pill ${isSubscribed(s.channelId) ? 'subbed' : ''}" id="w-sub-btn">${isSubscribed(s.channelId) ? 'Subscribed ✓' : 'Subscribe'}</button>` : ''}
      </div>
      <div class="m-watch-actions">
        ${isTw
          ? `<button type="button" class="m-btn ${isFollowed ? '' : 'tw'}" id="w-follow">${isFollowed ? 'Following ✓' : 'Follow'}</button><button type="button" class="m-btn" id="w-tw-prof">Profile</button>`
          : `<button type="button" class="m-btn ${isSaved ? '' : 'primary'}" id="w-save">${M_ICONS.save}<span>${isSaved ? 'Saved' : 'Watch Later'}</span></button>`}
        ${s.qualities?.length > 1 ? `<select class="m-btn" id="w-q-bar" style="padding:0 12px;height:36px">${s.qualities.map((q, i) => `<option value="${i}" ${i === state.watchQualityIdx ? 'selected' : ''}>Quality: ${esc(q.label)}</option>`).join('')}</select>` : ''}
        ${!isTw && !s.isLive ? `<button type="button" class="m-btn ${findOfflineVideo(s.videoId) ? 'primary' : ''}" id="w-dl">${M_ICONS.download}<span>${state.offlineDownloadingId === s.videoId ? `${Math.max(0, state.offlinePct)}%` : findOfflineVideo(s.videoId) ? 'Saved Offline ✓' : 'Download'}</span></button>` : ''}
        ${!isTw && !s.isLive ? `<button type="button" class="m-btn ${store.autoPlay !== false ? 'primary' : ''}" id="w-autoplay">${store.autoPlay !== false ? 'Autoplay ON' : 'Autoplay OFF'}</button>` : ''}
        <button type="button" class="m-btn ${store.showSubtitles === true ? 'primary' : ''}" id="w-cc-bar">${store.showSubtitles === true ? 'Subtitles ON' : 'Subtitles OFF'}</button>
        <button type="button" class="m-btn" id="w-share">${M_ICONS.share}<span>Share</span></button>
      </div>
    </div>
    <div class="m-mini-bar-extra">
      <button type="button" class="m-icon-btn" id="w-mini-play" aria-label="Play/Pause">${M_ICONS.pause}</button>
      <button type="button" class="m-icon-btn" id="w-mini-close" aria-label="Close Mini Player" style="font-size:1.35rem;font-weight:700">×</button>
    </div>
    ${!isTw ? `
      <div class="m-desc-box">
        <div class="m-desc-meta">${[s.viewsText, s.dateText].filter(Boolean).map(esc).join(' · ') || 'Description'}</div>
        <div class="m-desc-text ${s.descExpanded ? '' : 'clamped'}" id="w-desc-txt">${esc(s.description || 'No description provided.')}</div>
        ${s.description && s.description.length > 160 ? `<button type="button" class="m-pill-btn" id="w-desc-tog" style="margin-top:8px;height:26px">${s.descExpanded ? 'Show less' : 'Show more'}</button>` : ''}
      </div>
      <div class="m-bio-box" id="w-bio-wrap" style="display:${s.channelBio ? 'block' : 'none'}">${s.channelBio ? `<strong style="color:var(--ct-text);display:block;margin-bottom:4px">About ${esc(s.channel)}</strong>${esc(s.channelBio.slice(0, 420))}${s.channelBio.length > 420 ? '…' : ''}` : ''}</div>
      <div style="padding:0 12px"><div class="m-sec-head"><span id="w-comments-head">Comments${s.comments?.length ? ` (${s.comments.length}${s.commentsNextToken ? '+' : ''})` : ''}</span></div></div>
      <div id="w-comments-wrap">${s.commentsLoading ? `<div class="m-card-meta" style="padding:0 12px 12px">Loading comments...</div>` : renderCommentsHtml(s.comments || [], s.commentsNextToken)}</div>
    ` : ''}
    ${isTw && !s.isVod
      ? `<div class="m-chat-box"><div class="m-chat-head"><span>● Twitch Chat</span><span id="w-chat-status" style="color:var(--ct-text-dim)">Connecting...</span></div><div class="m-chat-list" id="w-chat-list"></div></div>`
      : isTw && s.isVod
      ? `<div class="m-desc-box"><div class="m-desc-meta">Past Broadcast · Ad-Free VOD</div><div class="m-desc-text">Drag the timeline line or double-tap the left/right side of the video to skip through this stream.</div></div>`
      : state.homeVideos.length ? `<div style="padding:0 12px"><div class="m-sec-head"><span>Up Next</span></div><div class="m-grid">${state.homeVideos.filter((v) => v.videoId !== s.videoId).slice(0, 6).map((v) => `<article class="m-card" data-up-yt="${esc(v.videoId)}" data-up-t="${esc(v.title)}" data-up-c="${esc(v.channel)}"><div class="m-card-info"><img src="${esc(v.thumbnail)}" class="m-track-art" style="width:96px;height:54px" alt="" loading="lazy" decoding="async"><div style="min-width:0"><div class="m-card-title">${esc(v.title)}</div><div class="m-card-meta">${esc(v.channel)}</div></div></div></article>`).join('')}</div></div>` : ''}
  `;
  hideBrokenImgs(pane);
  pane.querySelector('#w-back').onclick = goBack;
  pane.querySelector('#w-home').onclick = goHome;
  pane.querySelector('#w-follow')?.addEventListener('click', () => {
    const idx = store.twitchFollows.findIndex((f) => f.login === s.login);
    if (idx >= 0) store.twitchFollows.splice(idx, 1);
    else store.twitchFollows.unshift({ login: s.login, displayName: s.displayName, avatar: s.avatar });
    saveStore();
    toast(idx >= 0 ? 'Unfollowed' : `Following ${s.displayName}!`);
    renderWatch();
  });
  pane.querySelector('#w-open-ch')?.addEventListener('click', () => { if (isTw) openTwitchChannel(s.login); else openChannelPage(s.channelId || s.channel); });
  pane.querySelector('#w-open-ch-name')?.addEventListener('click', () => { if (isTw) openTwitchChannel(s.login); else openChannelPage(s.channelId || s.channel); });
  pane.querySelector('#w-tw-prof')?.addEventListener('click', () => openTwitchChannel(s.login));
  pane.querySelector('#w-q-bar')?.addEventListener('change', (e) => {
    state.watchQualityIdx = Number(e.target.value);
    if (isJsApi && state.mobileCtl?.setQuality) {
      state.mobileCtl.setQuality(state.watchQualityIdx);
      const qLabel = s.qualities?.[state.watchQualityIdx]?.label || 'Auto';
      const p = document.getElementById('w-ad-pill'); if (p) p.textContent = `Overlay · ${qLabel}`;
      const q1 = document.getElementById('w-q'); if (q1) q1.value = String(state.watchQualityIdx);
      toast(`Quality: ${qLabel}`);
      return;
    }
    renderWatch();
  });
  pane.querySelector('#w-sub-btn')?.addEventListener('click', (e) => {
    const now = toggleSub({ channelId: s.channelId, name: s.channel, avatar: s.avatar });
    e.currentTarget.classList.toggle('subbed', now);
    e.currentTarget.textContent = now ? 'Subscribed ✓' : 'Subscribe';
  });
  pane.querySelector('#w-autoplay')?.addEventListener('click', (e) => {
    store.autoPlay = store.autoPlay === false;
    saveStore();
    e.currentTarget.classList.toggle('primary', store.autoPlay !== false);
    e.currentTarget.textContent = store.autoPlay !== false ? 'Autoplay ON' : 'Autoplay OFF';
    toast(store.autoPlay !== false ? 'Continuous Play ON' : 'Continuous Play OFF');
  });
  pane.querySelector('#w-mini-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeMiniPlayer();
  });
  pane.querySelector('#w-mini-play')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.mobileCtl?.toggle?.();
  });
  // Tap mini-player to expand, OR swipe left/right/down to dismiss & stop!
  if (!pane.dataset.miniBound) {
    pane.dataset.miniBound = '1';
    let sx = 0, sy = 0, dx = 0, dy = 0, dragging = false;
    pane.addEventListener('pointerdown', (e) => {
      if (!pane.classList.contains('m-mini-mode')) return;
      if (e.target.closest('#w-mini-play, #w-mini-close')) return;
      dragging = true; sx = e.clientX; sy = e.clientY; dx = 0; dy = 0;
      pane.classList.add('dragging');
    });
    pane.addEventListener('pointermove', (e) => {
      if (!dragging || !pane.classList.contains('m-mini-mode')) return;
      dx = e.clientX - sx;
      dy = Math.max(0, e.clientY - sy);
      if (Math.abs(dx) > 8 || dy > 8) {
        const dist = Math.hypot(dx, dy);
        pane.style.transform = `translate(${dx}px, ${dy}px)`;
        pane.style.opacity = String(Math.max(0.2, 1 - dist / 220));
      }
    });
    const endMiniDrag = () => {
      if (!dragging) return;
      dragging = false;
      pane.classList.remove('dragging');
      if (!pane.classList.contains('m-mini-mode')) return;
      if (Math.abs(dx) > 95 || dy > 65) {
        pane.style.transform = `translate(${dx < 0 ? -360 : dx > 0 ? 360 : 0}px, ${dy > 65 ? 160 : 0}px)`;
        pane.style.opacity = '0';
        setTimeout(() => closeMiniPlayer(), 180);
      } else if (Math.abs(dx) < 10 && dy < 10) {
        pane.style.transform = '';
        pane.style.opacity = '';
        expandWatch();
      } else {
        pane.style.transform = '';
        pane.style.opacity = '';
      }
    };
    pane.addEventListener('pointerup', endMiniDrag);
    pane.addEventListener('pointercancel', endMiniDrag);
  }
  pane.querySelector('#w-dl')?.addEventListener('click', () => startOfflineDownload(s));
  pane.querySelector('#w-share')?.addEventListener('click', () => {
    const url = isTw ? `https://www.twitch.tv/${s.login}` : `https://www.youtube.com/watch?v=${s.videoId}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    toast('Link copied!');
  });
  pane.querySelectorAll('[data-up-yt]').forEach((el) => el.addEventListener('click', () => openYtVideo(el.dataset.upYt, el.dataset.upT, el.dataset.upC)));
  pane.querySelector('#w-desc-tog')?.addEventListener('click', (e) => {
    s.descExpanded = !s.descExpanded;
    document.getElementById('w-desc-txt')?.classList.toggle('clamped', !s.descExpanded);
    e.currentTarget.textContent = s.descExpanded ? 'Show less' : 'Show more';
  });
  if (!isTw && !s.commentsLoading && s.comments?.length) updateMobileCommentsDom(s.videoId);
  pane.querySelector('#w-save')?.addEventListener('click', () => {
    const idx = store.watchLater.findIndex((w) => w.videoId === s.videoId);
    if (idx >= 0) store.watchLater.splice(idx, 1);
    else store.watchLater.unshift({ videoId: s.videoId, title: s.title, channel: s.channel, thumbnail: s.thumbnail });
    saveStore();
    toast(idx >= 0 ? 'Removed' : 'Saved to Watch Later!');
    renderWatch();
  });

  if (s.mode === 'embed') return;

  const fallbackMobileJsApi = (atTime = 0) => {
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
    state.watchQualityIdx = 0;
    renderWatch();
  };

  let curTime = s.resumeSec || 0;
  let totalDur = s.durationSec || 1;
  let paused = false;
  let muted = false;
  let lastSavedAt = 0;
  let ctl = null;
  const ctrlEl = pane.querySelector('.m-player-controls');
  const centerEl = pane.querySelector('#w-center-play');
  const boxEl = pane.querySelector('.m-player-box');
  const bufEl = pane.querySelector('#w-buf-ov');
  let buffering = true;
  const setBuf = (on, label = '') => {
    buffering = Boolean(on);
    bufEl?.classList.toggle('show', buffering);
    boxEl?.classList.toggle('is-buffering', buffering);
    if (buffering && label && bufEl) {
      const sp = bufEl.querySelector('span');
      if (sp) sp.textContent = label;
    }
    if (buffering) {
      centerEl?.classList.add('hidden');
    } else if (!paused && !ctrlEl?.classList.contains('hidden')) {
      centerEl?.classList.remove('hidden');
    } else if (paused) {
      centerEl?.classList.remove('hidden');
    }
    const pb = document.getElementById('w-play');
    if (pb) pb.innerHTML = buffering ? M_ICONS.pause : (paused ? M_ICONS.play : M_ICONS.pause);
    if (pb) pb.style.opacity = buffering ? '0.5' : '';
  };
  const bumpCtrls = () => {
    if (!ctrlEl) return;
    ctrlEl.classList.remove('hidden');
    if (!buffering) centerEl?.classList.remove('hidden');
    clearTimeout(ctrlHideTimer);
    if (!paused) ctrlHideTimer = setTimeout(() => {
      ctrlEl.classList.add('hidden');
      centerEl?.classList.add('hidden');
    }, 3500);
  };
  setBuf(true);
  const sync = () => {
    const pb = document.getElementById('w-play');
    if (pb) pb.innerHTML = paused ? M_ICONS.play : M_ICONS.pause;
    const mpb = document.getElementById('w-mini-play');
    if (mpb) mpb.innerHTML = paused ? M_ICONS.play : M_ICONS.pause;
    const cpb = document.getElementById('w-center-play');
    if (cpb) cpb.innerHTML = paused ? M_ICONS.play : M_ICONS.pause;
    const fill = document.getElementById('w-fill');
    const knob = document.getElementById('w-knob');
    if (s.isLive) {
      const vEl = document.getElementById('w-video');
      const has = vEl?.seekable?.length > 0;
      const st = has ? vEl.seekable.start(0) : 0;
      const en = has ? vEl.seekable.end(vEl.seekable.length - 1) : (curTime || 1);
      const pct = Math.max(0, Math.min(100, ((curTime - st) / Math.max(1, en - st)) * 100));
      if (fill) fill.style.width = `${pct}%`;
      if (knob) knob.style.left = `${pct}%`;
      const lb = document.getElementById('w-live');
      const behind = Math.max(0, en - curTime);
      if (lb) {
        lb.classList.toggle('behind', behind > 22);
        lb.textContent = behind > 22 ? `-${fmtTime(behind)} · LIVE` : '● LIVE';
      }
    } else {
      const dur = Math.max(1, totalDur || s.durationSec || 1);
      const pct = Math.max(0, Math.min(100, (curTime / dur) * 100));
      if (fill) fill.style.width = `${pct}%`;
      if (knob) knob.style.left = `${pct}%`;
      const tm = document.getElementById('w-time');
      if (tm) tm.textContent = `${fmtTime(curTime)} / ${fmtTime(dur)}`;
      if (store.sponsorBlock && !paused && ctl) {
        for (const seg of sbSegs) {
          if (curTime >= seg.start && curTime < seg.end - 0.5 && !sbSkipped.has(seg.uuid)) {
            sbSkipped.add(seg.uuid);
            ctl.seekTo(seg.end);
            toast(`Skipped ${seg.label}`);
          }
        }
      }
    }
  };

  if (isJsApi) {
    const iframe = document.getElementById('w-yt-iframe');
    const maskEl = document.getElementById('w-jsapi-mask');
    const topStrip = document.getElementById('w-jsapi-top');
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
      try { iframe?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*'); } catch {}
    };
    const applySubs = (on) => {
      if (on) {
        ytCmd('loadModule', ['captions']);
        ytCmd('setOption', ['captions', 'track', { languageCode: 'en' }]);
        ytCmd('setOption', ['cc', 'track', { languageCode: 'en' }]);
      } else {
        ytCmd('setOption', ['captions', 'track', {}]);
        ytCmd('setOption', ['cc', 'track', {}]);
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
    if (mobileJsApiMsg) window.removeEventListener('message', mobileJsApiMsg);
    let endedFired = false;
    let jsapiResumed = !(s.resumeSec > 2);
    mobileJsApiMsg = (ev) => {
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
            setBuf(true, 'Buffering...');
          } else if (msg.info.playerState === 1 || msg.info.playerState === 2 || msg.info.playerState === 0) {
            setBuf(false);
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
          if (msg.info.playerState === 0 && !endedFired && !s.isLive) {
            endedFired = true;
            if (s.videoId && store.watchProgress?.[s.videoId]) { delete store.watchProgress[s.videoId]; saveStore(); }
            setTimeout(() => playNextVideo(), 450);
          }
        }
        // Switch slightly before YouTube renders end-screen recommendation cards
        if (!s.isLive && !endedFired && totalDur > 25 && curTime >= totalDur - 1.2 && store.autoPlay !== false) {
          endedFired = true;
          updateMask(0);
          setTimeout(() => playNextVideo(), 200);
        }
        if (typeof msg.info.muted === 'boolean') muted = msg.info.muted;
        sync();
        if (!s.isLive && jsapiResumed && Date.now() - lastSavedAt > 4000 && curTime > 3) {
          lastSavedAt = Date.now();
          saveWatchProgress(s.videoId, curTime, totalDur);
        }
      }
    };
    window.addEventListener('message', mobileJsApiMsg);
    ctl = {
      getTime: () => curTime,
      getDuration: () => totalDur,
      play: () => { ytCmd('playVideo'); paused = false; updateMask(1); sync(); bumpCtrls(); },
      pause: () => { ytCmd('pauseVideo'); paused = true; updateMask(2); sync(); clearTimeout(ctrlHideTimer); ctrlEl?.classList.remove('hidden'); centerEl?.classList.remove('hidden'); saveWatchProgress(s.videoId, curTime, totalDur); },
      toggle: () => { if (paused) ctl.play(); else ctl.pause(); },
      seekTo: (sec) => {
        const d = Math.max(1, totalDur || s.durationSec || sec + 10);
        curTime = Math.max(0, Math.min(d, sec));
        ytCmd('seekTo', [curTime, true]);
        flashTopStrip(2200);
        sync(); bumpCtrls();
      },
      seekBy: (d) => ctl.seekTo(curTime + d),
      setMuted: (m) => { muted = !!m; ytCmd(muted ? 'mute' : 'unMute'); },
      isMuted: () => muted,
      setSubtitles: (on) => applySubs(!!on),
      setQuality: (idx) => { const q = s.qualities?.[idx]?.ytQ || 'default'; ytCmd('setPlaybackQuality', [q]); }
    };
    state.mobileCtl = ctl;
    sync();
    bumpCtrls();
  } else {
    if (!activeQ?.videoUrl) { fallbackMobileJsApi(0); return; }
    const video = document.getElementById('w-video');
    let syncAudio = null;
    if (activeQ.isAdaptive && activeQ.audioUrl) {
      syncAudio = document.createElement('audio');
      syncAudio.id = 'w-sync-audio';
      syncAudio.src = activeQ.audioUrl;
      syncAudio.preload = 'auto';
      syncAudio.style.display = 'none';
      boxEl?.appendChild(syncAudio);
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
      syncAudio.addEventListener('error', () => { if (!isTw) fallbackMobileJsApi(video.currentTime); });
    }
    let triedNative = false;
    let triedHls = false;
    let hlsNetErrs = 0;
    let hlsMediaErrs = 0;
    const onIos = (window.Capacitor?.getPlatform?.() || '') === 'ios' || /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const canNativeHls = Boolean(activeQ.isHls && video.canPlayType?.('application/vnd.apple.mpegurl'));

    const tryLowerVodQuality = () => {
      if (!isTw || !s.isVod || !s.qualities?.length) return false;
      const nextIdx = (state.watchQualityIdx || 0) + 1;
      if (nextIdx < s.qualities.length && (s.qualities[nextIdx].height || 0) > 0) {
        state.watchQualityIdx = nextIdx;
        toast(`Trying ${s.qualities[nextIdx].label} for this VOD...`);
        renderWatch();
        return true;
      }
      return false;
    };

    const startNativeSrc = () => {
      triedNative = true;
      if (hls) { try { hls.destroy(); } catch {} hls = null; }
      video.src = activeQ.videoUrl;
      video.load();
      video.play().catch(() => { paused = true; sync(); });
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
      // Skip AdStripLoader on VODs (already ad-free CloudFront manifests)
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
                  const p = document.getElementById('w-ad-pill');
                  if (p) p.textContent = `Ad-Free · ${state.adsStripped} blocked`;
                }
              }
              orig(resp, stats, c, net);
            };
            super.load(ctx, config, cbs);
          }
        };
      }
      hls = new window.Hls(cfg);
      hls.loadSource(activeQ.videoUrl);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => { paused = true; sync(); }));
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
          else if (!tryLowerVodQuality()) {
            const p = document.getElementById('w-ad-pill');
            if (p) p.textContent = 'Playback Error';
            toast(isTw ? 'Could not play this VOD — try another quality.' : 'Playback error.');
          }
        }
      });
    };

    // Prefer native Apple AVPlayer HLS on iOS (smooth hardware playback & avoids Error 153 / CORS issues).
    // Live Twitch streams keep hls.js so AdStripLoader strips ads.
    if (onIos && canNativeHls && !(isTw && !s.isVod)) {
      startNativeSrc();
    } else if (isTw && s.isVod && (onIos || canNativeHls)) {
      startNativeSrc();
    } else if (activeQ.isHls && window.Hls?.isSupported()) {
      startHlsJs();
    } else {
      startNativeSrc();
    }
    video.addEventListener('error', () => {
      if (!isTw) { fallbackMobileJsApi(video.currentTime); return; }
      if (hls) return; // hls.js handles its own fatal fallback
      if (!triedHls && activeQ.isHls && window.Hls?.isSupported()) {
        setBuf(true, 'Retrying stream...');
        startHlsJs();
      } else if (!tryLowerVodQuality()) {
        setBuf(false);
        const p = document.getElementById('w-ad-pill');
        if (p) p.textContent = 'Playback Error';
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
    video.addEventListener('loadstart', () => setBuf(true, isTw && s.isVod ? 'Loading past stream...' : 'Loading stream...'));
    video.addEventListener('waiting', () => setBuf(true, 'Buffering...'));
    video.addEventListener('stalled', () => { if (!video.paused && !video.ended) setBuf(true, 'Buffering...'); });
    video.addEventListener('seeking', () => setBuf(true, 'Seeking...'));
    video.addEventListener('playing', () => { paused = false; setBuf(false); sync(); bumpCtrls(); });
    video.addEventListener('seeked', () => { if (!video.paused || video.readyState >= 3) setBuf(false); });
    video.addEventListener('timeupdate', () => {
      curTime = video.currentTime;
      totalDur = video.duration || s.durationSec || totalDur;
      paused = video.paused;
      if (buffering && !video.paused && video.readyState >= 3 && curTime > 0) setBuf(false);
      sync();
      if (progKey && directResumed && Date.now() - lastSavedAt > 4000 && curTime > 3) {
        lastSavedAt = Date.now();
        saveWatchProgress(progKey, curTime, totalDur);
      }
    });
    video.addEventListener('play', () => { paused = false; if (video.readyState < 3) setBuf(true, 'Buffering...'); sync(); bumpCtrls(); });
    video.addEventListener('pause', () => {
      paused = true; setBuf(false); sync();
      clearTimeout(ctrlHideTimer); ctrlEl?.classList.remove('hidden'); centerEl?.classList.remove('hidden');
      if (progKey && directResumed && video.currentTime > 3) saveWatchProgress(progKey, video.currentTime, video.duration || s.durationSec || 0);
    });
    video.addEventListener('ended', () => {
      setBuf(false);
      if (progKey && store.watchProgress?.[progKey]) { delete store.watchProgress[progKey]; saveStore(); }
      if (!isTw && !s.isLive) setTimeout(() => playNextVideo(), 450);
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
      play: () => { video.play().catch(() => {}); bumpCtrls(); },
      pause: () => { video.pause(); },
      toggle: () => { if (video.paused) ctl.play(); else ctl.pause(); },
      seekTo: (sec) => {
        const st = video.seekable?.length ? video.seekable.start(0) : 0;
        const en = video.seekable?.length ? video.seekable.end(video.seekable.length - 1) - 0.5 : (video.duration || s.durationSec || sec + 10);
        try { video.currentTime = Math.max(st, Math.min(en, sec)); } catch {}
        curTime = video.currentTime || sec;
        sync();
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
    state.mobileCtl = ctl;
    pane.querySelector('#w-live')?.addEventListener('click', () => {
      if (video.seekable?.length) { video.currentTime = Math.max(0, video.seekable.end(video.seekable.length - 1) - 1); video.play().catch(() => {}); }
    });
  }

  pane.querySelector('#w-play').onclick = () => ctl?.toggle();
  pane.querySelector('#w-center-play')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ctl?.toggle();
  });
  pane.querySelector('#w-rew').onclick = () => ctl?.seekBy(-10);
  pane.querySelector('#w-fwd').onclick = () => ctl?.seekBy(10);
  pane.querySelector('#w-mute')?.addEventListener('click', (e) => {
    const nm = !ctl?.isMuted();
    ctl?.setMuted(nm);
    e.currentTarget.innerHTML = nm ? M_ICONS.mute : M_ICONS.vol;
  });
  const syncCcBtns = () => {
    const on = store.showSubtitles === true;
    const pBtn = pane.querySelector('#w-cc');
    if (pBtn) {
      pBtn.style.opacity = on ? '1' : '0.55';
      pBtn.style.borderBottom = on ? '2px solid var(--ct-accent)' : '';
    }
    const bBtn = pane.querySelector('#w-cc-bar');
    if (bBtn) {
      bBtn.classList.toggle('primary', on);
      bBtn.textContent = on ? 'Subtitles ON' : 'Subtitles OFF';
    }
  };
  const toggleMobileSubs = () => {
    store.showSubtitles = store.showSubtitles !== true;
    saveStore();
    syncCcBtns();
    const on = store.showSubtitles === true;
    if (on && !isTw && !isJsApi && s.mode !== 'embed') {
      const v = document.getElementById('w-video');
      const hasTracks = (v?.textTracks?.length || 0) > 0 || (hls?.subtitleTracks?.length || 0) > 0;
      if (!hasTracks) {
        toast('Enabling YouTube subtitles...');
        fallbackMobileJsApi(ctl?.getTime?.() || v?.currentTime || 0);
        return;
      }
    }
    ctl?.setSubtitles?.(on);
    toast(on ? 'Subtitles ON' : 'Subtitles OFF');
  };
  pane.querySelector('#w-cc')?.addEventListener('click', toggleMobileSubs);
  pane.querySelector('#w-cc-bar')?.addEventListener('click', toggleMobileSubs);
  const flashSeek = (side) => {
    const el = document.getElementById(side === 'l' ? 'w-flash-l' : 'w-flash-r');
    if (!el) return;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 480);
  };
  let lastTap = 0;
  let tapTimer = null;
  boxEl?.addEventListener('click', (e) => {
    if (e.target.closest('.m-player-controls, #w-center-play, button, select')) { bumpCtrls(); return; }
    const now = Date.now();
    if (now - lastTap < 300) {
      clearTimeout(tapTimer);
      lastTap = 0;
      const rect = boxEl.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      if (x < 0.4) { ctl?.seekBy(-10); flashSeek('l'); }
      else if (x > 0.6) { ctl?.seekBy(10); flashSeek('r'); }
      else ctl?.toggle();
    } else {
      lastTap = now;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => {
        if (ctrlEl?.classList.contains('hidden')) bumpCtrls();
        else { ctrlEl?.classList.add('hidden'); centerEl?.classList.add('hidden'); }
      }, 240);
    }
  });
  pane.querySelector('#w-q')?.addEventListener('change', (e) => {
    state.watchQualityIdx = Number(e.target.value);
    if (isJsApi && state.mobileCtl?.setQuality) {
      state.mobileCtl.setQuality(state.watchQualityIdx);
      const qLabel = s.qualities?.[state.watchQualityIdx]?.label || 'Auto';
      const p = document.getElementById('w-ad-pill'); if (p) p.textContent = `Overlay · ${qLabel}`;
      const q2 = document.getElementById('w-q-bar'); if (q2) q2.value = String(state.watchQualityIdx);
      toast(`Quality: ${qLabel}`);
      return;
    }
    renderWatch();
  });
  pane.querySelector('#w-fs')?.addEventListener('click', () => {
    const box = pane.querySelector('.m-player-box');
    const vEl = document.getElementById('w-video');
    if (document.fullscreenElement) document.exitFullscreen?.();
    else box?.requestFullscreen?.().catch(() => vEl?.requestFullscreen?.());
  });
  // Draggable/swipeable scrub timeline (works smoothly with touch & mouse across BOTH direct & overlay modes!)
  const scrub = pane.querySelector('#w-scrub');
  if (scrub) {
    let scrubbing = false;
    const scrubTo = (clientX, commit = false) => {
      const rect = scrub.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const fill = document.getElementById('w-fill');
      const knob = document.getElementById('w-knob');
      if (fill) fill.style.width = `${pct * 100}%`;
      if (knob) knob.style.left = `${pct * 100}%`;
      const vEl = document.getElementById('w-video');
      let target = 0;
      if (s.isLive && vEl?.seekable?.length) {
        const st = vEl.seekable.start(0), en = vEl.seekable.end(vEl.seekable.length - 1);
        target = st + pct * Math.max(1, en - st);
      } else {
        const d = Math.max(1, ctl?.getDuration?.() || s.durationSec || 1);
        target = pct * d;
        const tm = document.getElementById('w-time');
        if (tm) tm.textContent = `${fmtTime(target)} / ${fmtTime(d)}`;
      }
      if (commit) ctl?.seekTo(target);
      bumpCtrls();
    };
    scrub.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      scrubbing = true;
      scrub.setPointerCapture?.(ev.pointerId);
      scrubTo(ev.clientX, false);
    });
    scrub.addEventListener('pointermove', (ev) => {
      if (!scrubbing) return;
      ev.stopPropagation();
      scrubTo(ev.clientX, false);
    });
    const endScrub = (ev) => {
      if (!scrubbing) return;
      ev.stopPropagation();
      scrubbing = false;
      scrub.releasePointerCapture?.(ev.pointerId);
      scrubTo(ev.clientX, true);
    };
    scrub.addEventListener('pointerup', endScrub);
    scrub.addEventListener('pointercancel', endScrub);
  }

  if (isTw && !s.isVod) connectTwitchChat(s.login);
}

// ---------------- SUBSCRIPTIONS TAB ----------------
let subsObs = null;

function attachSubsObs() {
  if (subsObs) { subsObs.disconnect(); subsObs = null; }
  const sent = document.getElementById('sub-sentinel');
  if (!sent || !(state.subsCursors || []).length || state.tab !== 'subs') return;
  subsObs = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && state.tab === 'subs') loadMoreSubsFeed();
  }, { root: document.getElementById('m-stage'), rootMargin: '600px' });
  subsObs.observe(sent);
}

async function loadSubsFeed() {
  if (!(store.subscriptions || []).length) { toast('Subscribe to a channel or import first!'); return; }
  state.subsFeedLoading = true;
  if (state.tab === 'subs') renderSubscriptions();
  try {
    const res = await fetchSubscribedFeed(store.subscriptions, 10);
    state.subsFeed = Array.isArray(res) ? res : (res?.items || []);
    state.subsCursors = Array.isArray(res) ? [] : (res?.cursors || []);
    // Backfill real YouTube profile pictures onto imported subscriptions!
    let updated = false;
    for (const c of (state.subsCursors || [])) {
      if (!c.avatar) continue;
      const sub = (store.subscriptions || []).find((s) => s.channelId === c.channelId);
      if (sub && !sub.avatar) { sub.avatar = c.avatar; updated = true; }
    }
    if (updated) saveStore();
  } finally {
    state.subsFeedLoading = false;
    if (state.tab === 'subs') renderSubscriptions();
  }
}

async function loadMoreSubsFeed() {
  if (state.subsLoadingMore || !(state.subsCursors || []).length) return;
  state.subsLoadingMore = true;
  const btn = document.getElementById('sub-more-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading older videos...'; }
  try {
    const seen = new Set((state.subsFeed || []).map((v) => v.videoId));
    const res = await fetchMoreSubscribedFeed(state.subsCursors, seen);
    state.subsCursors = res.cursors || [];
    if (res.items?.length) {
      state.subsFeed = [...(state.subsFeed || []), ...res.items];
      const grid = document.getElementById('sub-feed-grid');
      if (grid) {
        const tmp = document.createElement('div');
        tmp.innerHTML = res.items.map((v) => `<article class="m-card" data-yt-play="${esc(v.videoId)}" data-yt-title="${esc(v.title)}" data-yt-ch="${esc(v.channel)}"><div class="m-thumb"><img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async">${resumeOverlayHtml(v.videoId)}${v.duration ? `<span class="m-badge ${v.isLive ? 'live' : ''}">${esc(v.duration)}</span>` : ''}</div><div class="m-card-info"><div style="min-width:0"><div class="m-card-title">${esc(v.title)}</div><div class="m-card-meta">${esc(v.channel)}${v.age ? ` · ${esc(v.age)}` : ''}</div></div></div></article>`).join('');
        while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
        hideBrokenImgs(grid);
        grid.querySelectorAll('[data-yt-play]').forEach((el) => el.onclick = () => openYtVideo(el.dataset.ytPlay, el.dataset.ytTitle, el.dataset.ytCh));
      }
    }
  } finally {
    state.subsLoadingMore = false;
    const foot = document.getElementById('sub-more-wrap');
    if (foot) {
      foot.innerHTML = (state.subsCursors || []).length
        ? `<button type="button" class="m-pill-btn" id="sub-more-btn">Load Older Videos</button><div id="sub-sentinel" style="height:2px"></div>`
        : `<span class="m-card-meta">Reached the end (${state.subsFeed.length} videos loaded)</span>`;
      foot.querySelector('#sub-more-btn')?.addEventListener('click', loadMoreSubsFeed);
    }
    attachSubsObs();
  }
}

function renderSubscriptions() {
  const pane = document.getElementById('pane-subs');
  if (!pane) return;
  const sp = store.subPrefs || { layout: 'grid', showChips: true, sort: 'latest', activeGroup: '' };
  const groups = store.subGroups || [];
  let subs = [...(store.subscriptions || [])];
  if (sp.sort === 'name') subs.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  let feed = [...(state.subsFeed || [])];
  if (sp.activeGroup) {
    const g = groups.find((x) => x.name === sp.activeGroup);
    if (g) {
      const ids = new Set(g.channelIds || []);
      subs = subs.filter((s) => ids.has(s.channelId));
      feed = feed.filter((v) => ids.has(v.channelId));
    }
  }
  if (sp.sort === 'name') feed.sort((a, b) => String(a.channel || '').localeCompare(String(b.channel || '')));

  pane.innerHTML = `
    <div class="m-hero">
      <div class="m-hero-eyebrow">YouTube Subscriptions Only · FreeTube &amp; Takeout Ready</div>
      <h1>Your Subscriptions</h1>
      <p>Ad-free feed strictly from YouTube channels you subscribe to — zero clutter.</p>
    </div>
    <div class="m-sec-head" style="margin-top:0">
      <span>YouTube Channels (${subs.length})</span>
      <button type="button" class="m-pill-btn primary" id="sub-load-feed">Refresh Feed</button>
    </div>
    <div class="m-chips" style="padding-bottom:6px">
      <button type="button" class="m-chip ${sp.layout === 'grid' ? 'active' : ''}" data-sp-lay="grid">Grid</button>
      <button type="button" class="m-chip ${sp.layout === 'list' ? 'active' : ''}" data-sp-lay="list">List</button>
      <button type="button" class="m-chip ${sp.sort === 'latest' ? 'active' : ''}" data-sp-sort="latest">Latest</button>
      <button type="button" class="m-chip ${sp.sort === 'name' ? 'active' : ''}" data-sp-sort="name">A–Z</button>
      <button type="button" class="m-chip ${sp.showChips !== false ? 'active' : ''}" id="sp-tog-chips">Channels Bar</button>
      <label class="m-file-label primary" style="padding:6px 12px;font-size:0.74rem">Import CSV / FreeTube / OPML<input type="file" id="sub-imp-csv" accept=".csv,.txt,.json,.db,.opml,.xml"></label>
    </div>
    ${groups.length ? `<div class="m-chips" style="padding-bottom:6px">
      <button type="button" class="m-chip ${!sp.activeGroup ? 'active' : ''}" data-sp-grp="">All Subs</button>
      ${groups.map((g) => `<button type="button" class="m-chip ${sp.activeGroup === g.name ? 'active' : ''}" data-sp-grp="${esc(g.name)}">${esc(g.name)}</button>`).join('')}
    </div>` : ''}
    <form class="m-search-form" id="sub-add-ch-form" style="margin-bottom:10px;height:36px">
      <input type="text" id="sub-add-ch-inp" placeholder="Add YouTube channel by @handle or URL...">
      <button type="submit" class="m-pill-btn primary" style="height:26px">Subscribe</button>
    </form>
    ${sp.showChips !== false ? (subs.length ? `<div class="m-sub-strip">${subs.map((s) => `<button type="button" class="m-sub-avatar-btn" data-sub-ch="${esc(s.channelId)}" title="${esc(s.name)}"><span class="m-sub-ring">${esc((s.name || 'C').trim().charAt(0).toUpperCase())}${s.avatar ? `<img src="${esc(s.avatar)}" alt="" loading="lazy" decoding="async">` : ''}</span><span class="m-sub-name">${esc(s.name)}</span></button>`).join('')}</div>` : `<div class="m-card-meta" style="margin-bottom:10px">Subscribe to any YouTuber, or import Google Takeout CSV / FreeTube .db / .json / OPML above.</div>`) : ''}
    ${state.subsFeedLoading && !feed.length ? `<div class="m-loading"><div class="m-spinner"></div>Refreshing latest uploads...</div>` : feed.length ? `<div class="m-sec-head"><span>${state.subsFeedLoading ? 'Refreshing...' : 'Latest Uploads'} (${feed.length})</span></div><div class="m-grid ${sp.layout === 'list' ? 'm-subs-list' : ''}" id="sub-feed-grid" style="margin-bottom:14px">${feed.map((v) => `<article class="m-card" data-yt-play="${esc(v.videoId)}" data-yt-title="${esc(v.title)}" data-yt-ch="${esc(v.channel)}"><div class="m-thumb"><img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async">${resumeOverlayHtml(v.videoId)}${v.duration ? `<span class="m-badge ${v.isLive ? 'live' : ''}">${esc(v.duration)}</span>` : ''}</div><div class="m-card-info"><div style="min-width:0"><div class="m-card-title">${esc(v.title)}</div><div class="m-card-meta">${esc(v.channel)}${v.age ? ` · ${esc(v.age)}` : ''}</div></div></div></article>`).join('')}</div><div id="sub-more-wrap" style="text-align:center;padding:12px 0 22px">${(state.subsCursors || []).length ? `<button type="button" class="m-pill-btn" id="sub-more-btn">Load Older Videos</button><div id="sub-sentinel" style="height:2px"></div>` : `<span class="m-card-meta">Showing ${feed.length} videos</span>`}</div>` : ''}
  `;
  const saveSP = (patch) => { store.subPrefs = { ...sp, ...patch }; saveStore(); renderSubscriptions(); };
  pane.querySelector('#sub-load-feed')?.addEventListener('click', loadSubsFeed);
  pane.querySelectorAll('[data-sp-lay]').forEach((b) => b.onclick = () => saveSP({ layout: b.dataset.spLay }));
  pane.querySelectorAll('[data-sp-sort]').forEach((b) => b.onclick = () => saveSP({ sort: b.dataset.spSort }));
  pane.querySelector('#sp-tog-chips')?.addEventListener('click', () => saveSP({ showChips: sp.showChips === false }));
  pane.querySelectorAll('[data-sp-grp]').forEach((b) => b.onclick = () => saveSP({ activeGroup: b.dataset.spGrp }));
  pane.querySelector('#sub-imp-csv')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const imported = parseAnySubsFile(await f.text(), f.name);
    const seen = new Set((store.subscriptions || []).map((s) => s.channelId));
    const fresh = imported.filter((s) => !seen.has(s.channelId));
    store.subscriptions = [...fresh, ...(store.subscriptions || [])];
    saveStore(); toast(`Imported ${fresh.length} YouTube channels (${store.subscriptions.length} total)!`); renderSubscriptions();
  });
  pane.querySelector('#sub-add-ch-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = pane.querySelector('#sub-add-ch-inp')?.value?.trim(); if (!raw) return;
    try {
      const ch = await ytGetChannel(raw, 'videos');
      if (!isSubscribed(ch.channelId)) toggleSub(ch);
      else toast(`Already subscribed to ${ch.name}`);
      openChannelPage(ch.channelId, 'videos');
    } catch (err) { toast(err.message); }
  });
  pane.querySelectorAll('[data-sub-ch]').forEach((b) => b.addEventListener('click', () => openChannelPage(b.dataset.subCh)));
  hideBrokenImgs(pane);
  pane.querySelectorAll('[data-yt-play]').forEach((el) => el.addEventListener('click', () => openYtVideo(el.dataset.ytPlay, el.dataset.ytTitle, el.dataset.ytCh)));
  pane.querySelector('#sub-more-btn')?.addEventListener('click', loadMoreSubsFeed);
  attachSubsObs();
}

// ---------------- LIBRARY (WATCH LATER & WATCH HISTORY) ----------------
function renderLibrary() {
  const pane = document.getElementById('pane-library');
  pane.innerHTML = `
    <div class="m-hero">
      <div class="m-hero-eyebrow">ClearTube Library · Local Mode</div>
      <h1>Watch Later &amp; History</h1>
      <p>Your saved videos, watch history &amp; liked music — 100% private.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <button type="button" class="m-pill-btn primary" id="lib-open-subs">View Subscriptions</button>
        <button type="button" class="m-pill-btn" id="lib-open-set">⚙ Settings</button>
      </div>
    </div>
    <div class="m-sec-head"><span>Offline Downloads (${(state.offlineList || []).length})</span></div>
    ${(state.offlineList || []).length ? `<div class="m-hist-grid" style="margin-bottom:12px">${state.offlineList.map((v) => {
      const p = store.watchProgress?.[v.videoId];
      const pct = p?.duration > 0 ? Math.min(100, Math.round((p.time / p.duration) * 100)) : 0;
      const resume = getSavedResumeTime(v.videoId);
      return `<article class="m-card" data-yt-play="${esc(v.videoId)}" data-yt-title="${esc(v.title)}" data-yt-ch="${esc(v.channel)}"><div class="m-hist-thumb"><img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async"><span class="m-badge" style="left:8px;right:auto;background:rgba(34,197,94,0.9)">Offline</span>${v.duration ? `<span class="m-badge">${esc(v.duration)}</span>` : ''}${pct > 0 ? `<div class="m-prog-track"><div class="m-prog-fill" style="width:${pct}%"></div></div>` : ''}</div><div style="padding:2px 2px 0;display:flex;align-items:flex-start;gap:6px"><div style="flex:1;min-width:0"><div class="m-card-title">${esc(v.title)}</div><div class="m-card-meta">${esc(fmtBytesMb(v.sizeBytes))}${resume ? ` · Resume ${fmtTime(resume)}` : ''}</div></div><button type="button" class="m-pill-btn" data-off-del="${esc(v.videoId)}" style="height:26px;padding:0 8px;font-size:0.7rem">×</button></div></article>`;
    }).join('')}</div>` : `<div class="m-card-meta" style="margin-bottom:12px">Tap Download on any video to watch offline without internet.</div>`}
    <div class="m-sec-head"><span>Watch Later (${store.watchLater.length})</span></div>
    ${store.watchLater.length ? `<div class="m-hist-grid">${store.watchLater.map((v) => {
      const p = store.watchProgress?.[v.videoId];
      const pct = p?.duration > 0 ? Math.min(100, Math.round((p.time / p.duration) * 100)) : 0;
      const resume = getSavedResumeTime(v.videoId);
      return `<article class="m-card" data-yt-play="${esc(v.videoId)}" data-yt-title="${esc(v.title)}" data-yt-ch="${esc(v.channel)}"><div class="m-hist-thumb"><img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async">${pct > 0 ? `<div class="m-prog-track"><div class="m-prog-fill" style="width:${pct}%"></div></div>` : ''}</div><div style="padding:2px 2px 0"><div class="m-card-title">${esc(v.title)}</div><div class="m-card-meta">${esc(v.channel)}${resume ? ` · Resume ${fmtTime(resume)}` : ''}</div></div></article>`;
    }).join('')}</div>` : `<div class="m-card-meta" style="margin-bottom:10px">Tap Watch Later on any video to save it here.</div>`}
    <div class="m-sec-head">
      <span>Watch History (${store.history.length})</span>
      <div style="display:flex;gap:6px">
        <label class="m-file-label" style="padding:5px 10px;font-size:0.74rem">Import .json<input type="file" id="lib-imp-hist" accept=".json"></label>
        <button type="button" class="m-pill-btn" id="lib-clear-hist">Clear Watch History</button>
      </div>
    </div>
    ${store.history.length ? `<div class="m-hist-grid">${store.history.slice(0, 30).map((v) => {
      const p = store.watchProgress?.[v.videoId];
      const pct = p?.duration > 0 ? Math.min(100, Math.round((p.time / p.duration) * 100)) : 0;
      const resume = getSavedResumeTime(v.videoId);
      return `<article class="m-card" data-yt-play="${esc(v.videoId)}" data-yt-title="${esc(v.title)}" data-yt-ch="${esc(v.channel)}"><div class="m-hist-thumb"><img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async">${resume ? `<span class="m-badge">Resume ${fmtTime(resume)}</span>` : ''}${pct > 0 ? `<div class="m-prog-track"><div class="m-prog-fill" style="width:${pct}%"></div></div>` : ''}</div><div style="padding:2px 2px 0"><div class="m-card-title">${esc(v.title)}</div><div class="m-card-meta">${esc(v.channel)}</div></div></article>`;
    }).join('')}</div>` : `<div class="m-card-meta">Videos you watch appear here automatically with your saved timestamp.</div>`}
  `;
  pane.querySelector('#lib-open-subs')?.addEventListener('click', () => switchTab('subs'));
  pane.querySelector('#lib-open-set')?.addEventListener('click', () => switchTab('settings'));
  pane.querySelector('#lib-clear-hist')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.dataset.arm !== '1') {
      btn.dataset.arm = '1';
      btn.textContent = 'Confirm Clear?';
      btn.style.background = '#dc2626';
      btn.style.borderColor = '#dc2626';
      btn.style.color = '#fff';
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
  pane.querySelector('#lib-imp-hist')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const imported = parseTakeoutHistoryJson(await f.text());
    const seen = new Set((store.history || []).map((h) => h.videoId));
    const fresh = imported.filter((h) => !seen.has(h.videoId));
    store.history = [...fresh, ...(store.history || [])].slice(0, 200);
    saveStore(); toast(`Imported ${fresh.length} watched videos! For You updated.`); renderLibrary();
  });
  pane.querySelectorAll('[data-off-del]').forEach((btn) => btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const vid = btn.dataset.offDel;
    const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
    if (btn.dataset.arm !== '1') {
      btn.dataset.arm = '1'; btn.textContent = 'Del?'; btn.style.background = '#dc2626'; btn.style.color = '#fff';
      setTimeout(() => { if (btn.dataset.arm === '1') { btn.dataset.arm = '0'; btn.textContent = '×'; btn.style.background = ''; btn.style.color = ''; } }, 3500);
      return;
    }
    try { await plugin?.deleteOffline?.({ videoId: vid }); } catch {}
    await loadOfflineList();
    renderLibrary();
    toast('Offline video deleted');
  }));
  pane.querySelectorAll('[data-yt-play]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('[data-off-del]')) return;
    openYtVideo(el.dataset.ytPlay, el.dataset.ytTitle, el.dataset.ytCh);
  }));
}

// ---------------- SETTINGS (THEME, LAYOUT, DISCOVERY & UPDATES) ----------------
function renderSettings() {
  const pane = document.getElementById('pane-settings');
  if (!pane) return;
  const interests = store.interests || [];
  const allTopics = [...new Set([...INTEREST_PRESETS, ...interests])];
  pane.innerHTML = `
    <div class="m-hero">
      <div class="m-hero-eyebrow">Settings · Customization Studio</div>
      <h1>Theme, Layout &amp; Discovery</h1>
      <p>Personalize how ClearTube looks and tune what new videos show up on For You.</p>
    </div>

    <div class="m-set-card">
      <div class="m-set-title">Theme Preset</div>
      <div class="m-theme-grid">${THEMES.map((t) => `<button type="button" class="m-theme-btn ${store.theme === t ? 'active' : ''}" data-th="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
      <div class="m-set-title" style="margin-top:4px">Accent Color</div>
      <div class="m-swatches">
        ${ACCENTS.map((c) => `<button type="button" class="m-swatch ${(store.accent || '') === c ? 'active' : ''}" data-ac="${c}" style="background:${c || 'linear-gradient(135deg,#ff4558,#6366f1)'}" title="${c || 'Theme Default'}"></button>`).join('')}
      </div>
      <div class="m-set-title" style="margin-top:4px">Corner Style</div>
      <div class="m-chips" style="padding:0">
        ${['sharp', 'rounded', 'soft'].map((x) => `<button type="button" class="m-chip ${(store.corners || 'rounded') === x ? 'active' : ''}" data-co="${x}">${x[0].toUpperCase() + x.slice(1)}</button>`).join('')}
      </div>
    </div>

    <div class="m-set-card">
      <div class="m-set-title">Layout</div>
      <div class="m-set-sub">Grid Density</div>
      <div class="m-chips" style="padding:0">
        ${['cozy', 'balanced', 'compact'].map((x) => `<button type="button" class="m-chip ${(store.density || 'balanced') === x ? 'active' : ''}" data-dn="${x}">${x[0].toUpperCase() + x.slice(1)}</button>`).join('')}
      </div>
      <div class="m-set-sub" style="margin-top:2px">Card Style</div>
      <div class="m-chips" style="padding:0">
        <button type="button" class="m-chip ${(store.cards || 'standard') === 'standard' ? 'active' : ''}" data-cd="standard">Standard</button>
        <button type="button" class="m-chip ${store.cards === 'minimal' ? 'active' : ''}" data-cd="minimal">Minimal</button>
      </div>
      <div class="m-sec-head" style="margin:2px 0 0">
        <span>Show Home Banner</span>
        <button type="button" class="m-pill-btn ${store.showHero !== false ? 'primary' : ''}" id="set-hero">${store.showHero !== false ? 'ON' : 'OFF'}</button>
      </div>
      <div class="m-sec-head" style="margin:2px 0 0">
        <span>Show Shorts on Home</span>
        <button type="button" class="m-pill-btn ${store.showHomeShorts === true ? 'primary' : ''}" id="set-home-shorts">${store.showHomeShorts === true ? 'ON' : 'OFF'}</button>
      </div>
      <div class="m-sec-head" style="margin:2px 0 0">
        <span>Continuous Play (Autoplay)</span>
        <button type="button" class="m-pill-btn ${store.autoPlay !== false ? 'primary' : ''}" id="set-autoplay">${store.autoPlay !== false ? 'ON' : 'OFF'}</button>
      </div>
      <div class="m-sec-head" style="margin:2px 0 0">
        <span>Subtitles / Captions</span>
        <button type="button" class="m-pill-btn ${store.showSubtitles === true ? 'primary' : ''}" id="set-subs">${store.showSubtitles === true ? 'ON' : 'OFF'}</button>
      </div>
    </div>

    <div class="m-set-card">
      <div class="m-set-title">For You Preferences (${interests.length})</div>
      <div class="m-set-sub">Pick topics you like — Home randomly mixes these, your watch/search history &amp; fresh new discoveries!</div>
      <div class="m-chips" style="padding:0">
        ${allTopics.map((t) => `<button type="button" class="m-chip ${interests.includes(t) ? 'active' : ''}" data-int="${esc(t)}">${esc(t)}</button>`).join('')}
      </div>
      <form class="m-search-form" id="set-int-form" style="height:36px">
        <input type="text" id="set-int-inp" placeholder="Add custom topic (e.g. woodworking)...">
        <button type="submit" class="m-pill-btn primary" style="height:26px">Add</button>
      </form>
      <button type="button" class="m-pill-btn primary" id="set-shuffle-go">↻ Generate Fresh For You Feed</button>
    </div>

    <div class="m-update-card ${state.updateInfo ? 'has-update' : ''}">
      <div class="m-upd-row">
        <div>
          <div class="m-upd-ver">ClearTube v${esc(state.localVersion)} <span class="m-card-meta">(build ${state.localVersionCode})</span></div>
          <div class="m-upd-meta" id="lib-upd-status">${esc(state.updateStatus || (state.latestVersion ? `Latest: v${state.latestVersion}` : 'Tap Check for Updates to check GitHub Releases'))}${state.updateCheckedAt ? ` · Checked ${esc(state.updateCheckedAt)}` : ''}</div>
        </div>
        <span class="m-upd-badge ${state.updateInfo ? 'new' : state.latestVersion ? 'ok' : ''}">${state.updateChecking ? 'Checking...' : state.updateInfo ? `v${esc(state.updateInfo.version)} Available` : state.latestVersion ? 'Up to date ✓' : 'Installed'}</span>
      </div>
      ${state.updatePct >= 0 ? `<div class="m-upd-bar"><div id="lib-upd-fill" style="width:${state.updatePct}%"></div></div>` : ''}
      <div class="m-upd-actions">
        <button type="button" class="m-pill-btn" id="lib-check-upd" ${state.updateChecking ? 'disabled' : ''}>${state.updateChecking ? 'Checking...' : 'Check for Updates'}</button>
        <button type="button" class="m-pill-btn" id="lib-whats-new">What's New</button>
        ${state.updateInfo ? `<button type="button" class="m-pill-btn primary" id="lib-install-upd">${state.updatePct >= 0 && state.updatePct < 100 ? `Downloading... ${state.updatePct}%` : `⬇ Download & Install v${esc(state.updateInfo.version)}`}</button>` : ''}
      </div>
    </div>

    <div class="m-set-card">
      ${(() => {
        const ab = getAdblockStatus();
        const badgeCls = !ab.working ? 'new' : ab.status === 'fallback' ? 'warn' : 'ok';
        const badgeTxt = !ab.working ? 'Error' : ab.status === 'updating' ? 'Updating...' : ab.status === 'fallback' ? 'Fallback Active' : 'Working ✓';
        return `
          <div class="m-upd-row">
            <div>
              <div class="m-set-title">Ad-Blocker &amp; Protection</div>
              <div class="m-upd-meta">Rules v${esc(ab.version)} · Auto-updates daily &amp; every 6h${ab.lastCheckedAt ? ` · Checked ${esc(ab.lastCheckedAt)}` : ''}</div>
            </div>
            <span class="m-upd-badge ${badgeCls}">${badgeTxt}</span>
          </div>
          <div>
            <div class="m-ab-row"><span><i class="m-ab-dot ${ab.working ? '' : 'off'}"></i>Twitch HLS Ad-Filter</span><strong>${ab.working ? `Working${state.adsStripped ? ` (${state.adsStripped} blocked)` : ''}` : 'Error'}</strong></div>
            <div class="m-ab-row"><span><i class="m-ab-dot"></i>YouTube Privacy / Ad-Free</span><strong>Working (${ab.pipedCount} servers)</strong></div>
            <div class="m-ab-row"><span><i class="m-ab-dot ${store.sponsorBlock ? '' : 'warn'}"></i>SponsorBlock Auto-Skip</span><strong>${store.sponsorBlock ? 'Working' : 'Paused (OFF)'}</strong></div>
          </div>
          ${ab.lastError ? `<div class="m-card-meta" style="color:#fbbf24">${esc(ab.lastError)} — built-in rules still protecting you.</div>` : ''}
        `;
      })()}
      <div class="m-upd-actions">
        <button type="button" class="m-pill-btn primary" id="lib-adblock-sync">Update Rules Now</button>
        <button type="button" class="m-pill-btn ${store.ecoMode ? 'primary' : ''}" id="lib-eco">Eco Mode: ${store.ecoMode ? 'ON' : 'OFF'}</button>
        <button type="button" class="m-pill-btn ${store.sponsorBlock ? 'primary' : ''}" id="lib-sb">SponsorBlock: ${store.sponsorBlock ? 'ON' : 'OFF'}</button>
        <button type="button" class="m-pill-btn" id="set-reset-layout">Reset Layout</button>
      </div>
    </div>

    <div class="m-set-card">
      ${(() => {
        const cfg = getCloudConfig();
        const sess = getCloudSession();
        const configured = isCloudConfigured();
        if (sess) {
          return `
            <div class="m-upd-row">
              <div>
                <div class="m-set-title">ClearTube Account</div>
                <div class="m-upd-meta">Signed in as <strong>${esc(sess.user.email)}</strong>${state.cloudLastSync ? ` · Synced ${esc(state.cloudLastSync)}` : ''}</div>
              </div>
              <span class="m-upd-badge ok">Connected</span>
            </div>
            <div class="m-upd-actions">
              <button type="button" class="m-pill-btn primary" id="cta-sync-now" ${state.cloudBusy ? 'disabled' : ''}>${state.cloudBusy ? 'Syncing...' : 'Sync Now'}</button>
              <button type="button" class="m-pill-btn ${cfg.autoSync ? 'primary' : ''}" id="cta-auto-sync">Auto-Sync: ${cfg.autoSync ? 'ON' : 'OFF'}</button>
              <button type="button" class="m-pill-btn" id="cta-signout">Sign Out</button>
            </div>`;
        }
        return `
          <div class="m-upd-row">
            <div>
              <div class="m-set-title">ClearTube Account (Cross-Device Sync)</div>
              <div class="m-upd-meta">${configured ? 'Sign in to sync subs, Twitch follows, playlists, history &amp; settings across Phone, iOS, TV &amp; PC.' : 'Connect your free Supabase project once to enable cloud accounts across all devices.'}</div>
            </div>
            <span class="m-upd-badge ${configured ? 'ok' : 'warn'}">${configured ? 'Ready' : 'Setup Needed'}</span>
          </div>
          ${configured ? `
            <form id="cta-auth-form" style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
              <input type="email" id="cta-email" placeholder="Email address" autocomplete="email" style="height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--ct-border);background:var(--ct-surface-2);color:var(--ct-text)">
              <input type="password" id="cta-pass" placeholder="Password (6+ characters)" autocomplete="current-password" style="height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--ct-border);background:var(--ct-surface-2);color:var(--ct-text)">
              <div class="m-upd-actions">
                <button type="submit" class="m-pill-btn primary" id="cta-signin" ${state.cloudBusy ? 'disabled' : ''}>Sign In</button>
                <button type="button" class="m-pill-btn" id="cta-signup" ${state.cloudBusy ? 'disabled' : ''}>Create Account</button>
                <button type="button" class="m-pill-btn" id="cta-tog-setup">${state.cloudShowSetup ? 'Hide Server' : 'Server Settings'}</button>
              </div>
            </form>` : ''}
          ${!configured || state.cloudShowSetup ? `
            <form id="cta-cfg-form" style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
              <input type="url" id="cta-url" placeholder="Supabase Project URL (https://xxxx.supabase.co)" value="${esc(cfg.url)}" style="height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--ct-border);background:var(--ct-surface-2);color:var(--ct-text)">
              <input type="text" id="cta-key" placeholder="Supabase public anon key" value="${esc(cfg.anonKey)}" style="height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--ct-border);background:var(--ct-surface-2);color:var(--ct-text)">
              <button type="submit" class="m-pill-btn primary" style="align-self:flex-start">Save Server</button>
            </form>` : ''}`;
      })()}
    </div>

    <div class="m-set-card">
      <div class="m-upd-row">
        <div>
          <div class="m-set-title">Backup &amp; Keep Data on Uninstall</div>
          <div class="m-upd-meta">Auto-saves subs, history, progress, playlists &amp; settings to Downloads/ClearTube/cleartube-backup.json</div>
        </div>
        <button type="button" class="m-pill-btn ${store.autoBackup !== false ? 'primary' : ''}" id="set-auto-bak">${store.autoBackup !== false ? 'ON' : 'OFF'}</button>
      </div>
      <div class="m-upd-actions">
        <button type="button" class="m-pill-btn primary" id="set-bak-now">Back Up Now</button>
        <label class="m-file-label" style="padding:6px 12px;font-size:0.76rem">Restore Backup (.json)<input type="file" id="set-bak-restore" accept=".json"></label>
        <button type="button" class="m-pill-btn" id="set-clear-hist">Clear Watch History (${store.history.length})</button>
        <button type="button" class="m-pill-btn" id="set-bak-del">Delete Saved Backup</button>
      </div>
    </div>
  `;
  pane.querySelectorAll('[data-th]').forEach((b) => b.onclick = () => { store.theme = b.dataset.th; store.accent = ''; saveStore(); applyTheme(); renderSettings(); toast(`Theme: ${b.dataset.th}`); });
  pane.querySelectorAll('[data-ac]').forEach((b) => b.onclick = () => { store.accent = b.dataset.ac; saveStore(); applyTheme(); renderSettings(); });
  pane.querySelectorAll('[data-co]').forEach((b) => b.onclick = () => { store.corners = b.dataset.co; saveStore(); applyTheme(); renderSettings(); });
  pane.querySelectorAll('[data-dn]').forEach((b) => b.onclick = () => { store.density = b.dataset.dn; saveStore(); applyTheme(); renderSettings(); });
  pane.querySelectorAll('[data-cd]').forEach((b) => b.onclick = () => { store.cards = b.dataset.cd; saveStore(); applyTheme(); renderSettings(); });
  pane.querySelector('#set-hero')?.addEventListener('click', () => { store.showHero = store.showHero === false; saveStore(); applyTheme(); renderSettings(); });
  pane.querySelector('#set-home-shorts')?.addEventListener('click', () => {
    store.showHomeShorts = store.showHomeShorts !== true;
    saveStore(); renderSettings();
    toast(store.showHomeShorts ? 'Shorts ON for Home' : 'Shorts hidden from Home');
    loadHome(state.homeCat || 'All');
  });
  pane.querySelector('#set-autoplay')?.addEventListener('click', () => {
    store.autoPlay = store.autoPlay === false;
    saveStore(); renderSettings();
    toast(store.autoPlay !== false ? 'Continuous Play ON' : 'Continuous Play OFF');
  });
  pane.querySelector('#set-subs')?.addEventListener('click', () => {
    store.showSubtitles = store.showSubtitles !== true;
    saveStore(); renderSettings();
    toast(store.showSubtitles ? 'Subtitles ON' : 'Subtitles OFF');
  });
  pane.querySelectorAll('[data-int]').forEach((b) => b.onclick = () => {
    const t = b.dataset.int;
    store.interests = interests.includes(t) ? interests.filter((x) => x !== t) : [...interests, t];
    saveStore(); renderSettings();
  });
  pane.querySelector('#set-int-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = pane.querySelector('#set-int-inp')?.value?.trim();
    if (!t) return;
    if (!interests.includes(t)) { store.interests = [...interests, t]; saveStore(); }
    toast(`Added "${t}" to For You!`); renderSettings();
  });
  pane.querySelector('#set-shuffle-go')?.addEventListener('click', () => { switchTab('home'); loadHome('All'); });
  pane.querySelector('#lib-check-upd')?.addEventListener('click', () => checkForUpdate(false));
  pane.querySelector('#lib-whats-new')?.addEventListener('click', () => showWhatsNew(true));
  pane.querySelector('#lib-install-upd')?.addEventListener('click', installAvailableUpdate);
  pane.querySelector('#lib-adblock-sync')?.addEventListener('click', async () => {
    const r = await syncAdblockRules();
    paintAdblockTopDot();
    toast(r.ok ? `Ad-Blocker rules updated (v${r.version})!` : `Using saved rules (v${r.version})`);
    renderSettings();
  });
  pane.querySelector('#lib-eco')?.addEventListener('click', () => { store.ecoMode = !store.ecoMode; saveStore(); applyTheme(); renderSettings(); toast(store.ecoMode ? 'Eco Mode ON' : 'Balanced Mode ON'); });
  pane.querySelector('#lib-sb')?.addEventListener('click', () => { store.sponsorBlock = !store.sponsorBlock; saveStore(); renderSettings(); });
  pane.querySelector('#cta-tog-setup')?.addEventListener('click', () => { state.cloudShowSetup = !state.cloudShowSetup; renderSettings(); });
  pane.querySelector('#cta-cfg-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = pane.querySelector('#cta-url')?.value?.trim() || '';
    const anonKey = pane.querySelector('#cta-key')?.value?.trim() || '';
    if (!url.startsWith('https://') || anonKey.length < 20) { toast('Enter a valid https:// Supabase URL and public anon key.'); return; }
    setCloudConfig({ url, anonKey });
    state.cloudShowSetup = false;
    toast('Cloud server saved! You can now Create Account or Sign In.');
    renderSettings();
  });
  pane.querySelector('#cta-auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = pane.querySelector('#cta-email')?.value?.trim() || '';
    const pass = pane.querySelector('#cta-pass')?.value || '';
    state.cloudBusy = true; renderSettings();
    try {
      await cloudSignIn(email, pass);
      toast('Signed in! Syncing your library...');
      await runCloudSync(true);
    } catch (err) { toast(err.message); }
    finally { state.cloudBusy = false; renderSettings(); }
  });
  pane.querySelector('#cta-signup')?.addEventListener('click', async () => {
    const email = pane.querySelector('#cta-email')?.value?.trim() || '';
    const pass = pane.querySelector('#cta-pass')?.value || '';
    state.cloudBusy = true; renderSettings();
    try {
      const r = await cloudSignUp(email, pass);
      if (r.needsConfirm) toast(r.message);
      else { toast('Account created & signed in!'); await runCloudSync(true); }
    } catch (err) { toast(err.message); }
    finally { state.cloudBusy = false; renderSettings(); }
  });
  pane.querySelector('#cta-sync-now')?.addEventListener('click', () => runCloudSync(true));
  pane.querySelector('#cta-auto-sync')?.addEventListener('click', () => {
    const c = getCloudConfig(); setCloudConfig({ autoSync: !c.autoSync });
    toast(!c.autoSync ? 'Cloud Auto-Sync ON' : 'Cloud Auto-Sync OFF'); renderSettings();
  });
  pane.querySelector('#cta-signout')?.addEventListener('click', async () => {
    await cloudSignOut(); state.cloudLastSync = ''; toast('Signed out (local data kept safe).'); renderSettings();
  });
  pane.querySelector('#set-auto-bak')?.addEventListener('click', async () => {
    store.autoBackup = store.autoBackup === false;
    saveStore();
    if (store.autoBackup) { await writeBackupNow(true); }
    else { await deleteBackupNow(false); toast('Auto-backup OFF — uninstall backup deleted'); }
    renderSettings();
  });
  pane.querySelector('#set-bak-now')?.addEventListener('click', () => writeBackupNow(true));
  pane.querySelector('#set-bak-restore')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      const incoming = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      store = { ...defaultStore, ...incoming };
      saveStore(); applyTheme(); renderSettings();
      toast('Backup restored! Subs, history & playlists loaded.');
    } catch { toast('Invalid backup JSON file'); }
  });
  pane.querySelector('#set-clear-hist')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.dataset.arm !== '1') {
      btn.dataset.arm = '1';
      btn.textContent = 'Tap Again to Clear History';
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
  pane.querySelector('#set-bak-del')?.addEventListener('click', () => deleteBackupNow(true));
  pane.querySelector('#set-reset-layout')?.addEventListener('click', () => {
    store.theme = 'obsidian'; store.accent = ''; store.corners = 'rounded'; store.density = 'balanced'; store.cards = 'standard'; store.showHero = true;
    saveStore(); applyTheme(); renderSettings(); toast('Layout reset to default');
  });
}

// ---------------- INIT ----------------
function init() {
  applyTheme();
  document.getElementById('mm-play').innerHTML = M_ICONS.pause;
  document.getElementById('mm-next').innerHTML = M_ICONS.next;
  document.getElementById('mm-close').innerHTML = M_ICONS.close;

  document.getElementById('btn-top-back').onclick = goBack;
  document.getElementById('btn-top-home').onclick = goHome;
  document.getElementById('btn-top-theme').onclick = () => switchTab('settings');
  document.querySelectorAll('.m-nav-btn').forEach((b) => b.addEventListener('click', () => b.dataset.tab === 'home' ? goHome() : switchTab(b.dataset.tab)));

  const sInput = document.getElementById('m-search-input');
  const sDrop = document.getElementById('m-suggest-drop');
  document.getElementById('m-search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    sDrop.classList.remove('open');
    sInput.blur();
    searchHome(sInput.value);
  });
  sInput.addEventListener('search', () => {
    if (sInput.value.trim()) {
      sDrop.classList.remove('open');
      sInput.blur();
      searchHome(sInput.value);
    }
  });
  const paintSearchHist = () => {
    const hist = store.searchHistory || [];
    if (!hist.length) { sDrop.classList.remove('open'); return; }
    sDrop.innerHTML = hist.map((x) => `<div class="m-sug-row" data-s="${esc(x)}"><span>🕒 ${esc(x)}</span><button type="button" class="m-icon-btn" style="width:24px;height:24px" data-s-rm="${esc(x)}">×</button></div>`).join('');
    sDrop.classList.add('open');
    sDrop.querySelectorAll('[data-s-rm]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      store.searchHistory = store.searchHistory.filter((h) => h !== b.dataset.sRm);
      saveStore();
      paintSearchHist();
    }));
    sDrop.querySelectorAll('[data-s]').forEach((r) => r.addEventListener('click', () => { sInput.value = r.dataset.s; sDrop.classList.remove('open'); searchHome(r.dataset.s); }));
  };
  sInput.addEventListener('focus', () => { if (!sInput.value.trim()) paintSearchHist(); });
  sInput.addEventListener('input', () => {
    clearTimeout(sugTimer);
    const q = sInput.value.trim();
    if (!q) { paintSearchHist(); return; }
    sugTimer = setTimeout(async () => {
      const sugs = await ytSuggest(q);
      if (!sugs.length) { sDrop.classList.remove('open'); return; }
      sDrop.innerHTML = sugs.map((x) => `<div class="m-sug-row" data-s="${esc(x)}"><span>${esc(x)}</span></div>`).join('');
      sDrop.classList.add('open');
      sDrop.querySelectorAll('[data-s]').forEach((r) => r.addEventListener('click', () => { sInput.value = r.dataset.s; sDrop.classList.remove('open'); searchHome(r.dataset.s); }));
    }, 240);
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('#m-search-form, #m-suggest-drop')) sDrop.classList.remove('open'); });

  const audio = document.getElementById('m-audio-el');
  audio.addEventListener('timeupdate', () => {
    if (musicMode !== 'audio') return;
    updateMusicProgressUI(audio.currentTime, audio.duration);
  });
  audio.addEventListener('ended', () => { if (musicMode === 'audio') advanceMusicQueue(true); });
  audio.addEventListener('error', () => {
    if (musicMode === 'audio' && state.musicCur && audio.getAttribute('src')) {
      startMusicEmbed(state.musicCur, musicPlayToken);
    }
  });
  document.getElementById('mm-open').onclick = () => {
    if (!state.musicCur) return;
    state.musicTab = 'now';
    switchTab('music');
    renderMusic();
  };
  document.getElementById('mm-play').onclick = () => { toggleMusicPlayback(); };
  document.getElementById('mm-next').onclick = () => { advanceMusicQueue(false); };
  document.getElementById('mm-close').onclick = () => {
    pauseAllMusic();
    document.getElementById('m-mini-music').style.display = 'none';
  };

  // Save battery & mobile data when app is backgrounded
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && chatWs) {
      try { chatWs.close(); } catch {}
      chatWs = null;
    } else if (!document.hidden && state.tab === 'watch' && state.watchSource === 'twitch' && state.watchItem?.login && !chatWs) {
      connectTwitchChat(state.watchItem.login);
    }
  });

  // Android hardware back button
  if (window.Capacitor?.Plugins?.App?.addListener) {
    window.Capacitor.Plugins.App.addListener('backButton', () => {
      if (state.stack.length || state.tab !== 'home') goBack();
      else window.Capacitor.Plugins.App.exitApp?.();
    });
  }

  setTimeout(() => document.getElementById('ct-intro')?.remove(), 1600);
  loadLocalVersion();
  loadOfflineList();
  setTimeout(() => showWhatsNew(false), 1650);
  tryAutoRestoreBackup().finally(() => {
    loadHome('All');
    if (getCloudConfig().autoSync && getCloudSession()) runCloudSync(false);
  });
  const runAutoSync = async () => {
    await syncAdblockRules();
    paintAdblockTopDot();
    if (state.tab === 'settings') renderSettings();
  };
  setTimeout(() => { checkForUpdate(true); }, 1800);
  setTimeout(() => { runAutoSync(); }, 3500);
  setInterval(runAutoSync, 6 * 60 * 60 * 1000);
}

const SEEN_VER_KEY = 'ct_mobile_seen_ver_v1';
const GUEST_VER_KEY = 'ct_mobile_guest_ver_v1';
const WHATS_NEW = {
  version: '2.6.25',
  headline: "What's New in ClearTube",
  added: [
    'Subtitles ON/OFF button right below the video (plus inside the player bar & Settings) — auto-loads YouTube captions even on direct streams & Shorts',
    'Series tab on every YouTube channel (next to Videos, Shorts & Live) — browse all series/playlists with infinite scroll & full numbered episode viewer',
    'Loading spinner overlay on Twitch VODs, Twitch Live, and YouTube videos — shows Loading/Buffering instead of Play/Pause until playback actually begins',
    'Real vertical YouTube Shorts feed — swipe up/down to scroll Shorts smoothly with auto-play, tap to pause, Mute, Save & Shuffle',
    'Faster, reliable song thumbnails — strips expiring links, skips referrer blocking, and auto-rescues slow/broken covers',
    'Clean SVG music player controls (Play, Pause, Prev, Next, Shuffle, Close) matching the video player style',
    'Infinite scrolling restored on Home across Mobile, Tablet, iOS, TV & PC — keeps loading fresh videos as you scroll',
    'Simplified Twitch stream cards — single clean Profile button under each stream to visit their channel & follow',
    'Redesigned Twitch Following — big horizontal avatar row, Live Now section & Recent Past Streams auto-sorted newest first',
    'Offline Video Downloads — tap Download on any video to save it and watch anytime in Library with zero internet',
    'Fixed Cloud Sync — playlists, songs, subs & history now merge safely across Tablet, Phone, iOS, TV & PC without overwriting',
    'Music Playlist End Mode — plays recommended songs after the last track, or toggle to Loop Playlist / Loop Song',
    'Subtitles / Captions toggle (OFF by default) — CC button right in the player & in Settings',
    'Resume anywhere — progress bars & Resume timestamps now appear on Home, Search, Channel pages, Subscriptions & Twitch VODs (not just Watch History)',
    'Featured big channel cards in YouTube search results (avatar, verified badge, subscribers, bio & Subscribe button)',
    'Auto update check every time you open with an Update Now / Later popup',
    'First-launch Welcome screen — Sign In, Create Account, or Continue as Guest right when opening the app',
    'ClearTube Account & Cloud Sync — sync subs, Twitch follows, playlists, history, resume points & settings across Android, iOS & TV',
    'Floating Mini-Player — keep videos playing when going back to Home; swipe left, right, or down to close',
    'Continuous Play (Autoplay) — automatically plays the next video (toggleable in player & Settings)',
    'Twitch old streams (VODs) ad-free + profile search for offline creators',
    '2-tap Clear Watch History button in both Library and Settings'
  ],
  fixed: [
    'Shorts now immediately stop the previous Short and auto-play the new Short as soon as you swipe (no tap required)',
    'Fixed iOS "Video player configuration error" (Error 153) — prefers native Apple AVPlayer HLS on iPhone/iPad & removes invalid capacitor:// YouTube origin',
    'Fixed accent colors — tinted button fills, gradients, glows, and active cards now match the selected colorway instead of staying red',
    'Smoother video start — eliminated initial stutter caused by repeated startup seeks, main-thread HLS parsing, and background comment/channel loads',
    'Music playback fixed — songs no longer show "Unavailable — skipping" thanks to an automatic ad-free YouTube audio bridge fallback',
    'Twitch VOD playback fixed on Android & iOS (native HLS bypasses CloudFront CORS + automatic hls.js & lower-quality fallback)',
    'Pressing Search / Go / Enter on the mobile keyboard submits search immediately',
    'YouTube "More on YouTube" & top link popups shielded inside our custom overlay player',
    'Live Twitch Following channels sorted first — tap right onto the stream without opening their profile',
    'Triple-layer persistence so updates never wipe your subscriptions or history',
    'iOS full-screen edge-to-edge layout + single-row 7-tab navigation + 120Hz ProMotion'
  ]
};

function showUpdatePopup() {
  if (!state.updateInfo || state.updatePromptDismissed) return;
  const modal = document.getElementById('m-whatsnew-modal');
  if (!modal) return;
  if (modal.classList.contains('open')) {
    state.pendingUpdatePopup = true;
    return;
  }
  state.pendingUpdatePopup = false;
  const info = state.updateInfo;
  modal.innerHTML = `
    <div class="m-modal" style="background:var(--ct-surface);border:1px solid var(--ct-border);padding:20px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px">
        <div>
          <div class="m-hero-eyebrow" style="margin-bottom:2px">Update Available</div>
          <h2 style="margin:0;font-size:1.18rem">ClearTube v${esc(info.version)} is Ready</h2>
        </div>
        <span class="m-upd-badge new">v${esc(info.version)}</span>
      </div>
      <p style="margin:0 0 12px;font-size:0.83rem;line-height:1.42;color:var(--ct-text-muted)">You're on <strong>v${esc(state.localVersion)}</strong>. Update now to get the latest fixes and features — or tap Later and update anytime in <strong>Settings</strong>.</p>
      <div class="m-upd-progress" style="margin:0 0 8px"><div class="m-upd-fill" id="m-updp-fill" style="width:${Math.max(0, state.updatePct)}%"></div></div>
      <div id="m-updp-status" style="font-size:0.78rem;color:var(--ct-text-dim);margin-bottom:14px">${esc(state.updateStatus || `Ready to download v${info.version}`)}</div>
      <div style="display:flex;flex-direction:column;gap:8px">
        <button type="button" class="m-pill-btn primary" id="m-updp-now" style="width:100%;justify-content:center;height:40px;font-size:0.9rem">Update Now</button>
        <button type="button" class="m-pill-btn" id="m-updp-later" style="width:100%;justify-content:center;height:36px;font-size:0.84rem">Later (in Settings)</button>
      </div>
    </div>`;
  const close = () => {
    state.updatePromptDismissed = true;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  };
  modal.querySelector('#m-updp-now').onclick = () => { installAvailableUpdate(); };
  modal.querySelector('#m-updp-later').onclick = () => {
    close();
    toast('You can update anytime later in Settings.');
  };
  modal.onclick = (e) => { if (e.target === modal) close(); };
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

function showAuthPrompt(force = false) {
  if (!isCloudConfigured() || getCloudSession()) {
    if (state.pendingUpdatePopup) setTimeout(() => showUpdatePopup(), 120);
    return;
  }
  const ver = state.localVersion || WHATS_NEW.version;
  if (!force && localStorage.getItem(GUEST_VER_KEY) === ver) {
    if (state.pendingUpdatePopup) setTimeout(() => showUpdatePopup(), 120);
    return;
  }
  const modal = document.getElementById('m-whatsnew-modal');
  if (!modal) return;
  modal.innerHTML = `
    <div class="m-modal" style="background:var(--ct-surface);border:1px solid var(--ct-border);padding:20px">
      <div class="m-hero-eyebrow" style="margin-bottom:4px">ClearTube Account · Optional Cloud Sync</div>
      <h2 style="margin:0 0 6px;font-size:1.2rem">Sign In or Create Account</h2>
      <p style="margin:0 0 12px;font-size:0.82rem;line-height:1.4;color:var(--ct-text-muted)">Sync your subscriptions, Twitch follows, playlists, history &amp; settings across your Phone, Tablet, iPhone &amp; TV. You can always create an account later in <strong>Settings</strong>.</p>
      <form id="m-ap-form" style="display:flex;flex-direction:column;gap:8px">
        <input type="email" id="m-ap-email" placeholder="Email address" autocomplete="email" style="height:38px;padding:0 12px;border-radius:10px;border:1px solid var(--ct-border);background:var(--ct-surface-2);color:var(--ct-text)">
        <input type="password" id="m-ap-pass" placeholder="Password (6+ characters)" autocomplete="current-password" style="height:38px;padding:0 12px;border-radius:10px;border:1px solid var(--ct-border);background:var(--ct-surface-2);color:var(--ct-text)">
        <div id="m-ap-err" style="display:none;color:#fb7185;font-size:0.78rem"></div>
        <button type="submit" class="m-pill-btn primary" id="m-ap-signin" style="width:100%;justify-content:center;height:38px;font-size:0.88rem">Sign In</button>
        <button type="button" class="m-pill-btn" id="m-ap-signup" style="width:100%;justify-content:center;height:38px;font-size:0.86rem">Create Account</button>
        <button type="button" class="m-pill-btn" id="m-ap-guest" style="width:100%;justify-content:center;height:34px;background:transparent;border-color:transparent;color:var(--ct-text-dim);font-size:0.82rem">Continue as Guest</button>
      </form>
    </div>`;
  const close = (markGuest = false) => {
    if (markGuest) localStorage.setItem(GUEST_VER_KEY, ver);
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (state.pendingUpdatePopup && !state.updatePromptDismissed) setTimeout(() => showUpdatePopup(), 120);
  };
  const showErr = (msg) => {
    const el = modal.querySelector('#m-ap-err');
    if (el) { el.textContent = msg; el.style.display = msg ? 'block' : 'none'; }
  };
  const setBusy = (b) => {
    modal.querySelectorAll('button').forEach((x) => { x.disabled = b; });
  };
  modal.querySelector('#m-ap-form').onsubmit = async (e) => {
    e.preventDefault();
    showErr(''); setBusy(true);
    try {
      await cloudSignIn(modal.querySelector('#m-ap-email').value.trim(), modal.querySelector('#m-ap-pass').value);
      localStorage.setItem(GUEST_VER_KEY, ver);
      close(false);
      toast('Signed in! Syncing your library...');
      await runCloudSync(true);
    } catch (err) { showErr(err.message); }
    finally { setBusy(false); }
  };
  modal.querySelector('#m-ap-signup').onclick = async () => {
    showErr(''); setBusy(true);
    try {
      const r = await cloudSignUp(modal.querySelector('#m-ap-email').value.trim(), modal.querySelector('#m-ap-pass').value);
      if (r.needsConfirm) { showErr(r.message); }
      else {
        localStorage.setItem(GUEST_VER_KEY, ver);
        close(false);
        toast('Account created & signed in!');
        await runCloudSync(true);
      }
    } catch (err) { showErr(err.message); }
    finally { setBusy(false); }
  };
  modal.querySelector('#m-ap-guest').onclick = () => {
    close(true);
    toast('Continuing as Guest — sign in anytime in Settings!');
  };
  modal.onclick = (e) => { if (e.target === modal) close(true); };
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

function showWhatsNew(force = false) {
  const ver = state.localVersion || WHATS_NEW.version;
  if (!force && localStorage.getItem(SEEN_VER_KEY) === ver) {
    showAuthPrompt(false);
    return;
  }
  const modal = document.getElementById('m-whatsnew-modal');
  if (!modal) return;
  modal.innerHTML = `
    <div class="m-modal" style="background:var(--ct-surface);border:1px solid var(--ct-border);padding:18px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px">
        <div>
          <div class="m-hero-eyebrow" style="margin-bottom:2px">Updated to v${esc(ver)}</div>
          <h2 style="margin:0;font-size:1.15rem">${esc(WHATS_NEW.headline)}</h2>
        </div>
        <span class="m-upd-badge ok">v${esc(ver)}</span>
      </div>
      <div style="font-size:0.78rem;font-weight:800;color:var(--ct-accent);margin:10px 0 4px;text-transform:uppercase;letter-spacing:0.04em">New</div>
      <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:0.82rem;line-height:1.38;color:var(--ct-text-muted)">
        ${WHATS_NEW.added.map((x) => `<li>${esc(x)}</li>`).join('')}
      </ul>
      <div style="font-size:0.78rem;font-weight:800;color:#4ade80;margin:12px 0 4px;text-transform:uppercase;letter-spacing:0.04em">Fixed &amp; Improved</div>
      <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:0.82rem;line-height:1.38;color:var(--ct-text-muted)">
        ${WHATS_NEW.fixed.map((x) => `<li>${esc(x)}</li>`).join('')}
      </ul>
      <button type="button" class="m-pill-btn primary" id="m-wn-close" style="width:100%;justify-content:center;height:38px;margin-top:16px;font-size:0.88rem">${!force && !getCloudSession() && isCloudConfigured() ? 'Next: Account Setup' : 'Got It — Start Watching'}</button>
    </div>`;
  const close = () => {
    localStorage.setItem(SEEN_VER_KEY, ver);
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (!force) setTimeout(() => showAuthPrompt(false), 120);
  };
  modal.querySelector('#m-wn-close').onclick = close;
  modal.onclick = (e) => { if (e.target === modal) close(); };
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

function paintAdblockTopDot() {
  const dot = document.querySelector('#btn-top-theme .m-dot');
  const ab = getAdblockStatus();
  if (dot) dot.style.background = !ab.working ? '#ef4444' : ab.status === 'fallback' ? '#f59e0b' : '#22c55e';
}

init();
