import { DEFAULT_SETTINGS, CATEGORIES, CATEGORY_QUERIES, THEMES } from './defaults.js';
import { getCloudConfig, setCloudConfig, getCloudSession, cloudSignIn, cloudSignUp, cloudSignOut, cloudSyncNow } from './cloudSync.js';
import { icon } from './icons.js';
import { applyThemeSettings } from './theme.js';
import { renderDrawerTab, renderPopoverToggles } from './settingsUI.js';
import { renderSubscriptionsView, renderLibraryView, renderHistoryView, renderPlaylistsView, renderDownloadsView } from './localViews.js';
import { createMusicController } from './music.js';
import { createTwitchController } from './twitch.js';

let music = null;
let twitch = null;

const hasBridge = Boolean(window.clearTube);
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const AV_COLORS = [['#ff4558', '#ff8a5b'], ['#5b8cff', '#7ce8ff'], ['#a855f7', '#ec4899'], ['#10b981', '#2dd4bf'], ['#f59e0b', '#fb7185']];

const state = {
  settings: { ...DEFAULT_SETTINGS },
  localData: { subscriptions: [], watchLater: [], history: [], progress: {}, queue: [], playlists: [], feed: [] },
  engineInfo: { version: '...', updating: false },
  view: 'home',
  history: [{ view: 'home', category: 'All', searchQuery: '' }],
  historyIndex: 0,
  category: 'All',
  searchQuery: '',
  searchSort: 'relevance',
  searchDate: 'any',
  searchType: 'all',
  homeVideos: [],
  homeContinuation: null,
  homeLoading: false,
  homeLoadingMore: false,
  homePersonalized: false,
  homeBasis: [],
  dynamicChips: [],
  shortsVideos: [],
  shortsContinuation: null,
  shortsLoadingMore: false,
  shortsPersonalized: false,
  shortsBasis: [],
  subGroup: 'All',
  subsLimit: 24,
  wlLimit: 24,
  libActiveTab: 'overview',
  libManagingTab: false,
  libTabFilter: '',
  historyFilter: '',
  historyLimit: 48,
  plLimits: {},
  sidebarChFilter: '',
  feedLoading: false,
  downloads: { items: [], active: [], totalBytes: 0, mediaDir: '' },
  dlFilter: 'all',

  // Full native Channel Page state
  activeChannel: null,
  activeChannelId: '',
  channelTab: 'videos',
  channelLoading: false,
  channelLoadingMore: false,
  channelError: null,
  channelFilter: '',
  channelSort: 'default',
  channelPlaylistView: null,
  playlistLoadingMore: false,

  // Active native video player state
  currentStream: null,
  lastRequestedUrl: '',
  selectedQualityIdx: 0,
  streamLoading: false,
  streamError: null,
  sponsorSegments: [],
  chapters: [],
  lastSkippedUuid: null,
  dislikes: null,
  comments: [],
  commentsContinuation: null,
  commentsLoadingMore: false,
  upNextVideos: [],
  upNextContinuation: null,
  upNextLoadingMore: false,
  descExpanded: false,
  playing: false,
  volume: 0.85,
  muted: false,
  speed: 1,
  loopA: null,
  loopB: null,
  captionBlobUrl: null,
  autoplayTimer: null,
  autoplayCountdown: 0,
  lastProgressSavedAt: 0,

  // Sleep Timer
  sleepMins: 0,
  sleepEndAt: null,
  sleepTimerId: null,

  // PC Auto-Updater
  localVersion: '2.8.10',
  isPortable: false,
  updateInfo: null,
  updateChecking: false,
  updateDownloading: false,
  updatePct: 0,
  updateStatus: '',
  updateBannerDismissed: false,

  drawerOpen: false,
  drawerTab: 'appearance',
  popoverOpen: false,
  paletteOpen: false,
  paletteIndex: 0,
  isMini: false,
  isFullscreen: false
};

const paneScrollTop = new Map();
const observers = new Map();
let hlsInstance = null;
let liveChatTimer = null;
let liveChatSession = null;
let liveChatVid = '';
let liveChatSeenIds = new Set();
let liveChatCollapsed = false;
let liveChatHovered = false;

function stopLiveChat() {
  clearTimeout(liveChatTimer);
  liveChatTimer = null;
  liveChatSession = null;
  liveChatVid = '';
  liveChatSeenIds.clear();
}

function renderLiveChatMsgs(msgs) {
  const box = document.getElementById('live-chat-messages');
  if (!box || !msgs?.length) return;
  const fresh = msgs.filter((m) => !liveChatSeenIds.has(m.id));
  if (!fresh.length) return;
  for (const m of fresh) {
    liveChatSeenIds.add(m.id);
    const badge = m.isOwner
      ? '<span class="live-chat-badge owner">Owner</span>'
      : m.isMod
        ? '<span class="live-chat-badge mod">Mod</span>'
        : m.isMember
          ? '<span class="live-chat-badge member">Member</span>'
          : '';
    const row = document.createElement('div');
    row.className = `live-chat-msg ${m.isSuper ? 'super' : ''}`;
    row.innerHTML = `
      ${m.avatar ? `<img src="${escapeHtml(m.avatar)}" alt="" class="live-chat-av" loading="lazy">` : `<span class="live-chat-av"></span>`}
      <div style="min-width:0">
        <span class="live-chat-author">${badge}${escapeHtml(m.author)}${m.amount ? ` (${escapeHtml(m.amount)})` : ''}</span>
        <span class="live-chat-text">${escapeHtml(m.text)}</span>
      </div>
    `;
    box.appendChild(row);
  }
  // Keep latest 180 messages so DOM stays snappy on busy streams
  while (box.children.length > 180) box.removeChild(box.firstElementChild);
  if (!liveChatHovered) box.scrollTop = box.scrollHeight;
}

async function startLiveChat(videoId) {
  stopLiveChat();
  if (!videoId || !hasBridge) return;
  liveChatVid = videoId;
  const statusEl = document.getElementById('live-chat-status');
  if (statusEl) statusEl.textContent = 'Connecting...';
  const init = await window.clearTube.engine.initLiveChat(videoId);
  if (liveChatVid !== videoId) return;
  if (!init?.ok) {
    if (statusEl) statusEl.textContent = init?.error || 'Chat disabled';
    return;
  }
  if (statusEl) statusEl.textContent = 'Live';
  renderLiveChatMsgs(init.messages || []);
  if (!init.session) return;
  liveChatSession = init.session;

  const scheduleNext = (delayMs = 3500) => {
    clearTimeout(liveChatTimer);
    if (liveChatVid !== videoId || !liveChatSession) return;
    liveChatTimer = setTimeout(async () => {
      if (liveChatVid !== videoId || !liveChatSession) return;
      // Save network & CPU when minimized or on another tab!
      if (document.hidden || state.view !== 'watch' || liveChatCollapsed) {
        scheduleNext(6000);
        return;
      }
      const poll = await window.clearTube.engine.pollLiveChat(liveChatSession);
      if (liveChatVid !== videoId) return;
      if (poll?.session) liveChatSession = poll.session;
      if (poll?.messages?.length) renderLiveChatMsgs(poll.messages);
      scheduleNext(poll?.timeoutMs || (state.settings.perfMode === 'eco' ? 7500 : 4000));
    }, delayMs);
  };
  scheduleNext(init.timeoutMs || 3500);
}

function getHlsConfig(perfMode = 'balanced') {
  if (perfMode === 'eco') {
    return { enableWorker: true, lowLatencyMode: false, maxBufferLength: 15, maxMaxBufferLength: 30, backBufferLength: 180, maxBufferSize: 25 * 1000 * 1000, capLevelToPlayerSize: true };
  }
  if (perfMode === 'max') {
    return { enableWorker: true, lowLatencyMode: false, maxBufferLength: 60, maxMaxBufferLength: 180, backBufferLength: 1800, maxBufferSize: 180 * 1000 * 1000 };
  }
  return { enableWorker: true, lowLatencyMode: false, maxBufferLength: 24, maxMaxBufferLength: 60, backBufferLength: 600, maxBufferSize: 60 * 1000 * 1000, capLevelToPlayerSize: true };
}

function disconnectObserver(key) {
  const obs = observers.get(key);
  if (obs) {
    obs.disconnect();
    observers.delete(key);
  }
}

function attachInfiniteObserver(key, sentinelId, targetPane, onTrigger) {
  disconnectObserver(key);
  const el = document.getElementById(sentinelId);
  if (!el) return;
  const obs = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && (!targetPane || state.view === targetPane)) {
      onTrigger();
    }
  }, { root: document.getElementById('stage-scroll'), rootMargin: '460px' });
  obs.observe(el);
  observers.set(key, obs);
}

function destroyHls() {
  if (hlsInstance) {
    try { hlsInstance.destroy(); } catch {}
    hlsInstance = null;
  }
}

function cancelAutoplay() {
  if (state.autoplayTimer) {
    clearInterval(state.autoplayTimer);
    state.autoplayTimer = null;
  }
  state.autoplayCountdown = 0;
  document.getElementById('ct-autoplay-overlay')?.remove();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

function parseChapters(description, durationSec = 0) {
  const lines = String(description || '').split(/\r?\n/);
  const found = [];
  for (const line of lines) {
    const m = line.match(/(?:^|\s)(\d{1,2}:)?(\d{1,2}):(\d{2})(?:\s*[-–—:|•·]*\s*)(.+)/);
    if (!m) continue;
    const hrs = m[1] ? Number(m[1].replace(':', '')) : 0;
    const mins = Number(m[2]);
    const secs = Number(m[3]);
    if (mins > 59 || secs > 59) continue;
    const time = hrs * 3600 + mins * 60 + secs;
    if (durationSec > 0 && time >= durationSec) continue;
    const title = m[4].replace(/^[-–—:|•·\s]+/, '').trim().slice(0, 72);
    if (!title) continue;
    found.push({ time, title });
  }
  found.sort((a, b) => a.time - b.time);
  const dedup = [];
  for (const ch of found) {
    if (!dedup.length || ch.time > dedup[dedup.length - 1].time) dedup.push(ch);
  }
  return dedup.length >= 2 ? dedup : [];
}

function parseViewsNum(viewsStr) {
  const s = String(viewsStr || '').toUpperCase().replace(/,/g, '');
  const m = s.match(/([\d.]+)\s*([KMB])?/);
  if (!m) return 0;
  const mult = m[2] === 'B' ? 1e9 : m[2] === 'M' ? 1e6 : m[2] === 'K' ? 1e3 : 1;
  return parseFloat(m[1]) * mult;
}

function getChapterAt(sec) {
  const chs = state.chapters;
  if (!chs.length) return null;
  let cur = chs[0];
  for (const c of chs) {
    if (sec >= c.time) cur = c;
    else break;
  }
  return cur;
}

function initialsFor(name) {
  return String(name || 'YT').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || 'YT';
}

function avatarHtml(avatarUrl, name, cls = 'video-avatar', style = 'background:linear-gradient(135deg,#ff4558,#6366f1)') {
  if (avatarUrl) {
    return `<span class="${cls}" style="${style}"><img src="${escapeHtml(avatarUrl)}" alt="" class="avatar-img" loading="lazy"></span>`;
  }
  return `<span class="${cls}" style="${style}">${escapeHtml(initialsFor(name))}</span>`;
}

function progressBarHtml(videoId) {
  const p = state.localData.progress?.[videoId];
  if (!p || !p.duration || !p.time) return '';
  const pct = Math.max(2, Math.min(100, (p.time / p.duration) * 100));
  return `<div class="thumb-resume-bar"><div class="thumb-resume-fill" style="width:${pct.toFixed(1)}%"></div></div>`;
}

function toast(message) {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity 180ms ease, transform 180ms ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 200);
  }, 2400);
}

function showPlayerOverlayToast(text) {
  const shell = document.getElementById('player-canvas');
  if (!shell) return;
  let el = document.getElementById('ct-overlay-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ct-overlay-toast';
    el.className = 'player-overlay-toast';
    shell.appendChild(el);
  }
  el.textContent = text;
  el.style.opacity = '1';
  clearTimeout(el.__t);
  el.__t = setTimeout(() => { el.style.opacity = '0'; }, 1800);
}

function isSubscribed(channelId) {
  return Boolean(channelId && state.localData.subscriptions?.some((s) => s.channelId === channelId));
}

function isSavedWatchLater(videoId) {
  return Boolean(videoId && state.localData.watchLater?.some((w) => w.videoId === videoId));
}

function setLoadingBar(loading) {
  document.getElementById('load-bar')?.classList.toggle('loading', Boolean(loading));
}

function getPane(name) {
  return document.getElementById(`pane-${name}`);
}

function getMediaEls() {
  return {
    video: document.getElementById('ct-video'),
    audio: document.getElementById('ct-audio')
  };
}

function syncAudioToVideo(forceSeek = false) {
  const { video, audio } = getMediaEls();
  if (!video || !audio || !audio.getAttribute('src')) return;
  if (forceSeek || Math.abs(audio.currentTime - video.currentTime) > 0.25) {
    try { audio.currentTime = video.currentTime; } catch {}
  }
  audio.playbackRate = video.playbackRate;
  audio.volume = video.volume;
  audio.muted = video.muted;
  if (video.paused && !audio.paused) audio.pause();
  else if (!video.paused && audio.paused) audio.play().catch(() => {});
}

function togglePlayPause() {
  const { video } = getMediaEls();
  if (!video) return;
  if (video.paused) video.play().catch(() => {});
  else video.pause();
}

function updateSettings(patch, rerenderDrawer = false) {
  state.settings = { ...state.settings, ...patch };
  applyThemeSettings(state.settings, state.engineInfo);

  // Live toggle Audio-Only or Captions on active video
  if ('audioOnlyMode' in patch && state.currentStream && state.view === 'watch') {
    const t = getMediaEls().video?.currentTime || 0;
    const wasPlaying = Boolean(getMediaEls().video && !getMediaEls().video.paused);
    renderWatchPane();
    const v = getMediaEls().video;
    if (v) { v.currentTime = t; if (wasPlaying) v.play().catch(() => {}); }
  }
  if ('captionsEnabled' in patch) {
    applyCaptionsMode();
  }
  if (Object.keys(patch).some((k) => k.startsWith('music'))) {
    music?.applySettings?.(state.settings);
  }

  if (rerenderDrawer && state.drawerOpen) renderDrawer();
  if (state.popoverOpen) renderPopover();
  if (hasBridge) window.clearTube.settings.save(patch).catch(() => {});
}

function applyCaptionsMode() {
  const { video } = getMediaEls();
  if (!video?.textTracks?.length) return;
  for (let i = 0; i < video.textTracks.length; i++) {
    video.textTracks[i].mode = state.settings.captionsEnabled ? 'showing' : 'hidden';
  }
  const btn = document.getElementById('p-cc-btn');
  if (btn) btn.classList.toggle('active', Boolean(state.settings.captionsEnabled));
}

async function backfillSubscriptionAvatars() {
  if (!hasBridge) return;
  const missing = (state.localData.subscriptions || []).filter((s) => !s.avatar && s.channelId);
  if (!missing.length) return;
  let updated = false;
  for (const sub of missing.slice(0, 12)) {
    const av = await window.clearTube.engine.getAvatar(sub.channelId);
    if (av) { sub.avatar = av; updated = true; }
  }
  if (updated) {
    renderSidebarChannels();
    if (state.view === 'subscriptions') renderPane('subscriptions');
  }
}

function renderSidebarTwitch() {
  const wrap = document.getElementById('sidebar-twitch-wrap');
  const list = document.getElementById('sidebar-twitch-list');
  if (!wrap || !list) return;
  const follows = state.localData.twitchFollows || [];
  wrap.style.display = follows.length ? 'block' : 'none';
  if (!follows.length) { list.innerHTML = ''; return; }
  list.innerHTML = follows.slice(0, 50).map((f) => {
    const ch = escapeHtml((f.displayName || f.login || 'T').charAt(0).toUpperCase());
    return `
      <button class="channel-item" data-sb-tw="${escapeHtml(f.login)}" title="Open Twitch: ${escapeHtml(f.displayName || f.login)}">
        <span class="channel-avatar" style="background:linear-gradient(135deg,#9147ff,#5c16c5);position:relative;overflow:hidden">${ch}${f.avatar ? `<img src="${escapeHtml(f.avatar)}" alt="" class="avatar-img" style="position:absolute;inset:0" loading="lazy">` : ''}</span>
        <span class="channel-label">${escapeHtml(f.displayName || f.login)}</span>
      </button>
    `;
  }).join('');
  list.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => { img.style.display = 'none'; }, { once: true }));
  list.querySelectorAll('[data-sb-tw]').forEach((b) => b.addEventListener('click', () => {
    showPane('twitch');
    twitch?.openChannel(b.dataset.sbTw);
  }));
}

function renderSidebarChannels() {
  const list = document.getElementById('sidebar-channels-list');
  const wrap = document.getElementById('sidebar-channels-filter-wrap');
  if (!list) return;
  const allSubs = state.localData.subscriptions || [];
  if (wrap) wrap.style.display = allSubs.length > 8 ? 'block' : 'none';

  if (!allSubs.length) {
    list.innerHTML = `<div class="nav-label" style="padding:4px 10px;font-size:0.74em;color:var(--ct-text-dim);white-space:normal">Click Subscribe on any video to follow locally.</div>`;
    return;
  }
  const q = state.sidebarChFilter.trim().toLowerCase();
  const subs = q ? allSubs.filter((s) => (s.name || '').toLowerCase().includes(q)) : allSubs;

  list.innerHTML = subs.slice(0, 200).map((s, i) => {
    const [a, b] = AV_COLORS[i % AV_COLORS.length];
    const active = state.view === 'channel' && state.activeChannelId === s.channelId;
    return `
      <button class="channel-item ${active ? 'active' : ''}" data-open-channel="${escapeHtml(s.channelId || s.url)}" title="Open ${escapeHtml(s.name)}">
        ${avatarHtml(s.avatar, s.name, 'channel-avatar', `--av-a:${a};--av-b:${b};background:linear-gradient(135deg,${a},${b})`)}
        <span class="nav-label">${escapeHtml(s.name)}</span>
      </button>
    `;
  }).join('');

  list.querySelectorAll('[data-open-channel]').forEach((b) => {
    b.addEventListener('click', () => openChannelPage(b.dataset.openChannel));
  });
}

function attachObserversForView(name) {
  if (name === 'home') attachInfiniteObserver('home', 'home-scroll-sentinel', 'home', loadMoreHomeVideos);
  else if (name === 'shorts') attachInfiniteObserver('shorts', 'shorts-scroll-sentinel', 'shorts', loadMoreShorts);
  else if (name === 'channel') {
    if (state.channelPlaylistView) attachInfiniteObserver('playlist', 'pl-scroll-sentinel', 'channel', loadMorePlaylistItems);
    else attachInfiniteObserver('channel', 'ch-scroll-sentinel', 'channel', loadMoreChannelItems);
  } else if (name === 'subscriptions') attachInfiniteObserver('subs', 'subs-scroll-sentinel', 'subscriptions', () => { state.subsLimit += 24; renderPane('subscriptions'); });
  else if (name === 'history') attachInfiniteObserver('history', 'history-scroll-sentinel', 'history', () => { state.historyLimit += 48; renderPane('history'); });
  else if (name === 'library') attachInfiniteObserver('wl', 'wl-scroll-sentinel', 'library', () => { state.wlLimit += 24; renderPane('library'); });
  else if (name === 'watch') {
    attachInfiniteObserver('comments', 'comments-scroll-sentinel', 'watch', loadMoreComments);
    attachInfiniteObserver('upnext', 'upnext-scroll-sentinel', 'watch', loadMoreUpNext);
  } else if (name === 'playlists') {
    disconnectObserver('playlists');
    const sentinels = document.querySelectorAll('#pane-playlists [data-more-pl-sentinel]');
    if (sentinels.length) {
      const obs = new IntersectionObserver((entries) => {
        const hit = entries.find((e) => e.isIntersecting);
        if (hit && state.view === 'playlists') {
          const id = hit.target.dataset.morePlSentinel;
          state.plLimits[id] = (state.plLimits[id] || 24) + 24;
          renderPane('playlists');
        }
      }, { root: document.getElementById('stage-scroll'), rootMargin: '380px' });
      sentinels.forEach((el) => obs.observe(el));
      observers.set('playlists', obs);
    }
  }
}

function syncFullscreenUi(fs) {
  state.isFullscreen = Boolean(fs);
  document.documentElement.dataset.fullscreen = String(state.isFullscreen);
  const btn = document.getElementById('p-zen-btn');
  if (btn) {
    btn.innerHTML = icon(state.isFullscreen ? 'minimize' : 'maximize');
    btn.title = state.isFullscreen ? 'Exit Fullscreen (Esc / F)' : 'Fullscreen (F)';
    btn.classList.toggle('active', state.isFullscreen);
  }
}

async function toggleFullscreen(forceState) {
  if (document.fullscreenElement) {
    try { await document.exitFullscreen(); } catch {}
  }
  if (typeof forceState === 'boolean' && forceState === state.isFullscreen && !document.fullscreenElement) {
    syncFullscreenUi(forceState);
    return;
  }
  if (forceState === true && state.view !== 'watch') {
    showPane('watch');
  }
  if (hasBridge && window.clearTube.window.setFullscreen) {
    const next = typeof forceState === 'boolean' ? forceState : !state.isFullscreen;
    const res = await window.clearTube.window.setFullscreen(next);
    syncFullscreenUi(res);
  } else {
    syncFullscreenUi(typeof forceState === 'boolean' ? forceState : !state.isFullscreen);
  }
}

function syncMiniTitle() {
  const el = document.getElementById('mini-drag-title');
  if (!el) return;
  el.textContent = state.currentStream?.title || 'ClearTube Mini';
}

const VIEW_LABELS = {
  home: 'Home',
  watch: 'Video',
  channel: 'Channel',
  shorts: 'Shorts',
  music: 'Music',
  twitch: 'Twitch',
  subscriptions: 'Subscriptions',
  library: 'Library',
  history: 'History',
  playlists: 'Playlists',
  downloads: 'Downloads',
  updates: 'Updates'
};

function getEntryLabel(entry) {
  if (!entry) return 'Previous Page';
  if (entry.view === 'home') {
    if (entry.searchQuery) return `"${entry.searchQuery}"`;
    if (entry.category && entry.category !== 'All') return entry.category;
    return 'Home';
  }
  if (entry.view === 'channel') {
    if (entry.channelPlaylistTitle) return entry.channelPlaylistTitle;
    if (entry.channelName) return entry.channelName;
    return 'Channel';
  }
  if (entry.view === 'watch') return entry.videoTitle || 'Video';
  return VIEW_LABELS[entry.view] || 'Previous Page';
}

function makeHistoryEntry(viewName) {
  const entry = { view: viewName };
  if (viewName === 'home') {
    entry.category = state.category || 'All';
    entry.searchQuery = state.searchQuery || '';
  } else if (viewName === 'channel') {
    entry.channelId = state.activeChannelId || '';
    entry.channelName = state.activeChannel?.name || '';
    entry.channelTab = state.channelTab || 'videos';
    entry.channelPlaylistId = state.channelPlaylistView?.playlistId || '';
    entry.channelPlaylistTitle = state.channelPlaylistView?.title || '';
  } else if (viewName === 'watch') {
    entry.videoUrl = state.lastRequestedUrl || state.currentStream?.url || '';
    entry.videoTitle = state.currentStream?.title || '';
  }
  return entry;
}

function entriesEqual(a, b) {
  if (!a || !b || a.view !== b.view) return false;
  if (a.view === 'home') return (a.searchQuery || '') === (b.searchQuery || '') && (a.category || 'All') === (b.category || 'All');
  if (a.view === 'channel') return (a.channelId || '') === (b.channelId || '') && (a.channelTab || 'videos') === (b.channelTab || 'videos') && (a.channelPlaylistId || '') === (b.channelPlaylistId || '');
  if (a.view === 'watch') return (a.videoUrl || '') === (b.videoUrl || '');
  return true;
}

function updateNavButtons() {
  const prev = state.historyIndex > 0 ? state.history[state.historyIndex - 1] : null;
  const next = state.historyIndex < state.history.length - 1 ? state.history[state.historyIndex + 1] : null;
  const backLabel = prev ? `Back to ${getEntryLabel(prev)}` : 'Back';
  const fwdLabel = next ? `Forward to ${getEntryLabel(next)}` : 'Forward';

  const backBtn = document.getElementById('btn-nav-back');
  if (backBtn) {
    backBtn.disabled = !prev;
    backBtn.setAttribute('aria-disabled', String(!prev));
    backBtn.title = prev ? `${backLabel} (Alt+Left)` : 'Back (Alt+Left)';
  }
  const fwdBtn = document.getElementById('btn-nav-forward');
  if (fwdBtn) {
    fwdBtn.disabled = !next;
    fwdBtn.setAttribute('aria-disabled', String(!next));
    fwdBtn.title = next ? `${fwdLabel} (Alt+Right)` : 'Forward (Alt+Right)';
  }
  const homeBtn = document.getElementById('btn-nav-home');
  if (homeBtn) {
    homeBtn.classList.toggle('active', state.view === 'home' && !state.searchQuery && state.category === 'All');
  }

  document.querySelectorAll('[data-page-back]').forEach((btn) => {
    btn.disabled = !prev;
    btn.title = prev ? `${backLabel} (Alt+Left)` : 'Go Home';
    const lbl = btn.querySelector('.page-back-label');
    if (lbl) {
      const short = prev ? getEntryLabel(prev) : 'Back';
      lbl.textContent = prev ? `Back to ${short.length > 26 ? `${short.slice(0, 24)}…` : short}` : 'Back';
    }
  });
}

function pageNavBarHtml(crumb = '') {
  const prev = state.historyIndex > 0 ? state.history[state.historyIndex - 1] : null;
  const short = prev ? getEntryLabel(prev) : '';
  const text = prev ? `Back to ${short.length > 26 ? `${short.slice(0, 24)}…` : short}` : 'Back';
  return `
    <div class="page-nav-bar">
      <button type="button" class="page-nav-btn primary-back" data-page-back title="${prev ? escapeHtml(text) : 'Back'} (Alt+Left)" ${prev ? '' : 'disabled'}>
        ${icon('back')}<span class="page-back-label">${escapeHtml(text)}</span>
      </button>
      <button type="button" class="page-nav-btn" data-page-home title="Go to Home (Alt+Home)">
        ${icon('home')}<span>Home</span>
      </button>
      ${crumb ? `<span class="page-nav-crumb">${escapeHtml(crumb)}</span>` : ''}
    </div>
  `;
}

function bindPageNavBar(container) {
  container.querySelectorAll('[data-page-back]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.historyIndex > 0) navigateBack();
      else goHome();
    });
  });
  container.querySelectorAll('[data-page-home]').forEach((btn) => {
    btn.addEventListener('click', () => goHome());
  });
}

function applyHistoryEntry(entry) {
  if (!entry) return;
  if (entry.view === 'home') {
    const wantQ = entry.searchQuery || '';
    const wantCat = entry.category || 'All';
    const omni = document.getElementById('omnibox-input');
    if (omni) omni.value = wantQ;
    showPane('home', false);
    if (wantQ && wantQ !== state.searchQuery) {
      runSearch(wantQ, true);
    } else if (!wantQ && (state.searchQuery || wantCat !== state.category)) {
      loadHomeCategory(wantCat, true);
    } else {
      renderHomePane();
    }
    return;
  }
  if (entry.view === 'channel') {
    if (entry.channelPlaylistId) {
      if (state.channelPlaylistView?.playlistId !== entry.channelPlaylistId) {
        openChannelPlaylist(entry.channelPlaylistId, true);
      } else {
        showPane('channel', false);
        renderChannelPane();
      }
      return;
    }
    if (state.channelPlaylistView) {
      state.channelPlaylistView = null;
      showPane('channel', false);
      renderChannelPane();
      return;
    }
    if (entry.channelId && (entry.channelId !== state.activeChannelId || (entry.channelTab || 'videos') !== state.channelTab)) {
      openChannelPage(entry.channelId, entry.channelTab || 'videos', true);
      return;
    }
    showPane('channel', false);
    renderChannelPane();
    return;
  }
  if (entry.view === 'watch') {
    if (entry.videoUrl && entry.videoUrl !== state.lastRequestedUrl) {
      playVideo(entry.videoUrl, entry.videoTitle || '', true);
      return;
    }
    showPane('watch', false);
    return;
  }
  showPane(entry.view, false);
  if (entry.view === 'music') music?.ensureLoaded();
}

function navigateBack() {
  if (state.historyIndex <= 0) return;
  state.historyIndex--;
  applyHistoryEntry(state.history[state.historyIndex]);
  updateNavButtons();
}

function navigateForward() {
  if (state.historyIndex >= state.history.length - 1) return;
  state.historyIndex++;
  applyHistoryEntry(state.history[state.historyIndex]);
  updateNavButtons();
}

function goHome() {
  closeOmniboxDropdown();
  if (state.isFullscreen || document.fullscreenElement) toggleFullscreen(false);
  if (state.settings.zenMode) updateSettings({ zenMode: false }, true);
  if (state.popoverOpen) {
    state.popoverOpen = false;
    document.getElementById('shield-popover')?.classList.remove('open');
  }
  const omni = document.getElementById('omnibox-input');
  const needsReset = Boolean(state.searchQuery) || (state.view === 'home' && state.category !== 'All');
  if (needsReset) {
    if (omni) omni.value = '';
    state.searchQuery = '';
    state.category = 'All';
    showPane('home', true);
    loadHomeCategory('All', true);
  } else {
    showPane('home', true);
  }
}

// Instant persistent pane switch — ZERO video reload!
function showPane(name, pushHistory = true) {
  if (state.isFullscreen && name !== 'watch') {
    toggleFullscreen(false);
  }
  const scrollEl = document.getElementById('stage-scroll');
  if (scrollEl && state.view) paneScrollTop.set(state.view, scrollEl.scrollTop);
  if (pushHistory) {
    const nextEntry = makeHistoryEntry(name);
    const curEntry = state.history[state.historyIndex];
    if (!entriesEqual(curEntry, nextEntry)) {
      state.history = state.history.slice(0, state.historyIndex + 1);
      state.history.push(nextEntry);
      if (state.history.length > 40) state.history.shift();
      state.historyIndex = state.history.length - 1;
    }
  }
  state.view = name;
  document.querySelectorAll('.view-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${name}`));
  document.querySelectorAll('.sidebar .nav-item[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  document.querySelectorAll('.sidebar .channel-item[data-open-channel]').forEach((b) => b.classList.toggle('active', name === 'channel' && b.dataset.openChannel === state.activeChannelId));
  if (scrollEl) scrollEl.scrollTop = paneScrollTop.get(name) || 0;
  music?.syncDockVisibility?.();
  attachObserversForView(name);
  updateNavButtons();
}

let prefetchTimer = null;
const prefetchedUrls = new Set();
function bindVideoCardInteractions(container) {
  container.querySelectorAll('[data-play-url]').forEach((el) => {
    const url = el.dataset.playUrl;
    el.addEventListener('pointerenter', () => {
      if (state.settings.perfMode === 'eco' || !hasBridge || !url || prefetchedUrls.has(url)) return;
      clearTimeout(prefetchTimer);
      prefetchTimer = setTimeout(() => {
        prefetchedUrls.add(url);
        if (prefetchedUrls.size > 60) prefetchedUrls.delete(prefetchedUrls.values().next().value);
        window.clearTube.engine.prefetch(url);
      }, 450);
    });
    el.addEventListener('pointerleave', () => clearTimeout(prefetchTimer));
    el.addEventListener('click', (e) => {
      if (e.target.closest('button.mini-rm, button.sub-chip-x, [data-open-channel], [data-queue-add], [data-open-yt-pl]')) return;
      playVideo(url, el.dataset.playTitle);
    });
  });

  container.querySelectorAll('[data-queue-add]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const entry = {
        videoId: btn.dataset.qId,
        title: btn.dataset.qTitle,
        channel: btn.dataset.qChannel,
        duration: btn.dataset.qDur,
        url: btn.dataset.qUrl
      };
      state.localData = await window.clearTube.local.addToQueue(entry, false);
      toast(`Added to Queue (${state.localData.queue.length})`);
      updateQueuePanel();
    });
  });

  container.querySelectorAll('[data-open-channel]').forEach((el) => {
    el.addEventListener('click', (e) => { e.stopPropagation(); openChannelPage(el.dataset.openChannel); });
  });
  container.querySelectorAll('[data-open-yt-pl]').forEach((el) => {
    el.addEventListener('click', (e) => { e.stopPropagation(); openChannelPlaylist(el.dataset.openYtPl); });
  });
}

function renderPlaylistCard(p) {
  return `
    <article class="video-card playlist-card" data-open-yt-pl="${escapeHtml(p.playlistId)}">
      <div class="thumb" style="background:var(--ct-surface-2)">
        ${p.thumbnail ? `<img src="${escapeHtml(p.thumbnail)}" alt="" class="thumb-art" loading="lazy">` : ''}
        <div class="thumb-play-hover"><div class="thumb-play-circle">${icon('play')}</div></div>
        <span class="playlist-overlay">${icon('list')}<span>${escapeHtml(p.countText || 'Series')}</span></span>
      </div>
      <div class="video-info"><div class="video-text"><h3 class="video-title">${escapeHtml(p.title)}</h3><div class="video-meta">${escapeHtml(p.channel || 'Series / Playlist')}</div></div></div>
    </article>
  `;
}

function renderVideoCard(v) {
  if (v.kind === 'playlist') return renderPlaylistCard(v);
  const chTarget = v.channelId || v.channel;
  const isLive = Boolean(v.isLive || /^live$/i.test(v.duration || ''));
  return `
    <article class="video-card" data-play-url="${escapeHtml(v.url)}" data-play-title="${escapeHtml(v.title)}">
      <div class="thumb" style="background:var(--ct-surface-2)">
        <img src="${escapeHtml(v.thumbnail)}" alt="" class="thumb-art" loading="lazy" decoding="async">
        <button type="button" class="thumb-queue-btn" title="Add to Queue" data-queue-add="1" data-q-id="${escapeHtml(v.videoId || '')}" data-q-title="${escapeHtml(v.title || '')}" data-q-channel="${escapeHtml(v.channel || '')}" data-q-dur="${escapeHtml(v.duration || '')}" data-q-url="${escapeHtml(v.url || '')}">${icon('queue')}</button>
        <div class="thumb-play-hover"><div class="thumb-play-circle">${icon('play')}</div></div>
        ${v.duration ? `<span class="thumb-badge ${isLive ? 'live-pill' : ''}">${escapeHtml(v.duration)}</span>` : ''}
        ${progressBarHtml(v.videoId)}
      </div>
      <div class="video-info">
        <button type="button" class="ch-link" data-open-channel="${escapeHtml(chTarget)}" title="Open ${escapeHtml(v.channel)}">
          ${avatarHtml(v.avatar, v.channel, 'video-avatar')}
        </button>
        <div class="video-text">
          <h3 class="video-title">${escapeHtml(v.title)}</h3>
          <div class="video-meta">
            <button type="button" class="ch-link" data-open-channel="${escapeHtml(chTarget)}">${escapeHtml(v.channel || 'YouTube')}</button>
            ${v.views ? ` · ${escapeHtml(v.views)}` : ''}${v.age ? ` · ${escapeHtml(v.age)}` : ''}
          </div>
        </div>
      </div>
    </article>
  `;
}

// ---------------- Home Infinite Scroll ----------------
async function loadMoreHomeVideos() {
  if (state.homeLoadingMore) return;
  const canRefillForYou = !state.searchQuery && hasBridge && typeof window.clearTube.engine.getForYou === 'function';
  if (!state.homeContinuation && !canRefillForYou) return;
  state.homeLoadingMore = true;
  const btn = document.getElementById('btn-home-load-more');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading more...'; }
  try {
    let res = null;
    if (state.homeContinuation) {
      res = await window.clearTube.engine.searchMore(state.homeContinuation);
    }
    if ((!res?.ok || !res.items?.length) && canRefillForYou) {
      res = await window.clearTube.engine.getForYou(state.category === 'Live' ? 'live' : 'home', { sort: state.searchSort, date: state.searchDate, type: state.searchType });
    }
    if (res?.ok && res.items?.length) {
      const seen = new Set(state.homeVideos.map((v) => v.videoId));
      const fresh = res.items.filter((v) => v.videoId && !seen.has(v.videoId));
      state.homeVideos.push(...fresh);
      state.homeContinuation = res.continuation || null;
      const grid = document.querySelector('#pane-home #home-videos-grid');
      if (grid && fresh.length) {
        const tmp = document.createElement('div');
        tmp.innerHTML = fresh.map(renderVideoCard).join('');
        while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
        bindVideoCardInteractions(grid);
      }
      const meta = document.getElementById('home-count-label');
      if (meta) meta.textContent = `${state.homeVideos.length} ad-free videos`;
    } else if (!canRefillForYou) {
      state.homeContinuation = null;
    }
  } finally {
    state.homeLoadingMore = false;
    const bar = document.getElementById('home-load-more-bar');
    if (bar) {
      if (state.homeContinuation || canRefillForYou) {
        bar.innerHTML = `<button type="button" class="btn" id="btn-home-load-more">Load More Videos</button><div id="home-scroll-sentinel" style="height:1px;width:1px"></div>`;
        bar.querySelector('#btn-home-load-more')?.addEventListener('click', loadMoreHomeVideos);
        attachObserversForView('home');
      } else {
        bar.innerHTML = `<span class="section-meta">End of results (${state.homeVideos.length})</span>`;
        disconnectObserver('home');
      }
    }
  }
}

function renderHomePane() {
  const pane = getPane('home');
  if (!pane) return;
  const chips = [
    `<button type="button" class="chip ${!state.searchQuery && state.category === 'All' ? 'active' : ''}" data-category="All">${state.homePersonalized ? 'For You' : 'All'}</button>`,
    ...state.dynamicChips.map((dc) => `<button type="button" class="chip" data-dyn-chip="${escapeHtml(dc)}" style="border-style:dashed">${escapeHtml(dc)}</button>`),
    ...CATEGORIES.filter((c) => c !== 'All').map((c) => `<button type="button" class="chip ${!state.searchQuery && state.category === c ? 'active' : ''}" data-category="${c}">${c}</button>`)
  ].join('');
  const hasFilter = state.searchSort !== 'relevance' || state.searchDate !== 'any' || state.searchType !== 'all';

  pane.innerHTML = `
    <div class="view-wrap">
      ${state.searchQuery ? pageNavBarHtml(`Search · "${state.searchQuery}"`) : ''}
      <section class="hero-banner">
        <div>
          <div class="hero-eyebrow">ClearTube v2.8.0 · ${state.homePersonalized ? `Tailored For You · Based on ${escapeHtml(state.homeBasis.join(', '))}` : 'Private Local Recommendations'}</div>
          <h1 class="hero-title">${state.homePersonalized ? 'Recommended For You' : 'Welcome to ClearTube'}</h1>
          <p class="hero-desc">${state.homePersonalized ? 'Your Home, Shorts, Live, and Music feeds adapt locally to what you watch and listen to — zero Google tracking, zero ads.' : 'Watch a few videos or import your YouTube account and ClearTube will personalize Home, Shorts, Live, and Music privately on your PC.'}</p>
        </div>
        <div class="hero-actions">
          <button type="button" class="btn btn-primary" id="hero-open-studio">${icon('settings')}<span>Settings</span></button>
          ${state.currentStream ? `<button type="button" class="btn" id="hero-resume-watch">${icon('playCircle')}<span>Now Playing</span></button>` : ''}
        </div>
      </section>

      <div class="chips-row">${chips}</div>

      <div class="filter-bar">
        <select class="filter-select" id="filter-sort">
          <option value="relevance" ${state.searchSort === 'relevance' ? 'selected' : ''}>Sort: Relevance</option>
          <option value="newest" ${state.searchSort === 'newest' ? 'selected' : ''}>Sort: Newest</option>
          <option value="views" ${state.searchSort === 'views' ? 'selected' : ''}>Sort: Trending / Views</option>
          <option value="rating" ${state.searchSort === 'rating' ? 'selected' : ''}>Sort: Top Rated</option>
        </select>
        <select class="filter-select" id="filter-date">
          <option value="any" ${state.searchDate === 'any' ? 'selected' : ''}>Date: Anytime</option>
          <option value="hour" ${state.searchDate === 'hour' ? 'selected' : ''}>Last Hour</option>
          <option value="today" ${state.searchDate === 'today' ? 'selected' : ''}>Today</option>
          <option value="week" ${state.searchDate === 'week' ? 'selected' : ''}>This Week</option>
          <option value="month" ${state.searchDate === 'month' ? 'selected' : ''}>This Month</option>
          <option value="year" ${state.searchDate === 'year' ? 'selected' : ''}>This Year</option>
        </select>
        <select class="filter-select" id="filter-type">
          <option value="all" ${state.searchType === 'all' ? 'selected' : ''}>Type: All</option>
          <option value="live" ${state.searchType === 'live' ? 'selected' : ''}>Live Streams</option>
          <option value="video" ${state.searchType === 'video' ? 'selected' : ''}>Videos</option>
          <option value="short" ${state.searchType === 'short' ? 'selected' : ''}>Short (&lt;4m)</option>
          <option value="long" ${state.searchType === 'long' ? 'selected' : ''}>Long (&gt;20m)</option>
        </select>
        ${hasFilter ? `<button type="button" class="filter-reset-btn" id="btn-filter-reset">Reset Filters</button>` : ''}
      </div>

      <div class="section-head">
        <h2 class="section-title">${icon('sparkles')}<span>${state.searchQuery ? `Results for "${escapeHtml(state.searchQuery)}"` : state.category === 'All' ? (state.homePersonalized ? 'For You' : 'Discover') : escapeHtml(state.category)}</span></h2>
        <span class="section-meta" id="home-count-label">${state.homeLoading ? 'Loading videos...' : `${state.homeVideos.length} ad-free videos${state.homePersonalized && !state.searchQuery && state.category === 'All' ? ` · tailored` : ''}`}</span>
      </div>

      ${state.homeLoading && !state.homeVideos.length ? `<div class="yt-loading-card"><div class="yt-spinner"></div><div class="video-meta">Loading videos...</div></div>` : `<div class="video-grid" id="home-videos-grid">${state.homeVideos.map(renderVideoCard).join('')}</div>`}

      <div class="load-more-bar" id="home-load-more-bar">
        ${state.homeContinuation || (!state.searchQuery && state.homeVideos.length) ? `<button type="button" class="btn" id="btn-home-load-more">Load More Videos</button><div id="home-scroll-sentinel" style="height:1px;width:1px"></div>` : ''}
      </div>
    </div>
  `;

  pane.querySelector('#hero-open-studio')?.addEventListener('click', () => setDrawerOpen(true));
  pane.querySelector('#hero-resume-watch')?.addEventListener('click', () => showPane('watch'));
  bindPageNavBar(pane);
  pane.querySelectorAll('[data-category]').forEach((el) => el.addEventListener('click', () => loadHomeCategory(el.dataset.category)));
  pane.querySelectorAll('[data-dyn-chip]').forEach((el) => el.addEventListener('click', () => runSearch(el.dataset.dynChip)));
  pane.querySelector('#btn-home-load-more')?.addEventListener('click', loadMoreHomeVideos);
  const reRun = () => (state.searchQuery ? runSearch(state.searchQuery) : loadHomeCategory(state.category));
  pane.querySelector('#filter-sort')?.addEventListener('change', (e) => { state.searchSort = e.target.value; reRun(); });
  pane.querySelector('#filter-date')?.addEventListener('change', (e) => { state.searchDate = e.target.value; reRun(); });
  pane.querySelector('#filter-type')?.addEventListener('change', (e) => { state.searchType = e.target.value; reRun(); });
  pane.querySelector('#btn-filter-reset')?.addEventListener('click', () => { state.searchSort = 'relevance'; state.searchDate = 'any'; state.searchType = 'all'; reRun(); });
  bindVideoCardInteractions(pane);
  if (state.view === 'home') attachObserversForView('home');
}

// ---------------- Shorts Infinite Scroll ----------------
async function loadMoreShorts() {
  if (!state.shortsContinuation || state.shortsLoadingMore) return;
  state.shortsLoadingMore = true;
  const btn = document.getElementById('btn-shorts-load-more');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading more Shorts...'; }
  try {
    const res = await window.clearTube.engine.searchMore(state.shortsContinuation);
    if (res?.ok && res.items?.length) {
      const seen = new Set(state.shortsVideos.map((v) => v.videoId));
      const fresh = res.items.filter((v) => v.videoId && !seen.has(v.videoId));
      state.shortsVideos.push(...fresh);
      state.shortsContinuation = res.continuation || null;
      const grid = document.querySelector('#pane-shorts #shorts-page-grid');
      if (grid && fresh.length) {
        const tmp = document.createElement('div');
        tmp.innerHTML = fresh.map((s) => `<article class="short-card" data-play-url="${escapeHtml(s.url)}"><div class="short-thumb" style="background:url('${escapeHtml(s.thumbnail)}') center/cover no-repeat, var(--ct-surface-2)"><span class="short-tag">Short</span><div class="short-title">${escapeHtml(s.title)}</div><div class="short-views">${escapeHtml(s.views || '')}</div></div></article>`).join('');
        while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
        bindVideoCardInteractions(grid);
      }
    } else state.shortsContinuation = null;
  } finally {
    state.shortsLoadingMore = false;
    const bar = document.getElementById('shorts-load-more-bar');
    if (bar) {
      if (state.shortsContinuation) {
        bar.innerHTML = `<button type="button" class="btn" id="btn-shorts-load-more">Load More Shorts</button><div id="shorts-scroll-sentinel" style="height:1px;width:1px"></div>`;
        bar.querySelector('#btn-shorts-load-more')?.addEventListener('click', loadMoreShorts);
        attachObserversForView('shorts');
      } else { bar.innerHTML = `<span class="section-meta">End of Shorts (${state.shortsVideos.length})</span>`; disconnectObserver('shorts'); }
    }
  }
}

function renderShortsPane() {
  const pane = getPane('shorts');
  if (!pane) return;
  pane.innerHTML = `
    <div class="view-wrap">
      <div class="section-head"><h1 class="section-title">${icon('flame')}<span>Shorts</span></h1><span class="section-meta">${state.shortsPersonalized && state.shortsBasis.length ? `Tailored from ${escapeHtml(state.shortsBasis[0])} · scroll for more` : 'Scroll for infinite Shorts'}</span></div>
      <div class="shorts-grid" id="shorts-page-grid">${state.shortsVideos.map((s) => `<article class="short-card" data-play-url="${escapeHtml(s.url)}"><div class="short-thumb" style="background:url('${escapeHtml(s.thumbnail)}') center/cover no-repeat, var(--ct-surface-2)"><span class="short-tag">Short</span><div class="short-title">${escapeHtml(s.title)}</div><div class="short-views">${escapeHtml(s.views || '')}</div></div></article>`).join('')}</div>
      <div class="load-more-bar" id="shorts-load-more-bar">
        ${state.shortsContinuation ? `<button type="button" class="btn" id="btn-shorts-load-more">Load More Shorts</button><div id="shorts-scroll-sentinel" style="height:1px;width:1px"></div>` : ''}
      </div>
    </div>
  `;
  pane.querySelector('#btn-shorts-load-more')?.addEventListener('click', loadMoreShorts);
  bindVideoCardInteractions(pane);
  if (state.view === 'shorts') attachObserversForView('shorts');
}

// ---------------- Channel Page + Infinite Scroll (Videos, Shorts, Live, Playlists, Series) ----------------
async function loadMoreChannelItems() {
  const ch = state.activeChannel;
  if (!ch?.continuation || state.channelLoadingMore) return;
  state.channelLoadingMore = true;
  const btn = document.getElementById('btn-ch-load-more');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading older videos...'; }
  try {
    const res = await window.clearTube.engine.getChannelMore({ ...ch.continuation, tab: state.channelTab, channelMeta: { channelId: ch.channelId, name: ch.name, avatar: ch.avatar } });
    if (res?.ok && res.items?.length) {
      const seen = new Set(ch.items.map((i) => i.playlistId || i.videoId));
      const fresh = res.items.filter((i) => { const id = i.playlistId || i.videoId; if (!id || seen.has(id)) return false; seen.add(id); return true; });
      ch.items.push(...fresh);
      ch.continuation = res.continuation || null;
      const grid = document.querySelector('#pane-channel #ch-items-grid');
      if (grid && fresh.length) {
        const tmp = document.createElement('div');
        tmp.innerHTML = fresh.map((item) => state.channelTab === 'shorts' ? `<article class="short-card" data-play-url="${escapeHtml(item.url)}"><div class="short-thumb" style="background:url('${escapeHtml(item.thumbnail)}') center/cover no-repeat, var(--ct-surface-2)"><span class="short-tag">Short</span><div class="short-title">${escapeHtml(item.title)}</div><div class="short-views">${escapeHtml(item.views || '')}</div></div></article>` : renderVideoCard(item)).join('');
        while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
        bindVideoCardInteractions(grid);
      }
      const cEl = document.getElementById('ch-count-label');
      if (cEl) cEl.textContent = `${ch.items.length} loaded`;
    } else ch.continuation = null;
  } finally {
    state.channelLoadingMore = false;
    const bar = document.getElementById('ch-load-more-bar');
    if (bar) {
      if (ch.continuation) {
        bar.innerHTML = `<button type="button" class="btn" id="btn-ch-load-more">Load More Older Videos</button><div id="ch-scroll-sentinel" style="height:1px;width:1px"></div>`;
        bar.querySelector('#btn-ch-load-more')?.addEventListener('click', loadMoreChannelItems);
        attachObserversForView('channel');
      } else { bar.innerHTML = `<span class="section-meta">All ${ch.items.length} items loaded</span>`; disconnectObserver('channel'); }
    }
  }
}

async function loadMorePlaylistItems() {
  const pl = state.channelPlaylistView;
  if (!pl?.continuation || state.playlistLoadingMore) return;
  state.playlistLoadingMore = true;
  try {
    const res = await window.clearTube.engine.getPlaylistMore(pl.continuation);
    if (res?.ok && res.items?.length) {
      const seen = new Set(pl.items.map((x) => x.videoId));
      const fresh = res.items.filter((x) => x.videoId && !seen.has(x.videoId));
      pl.items.push(...fresh);
      pl.continuation = res.continuation || null;
      const grid = document.querySelector('#pane-channel #pl-items-grid');
      if (grid && fresh.length) {
        const tmp = document.createElement('div');
        tmp.innerHTML = fresh.map(renderVideoCard).join('');
        while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
        bindVideoCardInteractions(grid);
      }
    } else pl.continuation = null;
  } finally {
    state.playlistLoadingMore = false;
    const bar = document.getElementById('pl-load-more-bar');
    if (bar) {
      if (pl.continuation) {
        bar.innerHTML = `<button type="button" class="btn" id="btn-pl-more">Load More Series Videos</button><div id="pl-scroll-sentinel" style="height:1px;width:1px"></div>`;
        bar.querySelector('#btn-pl-more')?.addEventListener('click', loadMorePlaylistItems);
        attachObserversForView('channel');
      } else { bar.innerHTML = `<span class="section-meta">All ${pl.items.length} videos loaded</span>`; disconnectObserver('playlist'); }
    }
  }
}

async function openChannelPlaylist(playlistId, fromHistory = false) {
  if (!playlistId) return;
  state.channelLoading = true; state.channelError = null; setLoadingBar(true);
  renderChannelPane(); showPane('channel', false);
  try {
    const res = await window.clearTube.engine.getPlaylist(playlistId);
    if (!res?.ok || !res.playlist) throw new Error(res?.error || 'Could not load series');
    state.channelPlaylistView = res.playlist;
    if (!fromHistory) showPane('channel', true);
  } catch (err) { toast(err?.message || 'Could not open playlist'); }
  finally { state.channelLoading = false; setLoadingBar(false); renderChannelPane(); updateNavButtons(); }
}

function renderChannelPane() {
  const pane = getPane('channel');
  if (!pane) return;
  if (state.channelLoading) { pane.innerHTML = `<div class="view-wrap">${pageNavBarHtml('Channel')}<div class="yt-loading-card"><div class="yt-spinner"></div><div class="hero-eyebrow">Loading Channel</div><h2 class="hero-title" style="justify-content:center">Fetching videos &amp; sections...</h2></div></div>`; bindPageNavBar(pane); return; }
  if (state.channelError || !state.activeChannel) {
    pane.innerHTML = `<div class="view-wrap">${pageNavBarHtml('Channel')}<div class="yt-loading-card"><div class="hero-eyebrow">Channel Error</div><h2 class="hero-title" style="justify-content:center">Couldn't load channel</h2><p class="video-meta" style="margin:0">${escapeHtml(state.channelError || 'Unknown error')}</p><button type="button" class="btn btn-primary" id="btn-ch-back-home">${icon('home')}<span>Back to Home</span></button></div></div>`;
    bindPageNavBar(pane);
    pane.querySelector('#btn-ch-back-home')?.addEventListener('click', () => goHome());
    return;
  }

  const ch = state.activeChannel;
  const subbed = isSubscribed(ch.channelId);

  if (state.channelPlaylistView) {
    const pl = state.channelPlaylistView;
    pane.innerHTML = `
      <div class="view-wrap">
        ${pageNavBarHtml(`${ch.name} · Playlist`)}
        <section class="hero-banner">
          <div><div class="hero-eyebrow">${escapeHtml(ch.name)} · Series / Playlist</div><h1 class="hero-title">${icon('list')} ${escapeHtml(pl.title)}</h1><p class="hero-desc">${pl.items.length} videos loaded.</p></div>
          <div class="hero-actions">
            ${pl.items[0] ? `<button type="button" class="btn btn-primary" id="btn-pl-play-first">${icon('play')}<span>Play Series</span></button>` : ''}
            <button type="button" class="btn" id="btn-pl-back">${icon('back')}<span>Channel</span></button>
          </div>
        </section>
        <div class="video-grid" id="pl-items-grid">${pl.items.map(renderVideoCard).join('')}</div>
        <div class="load-more-bar" id="pl-load-more-bar">
          ${pl.continuation ? `<button type="button" class="btn" id="btn-pl-more">Load More</button><div id="pl-scroll-sentinel" style="height:1px;width:1px"></div>` : `<span class="section-meta">All ${pl.items.length} videos loaded</span>`}
        </div>
      </div>
    `;
    bindPageNavBar(pane);
    pane.querySelector('#btn-pl-back')?.addEventListener('click', () => { state.channelPlaylistView = null; showPane('channel', true); renderChannelPane(); });
    pane.querySelector('#btn-pl-play-first')?.addEventListener('click', () => playVideo(pl.items[0].url, pl.items[0].title));
    pane.querySelector('#btn-pl-more')?.addEventListener('click', loadMorePlaylistItems);
    bindVideoCardInteractions(pane);
    if (state.view === 'channel') attachObserversForView('channel');
    return;
  }

  const q = state.channelFilter.trim().toLowerCase();
  let filtered = (ch.items || []).filter((i) => !q || (i.title || '').toLowerCase().includes(q));
  if (state.channelSort === 'views') filtered = [...filtered].sort((a, b) => parseViewsNum(b.views) - parseViewsNum(a.views));
  else if (state.channelSort === 'az') filtered = [...filtered].sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
  const tabs = [{ id: 'home', label: 'Home' }, { id: 'videos', label: 'Videos' }, { id: 'shorts', label: 'Shorts' }, { id: 'live', label: 'Live' }, { id: 'playlists', label: 'Playlists' }];

  const bodyHtml = state.channelTab === 'home'
    ? (ch.shelves?.length ? ch.shelves.map((shelf) => `<section class="channel-shelf"><div class="section-head"><h2 class="section-title">${icon('sparkles')}<span>${escapeHtml(shelf.title)}</span></h2><span class="section-meta">${shelf.items.length} items</span></div><div class="video-grid">${shelf.items.map(renderVideoCard).join('')}</div></section>`).join('') : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">No featured shelves — check Videos or Playlists.</p></div>`)
    : `
      <div class="section-head"><h2 class="section-title">${icon(state.channelTab === 'playlists' ? 'list' : state.channelTab === 'shorts' ? 'flame' : 'playCircle')}<span>${({ videos: 'Videos', shorts: 'Shorts', live: 'Live Streams', playlists: 'Playlists & Series' })[state.channelTab]}</span></h2><span class="section-meta" id="ch-count-label">${filtered.length} loaded${ch.continuation && !q ? ' · scroll for older' : ''}</span></div>
      ${filtered.length ? (state.channelTab === 'shorts' ? `<div class="shorts-grid" id="ch-items-grid">${filtered.map((s) => `<article class="short-card" data-play-url="${escapeHtml(s.url)}"><div class="short-thumb" style="background:url('${escapeHtml(s.thumbnail)}') center/cover no-repeat, var(--ct-surface-2)"><span class="short-tag">Short</span><div class="short-title">${escapeHtml(s.title)}</div><div class="short-views">${escapeHtml(s.views || '')}</div></div></article>`).join('')}</div>` : `<div class="video-grid" id="ch-items-grid">${filtered.map(renderVideoCard).join('')}</div>`) : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">No items found on this tab.</p></div>`}
      <div class="load-more-bar" id="ch-load-more-bar">${ch.continuation && !q ? `<button type="button" class="btn" id="btn-ch-load-more">Load More Older Videos</button><div id="ch-scroll-sentinel" style="height:1px;width:1px"></div>` : filtered.length ? `<span class="section-meta">All ${filtered.length} items loaded</span>` : ''}</div>
    `;

  pane.innerHTML = `
    <div class="view-wrap">
      ${pageNavBarHtml(ch.name)}
      <section class="channel-hero">
        <div class="channel-banner" ${ch.banner ? `style="background-image:linear-gradient(to top, rgba(0,0,0,0.45), transparent), url('${escapeHtml(ch.banner)}')"` : ''}></div>
        <div class="channel-header-body">
          <div class="channel-header-left">
            ${avatarHtml(ch.avatar, ch.name, 'channel-big-avatar')}
            <div style="min-width:0">
              <h1 class="channel-name">${escapeHtml(ch.name)}</h1>
              <div class="channel-meta-line">${[ch.handle, ch.subscribersText, ch.videosCountText].filter(Boolean).map(escapeHtml).join(' · ')}</div>
              ${ch.description ? `<p class="channel-desc-line">${escapeHtml(ch.description)}</p>` : ''}
            </div>
          </div>
          <button type="button" class="btn ${subbed ? '' : 'btn-primary'}" id="btn-ch-sub">${subbed ? 'Subscribed ✓' : 'Subscribe'}</button>
        </div>
        <div class="channel-tabs">
          ${tabs.map((t) => `<button type="button" class="chip ${state.channelTab === t.id ? 'active' : ''}" data-ch-tab="${t.id}">${t.label}</button>`).join('')}
          ${state.channelTab !== 'home' ? `
            <div style="margin-left:auto;display:flex;align-items:center;gap:6px">
              <select id="ch-sort-select" class="filter-select" style="height:30px;font-size:0.78em">
                <option value="default" ${state.channelSort === 'default' ? 'selected' : ''}>Sort: Default</option>
                <option value="views" ${state.channelSort === 'views' ? 'selected' : ''}>Most Viewed</option>
                <option value="az" ${state.channelSort === 'az' ? 'selected' : ''}>Title A–Z</option>
              </select>
              <input type="text" id="ch-filter-input" class="local-input" style="width:185px;height:30px;font-size:0.8em" placeholder="Filter loaded..." value="${escapeHtml(state.channelFilter)}">
            </div>
          ` : ''}
        </div>
      </section>
      ${bodyHtml}
    </div>
  `;

  bindPageNavBar(pane);
  pane.querySelector('#btn-ch-sub')?.addEventListener('click', async () => {
    if (isSubscribed(ch.channelId)) { state.localData = await window.clearTube.local.unsubscribe(ch.channelId); toast(`Unfollowed ${ch.name}`); }
    else { const r = await window.clearTube.local.subscribe({ channelId: ch.channelId, name: ch.name, url: ch.url, avatar: ch.avatar, group: 'General' }); if (r?.ok) state.localData = r.data; toast(`Subscribed to ${ch.name}!`); }
    renderSidebarChannels(); renderChannelPane();
  });
  pane.querySelectorAll('[data-ch-tab]').forEach((b) => b.addEventListener('click', () => openChannelPage(ch.channelId || ch.url, b.dataset.chTab)));
  pane.querySelector('#btn-ch-load-more')?.addEventListener('click', loadMoreChannelItems);
  pane.querySelector('#ch-sort-select')?.addEventListener('change', (e) => { state.channelSort = e.target.value; renderChannelPane(); });
  const fi = pane.querySelector('#ch-filter-input');
  fi?.addEventListener('input', () => { state.channelFilter = fi.value; const pos = fi.selectionStart; renderChannelPane(); const next = pane.querySelector('#ch-filter-input'); if (next) { next.focus(); next.setSelectionRange(pos, pos); } });
  bindVideoCardInteractions(pane);
  if (state.view === 'channel') attachObserversForView('channel');
}

// ---------------- Queue & Comments Updaters ----------------
let draggedQueueIdx = -1;
function updateQueuePanel() {
  const wrap = document.getElementById('watch-queue-card');
  if (!wrap) return;
  const q = state.localData.queue || [];
  if (!q.length) { wrap.style.display = 'none'; return; }
  wrap.style.display = 'block';
  wrap.innerHTML = `
    <div class="section-head">
      <h3 class="section-title" style="font-size:0.95em">${icon('queue')}<span>Queue (${q.length})</span></h3>
      <div style="display:flex;align-items:center;gap:8px">
        <button type="button" class="status-link" id="btn-queue-save-pl" title="Save Queue as a Local Playlist">Save</button>
        <button type="button" class="status-link" id="btn-queue-clear">Clear</button>
      </div>
    </div>
    <div class="upnext-list">${q.map((v, idx) => `
      <div class="queue-item-wrap" draggable="true" data-q-idx="${idx}" data-play-url="${escapeHtml(v.url)}" data-play-title="${escapeHtml(v.title)}">
        <div class="upnext-thumb" style="background:var(--ct-surface-2)"><img src="${escapeHtml(v.thumbnail)}" alt="" class="thumb-art" loading="lazy">${v.duration ? `<span class="thumb-badge" style="font-size:0.65em;padding:1px 5px">${escapeHtml(v.duration)}</span>` : ''}</div>
        <div style="min-width:0"><p class="upnext-title">${escapeHtml(v.title)}</p><div class="upnext-sub">${escapeHtml(v.channel)}</div></div>
        <div class="queue-item-actions">
          ${idx > 0 ? `<button type="button" class="queue-mini-btn" data-q-move="${idx}" data-q-dir="-1" title="Move up">↑</button>` : ''}
          ${idx < q.length - 1 ? `<button type="button" class="queue-mini-btn" data-q-move="${idx}" data-q-dir="1" title="Move down">↓</button>` : ''}
          <button type="button" class="queue-mini-btn danger mini-rm" data-q-rm="${escapeHtml(v.videoId)}" title="Remove">×</button>
        </div>
      </div>`).join('')}</div>
  `;
  wrap.querySelector('#btn-queue-clear')?.addEventListener('click', async () => { state.localData = await window.clearTube.local.clearQueue(); updateQueuePanel(); });
  wrap.querySelector('#btn-queue-save-pl')?.addEventListener('click', async () => {
    const name = `Queue (${new Date().toLocaleDateString()})`;
    state.localData = await window.clearTube.local.createPlaylist(name);
    const created = state.localData.playlists[state.localData.playlists.length - 1];
    if (created) {
      for (const item of [...q].reverse()) {
        state.localData = await window.clearTube.local.addToPlaylist(created.id, item);
      }
      renderPane('playlists');
      renderPane('library');
      toast(`Saved ${q.length} videos to "${name}"`);
    }
  });
  wrap.querySelectorAll('[data-q-rm]').forEach((b) => b.addEventListener('click', async (e) => { e.stopPropagation(); state.localData = await window.clearTube.local.removeFromQueue(b.dataset.qRm); updateQueuePanel(); }));
  wrap.querySelectorAll('[data-q-move]').forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const idx = Number(b.dataset.qMove);
    const target = idx + Number(b.dataset.qDir);
    const next = [...q];
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    state.localData = await window.clearTube.local.setQueue(next);
    updateQueuePanel();
  }));
  wrap.querySelectorAll('.queue-item-wrap').forEach((row) => {
    row.addEventListener('dragstart', () => { draggedQueueIdx = Number(row.dataset.qIdx); row.classList.add('dragging'); });
    row.addEventListener('dragend', () => { draggedQueueIdx = -1; wrap.querySelectorAll('.queue-item-wrap').forEach((r) => r.classList.remove('dragging', 'drag-over')); });
    row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('drag-over'); });
    row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
    row.addEventListener('drop', async (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      const toIdx = Number(row.dataset.qIdx);
      if (draggedQueueIdx < 0 || draggedQueueIdx === toIdx) return;
      const next = [...q];
      const [moved] = next.splice(draggedQueueIdx, 1);
      next.splice(toIdx, 0, moved);
      state.localData = await window.clearTube.local.setQueue(next);
      updateQueuePanel();
    });
  });
  wrap.querySelectorAll('[data-play-url]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.queue-mini-btn, .mini-rm')) return;
      playVideo(el.dataset.playUrl, el.dataset.playTitle);
    });
  });
}

function renderCommentItem(c) {
  return `
    <div class="comment-item">
      ${avatarHtml(c.avatar, c.author, 'video-avatar', 'width:32px;min-width:32px;height:32px;background:var(--ct-surface-2)')}
      <div style="min-width:0">
        <div class="comment-author">${escapeHtml(c.author)}${c.isCreator ? '<span class="comment-creator-badge">Creator</span>' : ''}<span>${escapeHtml(c.time)} · ${escapeHtml(c.likes)} likes</span></div>
        <p class="comment-text" style="white-space:pre-wrap">${escapeHtml(c.text)}</p>
      </div>
    </div>
  `;
}

function updateCommentsPanel() {
  const list = document.getElementById('watch-comments-list');
  const count = document.getElementById('watch-comments-count');
  const bar = document.getElementById('comments-load-more-bar');
  if (!list) return;
  if (count) count.textContent = `Comments · ${state.comments.length}${state.commentsContinuation ? '+' : ''}`;
  list.innerHTML = state.comments.length ? state.comments.map(renderCommentItem).join('') : `<p class="video-meta" style="margin:6px 0 0">No comments available for this video.</p>`;
  if (bar) {
    bar.innerHTML = state.commentsContinuation ? `<button type="button" class="btn" id="btn-comments-more">Load More Comments</button><div id="comments-scroll-sentinel" style="height:1px;width:1px"></div>` : '';
    bar.querySelector('#btn-comments-more')?.addEventListener('click', loadMoreComments);
    if (state.view === 'watch') attachObserversForView('watch');
  }
}

async function loadMoreComments() {
  if (!state.commentsContinuation || state.commentsLoadingMore) return;
  state.commentsLoadingMore = true;
  const btn = document.getElementById('btn-comments-more');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading...'; }
  try {
    const res = await window.clearTube.engine.getCommentsMore(state.commentsContinuation);
    if (res?.ok && res.comments?.length) {
      const seen = new Set(state.comments.map((c) => c.id));
      const fresh = res.comments.filter((c) => !seen.has(c.id));
      state.comments.push(...fresh);
      state.commentsContinuation = res.continuation || null;
      const list = document.getElementById('watch-comments-list');
      if (list && fresh.length) {
        const tmp = document.createElement('div');
        tmp.innerHTML = fresh.map(renderCommentItem).join('');
        while (tmp.firstElementChild) list.appendChild(tmp.firstElementChild);
      }
      const count = document.getElementById('watch-comments-count');
      if (count) count.textContent = `Comments · ${state.comments.length}${state.commentsContinuation ? '+' : ''}`;
    } else state.commentsContinuation = null;
  } finally {
    state.commentsLoadingMore = false;
    const bar = document.getElementById('comments-load-more-bar');
    if (bar) {
      if (state.commentsContinuation) {
        bar.innerHTML = `<button type="button" class="btn" id="btn-comments-more">Load More Comments</button><div id="comments-scroll-sentinel" style="height:1px;width:1px"></div>`;
        bar.querySelector('#btn-comments-more')?.addEventListener('click', loadMoreComments);
        attachObserversForView('watch');
      } else { bar.innerHTML = ''; disconnectObserver('comments'); }
    }
  }
}

async function loadMoreUpNext() {
  if (!state.upNextContinuation || state.upNextLoadingMore) return;
  state.upNextLoadingMore = true;
  const btn = document.getElementById('btn-upnext-more');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading...'; }
  try {
    const res = await window.clearTube.engine.searchMore(state.upNextContinuation);
    if (res?.ok && res.items?.length) {
      const vid = state.currentStream?.videoId;
      const seen = new Set(state.upNextVideos.map((v) => v.videoId));
      if (vid) seen.add(vid);
      const fresh = res.items.filter((v) => v.videoId && !seen.has(v.videoId));
      state.upNextVideos.push(...fresh);
      state.upNextContinuation = res.continuation || null;
      const list = document.getElementById('watch-upnext-list');
      if (list && fresh.length) {
        const tmp = document.createElement('div');
        tmp.innerHTML = fresh.map((v) => `<div class="upnext-item" data-play-url="${escapeHtml(v.url)}" data-play-title="${escapeHtml(v.title)}"><div class="upnext-thumb" style="background:var(--ct-surface-2)"><img src="${escapeHtml(v.thumbnail)}" alt="" class="thumb-art" loading="lazy">${v.duration ? `<span class="thumb-badge" style="font-size:0.65em;padding:1px 5px">${escapeHtml(v.duration)}</span>` : ''}${progressBarHtml(v.videoId)}</div><div><p class="upnext-title">${escapeHtml(v.title)}</p><div class="upnext-sub">${escapeHtml(v.channel)}${v.views ? ` · ${escapeHtml(v.views)}` : ''}</div></div></div>`).join('');
        while (tmp.firstElementChild) list.appendChild(tmp.firstElementChild);
        bindVideoCardInteractions(list);
      }
      const c = document.getElementById('watch-upnext-count');
      if (c) c.textContent = `${state.upNextVideos.length}${state.upNextContinuation ? '+' : ''}`;
    } else state.upNextContinuation = null;
  } finally {
    state.upNextLoadingMore = false;
    const bar = document.getElementById('upnext-load-more-bar');
    if (bar) {
      if (state.upNextContinuation) {
        bar.innerHTML = `<button type="button" class="btn" id="btn-upnext-more" style="width:100%;justify-content:center">Load More</button><div id="upnext-scroll-sentinel" style="height:1px;width:1px"></div>`;
        bar.querySelector('#btn-upnext-more')?.addEventListener('click', loadMoreUpNext);
        if (state.view === 'watch') attachInfiniteObserver('upnext', 'upnext-scroll-sentinel', 'watch', loadMoreUpNext);
      } else { bar.innerHTML = ''; disconnectObserver('upnext'); }
    }
  }
}

function getNextVideoCandidate() {
  if (state.localData.queue?.length) return { item: state.localData.queue[0], fromQueue: true };
  if (state.upNextVideos?.length) return { item: state.upNextVideos[0], fromQueue: false };
  return null;
}

function startAutoplayCountdown() {
  if (!state.settings.autoplayNext || state.currentStream?.isLive) return;
  const next = getNextVideoCandidate();
  if (!next) return;
  cancelAutoplay();
  state.autoplayCountdown = 5;
  const canvas = document.getElementById('player-canvas');
  if (!canvas) return;
  const overlay = document.createElement('div');
  overlay.id = 'ct-autoplay-overlay';
  overlay.className = 'autoplay-overlay';
  const renderOv = () => {
    overlay.innerHTML = `
      <div class="hero-eyebrow">Up Next in ${state.autoplayCountdown}s</div>
      <div style="font-size:1.05em;font-weight:700;max-width:440px">${escapeHtml(next.item.title)}</div>
      <div class="video-meta">${escapeHtml(next.item.channel || '')}</div>
      <div style="display:flex;gap:8px;margin-top:6px">
        <button type="button" class="btn btn-primary" id="btn-ap-play">Play Now</button>
        <button type="button" class="btn" id="btn-ap-cancel">Cancel</button>
      </div>
    `;
    overlay.querySelector('#btn-ap-play')?.addEventListener('click', async () => {
      cancelAutoplay();
      if (next.fromQueue) { state.localData = await window.clearTube.local.removeFromQueue(next.item.videoId); updateQueuePanel(); }
      playVideo(next.item.url, next.item.title);
    });
    overlay.querySelector('#btn-ap-cancel')?.addEventListener('click', cancelAutoplay);
  };
  renderOv();
  canvas.appendChild(overlay);
  state.autoplayTimer = setInterval(async () => {
    state.autoplayCountdown -= 1;
    if (state.autoplayCountdown <= 0) {
      cancelAutoplay();
      if (next.fromQueue) { state.localData = await window.clearTube.local.removeFromQueue(next.item.videoId); updateQueuePanel(); }
      playVideo(next.item.url, next.item.title);
    } else renderOv();
  }, 1000);
}

// ---------------- Watch Pane ----------------
function renderWatchPane() {
  const pane = getPane('watch');
  if (!pane) return;
  cancelAutoplay();
  const s = state.currentStream;

  if (state.streamLoading) { pane.innerHTML = `<div class="view-wrap">${pageNavBarHtml('Now Playing')}<div class="yt-loading-card"><div class="yt-spinner"></div><div class="hero-eyebrow">yt-dlp Extracting Clean Stream</div><h2 class="hero-title" style="justify-content:center">Loading Ad-Free Video...</h2></div></div>`; bindPageNavBar(pane); return; }
  if (state.streamError) {
    pane.innerHTML = `<div class="view-wrap">${pageNavBarHtml('Now Playing')}<div class="yt-loading-card"><div class="hero-eyebrow">Stream Error</div><h2 class="hero-title" style="justify-content:center">Couldn't load video</h2><p class="video-meta" style="margin:0">${escapeHtml(state.streamError)}</p><div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="btn btn-primary" id="btn-err-retry">${icon('reload')}<span>Retry</span></button><button type="button" class="btn" id="btn-err-home">${icon('home')}<span>Home</span></button><button type="button" class="btn" id="btn-err-update">${icon('sparkles')}<span>Update yt-dlp</span></button></div></div></div>`;
    bindPageNavBar(pane);
    pane.querySelector('#btn-err-retry')?.addEventListener('click', () => state.lastRequestedUrl ? playVideo(state.lastRequestedUrl) : goHome());
    pane.querySelector('#btn-err-home')?.addEventListener('click', () => goHome());
    pane.querySelector('#btn-err-update')?.addEventListener('click', () => getStudioHandlers().updateYtDlp());
    return;
  }
  if (!s) {
    pane.innerHTML = `<div class="view-wrap">${pageNavBarHtml('Now Playing')}<div class="yt-loading-card"><div class="hero-eyebrow">Nothing Playing Yet</div><h2 class="hero-title" style="justify-content:center">Pick a video to start watching</h2><button type="button" class="btn btn-primary" id="btn-err-home">${icon('home')}<span>Browse Videos</span></button></div></div>`;
    bindPageNavBar(pane);
    pane.querySelector('#btn-err-home')?.addEventListener('click', () => goHome());
    return;
  }

  const audioOnly = Boolean(state.settings.audioOnlyMode && !s.isLive);
  const activeQ = s.qualities?.[state.selectedQualityIdx] || { label: s.isLive ? 'LIVE' : 'Auto', videoUrl: s.videoUrl, audioUrl: s.audioUrl, isHls: s.isHls };
  const subbed = isSubscribed(s.channelId);
  const saved = isSavedWatchLater(s.videoId);
  const dur = s.durationSec || 1;
  const sbHtml = s.isLive ? '' : state.sponsorSegments.map((seg) => {
    const left = Math.max(0, Math.min(100, (seg.start / dur) * 100));
    const width = Math.max(0.5, Math.min(100 - left, ((seg.end - seg.start) / dur) * 100));
    return `<div class="scrub-sponsor" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;background:${seg.color}" title="${escapeHtml(seg.label)}"></div>`;
  }).join('');
  const chapTicksHtml = s.isLive ? '' : state.chapters.filter((c) => c.time > 0).map((c) => {
    const left = Math.max(0, Math.min(100, (c.time / dur) * 100));
    return `<div class="scrub-chapter-tick" style="left:${left.toFixed(2)}%" title="${escapeHtml(c.title)}"></div>`;
  }).join('');

  pane.innerHTML = `
    <div class="view-wrap">
      ${pageNavBarHtml(`${s.channel || 'Video'}${s.isLive ? ' · LIVE' : s.isOffline ? ' · OFFLINE' : ''}`)}
      <div class="watch-layout">
        <div class="watch-main">
          <section class="player-shell ${state.playing ? 'playing' : ''}" id="player-shell">
            <div class="player-canvas" id="player-canvas">
              ${audioOnly ? `
                <div class="audio-only-stage">
                  <img src="${escapeHtml(s.thumbnail)}" alt="" class="audio-only-art">
                  <div class="audio-only-title">${escapeHtml(s.title)}</div>
                  <div class="audio-only-sub">Audio-Only / Podcast Mode · ${escapeHtml(s.channel)}</div>
                </div>
                <video id="ct-video" class="player-video" style="opacity:0;pointer-events:none" src="${escapeHtml(s.audioOnlyUrl || activeQ.videoUrl)}" playsinline></video>
              ` : `
                <video id="ct-video" class="player-video" ${activeQ.isHls ? '' : `src="${escapeHtml(activeQ.videoUrl)}" ${/^file:/i.test(activeQ.videoUrl || '') ? '' : 'crossorigin="anonymous"'}`} poster="${escapeHtml(s.thumbnail)}" playsinline></video>
                ${activeQ.audioUrl && !activeQ.isHls ? `<audio id="ct-audio" src="${escapeHtml(activeQ.audioUrl)}" crossorigin="anonymous" preload="auto"></audio>` : ''}
              `}
              <div class="player-controls" id="player-controls">
                <div class="scrub-wrap" id="scrub-wrap">
                  <div class="scrub-tooltip" id="scrub-tooltip">${s.isLive ? 'LIVE' : '0:00'}</div>
                  <div class="scrub-track">
                    <div class="scrub-buffer" id="scrub-buffer" style="width:${s.isLive ? '100%' : '0%'}"></div>
                    ${sbHtml}
                    ${chapTicksHtml}
                    <div class="scrub-fill" id="scrub-fill" style="width:${s.isLive ? '100%' : '0%'}"></div>
                    <div class="scrub-knob" id="scrub-knob" style="left:${s.isLive ? '100%' : '0%'}"></div>
                  </div>
                </div>
                <div class="ctrl-row">
                  <div class="ctrl-left">
                    <button type="button" class="p-btn" id="p-play-btn">${icon('play')}</button>
                    ${s.isLive ? `<button type="button" class="p-dvr-btn" id="p-rew-btn" title="Rewind 10s">${icon('rewind')}<span>10</span></button><button type="button" class="p-dvr-btn" id="p-fwd-btn" title="Forward 10s"><span>10</span>${icon('fastForward')}</button>` : ''}
                    <button type="button" class="p-btn" id="p-mute-btn">${icon(state.muted ? 'mute' : 'volume')}</button>
                    <input type="range" class="vol-slider" id="p-vol-slider" min="0" max="1" step="0.02" value="${state.muted ? 0 : state.volume}">
                    ${s.isLive ? `<button type="button" class="p-live-badge" id="p-live-btn" title="Jump back to Live edge">● LIVE</button>` : `<span class="p-time" id="p-time">0:00 / ${s.duration}</span>`}
                  </div>
                  <div class="ctrl-right">
                    ${s.captionUrl ? `<button type="button" class="p-btn ${state.settings.captionsEnabled ? 'active' : ''}" id="p-cc-btn" title="Captions (C)">${icon('captions')}</button>` : ''}
                    ${!s.isLive ? `<button type="button" class="p-btn ${audioOnly ? 'active' : ''}" id="p-audio-btn" title="Audio-Only / Podcast Mode">${icon('headphones')}</button>` : ''}
                    ${!audioOnly && s.qualities?.length > 1 ? `<select id="p-quality" class="quality-select">${s.qualities.map((q, i) => `<option value="${i}" ${i === state.selectedQualityIdx ? 'selected' : ''}>${escapeHtml(q.label)}</option>`).join('')}</select>` : ''}
                    <button type="button" class="p-btn" id="p-speed-btn" title="Speed ([ / ])">${state.speed}x</button>
                    <button type="button" class="p-btn" id="p-shot-btn" title="Screenshot">${icon('camera')}</button>
                    <button type="button" class="p-btn ${state.settings.theaterMode ? 'active' : ''}" id="p-theater-btn" title="Theater">${icon('theater')}</button>
                    <button type="button" class="p-btn" id="p-pip-btn" title="Mini-Player">${icon('pip')}</button>
                    <button type="button" class="p-btn ${state.isFullscreen ? 'active' : ''}" id="p-zen-btn" title="${state.isFullscreen ? 'Exit Fullscreen (Esc / F)' : 'Fullscreen (F)'}">${icon(state.isFullscreen ? 'minimize' : 'maximize')}</button>
                  </div>
                </div>
              </div>
            </div>
            ${state.sponsorSegments.length ? `<div class="sb-legend"><span><i class="sb-dot" style="background:#22c55e"></i>Sponsor</span><span><i class="sb-dot" style="background:#f59e0b"></i>Self-Promo</span><span><i class="sb-dot" style="background:#06b6d4"></i>Intro</span><span><i class="sb-dot" style="background:#a855f7"></i>Outro</span><span style="margin-left:auto">${state.sponsorSegments.length} ${state.sponsorSegments.length === 1 ? 'segment' : 'segments'}</span></div>` : ''}
          </section>

          <section class="watch-meta-card">
            <h1 class="watch-title">${escapeHtml(s.title)}${s.isOffline ? '<span class="offline-badge-inline">OFFLINE</span>' : ''}</h1>
            <div class="watch-channel-bar">
              <div class="watch-channel-left">
                <button type="button" class="ch-link" data-open-channel="${escapeHtml(s.channelId || s.channelUrl)}">${avatarHtml(s.avatar, s.channel, 'video-avatar')}</button>
                <div>
                  <button type="button" class="ch-link" data-open-channel="${escapeHtml(s.channelId || s.channelUrl)}" style="font-weight:700;font-size:0.94em">${escapeHtml(s.channel)}</button>
                  <div class="video-meta">${escapeHtml(s.viewsText)}${s.uploadDate ? ` · ${s.uploadDate}` : ''}</div>
                </div>
                <button type="button" class="btn ${subbed ? '' : 'btn-primary'}" style="margin-left:6px;padding:6px 14px" id="btn-local-sub">${subbed ? 'Subscribed ✓' : 'Subscribe'}</button>
              </div>
              <div class="watch-actions">
                <span class="pill-action" style="cursor:default">${icon('thumbsUp')}<span>${escapeHtml(s.likesText || '0')}</span></span>
                ${state.dislikes ? `<span class="pill-action" style="cursor:default">${icon('thumbsDown')}<span class="dislike-count">${escapeHtml(state.dislikes.formattedDislikes)}</span></span>` : ''}
                <button type="button" class="pill-action" id="btn-watch-save">${icon('bookmark')}<span>${saved ? 'Saved ✓' : 'Save'}</span></button>
                <button type="button" class="pill-action" id="btn-watch-dl" title="Download video for offline watching">${icon('download')}<span>Download</span></button>
                <button type="button" class="pill-action" id="btn-watch-dl-audio" title="Download audio for offline listening">${icon('headphones')}<span>Audio</span></button>
                <button type="button" class="pill-action" id="btn-watch-share">${icon('share')}<span>Share</span></button>
              </div>
            </div>
            ${s.description ? `<p class="watch-desc ${state.descExpanded ? 'expanded' : ''}" id="watch-desc">${escapeHtml(s.description)}</p><button type="button" class="status-link" id="btn-toggle-desc" style="margin-top:6px;font-size:0.78em">${state.descExpanded ? 'Show less' : 'Show more'}</button>` : ''}
            ${state.chapters.length ? `<div class="chapters-strip" id="chapters-strip">${state.chapters.map((c, i) => `<button type="button" class="chapter-pill" data-chapter-seek="${c.time}" data-ch-idx="${i}"><span class="chapter-pill-time">${formatTime(c.time)}</span><span>${escapeHtml(c.title)}</span></button>`).join('')}</div>` : ''}
          </section>

          <section class="comments-card">
            <div class="section-head" style="margin-bottom:6px">
              <h3 class="section-title" style="font-size:0.95em" id="watch-comments-count">Comments · ${state.comments.length}</h3>
              <span class="section-meta">Scroll for more · toggle in Studio</span>
            </div>
            <div id="watch-comments-list">${state.comments.length ? state.comments.map(renderCommentItem).join('') : `<p class="video-meta" style="margin:6px 0 0">Loading comments...</p>`}</div>
            <div class="load-more-bar" id="comments-load-more-bar"></div>
          </section>
        </div>

        <aside class="watch-sidebar">
          ${s.isLive ? `
            <div class="upnext-card live-chat-card ${liveChatCollapsed ? 'collapsed' : ''}" id="watch-live-chat-card">
              <div class="section-head">
                <h3 class="section-title" style="font-size:0.95em"><span class="live-chat-dot"></span><span>Live Chat</span></h3>
                <div style="display:flex;align-items:center;gap:8px">
                  <span class="section-meta" id="live-chat-status">Connecting...</span>
                  <button type="button" class="status-link" id="btn-live-chat-toggle">${liveChatCollapsed ? 'Show' : 'Hide'}</button>
                </div>
              </div>
              <div class="live-chat-messages" id="live-chat-messages"></div>
            </div>
          ` : ''}
          <div class="upnext-card queue-card" id="watch-queue-card" style="display:none"></div>
          <div class="upnext-card">
            <div class="section-head"><h3 class="section-title" style="font-size:0.95em">Up Next</h3><span class="section-meta" id="watch-upnext-count">${state.upNextVideos.length}${state.upNextContinuation ? '+' : ''}</span></div>
            <div class="upnext-list" id="watch-upnext-list">${state.upNextVideos.map((v) => `
              <div class="upnext-item" data-play-url="${escapeHtml(v.url)}" data-play-title="${escapeHtml(v.title)}">
                <div class="upnext-thumb" style="background:var(--ct-surface-2)"><img src="${escapeHtml(v.thumbnail)}" alt="" class="thumb-art" loading="lazy">${v.duration ? `<span class="thumb-badge" style="font-size:0.65em;padding:1px 5px">${escapeHtml(v.duration)}</span>` : ''}${progressBarHtml(v.videoId)}</div>
                <div><p class="upnext-title">${escapeHtml(v.title)}</p><div class="upnext-sub">${escapeHtml(v.channel)}${v.views ? ` · ${escapeHtml(v.views)}` : ''}</div></div>
              </div>`).join('')}</div>
            <div class="load-more-bar" id="upnext-load-more-bar">${state.upNextContinuation ? `<button type="button" class="btn" id="btn-upnext-more" style="width:100%;justify-content:center">Load More</button><div id="upnext-scroll-sentinel" style="height:1px;width:1px"></div>` : ''}</div>
          </div>
        </aside>
      </div>
    </div>
  `;

  bindPageNavBar(pane);
  pane.querySelector('#btn-local-sub')?.addEventListener('click', async () => {
    if (!s.channelId) return toast('Channel ID unavailable');
    if (isSubscribed(s.channelId)) { state.localData = await window.clearTube.local.unsubscribe(s.channelId); toast(`Unfollowed ${s.channel}`); }
    else { const r = await window.clearTube.local.subscribe({ channelId: s.channelId, name: s.channel, url: s.channelUrl, avatar: s.avatar, group: 'General' }); if (r?.ok) state.localData = r.data; toast(`Subscribed to ${s.channel}!`); }
    renderSidebarChannels();
    const b = pane.querySelector('#btn-local-sub');
    if (b) { const now = isSubscribed(s.channelId); b.classList.toggle('btn-primary', !now); b.textContent = now ? 'Subscribed ✓' : 'Subscribe'; }
  });
  pane.querySelector('#btn-watch-save')?.addEventListener('click', async () => {
    const r = await window.clearTube.local.toggleWatchLater({ videoId: s.videoId, title: s.title, channel: s.channel, url: s.url });
    state.localData = r.data;
    toast(r.saved ? 'Saved to Watch Later!' : 'Removed from Watch Later');
    const b = pane.querySelector('#btn-watch-save');
    if (b) b.innerHTML = `${icon('bookmark')}<span>${r.saved ? 'Saved ✓' : 'Save'}</span>`;
    renderPane('library');
  });
  pane.querySelector('#btn-watch-dl')?.addEventListener('click', async () => {
    toast('Saving video offline in ClearTube...');
    const r = await window.clearTube.downloads.start({
      videoId: s.videoId,
      kind: 'video',
      url: s.url,
      title: s.title,
      channel: s.channel,
      duration: s.duration,
      thumbnail: s.thumbnail
    });
    if (r?.ok) toast(r.alreadyExists ? 'Video is already saved offline!' : 'Video saved to Downloads for offline play!');
    else if (!r?.canceled) toast(`Download error: ${r?.error || 'failed'}`);
  });
  pane.querySelector('#btn-watch-dl-audio')?.addEventListener('click', async () => {
    toast('Saving audio offline in ClearTube...');
    const r = await window.clearTube.downloads.start({
      videoId: s.videoId,
      kind: 'audio',
      url: s.url,
      title: s.title,
      channel: s.channel,
      artist: s.channel,
      duration: s.duration,
      thumbnail: s.thumbnail
    });
    if (r?.ok) toast(r.alreadyExists ? 'Audio is already saved offline!' : 'Audio saved to Downloads for offline play!');
    else if (!r?.canceled) toast(`Download error: ${r?.error || 'failed'}`);
  });
  pane.querySelector('#btn-watch-share')?.addEventListener('click', () => { navigator.clipboard?.writeText(s.url); toast('Video link copied!'); });
  pane.querySelector('#btn-toggle-desc')?.addEventListener('click', (e) => {
    state.descExpanded = !state.descExpanded;
    pane.querySelector('#watch-desc')?.classList.toggle('expanded', state.descExpanded);
    e.currentTarget.textContent = state.descExpanded ? 'Show less' : 'Show more';
  });
  pane.querySelectorAll('[data-chapter-seek]').forEach((b) => b.addEventListener('click', () => {
    const v = getMediaEls().video;
    if (v) { v.currentTime = Number(b.dataset.chapterSeek) || 0; syncAudioToVideo(true); v.play().catch(() => {}); }
  }));

  pane.querySelector('#btn-upnext-more')?.addEventListener('click', loadMoreUpNext);
  const lcCard = document.getElementById('watch-live-chat-card');
  const lcMsgs = document.getElementById('live-chat-messages');
  lcMsgs?.addEventListener('pointerenter', () => { liveChatHovered = true; });
  lcMsgs?.addEventListener('pointerleave', () => { liveChatHovered = false; });
  pane.querySelector('#btn-live-chat-toggle')?.addEventListener('click', (e) => {
    liveChatCollapsed = !liveChatCollapsed;
    lcCard?.classList.toggle('collapsed', liveChatCollapsed);
    e.currentTarget.textContent = liveChatCollapsed ? 'Show' : 'Hide';
  });
  updateQueuePanel();
  bindVideoCardInteractions(pane);
  bindVideoElement();
  if (state.view === 'watch') attachObserversForView('watch');
}

function bindVideoElement() {
  destroyHls();
  const { video, audio } = getMediaEls();
  const shell = document.getElementById('player-shell');
  if (!video || !shell) return;

  const s = state.currentStream;
  const activeQ = s?.qualities?.[state.selectedQualityIdx] || s;
  if (activeQ?.isHls && activeQ?.videoUrl && !state.settings.audioOnlyMode) {
    if (window.Hls && window.Hls.isSupported()) {
      hlsInstance = new window.Hls(getHlsConfig(state.settings.perfMode));
      hlsInstance.on(window.Hls.Events.ERROR, (_e, d) => {
        if (!d.fatal) return;
        if (d.type === window.Hls.ErrorTypes.NETWORK_ERROR) hlsInstance.startLoad();
        else if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR) hlsInstance.recoverMediaError();
        else { showPlayerOverlayToast('Live stream interrupted — click Refresh'); destroyHls(); }
      });
      hlsInstance.loadSource(activeQ.videoUrl);
      hlsInstance.attachMedia(video);
      hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, () => {
        video.muted = state.muted;
        video.volume = state.muted ? 0 : state.volume;
        video.play().catch(() => {});
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = activeQ.videoUrl;
    }
  }

  // Attach captions track if available
  if (state.captionBlobUrl && !s?.isLive) {
    const track = document.createElement('track');
    track.kind = 'subtitles';
    track.label = 'English';
    track.srclang = 'en';
    track.src = state.captionBlobUrl;
    track.default = Boolean(state.settings.captionsEnabled);
    video.appendChild(track);
    video.addEventListener('loadedmetadata', applyCaptionsMode, { once: true });
  }

  // Resume Where You Left Off
  const savedProg = state.settings.resumePlayback && !s?.isLive ? state.localData.progress?.[s?.videoId] : null;
  if (savedProg?.time > 8) {
    video.addEventListener('loadedmetadata', () => {
      if (video.currentTime < 3) {
        video.currentTime = savedProg.time;
        showPlayerOverlayToast(`Resumed at ${formatTime(savedProg.time)}`);
      }
    }, { once: true });
  }

  video.volume = state.muted ? 0 : state.volume;
  video.muted = state.muted;
  video.playbackRate = state.speed;
  if (audio) { audio.volume = video.volume; audio.muted = video.muted; audio.playbackRate = video.playbackRate; }

  const syncUi = () => {
    state.playing = !video.paused;
    shell.classList.toggle('playing', state.playing);
    const playBtn = document.getElementById('p-play-btn');
    if (playBtn) playBtn.innerHTML = icon(state.playing ? 'pause' : 'play');
    const miniPlay = document.getElementById('btn-mini-play');
    if (miniPlay) miniPlay.innerHTML = icon(state.playing ? 'pause' : 'play');
    const fill = document.getElementById('scrub-fill');
    const knob = document.getElementById('scrub-knob');
    const buf = document.getElementById('scrub-buffer');
    if (s?.isLive) {
      const hasSeek = video.seekable?.length > 0;
      const start = hasSeek ? video.seekable.start(0) : 0;
      const end = hasSeek ? video.seekable.end(video.seekable.length - 1) : (video.currentTime || 0);
      const span = Math.max(1, end - start);
      const pct = Math.max(0, Math.min(100, ((video.currentTime - start) / span) * 100));
      const behind = Math.max(0, end - video.currentTime);
      if (fill) fill.style.width = `${pct}%`;
      if (knob) knob.style.left = `${pct}%`;
      if (buf) buf.style.width = '100%';
      const lb = document.getElementById('p-live-btn');
      if (lb) {
        if (behind > 22) { lb.classList.add('behind'); lb.textContent = `-${formatTime(behind)} · GO LIVE`; }
        else { lb.classList.remove('behind'); lb.textContent = '● LIVE'; }
      }
      return;
    }
    const dur = video.duration || s?.durationSec || 1;
    const pct = Math.max(0, Math.min(100, (video.currentTime / dur) * 100));
    const time = document.getElementById('p-time');
    if (fill) fill.style.width = `${pct}%`;
    if (knob) knob.style.left = `${pct}%`;
    if (time) time.textContent = `${formatTime(video.currentTime)} / ${formatTime(dur)}`;
    if (state.chapters.length) {
      const curCh = getChapterAt(video.currentTime);
      document.querySelectorAll('#chapters-strip .chapter-pill').forEach((pill) => {
        pill.classList.toggle('active', curCh && Number(pill.dataset.chapterSeek) === curCh.time);
      });
    }
    if (video.buffered?.length && buf) {
      buf.style.width = `${Math.min(100, (video.buffered.end(video.buffered.length - 1) / dur) * 100)}%`;
    }
  };

  video.addEventListener('play', () => { cancelAutoplay(); music?.pauseMusic(); twitch?.pauseTwitch(); syncUi(); syncAudioToVideo(true); });
  video.addEventListener('pause', () => { syncUi(); audio?.pause(); });
  video.addEventListener('seeking', () => syncAudioToVideo(true));
  video.addEventListener('ratechange', () => syncAudioToVideo(false));
  video.addEventListener('volumechange', () => syncAudioToVideo(false));
  video.addEventListener('ended', startAutoplayCountdown);
  video.addEventListener('timeupdate', () => {
    syncUi(); syncAudioToVideo(false);

    // Save resume progress every 5s
    if (!s?.isLive && state.settings.resumePlayback && Date.now() - state.lastProgressSavedAt > 5000 && video.duration > 30) {
      state.lastProgressSavedAt = Date.now();
      window.clearTube?.local.saveProgress(s.videoId, video.currentTime, video.duration).then((prog) => {
        if (prog) state.localData.progress = prog;
      });
    }

    if (state.settings.sponsorBlockEnabled && state.settings.sponsorBlockAutoSkip && !video.paused) {
      for (const seg of state.sponsorSegments) {
        if (video.currentTime >= seg.start && video.currentTime < seg.end - 0.35 && state.lastSkippedUuid !== seg.uuid) {
          state.lastSkippedUuid = seg.uuid;
          const savedDelta = Math.max(1, Math.round(seg.end - video.currentTime));
          video.currentTime = seg.end;
          updateSettings({ sbTimeSavedSec: (Number(state.settings.sbTimeSavedSec) || 0) + savedDelta }, false);
          showPlayerOverlayToast(`Skipped ${seg.label} (${savedDelta}s saved)`);
          break;
        }
      }
    }
    if (state.loopA !== null && state.loopB !== null && state.loopB > state.loopA + 0.5) {
      if (video.currentTime >= state.loopB || video.currentTime < state.loopA - 0.5) video.currentTime = state.loopA;
    }
  });

  const canvas = document.getElementById('player-canvas');
  canvas?.addEventListener('wheel', (e) => {
    if (!state.settings.scrollVolumeEnabled) return;
    e.preventDefault();
    state.muted = false;
    state.volume = Math.max(0, Math.min(1, state.volume + (e.deltaY < 0 ? 0.05 : -0.05)));
    video.muted = false; video.volume = state.volume;
    const slider = document.getElementById('p-vol-slider');
    if (slider) slider.value = state.volume;
    updateSettings({ volume: state.volume, muted: false }, false);
    showPlayerOverlayToast(`Volume: ${Math.round(state.volume * 100)}%`);
  }, { passive: false });
  canvas?.addEventListener('click', (e) => { if (!e.target.closest('.player-controls, select, button, input, .autoplay-overlay')) togglePlayPause(); });
  canvas?.addEventListener('dblclick', (e) => {
    if (e.target.closest('.player-controls, button, .autoplay-overlay')) return;
    if (state.isMini) { window.clearTube?.window.toggleMini(); return; }
    const rect = canvas.getBoundingClientRect();
    const xPct = (e.clientX - rect.left) / rect.width;
    const seekLiveOrVod = (delta) => {
      if (s?.isLive && video.seekable?.length) {
        const start = video.seekable.start(0);
        const end = video.seekable.end(video.seekable.length - 1);
        video.currentTime = Math.max(start, Math.min(end - 0.5, video.currentTime + delta));
      } else {
        video.currentTime = Math.max(0, video.currentTime + delta);
      }
      showPlayerOverlayToast(delta > 0 ? `+${delta}s` : `${delta}s`);
    };
    if (xPct < 0.25) seekLiveOrVod(-10);
    else if (xPct > 0.75) seekLiveOrVod(10);
    else toggleFullscreen();
  });

  document.getElementById('p-play-btn')?.addEventListener('click', togglePlayPause);
  document.getElementById('p-rew-btn')?.addEventListener('click', () => {
    const start = s?.isLive && video.seekable?.length ? video.seekable.start(0) : 0;
    video.currentTime = Math.max(start, video.currentTime - 10);
    showPlayerOverlayToast('-10s');
    syncUi();
  });
  document.getElementById('p-fwd-btn')?.addEventListener('click', () => {
    const end = s?.isLive && video.seekable?.length ? video.seekable.end(video.seekable.length - 1) - 0.5 : (video.duration || video.currentTime + 10);
    video.currentTime = Math.min(end, video.currentTime + 10);
    showPlayerOverlayToast('+10s');
    syncUi();
  });
  document.getElementById('p-live-btn')?.addEventListener('click', () => {
    if (video.seekable?.length) {
      video.currentTime = Math.max(0, video.seekable.end(video.seekable.length - 1) - 1);
      video.play().catch(() => {});
      syncUi();
      showPlayerOverlayToast('Back to LIVE');
    }
  });
  document.getElementById('p-mute-btn')?.addEventListener('click', (e) => {
    state.muted = !state.muted; video.muted = state.muted;
    e.currentTarget.innerHTML = icon(state.muted ? 'mute' : 'volume');
    const mm = document.getElementById('btn-mini-mute');
    if (mm) mm.innerHTML = icon(state.muted ? 'mute' : 'volume');
    const slider = document.getElementById('p-vol-slider');
    if (slider) slider.value = state.muted ? 0 : state.volume;
    updateSettings({ muted: state.muted }, false);
  });
  document.getElementById('p-vol-slider')?.addEventListener('input', (e) => {
    state.volume = Number(e.target.value); state.muted = state.volume === 0;
    video.muted = state.muted; video.volume = state.volume;
    const m = document.getElementById('p-mute-btn');
    if (m) m.innerHTML = icon(state.muted ? 'mute' : 'volume');
    window.clearTube?.settings.save({ volume: state.volume, muted: state.muted });
  });
  document.getElementById('p-cc-btn')?.addEventListener('click', () => updateSettings({ captionsEnabled: !state.settings.captionsEnabled }, true));
  document.getElementById('p-audio-btn')?.addEventListener('click', () => updateSettings({ audioOnlyMode: !state.settings.audioOnlyMode }, true));
  document.getElementById('p-speed-btn')?.addEventListener('click', (e) => {
    state.speed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length];
    video.playbackRate = state.speed;
    e.currentTarget.textContent = `${state.speed}x`;
    updateSettings({ playbackSpeed: state.speed }, false);
    showPlayerOverlayToast(`Speed: ${state.speed}x`);
  });
  document.getElementById('p-quality')?.addEventListener('change', (e) => {
    const t = video.currentTime; const wasPlaying = !video.paused;
    state.selectedQualityIdx = Number(e.target.value);
    renderWatchPane();
    const next = getMediaEls().video;
    if (next) { if (!s.isLive) next.currentTime = t; if (wasPlaying) next.play().catch(() => {}); }
  });
  document.getElementById('p-shot-btn')?.addEventListener('click', captureScreenshot);
  document.getElementById('p-theater-btn')?.addEventListener('click', () => updateSettings({ theaterMode: !state.settings.theaterMode }, true));
  document.getElementById('p-pip-btn')?.addEventListener('click', () => {
    if (state.isFullscreen) toggleFullscreen(false);
    if (state.currentStream && state.view !== 'watch') showPane('watch');
    syncMiniTitle();
    window.clearTube?.window.toggleMini();
  });
  document.getElementById('p-zen-btn')?.addEventListener('click', () => toggleFullscreen());

  const scrub = document.getElementById('scrub-wrap');
  const tooltip = document.getElementById('scrub-tooltip');
  if (scrub) {
    const getRange = () => {
      if (s?.isLive) {
        const hasSeek = video.seekable?.length > 0;
        const start = hasSeek ? video.seekable.start(0) : 0;
        const end = hasSeek ? video.seekable.end(video.seekable.length - 1) : (video.currentTime || 1);
        return { start, end, span: Math.max(1, end - start) };
      }
      const dur = video.duration || s?.durationSec || 1;
      return { start: 0, end: dur, span: dur };
    };
    scrub.addEventListener('pointermove', (ev) => {
      if (!tooltip) return;
      const rect = scrub.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const { span } = getRange();
      tooltip.style.left = `${pct * 100}%`;
      if (s?.isLive) {
        const behind = (1 - pct) * span;
        tooltip.textContent = behind < 6 ? 'LIVE' : `-${formatTime(behind)}`;
      } else {
        const hoverSec = pct * span;
        const ch = getChapterAt(hoverSec);
        tooltip.textContent = ch ? `${formatTime(hoverSec)} · ${ch.title}` : formatTime(hoverSec);
      }
    });
    const seek = (ev) => {
      const rect = scrub.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const { start, span } = getRange();
      video.currentTime = start + pct * span;
      syncAudioToVideo(true);
      syncUi();
    };
    scrub.addEventListener('pointerdown', (ev) => {
      seek(ev);
      const move = (e2) => seek(e2);
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
  }
}

async function openChannelPage(channelIdOrUrl, tab = 'videos', fromHistory = false) {
  if (!channelIdOrUrl) return;
  state.channelTab = tab; state.channelFilter = ''; state.channelPlaylistView = null;
  state.channelLoading = true; state.channelError = null; state.activeChannelId = channelIdOrUrl;
  setLoadingBar(true); renderChannelPane(); showPane('channel', !fromHistory);
  try {
    const res = await window.clearTube.engine.getChannel(channelIdOrUrl, tab);
    if (!res?.ok || !res.page) throw new Error(res?.error || 'Channel unavailable');
    state.activeChannel = res.page;
    state.activeChannelId = res.page.channelId || channelIdOrUrl;
    if (!fromHistory && state.history[state.historyIndex]?.view === 'channel') {
      state.history[state.historyIndex].channelId = state.activeChannelId;
      state.history[state.historyIndex].channelName = res.page.name || '';
      updateNavButtons();
    }
    if (res.page.avatar) {
      const sub = state.localData.subscriptions.find((s) => s.channelId === res.page.channelId);
      if (sub) sub.avatar = res.page.avatar;
      renderSidebarChannels();
    }
  } catch (err) { state.channelError = err?.message || 'Failed to load channel'; }
  finally { state.channelLoading = false; setLoadingBar(false); renderChannelPane(); updateNavButtons(); }
}

async function loadHomeCategory(cat, fromHistory = false) {
  state.category = cat; state.searchQuery = ''; state.homeLoading = true; state.homeContinuation = null;
  setLoadingBar(true); renderHomePane();
  if (!fromHistory && state.view === 'home') showPane('home', true);
  try {
    const canForYou = hasBridge && typeof window.clearTube.engine.getForYou === 'function';
    let res;
    if (cat === 'All' && canForYou) {
      res = await window.clearTube.engine.getForYou('home', { sort: state.searchSort, date: state.searchDate, type: state.searchType });
    } else if (cat === 'Live' && canForYou) {
      res = await window.clearTube.engine.getForYou('live');
    } else {
      const typeOpt = cat === 'Live' ? 'live' : state.searchType;
      res = await window.clearTube.engine.searchPaged(CATEGORY_QUERIES[cat] || 'popular videos today', { limit: 24, sort: state.searchSort, date: state.searchDate, type: typeOpt });
    }
    state.homeVideos = res?.items || [];
    state.homeContinuation = res?.continuation || null;
    if (typeof res?.personalized === 'boolean') state.homePersonalized = res.personalized;
    if (Array.isArray(res?.basis)) state.homeBasis = res.basis;
    if (Array.isArray(res?.dynamicChips)) state.dynamicChips = res.dynamicChips;

    if (!state.shortsVideos.length) {
      const sr = canForYou
        ? await window.clearTube.engine.getForYou('shorts')
        : await window.clearTube.engine.searchPaged('youtube shorts viral', { limit: 18, type: 'short' });
      state.shortsVideos = sr?.items || [];
      state.shortsContinuation = sr?.continuation || null;
      state.shortsPersonalized = Boolean(sr?.personalized);
      state.shortsBasis = Array.isArray(sr?.basis) ? sr.basis : [];
      renderShortsPane();
    }
  } finally { state.homeLoading = false; setLoadingBar(false); renderHomePane(); }
}

async function runSearch(query, fromHistory = false) {
  const q = String(query || '').trim();
  closeOmniboxDropdown();
  const omni = document.getElementById('omnibox-input');
  if (omni && omni.value !== q) omni.value = q;
  if (!q) { showPane('home', !fromHistory); return loadHomeCategory('All', true); }
  if (/music\.youtube\.com\/playlist\?list=/i.test(q)) {
    const id = (q.match(/[?&]list=([\w-]+)/i) || [])[1];
    if (id && music) { showPane('music'); return music.openCollection(id); }
  }
  if (/music\.youtube\.com\/watch\?v=/i.test(q)) {
    const vid = (q.match(/[?&]v=([\w-]+)/i) || [])[1];
    if (vid && music) {
      showPane('music');
      return music.playTrack({ videoId: vid, title: 'YouTube Music Track', artist: 'YouTube Music', thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` }, null, true);
    }
  }
  if (/twitch\.tv\/(videos\/\d+|[a-zA-Z0-9_]+)/i.test(q) && twitch) {
    return twitch.openStream(q);
  }
  if (/youtube\.com\/(watch|shorts|live)|youtu\.be\//i.test(q)) return playVideo(q);
  if (q.startsWith('@') || /youtube\.com\/(channel|@)/i.test(q)) return openChannelPage(q);
  if (hasBridge && window.clearTube.local?.addSearchHistory) {
    state.localData = await window.clearTube.local.addSearchHistory(q);
  }
  state.searchQuery = q; state.homeLoading = true; state.homeContinuation = null;
  setLoadingBar(true); renderHomePane(); showPane('home', !fromHistory);
  try {
    const res = await window.clearTube.engine.searchPaged(q, { limit: 24, sort: state.searchSort, date: state.searchDate, type: state.searchType });
    state.homeVideos = res?.items || [];
    state.homeContinuation = res?.continuation || null;
  } finally { state.homeLoading = false; setLoadingBar(false); renderHomePane(); updateNavButtons(); }
}

async function playVideo(videoIdOrUrl, titleHint = '', fromHistory = false) {
  music?.pauseMusic();
  twitch?.pauseTwitch();
  stopLiveChat();
  state.lastRequestedUrl = videoIdOrUrl;
  cancelAutoplay();
  if (state.captionBlobUrl) { URL.revokeObjectURL(state.captionBlobUrl); state.captionBlobUrl = null; }
  if (state.homeVideos.length && !state.upNextVideos.length) state.upNextVideos = state.homeVideos.slice(0, 12);

  state.streamLoading = true; state.streamError = null;
  state.sponsorSegments = []; state.chapters = []; state.lastSkippedUuid = null; state.dislikes = null;
  state.comments = []; state.commentsContinuation = null;
  state.upNextContinuation = null; state.upNextLoadingMore = false;
  state.loopA = null; state.loopB = null; state.descExpanded = false; state.selectedQualityIdx = 0;
  setLoadingBar(true); renderWatchPane(); showPane('watch', !fromHistory);
  if (titleHint && state.history[state.historyIndex]?.view === 'watch') {
    state.history[state.historyIndex].videoTitle = titleHint;
    updateNavButtons();
  }

  try {
    // Play straight from Offline Library if saved locally (instant, zero internet!)
    const vidMatch = String(videoIdOrUrl || '').match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/live\/|^)([\w-]{11})(?:[?&/#]|$)/);
    const offlineVid = vidMatch?.[1] ? await window.clearTube.downloads?.find?.(vidMatch[1], 'video') : null;
    if (offlineVid?.fileUrl) {
      state.currentStream = {
        videoId: offlineVid.videoId,
        title: offlineVid.title,
        channel: offlineVid.channel || 'Offline',
        channelId: '',
        channelUrl: '',
        avatar: '',
        thumbnail: offlineVid.thumbUrl || offlineVid.thumbnail || '',
        videoUrl: offlineVid.fileUrl,
        audioUrl: '',
        audioOnlyUrl: '',
        captionUrl: '',
        duration: offlineVid.duration || '',
        durationSec: 0,
        viewsText: 'Saved Offline',
        uploadDate: '',
        likesText: '',
        isLive: false,
        isOffline: true,
        qualities: [{ label: 'Offline', videoUrl: offlineVid.fileUrl, audioUrl: '' }],
        url: `https://www.youtube.com/watch?v=${offlineVid.videoId}`,
        description: 'Playing locally from ClearTube Offline Library — zero internet required.'
      };
      state.chapters = [];
      state.streamLoading = false;
      syncMiniTitle();
      document.title = `${offlineVid.title} [OFFLINE] — ClearTube`;
      setLoadingBar(false);
      renderWatchPane();
      getMediaEls().video?.play().catch(() => {});
      return;
    }

    const res = await window.clearTube.engine.getStream(videoIdOrUrl);
    if (!res?.ok || !res.stream?.videoUrl) throw new Error(res?.error || 'Could not extract stream.');
    state.currentStream = res.stream;
    state.chapters = res.stream.isLive ? [] : parseChapters(res.stream.description, res.stream.durationSec);
    state.streamLoading = false;
    syncMiniTitle();
    document.title = `${res.stream.title} — ClearTube`;

    if (state.settings.recordHistory !== false) {
      state.localData = await window.clearTube.local.addHistory({ videoId: res.stream.videoId, title: res.stream.title, channel: res.stream.channel, url: res.stream.url });
      renderPane('history');
    }

    setLoadingBar(false);
    renderWatchPane();
    getMediaEls().video?.play().catch(() => {});
    if (res.stream.isLive) {
      startLiveChat(res.stream.videoId);
    }

    // Non-blocking enrichment: SponsorBlock, Dislikes, Comments, Captions, Up Next
    const vid = res.stream.videoId;
    if (res.stream.captionUrl) {
      window.clearTube.engine.getSubtitleText(res.stream.captionUrl).then((vtt) => {
        if (!vtt || state.currentStream?.videoId !== vid) return;
        const blob = new Blob([vtt], { type: 'text/vtt' });
        state.captionBlobUrl = URL.createObjectURL(blob);
        const v = getMediaEls().video;
        if (v && !v.querySelector('track')) {
          const track = document.createElement('track');
          track.kind = 'subtitles'; track.label = 'English'; track.srclang = 'en'; track.src = state.captionBlobUrl;
          v.appendChild(track);
          applyCaptionsMode();
        }
      }).catch(() => {});
    }

    Promise.all([
      state.settings.sponsorBlockEnabled ? window.clearTube.engine.getSponsorSegments(vid, state.settings.sbCategories) : Promise.resolve([]),
      state.settings.dislikesEnabled ? window.clearTube.engine.getDislikes(vid) : Promise.resolve(null),
      window.clearTube.engine.getComments(vid),
      window.clearTube.engine.searchPaged(`${res.stream.channel} ${res.stream.title.split(' ').slice(0, 3).join(' ')}`, { limit: 14 })
    ]).then(([sb, ryd, cm, rel]) => {
      if (state.currentStream?.videoId !== vid) return;
      state.sponsorSegments = Array.isArray(sb) ? sb : [];
      state.dislikes = ryd;
      state.comments = cm?.comments || [];
      state.commentsContinuation = cm?.continuation || null;
      if (rel?.items?.length) {
        state.upNextVideos = rel.items.filter((i) => i.videoId !== vid).slice(0, 14);
        state.upNextContinuation = rel.continuation || null;
      }

      updateCommentsPanel();

      const upEl = document.getElementById('watch-upnext-list');
      const upCount = document.getElementById('watch-upnext-count');
      const upBar = document.getElementById('upnext-load-more-bar');
      if (upCount) upCount.textContent = `${state.upNextVideos.length}${state.upNextContinuation ? '+' : ''}`;
      if (upEl) {
        upEl.innerHTML = state.upNextVideos.map((v) => `<div class="upnext-item" data-play-url="${escapeHtml(v.url)}" data-play-title="${escapeHtml(v.title)}"><div class="upnext-thumb" style="background:var(--ct-surface-2)"><img src="${escapeHtml(v.thumbnail)}" alt="" class="thumb-art" loading="lazy">${v.duration ? `<span class="thumb-badge" style="font-size:0.65em;padding:1px 5px">${escapeHtml(v.duration)}</span>` : ''}${progressBarHtml(v.videoId)}</div><div><p class="upnext-title">${escapeHtml(v.title)}</p><div class="upnext-sub">${escapeHtml(v.channel)}${v.views ? ` · ${escapeHtml(v.views)}` : ''}</div></div></div>`).join('');
        bindVideoCardInteractions(upEl);
      }
      if (upBar) {
        upBar.innerHTML = state.upNextContinuation ? `<button type="button" class="btn" id="btn-upnext-more" style="width:100%;justify-content:center">Load More</button><div id="upnext-scroll-sentinel" style="height:1px;width:1px"></div>` : '';
        upBar.querySelector('#btn-upnext-more')?.addEventListener('click', loadMoreUpNext);
        if (state.view === 'watch') attachInfiniteObserver('upnext', 'upnext-scroll-sentinel', 'watch', loadMoreUpNext);
      }
      if (ryd && !document.querySelector('#pane-watch .dislike-count')) {
        const actions = document.querySelector('#pane-watch .watch-actions');
        const saveBtn = document.querySelector('#btn-watch-save');
        if (actions && saveBtn) {
          const span = document.createElement('span');
          span.className = 'pill-action'; span.style.cursor = 'default';
          span.innerHTML = `${icon('thumbsDown')}<span class="dislike-count">${escapeHtml(ryd.formattedDislikes)}</span>`;
          actions.insertBefore(span, saveBtn);
        }
      }
      const track = document.querySelector('#scrub-wrap .scrub-track');
      if (track && state.sponsorSegments.length) {
        track.querySelectorAll('.scrub-sponsor').forEach((el) => el.remove());
        const dur = res.stream.durationSec || 1;
        for (const seg of state.sponsorSegments) {
          const d = document.createElement('div'); d.className = 'scrub-sponsor'; d.title = seg.label;
          d.style.left = `${Math.max(0, Math.min(100, (seg.start / dur) * 100)).toFixed(2)}%`;
          d.style.width = `${Math.max(0.5, ((seg.end - seg.start) / dur) * 100).toFixed(2)}%`;
          d.style.background = seg.color;
          track.appendChild(d);
        }
        const playerShell = document.getElementById('player-shell');
        if (playerShell && !playerShell.querySelector('.sb-legend')) {
          const legend = document.createElement('div');
          legend.className = 'sb-legend';
          legend.innerHTML = `<span><i class="sb-dot" style="background:#22c55e"></i>Sponsor</span><span><i class="sb-dot" style="background:#f59e0b"></i>Self-Promo</span><span><i class="sb-dot" style="background:#06b6d4"></i>Intro</span><span><i class="sb-dot" style="background:#a855f7"></i>Outro</span><span style="margin-left:auto">${state.sponsorSegments.length} ${state.sponsorSegments.length === 1 ? 'segment' : 'segments'}</span>`;
          playerShell.appendChild(legend);
        }
      }
    }).catch(() => {});
  } catch (err) {
    state.streamLoading = false;
    state.streamError = err?.message || `Failed to load ${titleHint || 'video'}`;
    setLoadingBar(false);
    renderWatchPane();
  }
}

function renderPane(name) {
  if (name === 'home') return renderHomePane();
  if (name === 'watch') return renderWatchPane();
  if (name === 'channel') return renderChannelPane();
  if (name === 'shorts') return renderShortsPane();

  const pane = getPane(name);
  if (!pane) return;
  if (name === 'subscriptions') {
    pane.innerHTML = renderSubscriptionsView(state.localData, state.subGroup, state.feedLoading, state.subsLimit);
    pane.querySelector('#btn-local-refresh')?.addEventListener('click', () => refreshLocalFeed(true));
    pane.querySelector('#btn-open-account-import')?.addEventListener('click', () => setImportModalOpen(true));
    pane.querySelector('#btn-export-subs-csv')?.addEventListener('click', async () => {
      const r = await window.clearTube.local.exportSubsCsv();
      if (r?.ok) toast('Subscriptions exported as CSV!');
    });
    pane.querySelector('#btn-subs-more')?.addEventListener('click', () => { state.subsLimit += 24; renderPane('subscriptions'); });
    pane.querySelector('#local-add-ch-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = pane.querySelector('#local-ch-input')?.value || '';
      const group = pane.querySelector('#local-ch-group')?.value || 'General';
      toast('Adding channel...');
      const res = await window.clearTube.local.addChannelByInput(input, group);
      if (res?.ok) { state.localData = res.data; renderSidebarChannels(); toast('Channel followed!'); refreshLocalFeed(true); }
      else toast(res?.error || 'Could not add channel');
    });
    pane.querySelectorAll('[data-sub-group]').forEach((b) => b.addEventListener('click', () => { state.subGroup = b.dataset.subGroup; state.subsLimit = 24; renderPane('subscriptions'); }));
    pane.querySelectorAll('[data-edit-group]').forEach((btn) => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const chId = btn.dataset.editGroup;
      const cur = btn.dataset.curGroup || 'General';
      const input = document.createElement('input');
      input.type = 'text';
      input.value = cur;
      input.className = 'local-input';
      input.style.cssText = 'height:20px;width:92px;padding:0 6px;font-size:0.78em;border-radius:99px';
      btn.replaceWith(input);
      input.focus();
      input.select();
      const commit = async () => {
        const next = input.value.trim() || 'General';
        state.localData = await window.clearTube.local.setChannelGroup(chId, next);
        toast(`Moved "${btn.dataset.chName}" → ${next}`);
        renderPane('subscriptions');
      };
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
        else if (ev.key === 'Escape') renderPane('subscriptions');
      });
      input.addEventListener('blur', commit, { once: true });
    }));
    pane.querySelectorAll('[data-unsub]').forEach((b) => b.addEventListener('click', async (e) => { e.stopPropagation(); state.localData = await window.clearTube.local.unsubscribe(b.dataset.unsub); renderSidebarChannels(); renderPane('subscriptions'); }));
    pane.querySelectorAll('[data-open-url]').forEach((el) => el.addEventListener('click', (e) => { if (!e.target.closest('button.mini-rm, button.sub-chip-x, [data-open-channel], [data-queue-add]')) playVideo(el.dataset.openUrl); }));
    pane.querySelectorAll('[data-open-channel]').forEach((el) => el.addEventListener('click', () => openChannelPage(el.dataset.openChannel)));
    bindVideoCardInteractions(pane);
    if (state.view === 'subscriptions') attachObserversForView('subscriptions');
  } else if (name === 'library') {
    pane.innerHTML = renderLibraryView(state.localData, state.wlLimit, state.libActiveTab, state.libManagingTab, state.libTabFilter, state.feedLoading);
    pane.querySelector('#btn-lib-import-account')?.addEventListener('click', () => setImportModalOpen(true));
    pane.querySelector('#btn-wl-more')?.addEventListener('click', () => { state.wlLimit += 24; renderPane('library'); });
    pane.querySelector('#btn-local-export')?.addEventListener('click', async () => { const r = await window.clearTube.local.exportBackup(); if (r?.ok) toast('Library exported!'); });
    pane.querySelector('#btn-local-import')?.addEventListener('click', async () => { const r = await window.clearTube.local.importBackup(); if (r?.ok) { state.localData = r.data; renderSidebarChannels(); renderPane('library'); toast('Library imported!'); } });
    pane.querySelector('#btn-goto-playlists')?.addEventListener('click', () => showPane('playlists'));
    pane.querySelectorAll('[data-open-pl]').forEach((b) => b.addEventListener('click', () => showPane('playlists')));
    pane.querySelectorAll('[data-rm-wl]').forEach((b) => b.addEventListener('click', async (e) => { e.stopPropagation(); state.localData = (await window.clearTube.local.toggleWatchLater({ videoId: b.dataset.rmWl })).data; renderPane('library'); }));

    // Custom Channel Tabs inside Library
    pane.querySelectorAll('[data-lib-tab]').forEach((b) => b.addEventListener('click', () => {
      state.libActiveTab = b.dataset.libTab;
      state.libManagingTab = false;
      state.libTabFilter = '';
      renderPane('library');
    }));
    pane.querySelector('#lib-create-ctab-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nm = pane.querySelector('#lib-ctab-name')?.value?.trim() || '';
      if (!nm) return;
      state.localData = await window.clearTube.local.createChannelTab(nm, []);
      const created = state.localData.channelTabs?.[state.localData.channelTabs.length - 1];
      if (created) { state.libActiveTab = created.id; state.libManagingTab = true; }
      renderPane('library');
      toast(`Created tab "${nm}" — pick your channels!`);
    });
    pane.querySelector('#btn-ctab-manage')?.addEventListener('click', () => { state.libManagingTab = !state.libManagingTab; renderPane('library'); });
    pane.querySelector('#btn-ctab-refresh')?.addEventListener('click', async () => {
      await refreshLocalFeed(true);
      renderPane('library');
    });
    pane.querySelector('#btn-ctab-rename')?.addEventListener('click', () => {
      const tab = (state.localData.channelTabs || []).find((t) => t.id === state.libActiveTab);
      if (!tab) return;
      const titleEl = pane.querySelector('.hero-title');
      if (!titleEl) return;
      const input = document.createElement('input');
      input.type = 'text';
      input.value = tab.name;
      input.className = 'local-input';
      input.style.cssText = 'font-size:1.1em;font-weight:700;height:36px;max-width:280px';
      titleEl.replaceWith(input);
      input.focus(); input.select();
      const commit = async () => {
        const next = input.value.trim();
        if (next && next !== tab.name) {
          state.localData = await window.clearTube.local.renameChannelTab(tab.id, next);
          toast(`Renamed tab → "${next}"`);
        }
        renderPane('library');
      };
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
        else if (ev.key === 'Escape') renderPane('library');
      });
      input.addEventListener('blur', commit, { once: true });
    });
    pane.querySelector('#btn-ctab-delete')?.addEventListener('click', async () => {
      state.localData = await window.clearTube.local.deleteChannelTab(state.libActiveTab);
      state.libActiveTab = 'overview';
      state.libManagingTab = false;
      renderPane('library');
      toast('Custom tab deleted');
    });
    pane.querySelectorAll('[data-ctab-toggle]').forEach((b) => b.addEventListener('click', async () => {
      state.localData = await window.clearTube.local.toggleChannelInTab(state.libActiveTab, b.dataset.ctabToggle);
      renderPane('library');
    }));
    pane.querySelectorAll('[data-ctab-rm]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      state.localData = await window.clearTube.local.toggleChannelInTab(state.libActiveTab, b.dataset.ctabRm);
      renderPane('library');
    }));
    pane.querySelector('#lib-ctab-add-url-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = pane.querySelector('#lib-ctab-ch-input')?.value?.trim() || '';
      if (!val) return;
      toast('Adding channel...');
      const res = await window.clearTube.local.addChannelByInput(val, 'General');
      if (res?.ok && res.data) {
        const added = res.data.subscriptions?.[0];
        state.localData = res.data;
        if (added?.channelId) {
          state.localData = await window.clearTube.local.toggleChannelInTab(state.libActiveTab, added.channelId);
        }
        renderSidebarChannels();
        renderPane('library');
        toast(`Added ${added?.name || 'channel'} to tab!`);
        refreshLocalFeed(true).then(() => renderPane('library'));
      } else toast(res?.error || 'Could not add channel');
    });
    const tf = pane.querySelector('#lib-ctab-filter');
    tf?.addEventListener('input', () => { state.libTabFilter = tf.value; const pos = tf.selectionStart; renderPane('library'); const next = pane.querySelector('#lib-ctab-filter'); if (next) { next.focus(); next.setSelectionRange(pos, pos); } });

    pane.querySelectorAll('[data-open-channel]').forEach((el) => el.addEventListener('click', () => openChannelPage(el.dataset.openChannel)));
    pane.querySelectorAll('[data-open-url]').forEach((el) => el.addEventListener('click', (e) => { if (!e.target.closest('button.mini-rm, [data-queue-add], [data-open-channel]')) playVideo(el.dataset.openUrl); }));
    bindVideoCardInteractions(pane);
    if (state.view === 'library') attachObserversForView('library');
  } else if (name === 'history') {
    pane.innerHTML = renderHistoryView(state.localData, state.historyFilter, state.historyLimit);
    pane.querySelector('#btn-import-history')?.addEventListener('click', () => setImportModalOpen(true));
    pane.querySelector('#btn-history-more')?.addEventListener('click', () => { state.historyLimit += 48; renderPane('history'); });
    pane.querySelector('#btn-clear-history')?.addEventListener('click', async () => { state.localData = await window.clearTube.local.clearHistory(); state.historyLimit = 48; renderPane('history'); toast('History cleared'); });
    const hf = pane.querySelector('#local-history-filter');
    hf?.addEventListener('input', () => { state.historyFilter = hf.value; state.historyLimit = 48; const pos = hf.selectionStart; renderPane('history'); const next = pane.querySelector('#local-history-filter'); if (next) { next.focus(); next.setSelectionRange(pos, pos); } });
    pane.querySelectorAll('[data-open-url]').forEach((el) => el.addEventListener('click', (e) => { if (!e.target.closest('[data-queue-add]')) playVideo(el.dataset.openUrl); }));
    bindVideoCardInteractions(pane);
    if (state.view === 'history') attachObserversForView('history');
  } else if (name === 'playlists') {
    pane.innerHTML = renderPlaylistsView(state.localData, state.plLimits);
    pane.querySelector('#local-create-pl-form')?.addEventListener('submit', async (e) => { e.preventDefault(); const nm = pane.querySelector('#local-pl-name')?.value || ''; state.localData = await window.clearTube.local.createPlaylist(nm); renderPane('playlists'); toast(`Created "${nm}"`); });
    pane.querySelectorAll('[data-add-cur-pl]').forEach((b) => b.addEventListener('click', async () => { const s = state.currentStream; if (!s) return toast('Play a video first'); state.localData = await window.clearTube.local.addToPlaylist(b.dataset.addCurPl, { videoId: s.videoId, title: s.title, channel: s.channel, url: s.url }); renderPane('playlists'); toast('Added to playlist!'); }));
    pane.querySelectorAll('[data-queue-pl]').forEach((b) => b.addEventListener('click', async () => {
      const pl = state.localData.playlists.find((p) => p.id === b.dataset.queuePl);
      if (!pl?.items?.length) return;
      for (const item of pl.items) state.localData = await window.clearTube.local.addToQueue(item, false);
      updateQueuePanel();
      toast(`Queued ${pl.items.length} videos from "${pl.name}"`);
    }));
    pane.querySelectorAll('[data-more-pl]').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.morePl; state.plLimits[id] = (state.plLimits[id] || 24) + 24; renderPane('playlists'); }));
    pane.querySelectorAll('[data-del-pl]').forEach((b) => b.addEventListener('click', async () => { state.localData = await window.clearTube.local.deletePlaylist(b.dataset.delPl); renderPane('playlists'); }));
    pane.querySelectorAll('[data-rm-pl]').forEach((b) => b.addEventListener('click', async (e) => { e.stopPropagation(); state.localData = await window.clearTube.local.removeFromPlaylist(b.dataset.rmPl, b.dataset.rmVid); renderPane('playlists'); }));
    pane.querySelectorAll('[data-open-url]').forEach((el) => el.addEventListener('click', (e) => { if (!e.target.closest('button.mini-rm, [data-queue-add]')) playVideo(el.dataset.openUrl); }));
    bindVideoCardInteractions(pane);
    if (state.view === 'playlists') attachObserversForView('playlists');
  } else if (name === 'downloads') {
    pane.innerHTML = renderDownloadsView(state.downloads, state.dlFilter);
    pane.querySelector('#btn-dl-open-folder')?.addEventListener('click', () => window.clearTube?.downloads.openFolder());
    pane.querySelector('#btn-dl-play-all-audio')?.addEventListener('click', () => {
      const tracks = (state.downloads.items || []).filter((i) => i.kind === 'audio').map((i) => ({
        videoId: i.videoId,
        title: i.title,
        artist: i.artist || i.channel || 'Offline',
        duration: i.duration,
        thumbnail: i.thumbUrl || i.thumbnail,
        fileUrl: i.fileUrl,
        isOffline: true
      }));
      if (tracks.length && music) {
        showPane('music');
        music.playTrack(tracks[0], tracks, false);
      }
    });
    pane.querySelectorAll('[data-dl-filter]').forEach((b) => b.addEventListener('click', () => { state.dlFilter = b.dataset.dlFilter; renderPane('downloads'); }));
    pane.querySelectorAll('[data-dl-cancel]').forEach((b) => b.addEventListener('click', async () => { state.downloads = await window.clearTube.downloads.cancel(b.dataset.dlCancel); renderPane('downloads'); }));
    pane.querySelectorAll('[data-dl-del]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      state.downloads = await window.clearTube.downloads.remove(b.dataset.dlDel);
      renderPane('downloads');
      toast('Deleted offline file');
    }));
    pane.querySelectorAll('[data-dl-export]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const r = await window.clearTube.downloads.exportCopy(b.dataset.dlExport);
      if (r?.ok) toast('Exported copy!');
    }));
    pane.querySelectorAll('[data-dl-play]').forEach((card) => card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const item = (state.downloads.items || []).find((i) => i.id === card.dataset.dlPlay);
      if (!item) return;
      if (item.kind === 'audio' && music) {
        showPane('music');
        const allOfflineAudio = (state.downloads.items || []).filter((i) => i.kind === 'audio').map((i) => ({
          videoId: i.videoId,
          title: i.title,
          artist: i.artist || i.channel || 'Offline',
          duration: i.duration,
          thumbnail: i.thumbUrl || i.thumbnail,
          fileUrl: i.fileUrl,
          isOffline: true
        }));
        const target = allOfflineAudio.find((t) => t.videoId === item.videoId) || allOfflineAudio[0];
        music.playTrack(target, allOfflineAudio, false);
      } else {
        playVideo(item.videoId, item.title);
      }
    }));
  } else if (name === 'updates') {
    const info = state.updateInfo;
    const hasUpd = Boolean(info?.hasUpdate);
    const localVer = state.localVersion || info?.localVersion || '2.8.10';
    const latestVer = info?.latestVersion || localVer;
    const badgeCls = state.updateChecking ? '' : hasUpd ? 'new' : info?.ok === false ? 'err' : 'ok';
    const badgeTxt = state.updateChecking
      ? 'Checking...'
      : hasUpd
        ? `Update Ready · v${latestVer}`
        : info?.ok === false
          ? 'Check Failed'
          : `Up to date · v${localVer}`;
    const installKind = state.isPortable ? 'Windows Portable (.exe)' : 'Windows Installer (Setup)';
    const urls = info?.urls || {
      windowsSetup: 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Setup.exe',
      windowsPortable: 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Windows-Portable.exe',
      android: 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Android.apk',
      googleTv: 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-GoogleTV.apk',
      firestick: 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-Firestick.apk',
      ios: 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/ClearTube-iOS-Unsigned.ipa',
      releases: 'https://github.com/kraken0200/cleartube-android/releases/tag/android-latest'
    };
    const checkedLabel = info?.checkedAt
      ? `Last checked ${new Date(info.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : 'Not checked yet this session';
    pane.innerHTML = `
      <div class="upd-page">
        <section class="upd-hero ${hasUpd ? '' : 'ok'}">
          <div>
            <div style="font-size:0.72rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${hasUpd ? 'var(--ct-accent)' : '#4ade80'}">ClearTube Desktop · Auto-Updater</div>
            <h1 style="margin:6px 0 4px;font-size:1.55rem;font-weight:800">${hasUpd ? `ClearTube v${escapeHtml(latestVer)} is Available` : 'ClearTube Updates'}</h1>
            <p style="margin:0;font-size:0.88rem;color:var(--ct-text-muted)">Installed: <strong>v${escapeHtml(localVer)}</strong> (${escapeHtml(installKind)}) · ${escapeHtml(checkedLabel)}</p>
          </div>
          <span class="upd-badge ${badgeCls}">${escapeHtml(badgeTxt)}</span>
        </section>

        <section class="upd-card">
          <h3>Update Status</h3>
          <div class="upd-progress-bar"><div class="upd-progress-fill" id="pc-upd-fill" style="width:${Math.max(0, state.updatePct)}%"></div></div>
          <div id="pc-upd-status" style="font-size:0.82rem;color:var(--ct-text-muted)">${escapeHtml(state.updateStatus || (hasUpd ? `Ready to download and install v${latestVer}.` : 'You are running the latest version of ClearTube Desktop.'))}</div>
          <div class="upd-actions">
            <button type="button" class="upd-btn primary" id="pc-upd-install" ${state.updateDownloading || !hasUpd ? 'disabled' : ''}>${state.updateDownloading ? `Downloading... ${state.updatePct}%` : hasUpd ? `Download & Install v${escapeHtml(latestVer)}` : 'No Update Needed'}</button>
            <button type="button" class="upd-btn" id="pc-upd-check" ${state.updateChecking || state.updateDownloading ? 'disabled' : ''}>${state.updateChecking ? 'Checking...' : 'Check for Updates'}</button>
            <button type="button" class="upd-btn" id="pc-upd-releases">Open GitHub Releases</button>
          </div>
          <div class="toggle-row" style="margin-top:6px;padding-top:10px;border-top:1px solid var(--ct-border)">
            <div class="toggle-text">
              <span class="toggle-label">Auto-check for updates on startup</span>
              <span class="toggle-desc">Checks GitHub Releases silently when ClearTube opens and notifies you if a newer build is ready.</span>
            </div>
            <button class="switch" type="button" role="switch" id="pc-upd-autotoggle" aria-checked="${state.settings.autoCheckUpdates !== false}"></button>
          </div>
        </section>

        <section class="upd-card">
          <h3>All ClearTube Platforms</h3>
          <div class="upd-grid">
            <button type="button" class="upd-plat" data-upd-url="${escapeHtml(urls.windowsSetup)}"><strong>Windows Installer</strong><span>Setup.exe · v${escapeHtml(latestVer)}</span></button>
            <button type="button" class="upd-plat" data-upd-url="${escapeHtml(urls.windowsPortable)}"><strong>Windows Portable</strong><span>Portable.exe · v${escapeHtml(latestVer)}</span></button>
            <button type="button" class="upd-plat" data-upd-url="${escapeHtml(urls.android)}"><strong>Android Phone / Tablet</strong><span>APK${info?.androidVersion ? ` · v${escapeHtml(info.androidVersion)}` : ''}</span></button>
            <button type="button" class="upd-plat" data-upd-url="${escapeHtml(urls.googleTv)}"><strong>Google TV / Onn 4K</strong><span>APK${info?.tvVersion ? ` · v${escapeHtml(info.tvVersion)}` : ''}</span></button>
            <button type="button" class="upd-plat" data-upd-url="${escapeHtml(urls.firestick)}"><strong>Amazon Firestick</strong><span>APK${info?.tvVersion ? ` · v${escapeHtml(info.tvVersion)}` : ''}</span></button>
            <button type="button" class="upd-plat" data-upd-url="${escapeHtml(urls.ios)}"><strong>Apple iPhone / iPad</strong><span>Unsigned IPA${info?.iosVersion ? ` · v${escapeHtml(info.iosVersion)}` : ''}</span></button>
          </div>
        </section>

        <section class="upd-card">
          <h3>What's New in ClearTube PC v2.8.10</h3>
          <ul class="upd-list">
            <li>Added a full-page <strong>Updates</strong> center with one-click download &amp; install for both Windows Installer and Portable builds</li>
            <li>Automatic startup update checks with a sidebar notification dot &amp; pop-up prompt</li>
            <li>Fixed accent colorways so button fills, gradients, and glows match your chosen color instead of staying red</li>
            <li>Infinite scrolling on Home, ClearTube Account cloud sync across all devices, and cleaner Settings drawer</li>
          </ul>
        </section>
      </div>
    `;
    pane.querySelector('#pc-upd-check')?.addEventListener('click', () => checkForPcUpdate(false));
    pane.querySelector('#pc-upd-install')?.addEventListener('click', () => startPcUpdateInstall());
    pane.querySelector('#pc-upd-releases')?.addEventListener('click', () => window.clearTube?.app?.openExternal(urls.releases));
    pane.querySelector('#pc-upd-autotoggle')?.addEventListener('click', () => {
      updateSettings({ autoCheckUpdates: state.settings.autoCheckUpdates === false });
      renderPane('updates');
      toast(state.settings.autoCheckUpdates !== false ? 'Auto-check on startup ON' : 'Auto-check on startup OFF');
    });
    pane.querySelectorAll('[data-upd-url]').forEach((b) => b.addEventListener('click', () => {
      window.clearTube?.app?.openExternal(b.dataset.updUrl);
    }));
  }
}

function showPcUpdateBanner() {
  document.getElementById('pc-upd-banner')?.remove();
  if (!state.updateInfo?.hasUpdate || state.updateBannerDismissed) return;
  const ver = state.updateInfo.latestVersion;
  const el = document.createElement('div');
  el.className = 'upd-banner';
  el.id = 'pc-upd-banner';
  el.innerHTML = `
    <div style="font-size:0.68rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:var(--ct-accent)">Update Available</div>
    <h4>ClearTube v${escapeHtml(ver)} is ready</h4>
    <p>You're on v${escapeHtml(state.localVersion)}. Update automatically right from the app.</p>
    <div class="upd-actions">
      <button type="button" class="upd-btn primary" id="pc-updb-now" style="height:32px;padding:0 14px;font-size:0.8rem">Update Now</button>
      <button type="button" class="upd-btn" id="pc-updb-view" style="height:32px;padding:0 12px;font-size:0.8rem">Open Page</button>
      <button type="button" class="upd-btn" id="pc-updb-later" style="height:32px;padding:0 10px;font-size:0.8rem;margin-left:auto">Later</button>
    </div>
  `;
  document.body.appendChild(el);
  el.querySelector('#pc-updb-now')?.addEventListener('click', () => {
    el.remove();
    showPane('updates');
    startPcUpdateInstall();
  });
  el.querySelector('#pc-updb-view')?.addEventListener('click', () => {
    el.remove();
    showPane('updates');
  });
  el.querySelector('#pc-updb-later')?.addEventListener('click', () => {
    state.updateBannerDismissed = true;
    el.remove();
  });
}

async function checkForPcUpdate(silent = false) {
  if (!window.clearTube?.app?.checkUpdate || state.updateChecking) return;
  state.updateChecking = true;
  if (!silent) state.updateStatus = 'Checking GitHub Releases...';
  if (state.view === 'updates') renderPane('updates');
  try {
    const res = await window.clearTube.app.checkUpdate();
    state.updateInfo = res;
    if (res?.localVersion) state.localVersion = res.localVersion;
    state.isPortable = Boolean(res?.isPortable);
    const dot = document.getElementById('nav-upd-dot');
    if (dot) dot.classList.toggle('show', Boolean(res?.hasUpdate));
    if (res?.hasUpdate) {
      state.updateStatus = `Version v${res.latestVersion} is ready to install.`;
      if (silent) showPcUpdateBanner();
      else toast(`Update available: v${res.latestVersion}!`);
    } else if (res?.ok) {
      state.updateStatus = `You're up to date on v${res.localVersion}.`;
      if (!silent) toast(`Up to date (v${res.localVersion})`);
    } else {
      state.updateStatus = res?.error || 'Could not check for updates.';
      if (!silent) toast(state.updateStatus);
    }
  } finally {
    state.updateChecking = false;
    if (state.view === 'updates') renderPane('updates');
  }
}

async function startPcUpdateInstall() {
  if (!window.clearTube?.app?.installUpdate || state.updateDownloading) return;
  state.updateDownloading = true;
  state.updatePct = 0;
  state.updateStatus = 'Starting download...';
  if (state.view === 'updates') renderPane('updates');
  const url = state.isPortable ? state.updateInfo?.portableUrl : state.updateInfo?.setupUrl;
  const res = await window.clearTube.app.installUpdate(url || '');
  if (!res?.ok) {
    state.updateDownloading = false;
    state.updateStatus = res?.error || 'Update failed — try Open GitHub Releases.';
    toast(state.updateStatus);
    if (state.view === 'updates') renderPane('updates');
  }
}

async function refreshLocalFeed(force = false) {
  if (state.feedLoading) return;
  state.feedLoading = true;
  renderPane('subscriptions');
  try { state.localData = await window.clearTube.local.fetchFeed(force); renderSidebarChannels(); backfillSubscriptionAvatars(); }
  finally { state.feedLoading = false; renderPane('subscriptions'); }
}

async function captureScreenshot() {
  const { video } = getMediaEls();
  if (!video || !video.videoWidth) return toast('Start playing a video first');
  const c = document.createElement('canvas');
  c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  const res = await window.clearTube.window.savePng(c.toDataURL('image/png'));
  if (res?.ok) toast('Screenshot saved!');
}

function setSleepTimer(mins) {
  clearInterval(state.sleepTimerId); state.sleepTimerId = null; state.sleepMins = mins;
  const el = document.getElementById('status-sleep');
  if (!mins) { state.sleepEndAt = null; if (el) el.style.display = 'none'; toast('Sleep timer off'); if (state.drawerOpen && state.drawerTab === 'playback') renderDrawer(); return; }
  state.sleepEndAt = Date.now() + mins * 60000;
  toast(`Sleep timer: ${mins} min`);
  const update = () => {
    const rem = Math.max(0, state.sleepEndAt - Date.now());
    if (el) { el.style.display = 'inline-flex'; el.textContent = `Sleep ${formatTime(rem / 1000)}`; }
    if (rem <= 0) { clearInterval(state.sleepTimerId); state.sleepMins = 0; if (el) el.style.display = 'none'; getMediaEls().video?.pause(); toast('Sleep timer paused playback'); }
  };
  update(); state.sleepTimerId = setInterval(update, 1000);
  if (state.drawerOpen && state.drawerTab === 'playback') renderDrawer();
}

function setDrawerOpen(open, tab) {
  state.drawerOpen = open; if (tab) state.drawerTab = tab;
  document.getElementById('drawer')?.classList.toggle('open', open);
  document.getElementById('btn-customize')?.classList.toggle('active', open);
  if (open) renderDrawer();
}

function getStudioHandlers() {
  return {
    update: updateSettings, toast,
    setSpeed: (rate) => { state.speed = rate; const v = getMediaEls().video; if (v) v.playbackRate = rate; const b = document.getElementById('p-speed-btn'); if (b) b.textContent = `${rate}x`; updateSettings({ playbackSpeed: rate }, false); if (state.drawerOpen && state.drawerTab === 'playback') renderDrawer(); toast(`Speed: ${rate}x`); },
    loopAction: (kind) => { const v = getMediaEls().video; if (kind === 'clear') { state.loopA = null; state.loopB = null; toast('Loop cleared'); } else if (v) { if (kind === 'a') { state.loopA = v.currentTime; toast(`Loop A: ${formatTime(state.loopA)}`); } if (kind === 'b') { state.loopB = v.currentTime; toast(`Loop B: ${formatTime(state.loopB)}`); } } if (state.drawerOpen && state.drawerTab === 'playback') renderDrawer(); },
    setSleepTimer, screenshot: captureScreenshot, toggleMini: () => window.clearTube?.window.toggleMini(),
    onSbCategoriesChange: async (cats) => {
      if (!state.currentStream?.videoId || state.currentStream.isLive) return;
      const segs = state.settings.sponsorBlockEnabled ? await window.clearTube.engine.getSponsorSegments(state.currentStream.videoId, cats) : [];
      state.sponsorSegments = Array.isArray(segs) ? segs : [];
      const track = document.querySelector('#scrub-wrap .scrub-track');
      if (track) {
        track.querySelectorAll('.scrub-sponsor').forEach((el) => el.remove());
        const dur = state.currentStream.durationSec || 1;
        for (const seg of state.sponsorSegments) {
          const d = document.createElement('div'); d.className = 'scrub-sponsor'; d.title = seg.label;
          d.style.left = `${Math.max(0, Math.min(100, (seg.start / dur) * 100)).toFixed(2)}%`;
          d.style.width = `${Math.max(0.5, ((seg.end - seg.start) / dur) * 100).toFixed(2)}%`;
          d.style.background = seg.color;
          track.appendChild(d);
        }
      }
      const legend = document.querySelector('#player-shell .sb-legend');
      if (state.sponsorSegments.length) {
        const html = `<span><i class="sb-dot" style="background:#22c55e"></i>Sponsor</span><span><i class="sb-dot" style="background:#f59e0b"></i>Self-Promo</span><span><i class="sb-dot" style="background:#06b6d4"></i>Intro</span><span><i class="sb-dot" style="background:#a855f7"></i>Outro</span><span style="margin-left:auto">${state.sponsorSegments.length} ${state.sponsorSegments.length === 1 ? 'segment' : 'segments'}</span>`;
        if (legend) legend.innerHTML = html;
        else {
          const el = document.createElement('div'); el.className = 'sb-legend'; el.innerHTML = html;
          document.getElementById('player-shell')?.appendChild(el);
        }
      } else legend?.remove();
    },
    updateYtDlp: async () => { if (state.engineInfo.updating) return; state.engineInfo.updating = true; if (state.drawerOpen && state.drawerTab === 'shield') renderDrawer(); toast('Updating yt-dlp...'); const res = await window.clearTube.engine.update(); state.engineInfo.updating = false; if (res?.ok) { state.engineInfo.version = res.version || state.engineInfo.version; toast(`yt-dlp updated (${state.engineInfo.version})`); } else toast(`Update failed: ${res?.error || 'error'}`); applyThemeSettings(state.settings, state.engineInfo); if (state.drawerOpen && state.drawerTab === 'shield') renderDrawer(); },
    clearStreamCache: async () => { await window.clearTube.engine.clearCache(); toast('Cache cleared'); },
    exportProfile: async () => { const r = await window.clearTube.settings.exportProfile(state.settings); if (r?.ok) toast('Profile exported'); },
    importProfile: async () => { const r = await window.clearTube.settings.importProfile(); if (r?.ok && r.settings) { state.settings = { ...DEFAULT_SETTINGS, ...r.settings }; applyThemeSettings(state.settings, state.engineInfo); renderDrawer(); toast('Profile imported'); } },
    resetSettings: async () => { state.settings = { ...DEFAULT_SETTINGS, ...(await window.clearTube.settings.reset()) }; applyThemeSettings(state.settings, state.engineInfo); renderDrawer(); toast('Reset to defaults'); },
    cloudSignIn: async (email, pass) => {
      state.cloudDraftEmail = email; state.cloudError = ''; state.cloudBusy = true; renderDrawer();
      try {
        await cloudSignIn(email, pass);
        state.cloudDraftEmail = '';
        toast('Signed in! Syncing your library...');
        await runPcCloudSync(true);
      } catch (err) { state.cloudError = err?.message || 'Sign in failed.'; }
      finally { state.cloudBusy = false; renderDrawer(); }
    },
    cloudSignUp: async (email, pass) => {
      state.cloudDraftEmail = email; state.cloudError = ''; state.cloudBusy = true; renderDrawer();
      try {
        const r = await cloudSignUp(email, pass);
        if (r.needsConfirm) state.cloudError = r.message;
        else { state.cloudDraftEmail = ''; toast('Account created & signed in!'); await runPcCloudSync(true); }
      } catch (err) { state.cloudError = err?.message || 'Could not create account.'; }
      finally { state.cloudBusy = false; renderDrawer(); }
    },
    cloudSync: () => runPcCloudSync(true),
    cloudToggleAuto: () => {
      const c = getCloudConfig();
      setCloudConfig({ autoSync: !c.autoSync });
      toast(!c.autoSync ? 'Cloud Auto-Sync ON' : 'Cloud Auto-Sync OFF');
      renderDrawer();
    },
    cloudSignOut: async () => {
      await cloudSignOut();
      state.cloudLastSync = '';
      toast('Signed out (local library kept safe).');
      renderDrawer();
    }
  };
}

async function runPcCloudSync(manual = false) {
  if (!getCloudSession()) return;
  state.cloudBusy = true;
  if (state.drawerOpen && state.drawerTab === 'account') renderDrawer();
  try {
    const res = await cloudSyncNow(state.localData || {});
    if (res?.merged && hasBridge && window.clearTube.local?.mergeCloud) {
      const saved = await window.clearTube.local.mergeCloud(res.merged);
      if (saved?.data) state.localData = saved.data;
    }
    state.cloudLastSync = res.syncedAt || '';
    renderSidebarChannels?.();
    renderSidebarTwitch?.();
    if (manual) toast(`Synced with ClearTube Account (${state.cloudLastSync})`);
  } catch (err) {
    if (manual) toast(`Sync failed: ${err?.message || err}`);
  } finally {
    state.cloudBusy = false;
    if (state.drawerOpen && state.drawerTab === 'account') renderDrawer();
  }
}

function renderDrawer() {
  document.querySelectorAll('.drawer-tab').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === state.drawerTab));
  const body = document.getElementById('drawer-body');
  if (body) {
    renderDrawerTab(body, state.drawerTab, state.settings, state.engineInfo, {
      speed: state.speed, loopA: state.loopA, loopB: state.loopB, sleepMins: state.sleepMins,
      cloud: { session: getCloudSession(), config: getCloudConfig(), busy: state.cloudBusy, lastSync: state.cloudLastSync, error: state.cloudError, draftEmail: state.cloudDraftEmail }
    }, getStudioHandlers());
  }
}

function renderPopover() {
  const c = document.getElementById('popover-toggles');
  if (c) renderPopoverToggles(c, state.settings, updateSettings);
  applyThemeSettings(state.settings, state.engineInfo);
}

function getCommands() {
  const cmds = [
    { label: 'Go to Home', group: 'Navigate', ic: 'home', run: () => showPane('home') },
    { label: 'Open YouTube Music (Ad-Free)', group: 'Music', ic: 'music', run: () => { showPane('music'); music?.ensureLoaded(); } },
    { label: 'Import YouTube Music Playlist', group: 'Music', ic: 'upload', run: () => setMusicImportOpen(true) },
    { label: 'Customize YouTube Music', group: 'Music', ic: 'palette', run: () => setDrawerOpen(true, 'music') },
    { label: 'Music: Play / Pause', group: 'Music', ic: 'play', run: () => music?.togglePlay() },
    { label: 'Now Playing', group: 'Navigate', ic: 'playCircle', run: () => showPane('watch') },
    { label: 'Local Subscriptions Feed', group: 'Local', ic: 'layers', run: () => { showPane('subscriptions'); if (state.localData.subscriptions.length && !state.localData.feed.length) refreshLocalFeed(false); } },
    { label: 'Your Library', group: 'Local', ic: 'library', run: () => showPane('library') },
    { label: 'Offline Downloads Library', group: 'Local', ic: 'download', run: () => { showPane('downloads'); renderPane('downloads'); } },
    { label: 'Updates & Auto-Updater', group: 'System', ic: 'reset', run: () => { showPane('updates'); renderPane('updates'); } },
    { label: 'Import YouTube Account (Subs + History)', group: 'Local', ic: 'upload', run: () => setImportModalOpen(true) },
    { label: 'Toggle Audio-Only / Podcast Mode', group: 'Playback', ic: 'headphones', run: () => updateSettings({ audioOnlyMode: !state.settings.audioOnlyMode }, true) },
    { label: 'Toggle Captions (CC)', group: 'Playback', ic: 'captions', run: () => updateSettings({ captionsEnabled: !state.settings.captionsEnabled }, true) },
    { label: 'Toggle Floating Mini-Player', group: 'Window', ic: 'pip', run: () => window.clearTube.window.toggleMini() },
    { label: 'Keyboard Shortcuts (?)', group: 'Help', ic: 'sparkles', run: () => setShortcutsOpen(true) },
    { label: 'Sign In / ClearTube Account', group: 'Account', ic: 'user', run: () => setDrawerOpen(true, 'account') },
    { label: 'Open Settings', group: 'UI', ic: 'settings', run: () => setDrawerOpen(true, 'appearance') }
  ];
  for (const t of THEMES) cmds.push({ label: `Switch Theme → ${t.name}`, group: 'Theme', ic: 'palette', run: () => { updateSettings({ theme: t.id }, true); toast(`Theme: ${t.name}`); } });
  return cmds;
}

function renderPaletteList() {
  const list = document.getElementById('palette-list'); const input = document.getElementById('palette-input');
  if (!list || !input) return;
  const q = input.value.trim().toLowerCase();
  const filtered = getCommands().filter((c) => !q || c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q));
  if (state.paletteIndex >= filtered.length) state.paletteIndex = 0;
  list.innerHTML = filtered.map((c, i) => `<button type="button" class="palette-item ${i === state.paletteIndex ? 'selected' : ''}" data-cmd-idx="${i}"><span class="palette-item-left">${icon(c.ic)}<span>${escapeHtml(c.label)}</span></span><span class="palette-group">${c.group}</span></button>`).join('');
  list.querySelectorAll('[data-cmd-idx]').forEach((b) => b.addEventListener('click', () => { const cmd = filtered[Number(b.dataset.cmdIdx)]; setPaletteOpen(false); cmd?.run(); }));
  state._cmds = filtered;
}

function closeOmniboxDropdown() {
  document.getElementById('omnibox-dropdown')?.classList.remove('open');
}

function setPaletteOpen(open) {
  state.paletteOpen = open; state.paletteIndex = 0;
  document.getElementById('palette-backdrop')?.classList.toggle('open', open);
  if (open) { const i = document.getElementById('palette-input'); if (i) { i.value = ''; renderPaletteList(); setTimeout(() => i.focus(), 20); } }
}

function setImportModalOpen(open) {
  const el = document.getElementById('import-backdrop');
  el?.classList.toggle('open', open); el?.setAttribute('aria-hidden', String(!open));
  const status = document.getElementById('import-modal-status');
  if (open && status) status.textContent = `Current library: ${state.localData.subscriptions.length} channels · ${state.localData.history.length} watched videos`;
}

function setMusicImportOpen(open) {
  const el = document.getElementById('music-import-backdrop');
  el?.classList.toggle('open', open); el?.setAttribute('aria-hidden', String(!open));
  const status = document.getElementById('music-import-status');
  if (open && status) status.textContent = `Current Music playlists: ${(state.localData.musicPlaylists || []).length}`;
  if (open) setTimeout(() => document.getElementById('modal-mpl-url-input')?.focus(), 40);
}

function setShortcutsOpen(open) {
  const el = document.getElementById('shortcuts-backdrop');
  el?.classList.toggle('open', open); el?.setAttribute('aria-hidden', String(!open));
}

function cycleSidebar() {
  const order = ['expanded', 'collapsed', 'hidden'];
  updateSettings({ sidebarMode: order[(order.indexOf(state.settings.sidebarMode) + 1) % order.length] }, true);
}

function hydrateStaticIcons() {
  const map = {
    'btn-sidebar-toggle': 'menu', 'btn-nav-back': 'back', 'btn-nav-forward': 'forward', 'btn-nav-home': 'home', 'btn-nav-reload': 'reload',
    'omnibox-icon': 'search', 'shield-icon': 'shield', 'btn-mini-toggle': 'pip', 'btn-zen-toggle': 'maximize',
    'btn-customize': 'settings', 'win-min': 'winMin', 'win-max': 'winMax', 'win-close': 'close',
    'zen-exit-icon': 'minimize', 'fs-exit-icon': 'minimize', 'mini-expand-icon': 'maximize', 'btn-mini-play': 'play', 'btn-mini-next': 'forward', 'btn-mini-mute': 'volume', 'drawer-title-icon': 'settings',
    'btn-drawer-close': 'close', 'popover-shield-icon': 'shield', 'palette-search-icon': 'search',
    'import-modal-icon': 'upload', 'btn-import-close': 'close',
    'music-import-modal-icon': 'music', 'btn-music-import-close': 'close',
    'shortcuts-modal-icon': 'sparkles', 'btn-shortcuts-close': 'close'
  };
  for (const [id, name] of Object.entries(map)) { const el = document.getElementById(id); if (el) el.innerHTML = icon(name); }
  document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.icon); });
}

function bindChromeEvents() {
  document.getElementById('win-min')?.addEventListener('click', () => window.clearTube?.window.minimize());
  document.getElementById('win-max')?.addEventListener('click', () => window.clearTube?.window.maximizeToggle());
  document.getElementById('win-close')?.addEventListener('click', () => window.clearTube?.window.close());
  document.getElementById('btn-mini-toggle')?.addEventListener('click', () => {
    if (state.isFullscreen) toggleFullscreen(false);
    if (state.currentStream && state.view !== 'watch') showPane('watch');
    syncMiniTitle();
    window.clearTube?.window.toggleMini();
  });
  document.getElementById('btn-fs-exit')?.addEventListener('click', () => toggleFullscreen(false));
  document.getElementById('btn-mini-expand')?.addEventListener('click', () => window.clearTube?.window.toggleMini());
  document.getElementById('btn-mini-play')?.addEventListener('click', togglePlayPause);
  document.getElementById('btn-mini-next')?.addEventListener('click', async () => {
    const n = getNextVideoCandidate();
    if (!n) return;
    if (n.fromQueue) { state.localData = await window.clearTube.local.removeFromQueue(n.item.videoId); updateQueuePanel(); }
    playVideo(n.item.url, n.item.title);
  });
  document.getElementById('btn-mini-mute')?.addEventListener('click', () => {
    document.getElementById('p-mute-btn')?.click();
    const mm = document.getElementById('btn-mini-mute');
    if (mm) mm.innerHTML = icon(state.muted ? 'mute' : 'volume');
  });

  const scrollEl = document.getElementById('stage-scroll');
  const backTop = document.getElementById('btn-back-top');
  scrollEl?.addEventListener('scroll', () => { backTop?.classList.toggle('visible', scrollEl.scrollTop > 700); }, { passive: true });
  backTop?.addEventListener('click', () => scrollEl?.scrollTo({ top: 0, behavior: 'smooth' }));

  document.getElementById('sidebar-ch-filter')?.addEventListener('input', (e) => {
    state.sidebarChFilter = e.target.value;
    renderSidebarChannels();
  });

  window.clearTube?.window.onMaximizedChange((m) => { const b = document.getElementById('win-max'); if (b) b.innerHTML = icon(m ? 'winRestore' : 'winMax'); });
  window.clearTube?.window.onMiniChange((mini) => {
    state.isMini = Boolean(mini);
    document.documentElement.dataset.mini = String(state.isMini);
    if (state.isMini) {
      syncMiniTitle();
      if (state.currentStream && state.view !== 'watch') showPane('watch');
    }
  });
  window.clearTube?.window.onFullscreenChange?.((fs) => syncFullscreenUi(fs));
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && !state.isFullscreen) syncFullscreenUi(false);
  });
  window.clearTube?.window.onMediaKey((key) => {
    const preferMusic = Boolean(music?.isPlaying() || (music?.hasTrack() && (state.view === 'music' || !state.currentStream)));
    if (preferMusic) {
      if (key === 'toggle') music.togglePlay();
      else if (key === 'next') music.nextTrack();
      else if (key === 'prev') music.prevTrack();
      return;
    }
    if (key === 'toggle') togglePlayPause();
    else if (key === 'next') { const n = getNextVideoCandidate(); if (n) playVideo(n.item.url); }
    else if (key === 'prev' && state.localData.history[1]) playVideo(state.localData.history[1].url);
  });

  document.getElementById('btn-sidebar-toggle')?.addEventListener('click', cycleSidebar);
  document.getElementById('btn-brand-home')?.addEventListener('click', () => goHome());
  document.getElementById('btn-nav-home')?.addEventListener('click', () => goHome());
  document.getElementById('btn-nav-back')?.addEventListener('click', () => navigateBack());
  document.getElementById('btn-nav-forward')?.addEventListener('click', () => navigateForward());
  window.addEventListener('mouseup', (e) => {
    if (e.button === 3) { e.preventDefault(); navigateBack(); }
    else if (e.button === 4) { e.preventDefault(); navigateForward(); }
  });
  document.getElementById('btn-nav-reload')?.addEventListener('click', () => {
    if (state.view === 'home') state.searchQuery ? runSearch(state.searchQuery) : loadHomeCategory(state.category);
    else if (state.view === 'channel' && state.activeChannelId) openChannelPage(state.activeChannelId, state.channelTab);
    else if (state.view === 'subscriptions') refreshLocalFeed(true);
    else if (state.view === 'twitch') twitch?.render();
    else if (state.view === 'watch' && state.currentStream) playVideo(state.currentStream.url);
    else renderPane(state.view);
  });

  document.getElementById('omnibox-form')?.addEventListener('submit', (e) => { e.preventDefault(); runSearch(document.getElementById('omnibox-input')?.value || ''); });
  const omniInput = document.getElementById('omnibox-input');
  const omniDrop = document.getElementById('omnibox-dropdown');
  let omniDebounce = null;
  let omniItems = [];
  let omniIdx = -1;

  const paintOmnibox = (query, suggestions = []) => {
    if (!omniDrop) return;
    const hist = state.localData.searchHistory || [];
    const q = String(query || '').trim().toLowerCase();
    const matchedHist = q ? hist.filter((h) => h.toLowerCase().includes(q)).slice(0, 4) : hist.slice(0, 8);
    const seen = new Set(matchedHist.map((h) => h.toLowerCase()));
    const liveSugs = q ? suggestions.filter((s) => !seen.has(s.toLowerCase())).slice(0, 8) : [];
    omniItems = [
      ...matchedHist.map((text) => ({ text, kind: 'history' })),
      ...liveSugs.map((text) => ({ text, kind: 'suggest' }))
    ];
    if (!omniItems.length) {
      omniDrop.classList.remove('open');
      omniDrop.innerHTML = '';
      return;
    }
    const hdr = !q && matchedHist.length
      ? `<div class="omnibox-sug-hdr"><span>Recent Searches</span><button type="button" class="status-link" id="btn-omni-clear-hist" style="font-size:1em">Clear</button></div>`
      : '';
    omniDrop.innerHTML = hdr + omniItems.map((it, i) => `
      <div class="omnibox-sug-row ${i === omniIdx ? 'selected' : ''}" data-omni-idx="${i}">
        ${icon(it.kind === 'history' ? 'clock' : 'search')}
        <span class="omnibox-sug-text">${escapeHtml(it.text)}</span>
        ${it.kind === 'history' ? `<button type="button" class="omnibox-sug-rm" data-omni-rm="${escapeHtml(it.text)}" title="Remove">×</button>` : ''}
      </div>
    `).join('');
    omniDrop.classList.add('open');

    omniDrop.querySelector('#btn-omni-clear-hist')?.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      state.localData = await window.clearTube.local.clearSearchHistory();
      paintOmnibox('', []);
    });
    omniDrop.querySelectorAll('[data-omni-rm]').forEach((b) => b.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      state.localData = await window.clearTube.local.removeSearchHistory(b.dataset.omniRm);
      paintOmnibox(omniInput?.value || '', suggestions);
    }));
    omniDrop.querySelectorAll('[data-omni-idx]').forEach((row) => row.addEventListener('click', () => {
      const pick = omniItems[Number(row.dataset.omniIdx)];
      if (pick) runSearch(pick.text);
    }));
  };

  omniInput?.addEventListener('focus', () => {
    omniIdx = -1;
    const val = omniInput.value.trim();
    if (!val) paintOmnibox('', []);
    else window.clearTube?.engine.getSuggestions(val).then((s) => paintOmnibox(val, s));
  });
  omniInput?.addEventListener('input', () => {
    omniIdx = -1;
    const val = omniInput.value.trim();
    clearTimeout(omniDebounce);
    if (!val) { paintOmnibox('', []); return; }
    paintOmnibox(val, []);
    omniDebounce = setTimeout(async () => {
      if (!hasBridge || !window.clearTube.engine.getSuggestions) return;
      const sugs = await window.clearTube.engine.getSuggestions(val);
      if (omniInput.value.trim() === val) paintOmnibox(val, sugs);
    }, 110);
  });
  omniInput?.addEventListener('keydown', (e) => {
    if (!omniDrop?.classList.contains('open') || !omniItems.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      omniIdx = (omniIdx + 1) % omniItems.length;
      omniDrop.querySelectorAll('.omnibox-sug-row').forEach((r, i) => r.classList.toggle('selected', i === omniIdx));
      if (omniItems[omniIdx]) omniInput.value = omniItems[omniIdx].text;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      omniIdx = (omniIdx - 1 + omniItems.length) % omniItems.length;
      omniDrop.querySelectorAll('.omnibox-sug-row').forEach((r, i) => r.classList.toggle('selected', i === omniIdx));
      if (omniItems[omniIdx]) omniInput.value = omniItems[omniIdx].text;
    } else if (e.key === 'Escape') {
      closeOmniboxDropdown();
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#omnibox-form, #omnibox-dropdown')) closeOmniboxDropdown();
  });
  document.getElementById('btn-shield')?.addEventListener('click', (e) => { e.stopPropagation(); state.popoverOpen = !state.popoverOpen; document.getElementById('shield-popover')?.classList.toggle('open', state.popoverOpen); if (state.popoverOpen) renderPopover(); });
  document.getElementById('popover-btn-update')?.addEventListener('click', () => getStudioHandlers().updateYtDlp());
  document.addEventListener('click', (e) => { if (state.popoverOpen && !e.target.closest('#shield-popover, #btn-shield')) { state.popoverOpen = false; document.getElementById('shield-popover')?.classList.remove('open'); } });

  document.getElementById('btn-zen-toggle')?.addEventListener('click', () => { if (state.isFullscreen) toggleFullscreen(false); updateSettings({ zenMode: !state.settings.zenMode }, true); });
  document.getElementById('btn-zen-exit')?.addEventListener('click', () => updateSettings({ zenMode: false }, true));
  document.getElementById('btn-customize')?.addEventListener('click', () => setDrawerOpen(!state.drawerOpen, getCloudSession() ? state.drawerTab : 'account'));
  document.getElementById('btn-sidebar-customize')?.addEventListener('click', () => setDrawerOpen(true, getCloudSession() ? 'appearance' : 'account'));
  document.getElementById('btn-drawer-close')?.addEventListener('click', () => setDrawerOpen(false));
  document.querySelectorAll('.drawer-tab').forEach((t) => t.addEventListener('click', () => { state.drawerTab = t.dataset.tab; renderDrawer(); }));
  document.querySelectorAll('.sidebar .nav-item[data-view]').forEach((b) => b.addEventListener('click', () => {
    const view = b.dataset.view;
    if (view === 'home') { goHome(); return; }
    showPane(view);
    if (view === 'music') music?.ensureLoaded();
    if (view === 'twitch') twitch?.ensureLoaded();
    if (view === 'updates') renderPane('updates');
    if (view === 'subscriptions' && state.localData.subscriptions.length && !state.localData.feed.length) refreshLocalFeed(false);
  }));

  document.getElementById('status-btn-shortcuts')?.addEventListener('click', () => setShortcutsOpen(true));
  document.getElementById('btn-shortcuts-close')?.addEventListener('click', () => setShortcutsOpen(false));
  document.getElementById('shortcuts-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'shortcuts-backdrop') setShortcutsOpen(false); });

  document.getElementById('status-btn-palette')?.addEventListener('click', () => setPaletteOpen(true));
  document.getElementById('btn-import-close')?.addEventListener('click', () => setImportModalOpen(false));
  document.getElementById('import-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'import-backdrop') setImportModalOpen(false); });
  document.getElementById('btn-open-takeout')?.addEventListener('click', () => window.clearTube?.app.openExternal('https://takeout.google.com/settings/takeout/custom/youtube'));
  document.getElementById('btn-modal-import-subs')?.addEventListener('click', async () => {
    const res = await window.clearTube?.local.importCsv();
    if (res?.ok) { state.localData = res.data; renderSidebarChannels(); renderPane('subscriptions'); backfillSubscriptionAvatars(); toast(`Imported ${res.imported} channels!`); const s = document.getElementById('import-modal-status'); if (s) s.textContent = `Imported ${res.imported} channels! Total: ${state.localData.subscriptions.length}`; refreshLocalFeed(true); }
  });
  document.getElementById('btn-modal-import-hist')?.addEventListener('click', async () => {
    const res = await window.clearTube?.local.importHistory();
    if (res?.ok) { state.localData = res.data; state.historyLimit = 48; renderPane('history'); toast(`Imported ${res.imported} watched videos!`); const s = document.getElementById('import-modal-status'); if (s) s.textContent = `Imported ${res.imported} watched videos! Total: ${state.localData.history.length}`; }
  });

  document.getElementById('btn-music-import-close')?.addEventListener('click', () => setMusicImportOpen(false));
  document.getElementById('music-import-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'music-import-backdrop') setMusicImportOpen(false); });
  document.getElementById('btn-modal-mpl-takeout')?.addEventListener('click', () => window.clearTube?.app.openExternal('https://takeout.google.com/settings/takeout/custom/youtube'));
  document.getElementById('modal-mpl-url-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('modal-mpl-url-input');
    const status = document.getElementById('music-import-status');
    const btn = document.getElementById('btn-modal-mpl-url-submit');
    const url = input?.value?.trim() || '';
    if (!url) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Importing...'; }
    if (status) status.textContent = 'Fetching all songs from playlist...';
    try {
      const res = await window.clearTube?.music.importPlaylist(url);
      if (res?.ok && res.data) {
        state.localData = res.data;
        if (input) input.value = '';
        if (status) status.textContent = `Imported "${res.title}" (${res.count} songs)!`;
        toast(`Imported "${res.title}" (${res.count} songs)!`);
        setMusicImportOpen(false);
        showPane('music');
        music?.openPlaylistsTab();
      } else if (status) {
        status.textContent = res?.error || 'Could not import playlist.';
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Import All'; }
    }
  });
  document.getElementById('btn-modal-mpl-csv')?.addEventListener('click', async () => {
    const status = document.getElementById('music-import-status');
    if (status) status.textContent = 'Reading CSV & fetching song titles...';
    const res = await window.clearTube?.music.importPlaylistCsv();
    if (res?.ok && res.data) {
      state.localData = res.data;
      toast(`Imported ${res.importedPlaylists} playlist(s) (${res.totalTracks} songs)!`);
      setMusicImportOpen(false);
      showPane('music');
      music?.openPlaylistsTab();
    } else if (res?.error && !res.canceled && status) {
      status.textContent = res.error;
    } else if (status) {
      status.textContent = '';
    }
  });

  document.getElementById('palette-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'palette-backdrop') setPaletteOpen(false); });
  document.getElementById('palette-input')?.addEventListener('input', () => { state.paletteIndex = 0; renderPaletteList(); });
  document.getElementById('palette-input')?.addEventListener('keydown', (e) => {
    const cmds = state._cmds || [];
    if (e.key === 'ArrowDown') { e.preventDefault(); state.paletteIndex = (state.paletteIndex + 1) % Math.max(1, cmds.length); renderPaletteList(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); state.paletteIndex = (state.paletteIndex - 1 + cmds.length) % Math.max(1, cmds.length); renderPaletteList(); }
    else if (e.key === 'Enter' && cmds[state.paletteIndex]) { e.preventDefault(); const cmd = cmds[state.paletteIndex]; setPaletteOpen(false); cmd.run(); }
  });

  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const { video } = getMediaEls();

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(!state.paletteOpen); }
    else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); navigateBack(); }
    else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); navigateForward(); }
    else if (e.altKey && e.key === 'Home') { e.preventDefault(); goHome(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); setDrawerOpen(!state.drawerOpen); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); cycleSidebar(); }
    else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); updateSettings({ zenMode: !state.settings.zenMode }, true); }
    else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') { e.preventDefault(); if (state.isFullscreen) toggleFullscreen(false); if (state.currentStream && state.view !== 'watch') showPane('watch'); syncMiniTitle(); window.clearTube?.window.toggleMini(); }
    else if (e.key === '?' && !typing) { setShortcutsOpen(!document.getElementById('shortcuts-backdrop')?.classList.contains('open')); }
    else if (e.key === 'Escape') {
      if (state.isFullscreen || document.fullscreenElement) { e.preventDefault(); toggleFullscreen(false); }
      else if (document.getElementById('music-import-backdrop')?.classList.contains('open')) setMusicImportOpen(false);
      else if (document.getElementById('shortcuts-backdrop')?.classList.contains('open')) setShortcutsOpen(false);
      else if (document.getElementById('import-backdrop')?.classList.contains('open')) setImportModalOpen(false);
      else if (state.paletteOpen) setPaletteOpen(false);
      else if (state.popoverOpen) { state.popoverOpen = false; document.getElementById('shield-popover')?.classList.remove('open'); }
      else if (state.isMini) window.clearTube?.window.toggleMini();
      else if (state.settings.zenMode) updateSettings({ zenMode: false }, true);
      else if (state.drawerOpen) setDrawerOpen(false);
    } else if (!typing && state.view === 'music' && music?.hasTrack()) {
      if (e.code === 'Space') { e.preventDefault(); music.togglePlay(); }
      else if (e.key === 'ArrowRight') { const a = document.getElementById('ct-music-audio'); if (a) a.currentTime += 5; }
      else if (e.key === 'ArrowLeft') { const a = document.getElementById('ct-music-audio'); if (a) a.currentTime -= 5; }
      else if (e.key.toLowerCase() === 'n') music.nextTrack();
      else if (e.key.toLowerCase() === 'p') music.prevTrack();
    } else if (!typing && state.view === 'twitch' && twitch?.getSubView?.() === 'watch') {
      const twv = document.getElementById('tw-video');
      if (twv) {
        const seekTw = (d) => {
          const s0 = twv.seekable?.length ? twv.seekable.start(0) : 0;
          const e0 = twv.seekable?.length ? twv.seekable.end(twv.seekable.length - 1) - 0.5 : (twv.duration || twv.currentTime + 10);
          twv.currentTime = Math.max(s0, Math.min(e0, twv.currentTime + d));
        };
        if (e.code === 'Space' || e.key.toLowerCase() === 'k') { e.preventDefault(); document.getElementById('tw-play-btn')?.click(); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); seekTw(5); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); seekTw(-5); }
        else if (e.key.toLowerCase() === 'l') seekTw(10);
        else if (e.key.toLowerCase() === 'j') seekTw(-10);
        else if (e.key.toLowerCase() === 'm') document.getElementById('tw-mute-btn')?.click();
        else if (e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFullscreen(); }
      }
    } else if (!typing && video && state.view === 'watch') {
      if (e.code === 'Space' || e.key.toLowerCase() === 'k') { e.preventDefault(); togglePlayPause(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); video.currentTime += 5; }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); video.currentTime -= 5; }
      else if (e.key.toLowerCase() === 'l') { video.currentTime += 10; showPlayerOverlayToast('+10s'); }
      else if (e.key.toLowerCase() === 'j') { video.currentTime -= 10; showPlayerOverlayToast('-10s'); }
      else if (e.key.toLowerCase() === 'c') updateSettings({ captionsEnabled: !state.settings.captionsEnabled }, true);
      else if (e.key === ']') getStudioHandlers().setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(state.speed) + 1)]);
      else if (e.key === '[') getStudioHandlers().setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(state.speed) - 1)]);
      else if (e.key.toLowerCase() === 'm') document.getElementById('p-mute-btn')?.click();
      else if (e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFullscreen(); }
    }
  });
}

async function init() {
  hydrateStaticIcons();
  bindChromeEvents();

  if (hasBridge) {
    const [saved, info, localData, ytdlpVer, dlSnap] = await Promise.all([
      window.clearTube.settings.load(),
      window.clearTube.app.getInfo(),
      window.clearTube.local.get(),
      window.clearTube.engine.getVersion(),
      window.clearTube.downloads?.get?.()
    ]);
    state.settings = { ...DEFAULT_SETTINGS, ...saved };
    state.volume = Number.isFinite(state.settings.volume) ? state.settings.volume : 0.85;
    state.muted = Boolean(state.settings.muted);
    state.speed = Number(state.settings.playbackSpeed) || 1;
    if (localData) state.localData = localData;
    if (dlSnap) state.downloads = dlSnap;
    window.clearTube.downloads?.onProgress?.((snap) => {
      if (!snap) return;
      state.downloads = snap;
      if (state.view === 'downloads') renderPane('downloads');
    });
    state.engineInfo.version = ytdlpVer || 'Bundled';
    if (info?.version) {
      state.localVersion = info.version;
      state.isPortable = Boolean(info.isPortable);
      const pill = document.getElementById('titlebar-version-pill');
      if (pill) pill.textContent = `v${info.version}`;
      const ver = document.getElementById('status-version');
      if (ver) ver.textContent = `v${info.version}`;
    }
    window.clearTube.app?.onUpdateProgress?.((p) => {
      if (!p) return;
      if (Number.isFinite(p.pct)) state.updatePct = p.pct;
      if (p.status) state.updateStatus = p.status;
      if (p.error) state.updateDownloading = false;
      const fill = document.getElementById('pc-upd-fill');
      if (fill) fill.style.width = `${Math.max(0, state.updatePct)}%`;
      const st = document.getElementById('pc-upd-status');
      if (st) st.textContent = state.updateStatus;
      const btn = document.getElementById('pc-upd-install');
      if (btn && state.updateDownloading) btn.textContent = `Downloading... ${state.updatePct}%`;
    });
  }

  applyThemeSettings(state.settings, state.engineInfo);
  renderSidebarChannels();

  music = createMusicController({
    getLocalData: () => state.localData,
    setLocalData: (d) => { state.localData = d; },
    getSettings: () => state.settings,
    toast,
    pauseVideoPlayer: () => { const v = getMediaEls().video; if (v && !v.paused) v.pause(); twitch?.pauseTwitch(); },
    showMusicPane: () => showPane('music'),
    getActiveView: () => state.view,
    openImportModal: () => setMusicImportOpen(true),
    openMusicStudio: () => setDrawerOpen(true, 'music')
  });
  music.init();

  twitch = createTwitchController({
    getLocalData: () => state.localData,
    setLocalData: (d) => { state.localData = d; },
    getSettings: () => state.settings,
    updateSettings,
    toast,
    showTwitchPane: () => showPane('twitch'),
    goHome,
    getActiveView: () => state.view,
    pauseVideoPlayer: () => { const v = getMediaEls().video; if (v && !v.paused) v.pause(); },
    pauseMusicPlayer: () => music?.pauseMusic(),
    toggleFullscreen,
    getIsFullscreen: () => state.isFullscreen,
    getIsMini: () => state.isMini,
    onFollowsChange: renderSidebarTwitch
  });
  twitch.init();
  renderSidebarTwitch();

  renderPane('home'); renderPane('watch'); renderPane('subscriptions');
  renderPane('library'); renderPane('history'); renderPane('playlists'); renderPane('downloads'); renderPane('updates');

  const start = state.settings.startPage === 'subscriptions' || state.settings.startPage === 'library' ? state.settings.startPage : 'home';
  state.history = [makeHistoryEntry(start)];
  state.historyIndex = 0;
  showPane(start, false);

  loadHomeCategory('All', true);
  backfillSubscriptionAvatars();
  if (getCloudConfig().autoSync && getCloudSession()) setTimeout(() => runPcCloudSync(false), 2200);
  if (state.settings.autoCheckUpdates !== false) setTimeout(() => checkForPcUpdate(true), 2500);
}

init();
