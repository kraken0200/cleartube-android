import {
  ytSearch, ytSuggest, ytGetStream, ytGetAudioUrl, getSponsorSegments,
  getRecommendedQueries, ytmSearch, twitchBrowse, twitchGetStream,
  twitchCheckFollowedLive, stripTwitchAdLines, syncAdblockRules, getAdblockRulesVersion, fmtTime
} from './api.js';
import { installSpatialNav, setFocus, focusFirst, getFocused } from './spatial-nav.js';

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

const ICONS = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="7 5 19 12 7 19 7 5"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z"/><polyline points="9 12 11 14 15 10"/></svg>',
  vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>',
  mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>',
  rew: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="11 19 2 12 11 5 11 19"/><polygon points="22 19 13 12 22 5 22 19"/></svg>',
  fwd: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/></svg>'
};

const SB_COLORS = { sponsor: '#22c55e', selfpromo: '#f59e0b', intro: '#06b6d4', outro: '#a855f7' };

const defaultStore = {
  theme: 'obsidian', ecoMode: false, sponsorBlock: true, showChat: true,
  history: [], searchHistory: [], watchLater: [], likedSongs: [], musicHistory: [], twitchFollows: []
};
let store = (() => {
  try { return { ...defaultStore, ...JSON.parse(localStorage.getItem(STORE_KEY) || '{}') }; }
  catch { return { ...defaultStore }; }
})();
const saveStore = () => localStorage.setItem(STORE_KEY, JSON.stringify(store));

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const avHtml = (src, name, isTw = false) => {
  const ch = esc((name || 'C').trim().charAt(0).toUpperCase());
  return `<span class="tv-av ${isTw ? 'tw' : ''}">${ch}${src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">` : ''}</span>`;
};

const state = {
  tab: 'home', tabStack: [], homeCat: 'All', homeVideos: [], homeRecs: { personalized: false, basis: [] },
  searchQuery: '', searchResults: [], searchSugs: [], shortsVideos: [],
  musicQuery: '', musicTab: 'search', musicTracks: [], musicQueue: [], musicIdx: -1, musicCur: null,
  twTab: 'browse', twGame: '', twStreams: [], twCats: [], twFollowStatuses: {},
  twNextCatIdx: 0, twHasMore: true, twLoadingMore: false, twLoaded: false,
  watchOpen: false, watchSource: 'yt', watchItem: null, watchQIdx: 0,
  hudVisible: true, chatOpen: true, adsStripped: 0,
  updateInfo: null, updatePct: -1, updateStatus: ''
};

const UPDATE_MANIFEST_URL = 'https://github.com/kraken0200/cleartube-android/releases/download/android-latest/version.json';

async function checkForUpdate(silent = true) {
  const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
  try {
    const res = await fetch(`${UPDATE_MANIFEST_URL}?t=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remote = await res.json();
    let localCode = 0;
    let localName = '1.2.0';
    if (plugin?.getAppVersion) {
      const lv = await plugin.getAppVersion();
      localCode = Number(lv?.versionCode) || 0;
      localName = lv?.versionName || localName;
    }
    const remoteCode = Number(remote?.tvVersionCode) || 0;
    if (remoteCode > localCode && remote?.googleTvUrl) {
      state.updateInfo = { version: remote.tvVersion || 'new', versionCode: remoteCode, url: remote.googleTvUrl, notes: remote.notes || '' };
      state.updateStatus = `Update available: v${state.updateInfo.version}`;
      toast(`New ClearTube TV v${state.updateInfo.version} available! Open Library to update.`);
    } else {
      state.updateInfo = null;
      state.updateStatus = `Up to date (v${localName})`;
      if (!silent) toast(`You're up to date (v${localName})!`);
    }
  } catch {
    if (!silent) toast('Could not check updates right now');
  }
  if (state.tab === 'library') renderLibrary();
}

async function installAvailableUpdate() {
  const plugin = window.Capacitor?.Plugins?.ClearTubeUpdater;
  const info = state.updateInfo;
  if (!info?.url) return checkForUpdate(false);
  if (!plugin?.downloadAndInstall) {
    toast('Updater requires the installed APK');
    return;
  }
  state.updatePct = 0;
  state.updateStatus = 'Downloading update... 0%';
  if (state.tab === 'library') renderLibrary();
  try {
    const listener = await plugin.addListener?.('updateProgress', (ev) => {
      state.updatePct = Number(ev?.percent) || 0;
      state.updateStatus = `Downloading update... ${state.updatePct}%`;
      const btn = document.getElementById('tvl-update');
      if (btn) btn.textContent = state.updateStatus;
    });
    const r = await plugin.downloadAndInstall({ url: info.url });
    listener?.remove?.();
    if (r?.needsPermission) {
      state.updatePct = -1;
      state.updateStatus = r.message || 'Allow unknown apps, then tap Update again.';
      toast(state.updateStatus);
    } else {
      state.updatePct = 100;
      state.updateStatus = 'Opening Android installer...';
      toast('Tap Install to finish updating!');
    }
  } catch (e) {
    state.updatePct = -1;
    state.updateStatus = `Update error: ${e?.message || e}`;
    toast(state.updateStatus);
  }
  if (state.tab === 'library') renderLibrary();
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
function applyTheme() {
  document.documentElement.dataset.theme = store.theme || 'obsidian';
  document.documentElement.dataset.eco = String(Boolean(store.ecoMode));
}
function hideBrokenImgs(root) {
  root.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => { img.style.display = 'none'; }, { once: true }));
}

function renderSidebarTwitch() {
  const wrap = document.getElementById('sb-tw-wrap');
  const list = document.getElementById('sb-tw-list');
  if (!wrap || !list) return;
  wrap.style.display = store.twitchFollows.length ? 'flex' : 'none';
  list.innerHTML = store.twitchFollows.slice(0, 20).map((f) => `
    <button type="button" class="sb-tw-item tv-focusable" data-sbtw="${esc(f.login)}">
      ${avHtml(f.avatar, f.displayName, true)}
      <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(f.displayName)}</span>
    </button>`).join('');
  hideBrokenImgs(list);
  list.querySelectorAll('[data-sbtw]').forEach((b) => b.onclick = () => openTwitchStream(b.dataset.sbtw));
}

function switchTab(tab, focusContent = false, push = true) {
  if (push && state.tab !== tab) state.tabStack.push(state.tab);
  state.tab = tab;
  document.querySelectorAll('.view-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${tab}`));
  document.querySelectorAll('.sidebar .nav-item[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.getElementById('tv-stage-scroll').scrollTop = 0;
  const backBtn = document.getElementById('tb-back');
  if (backBtn) backBtn.disabled = state.tabStack.length === 0 && !state.watchOpen;

  if (tab === 'shorts' && !state.shortsVideos.length) loadShorts();
  if (tab === 'music' && !state.musicTracks.length) loadMusic('popular music hits');
  if (tab === 'twitch' && !state.twLoaded) loadTwitch('');
  if (tab === 'search') renderSearch();
  if (tab === 'library') renderLibrary();

  const pill = document.getElementById('tv-music-pill');
  if (pill) pill.style.display = state.musicCur && tab !== 'music' && !state.watchOpen ? 'flex' : 'none';
  if (focusContent) setTimeout(() => focusFirst(document.getElementById(`pane-${tab}`)), 50);
}

// ---------------- HOME ----------------
function ytCardHtml(v) {
  return `
    <button type="button" class="video-card tv-focusable" data-yt-play="${esc(v.videoId)}" data-yt-t="${esc(v.title)}" data-yt-c="${esc(v.channel)}">
      <div class="thumb">
        <img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async">
        <div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div>
        ${v.duration ? `<span class="thumb-badge ${v.isLive ? 'live-pill' : ''}">${esc(v.duration)}</span>` : ''}
      </div>
      <div class="video-info">
        ${avHtml(v.avatar, v.channel)}
        <div style="min-width:0;flex:1">
          <h3 class="video-title">${esc(v.title)}</h3>
          <div class="video-meta">${esc(v.channel)}${v.views ? ` · ${esc(v.views)}` : ''}</div>
        </div>
      </div>
    </button>`;
}

function renderHome() {
  const pane = document.getElementById('pane-home');
  const rec = state.homeRecs;
  pane.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="hero-eyebrow">ClearTube TV · Ad-Free · Google TV &amp; Firestick</div>
        <h1>${rec.personalized ? 'Recommended For You' : 'Welcome to ClearTube'}</h1>
        <p>${rec.personalized ? `Tailored locally from ${esc(rec.basis.join(', '))} — zero tracking, zero ads.` : 'Same sleek ClearTube experience on your big screen — D-Pad remote ready.'}</p>
      </div>
      <span class="remote-pill">D-Pad Move · OK Play · Back Exit</span>
    </section>
    <div class="chips-row">
      ${YT_CATS.map((c) => `<button type="button" class="chip tv-focusable ${state.homeCat === c ? 'active' : ''}" data-cat="${c}">${c === 'All' && rec.personalized ? 'For You' : c}</button>`).join('')}
      ${(rec.basis || []).map((b) => `<button type="button" class="chip dashed tv-focusable" data-hq="${esc(b)}">${esc(b)}</button>`).join('')}
    </div>
    ${state.homeVideos.length ? `<div class="video-grid">${state.homeVideos.map(ytCardHtml).join('')}</div>` : `<div class="tv-loading"><div class="tv-spinner"></div>Loading ad-free videos...</div>`}
  `;
  hideBrokenImgs(pane);
  pane.querySelectorAll('[data-cat]').forEach((b) => b.onclick = () => loadHome(b.dataset.cat));
  pane.querySelectorAll('[data-hq]').forEach((b) => b.onclick = () => { switchTab('search'); runTvSearch(b.dataset.hq); });
  pane.querySelectorAll('[data-yt-play]').forEach((el) => el.onclick = () => openYtVideo(el.dataset.ytPlay, el.dataset.ytT, el.dataset.ytC));
}

async function loadHome(cat = 'All') {
  state.homeCat = cat;
  state.homeRecs = getRecommendedQueries(store);
  state.homeVideos = [];
  renderHome();
  try {
    const q = cat === 'All' ? state.homeRecs.queries[0] : cat === 'Live' ? 'live stream now' : `${cat} videos`;
    state.homeVideos = await ytSearch(q, { type: cat === 'Live' ? 'live' : 'all', limit: 24 });
  } catch (e) { toast(`Feed error: ${e.message}`); }
  renderHome();
  if (state.tab === 'home' && !state.watchOpen) setTimeout(() => focusFirst(document.querySelector('#pane-home .video-grid') || document.getElementById('pane-home')), 40);
}

// ---------------- SEARCH ----------------
function renderSearch() {
  const pane = document.getElementById('pane-search');
  pane.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="hero-eyebrow">ClearTube Search</div>
        <h1>Search YouTube, Music &amp; Twitch</h1>
        <p>Press OK on the search box for your TV keyboard, or pick a quick chip below.</p>
      </div>
    </section>
    <form class="tv-search-row" id="tv-search-form">
      <input type="text" class="tv-input tv-focusable" id="tv-search-input" placeholder="Search videos, music, or twitch.tv/..." value="${esc(state.searchQuery)}">
      <button type="submit" class="chip primary tv-focusable" style="height:46px;padding:0 24px">Search</button>
    </form>
    ${store.searchHistory.length ? `<div class="tv-sec-title">Recent Searches</div><div class="chips-row">${store.searchHistory.slice(0, 8).map((s) => `<button type="button" class="chip tv-focusable" data-sq="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
    <div class="tv-sec-title">Quick Picks</div>
    <div class="chips-row">${QUICK_SEARCHES.map((s) => `<button type="button" class="chip dashed tv-focusable" data-sq="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    ${state.searchResults.length ? `<div class="tv-sec-title">Results (${state.searchResults.length})</div><div class="video-grid">${state.searchResults.map(ytCardHtml).join('')}</div>` : ''}
  `;
  hideBrokenImgs(pane);
  const inp = pane.querySelector('#tv-search-input');
  pane.querySelector('#tv-search-form')?.addEventListener('submit', (e) => { e.preventDefault(); runTvSearch(inp.value); });
  pane.querySelectorAll('[data-sq]').forEach((b) => b.onclick = () => runTvSearch(b.dataset.sq));
  pane.querySelectorAll('[data-yt-play]').forEach((el) => el.onclick = () => openYtVideo(el.dataset.ytPlay, el.dataset.ytT, el.dataset.ytC));
}

async function runTvSearch(query) {
  const q = String(query || '').trim();
  if (!q) return;
  if (/twitch\.tv\//i.test(q)) { openTwitchStream(q); return; }
  state.searchQuery = q;
  store.searchHistory = [q, ...store.searchHistory.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12);
  saveStore();
  try { state.searchResults = await ytSearch(q, { limit: 24 }); } catch (e) { toast(e.message); }
  renderSearch();
  setTimeout(() => focusFirst(document.querySelector('#pane-search .video-grid') || document.getElementById('pane-search')), 50);
}

// ---------------- SHORTS ----------------
async function loadShorts() {
  const pane = document.getElementById('pane-shorts');
  pane.innerHTML = `<div class="tv-loading"><div class="tv-spinner"></div>Loading Shorts...</div>`;
  try {
    const rec = getRecommendedQueries(store);
    state.shortsVideos = await ytSearch(rec.personalized ? `${rec.basis[0]} shorts` : 'youtube shorts viral', { type: 'short', limit: 20 });
    pane.innerHTML = `<div class="tv-sec-title" style="margin-top:0">Shorts</div><div class="tv-shorts-grid">${state.shortsVideos.map((v) => `
      <button type="button" class="tv-short-card tv-focusable" data-yt-play="${esc(v.videoId)}" data-yt-t="${esc(v.title)}">
        <img src="${esc(v.thumbnail)}" alt="" loading="lazy" decoding="async">
        <div class="tv-short-cap">${esc(v.title)}</div>
      </button>`).join('')}</div>`;
    pane.querySelectorAll('[data-yt-play]').forEach((el) => el.onclick = () => openYtVideo(el.dataset.ytPlay, el.dataset.ytT, 'Shorts'));
  } catch (e) { pane.innerHTML = `<div class="tv-loading">${esc(e.message)}</div>`; }
}

// ---------------- MUSIC ----------------
function renderMusic() {
  const pane = document.getElementById('pane-music');
  const mTab = state.musicTab || 'search';
  const audio = document.getElementById('tv-audio-el');
  const list = mTab === 'liked' ? store.likedSongs : mTab === 'history' ? store.musicHistory : state.musicTracks;
  pane.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="hero-eyebrow">ClearTube Music · All Versions · Ad-Free</div>
        <h1>YouTube Music TV</h1>
        <p>Every version: Original, Ultimate, Slowed + Reverb, Sped Up, Instrumental &amp; Remix.</p>
      </div>
    </section>
    <div class="chips-row">
      <button type="button" class="chip tv-focusable ${mTab === 'search' ? 'active' : ''}" data-mt="search">Search</button>
      ${state.musicCur ? `<button type="button" class="chip tv-focusable ${mTab === 'now' ? 'active' : ''}" data-mt="now">Now Playing</button>` : ''}
      <button type="button" class="chip tv-focusable ${mTab === 'liked' ? 'active' : ''}" data-mt="liked">Liked (${store.likedSongs.length})</button>
      <button type="button" class="chip tv-focusable ${mTab === 'history' ? 'active' : ''}" data-mt="history">History (${store.musicHistory.length})</button>
    </div>
    ${mTab === 'now' && state.musicCur ? `
      <div class="tv-now-panel">
        <img src="${esc(state.musicCur.thumbnail)}" alt="" class="tv-now-art">
        <div style="flex:1;min-width:0">
          <h2 style="margin:0 0 6px;font-size:1.5rem">${esc(state.musicCur.title)}</h2>
          <div style="font-size:0.95rem;color:var(--ct-text-muted);margin-bottom:16px">${esc(state.musicCur.artist)}</div>
          <div class="chips-row" style="margin-bottom:0">
            <button type="button" class="chip tv-focusable" id="tvm-prev">⏮ Prev</button>
            <button type="button" class="chip primary tv-focusable" id="tvm-play">${audio?.paused ? '▶ Play' : '⏸ Pause'}</button>
            <button type="button" class="chip tv-focusable" id="tvm-next">⏭ Next</button>
            <button type="button" class="chip tv-focusable" id="tvm-like">${store.likedSongs.some((s) => s.videoId === state.musicCur.videoId) ? '♥ Liked' : '♡ Like'}</button>
          </div>
        </div>
      </div>` : ''}
    ${mTab === 'search' ? `
      <form class="tv-search-row" id="tvm-form">
        <input type="text" class="tv-input tv-focusable" id="tvm-input" placeholder="Search song, artist, or slowed + reverb..." value="${esc(state.musicQuery)}">
        <button type="submit" class="chip primary tv-focusable" style="height:46px;padding:0 24px">Search</button>
      </form>
      <div class="chips-row">${MUSIC_EDITIONS.map((e) => `<button type="button" class="chip dashed tv-focusable" data-med="${esc(e)}">+ ${esc(e)}</button>`).join('')}</div>` : ''}
    <div class="tv-track-list">${list.map((t, i) => `
      <button type="button" class="tv-track-row tv-focusable" data-mi="${i}">
        <img src="${esc(t.thumbnail)}" alt="" loading="lazy" decoding="async">
        <div style="flex:1;min-width:0"><div class="tv-track-title">${esc(t.title)}</div><div class="tv-track-sub">${esc(t.artist)}</div></div>
      </button>`).join('')}</div>
  `;
  pane.querySelectorAll('[data-mt]').forEach((b) => b.onclick = () => { state.musicTab = b.dataset.mt; renderMusic(); });
  pane.querySelector('#tvm-form')?.addEventListener('submit', (e) => { e.preventDefault(); loadMusic(pane.querySelector('#tvm-input').value); });
  pane.querySelectorAll('[data-med]').forEach((b) => b.onclick = () => loadMusic(`${state.musicQuery || 'Playboi Carti'} ${b.dataset.med}`));
  pane.querySelectorAll('[data-mi]').forEach((b) => b.onclick = () => playMusic(list, Number(b.dataset.mi)));
  pane.querySelector('#tvm-play')?.addEventListener('click', () => { if (audio.paused) audio.play().catch(() => {}); else audio.pause(); renderMusic(); });
  pane.querySelector('#tvm-next')?.addEventListener('click', () => playMusic(state.musicQueue, (state.musicIdx + 1) % state.musicQueue.length));
  pane.querySelector('#tvm-prev')?.addEventListener('click', () => playMusic(state.musicQueue, (state.musicIdx - 1 + state.musicQueue.length) % state.musicQueue.length));
  pane.querySelector('#tvm-like')?.addEventListener('click', () => {
    const tr = state.musicCur;
    const exists = store.likedSongs.some((s) => s.videoId === tr.videoId);
    store.likedSongs = exists ? store.likedSongs.filter((s) => s.videoId !== tr.videoId) : [tr, ...store.likedSongs];
    saveStore(); renderMusic();
  });
}

async function loadMusic(q) {
  state.musicQuery = q || 'popular music hits';
  state.musicTab = 'search';
  try { state.musicTracks = await ytmSearch(state.musicQuery); } catch (e) { toast(e.message); }
  renderMusic();
}
async function playMusic(queue, idx) {
  const tr = queue[idx]; if (!tr) return;
  state.musicQueue = queue; state.musicIdx = idx; state.musicCur = tr; state.musicTab = 'now';
  store.musicHistory = [tr, ...store.musicHistory.filter((h) => h.videoId !== tr.videoId)].slice(0, 60); saveStore();
  document.getElementById('tmp-art').src = tr.thumbnail;
  document.getElementById('tmp-title').textContent = tr.title;
  document.getElementById('tmp-artist').textContent = tr.artist;
  const audio = document.getElementById('tv-audio-el');
  try {
    const url = await ytGetAudioUrl(tr.videoId);
    if (!url) throw new Error('Audio unavailable');
    audio.src = url; await audio.play(); toast(`Playing: ${tr.title}`);
  } catch (e) { toast(e.message); }
  if (state.tab === 'music') renderMusic();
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
  return `
    <div style="display:flex;flex-direction:column;gap:4px">
      <button type="button" class="video-card tw-card tv-focusable" data-tw-play="${esc(s.login)}">
        <div class="thumb">
          <img src="${esc(s.thumbnail)}" alt="" loading="lazy" decoding="async">
          <div class="thumb-play-hover"><div class="thumb-play-circle">${ICONS.play}</div></div>
          <span class="thumb-badge live-pill">LIVE</span>
        </div>
        <div class="video-info">
          ${avHtml(s.avatar, s.displayName, true)}
          <div style="min-width:0;flex:1">
            <h3 class="video-title">${esc(s.title)}</h3>
            <div class="video-meta">${esc(s.displayName)} · ${esc(s.viewersText)}</div>
          </div>
        </div>
      </button>
      <div class="tw-card-foot" style="padding:0 10px">
        ${s.game ? `<span class="tw-game-pill">${esc(s.game)}</span>` : '<span></span>'}
        <button type="button" class="tw-mini-follow tv-focusable ${followed ? 'followed' : ''}" data-tw-f="${esc(s.login)}" data-tw-fn="${esc(s.displayName)}" data-tw-fa="${esc(s.avatar || '')}">${followed ? 'Following ✓' : '+ Follow'}</button>
      </div>
    </div>`;
}

function renderTwitch() {
  const pane = document.getElementById('pane-twitch');
  const isFol = state.twTab === 'following';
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
      </form>
      <div class="tv-track-list">${store.twitchFollows.map((f) => {
        const st = state.twFollowStatuses[f.login.toLowerCase()];
        return `<button type="button" class="tv-track-row tv-focusable" data-tw-play="${esc(f.login)}">
          ${avHtml(st?.avatar || f.avatar, f.displayName, true)}
          <div style="flex:1;min-width:0"><div class="tv-track-title">${esc(f.displayName)} ${st?.isLive ? '<span style="color:#ff6b6b">● LIVE</span>' : ''}</div><div class="tv-track-sub">${st?.isLive ? esc(`${st.game || 'Live'} · ${st.viewersText}`) : `@${esc(f.login)} · Offline`}</div></div>
        </button>`;
      }).join('') || `<div class="tv-loading">Follow any streamer on Browse Live or enter a username above.</div>`}</div>
    ` : `
      ${state.twCats.length ? `<div class="tv-cat-row">${state.twCats.slice(0, 18).map((c) => `
        <button type="button" class="tv-cat-card tv-focusable ${state.twGame === c.name ? 'active' : ''}" data-tw-g="${esc(c.name)}">
          <img src="${esc(c.boxArt)}" alt="" loading="lazy" decoding="async">
          <div class="tv-cat-name">${esc(c.displayName)}</div>
        </button>`).join('')}</div>` : ''}
      <div class="video-grid" id="tv-tw-grid">${state.twStreams.map(twCardHtml).join('')}</div>
      <div style="text-align:center;padding:24px" id="tv-tw-more">
        ${state.twHasMore ? `<button type="button" class="chip tv-focusable" id="tv-tw-more-btn">Load More Streams</button><div id="tv-tw-sentinel" style="height:1px"></div>` : `<span style="color:var(--ct-text-dim)">Loaded ${state.twStreams.length} unique live streams</span>`}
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
  pane.querySelector('#twt-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const login = (pane.querySelector('#twt-add-inp').value || '').trim().replace(/^.*twitch\.tv\//i, '').replace(/^@/, '').split(/[/?#]/)[0].toLowerCase();
    if (/^[a-z0-9_]{2,25}$/.test(login) && !store.twitchFollows.some((f) => f.login === login)) {
      store.twitchFollows.unshift({ login, displayName: login, avatar: '' });
      saveStore(); renderSidebarTwitch(); toast(`Following ${login}!`);
    }
    renderTwitch();
  });
  pane.querySelectorAll('[data-tw-g]').forEach((b) => b.onclick = () => loadTwitch(b.dataset.twG === state.twGame ? '' : b.dataset.twG));
  pane.querySelector('#tv-tw-more-btn')?.addEventListener('click', loadMoreTwitch);
  attachTwObs();
}

function bindTwItems(root) {
  hideBrokenImgs(root);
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
  state.twGame = game; state.twTab = 'browse'; state.twNextCatIdx = 0; state.twHasMore = true;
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
function destroyWatchMedia() {
  clearTimeout(hudTimer);
  if (hls) { try { hls.destroy(); } catch {} hls = null; }
  if (chatWs) { try { chatWs.close(); } catch {} chatWs = null; }
  const v = document.getElementById('tv-video');
  if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} }
}
function closeWatch() {
  destroyWatchMedia(); state.watchOpen = false;
  const ov = document.getElementById('tv-watch-overlay');
  ov.classList.remove('open'); ov.innerHTML = '';
  if (lastFocused) setTimeout(() => setFocus(lastFocused, true), 50);
}
function bumpHud(video) {
  const hud = document.getElementById('tv-hud'); if (!hud) return;
  hud.classList.remove('hidden'); state.hudVisible = true;
  clearTimeout(hudTimer);
  if (video && !video.paused) hudTimer = setTimeout(() => { hud.classList.add('hidden'); state.hudVisible = false; }, 4000);
}

async function openYtVideo(videoId, title = '', channel = '') {
  lastFocused = getFocused(); destroyWatchMedia();
  document.getElementById('tv-audio-el')?.pause();
  state.watchOpen = true; state.watchSource = 'yt';
  const ov = document.getElementById('tv-watch-overlay'); ov.classList.add('open');
  ov.innerHTML = `<div class="tv-player-area" style="display:flex;align-items:center;justify-content:center"><div class="tv-loading"><div class="tv-spinner"></div>Extracting clean ad-free stream...</div></div>`;
  store.history = [{ videoId, title, channel, thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` }, ...store.history.filter((h) => h.videoId !== videoId)].slice(0, 120); saveStore();
  try {
    const [stream, segs] = await Promise.all([ytGetStream(videoId), store.sponsorBlock ? getSponsorSegments(videoId) : Promise.resolve([])]);
    sbSegs = segs || []; sbSkipped = new Set();
    state.watchItem = { ...stream, title: stream.title || title, channel: stream.channel || channel };
    state.watchQIdx = 0; renderWatch();
  } catch (e) { toast(e.message); closeWatch(); }
}

async function openTwitchStream(login) {
  lastFocused = getFocused(); destroyWatchMedia();
  document.getElementById('tv-audio-el')?.pause();
  state.watchOpen = true; state.watchSource = 'twitch'; state.chatOpen = store.showChat;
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

function renderWatch() {
  const ov = document.getElementById('tv-watch-overlay');
  const s = state.watchItem; if (!s) return;
  const isTw = state.watchSource === 'twitch';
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
      ${s.mode === 'embed' ? `<iframe src="${esc(s.embedUrl)}" allowfullscreen allow="autoplay; encrypted-media"></iframe>` : `<video id="tv-video" poster="${esc(s.thumbnail)}" playsinline autoplay></video>`}
      <div class="tv-hud" id="tv-hud">
        <div class="tv-hud-top">
          <div>
            <div class="page-nav-bar">
              <button type="button" class="page-nav-btn tv-focusable" id="tvw-back">${ICONS.back}<span>Back</span></button>
              <button type="button" class="page-nav-btn tv-focusable" id="tvw-home">${ICONS.home}<span>Home</span></button>
              <span class="tw-badge-adfree" id="tv-ad-badge">${ICONS.shield}<span>${isTw ? 'Ad-Free Active' : s.mode === 'embed' ? 'Privacy Embed' : 'Ad-Free Direct'}</span></span>
            </div>
            <h2 class="tv-hud-title">${esc(s.title)}</h2>
            <div class="tv-hud-sub">${esc(isTw ? `${s.displayName} · ${s.viewersText}` : s.channel)}</div>
          </div>
        </div>
        <div class="player-controls">
          ${s.mode !== 'embed' ? `<div class="scrub-track">${sbHtml}<div class="scrub-fill ${isTw ? 'tw' : ''}" id="tv-fill" style="width:${s.isLive ? '100%' : '0%'}"></div><div class="scrub-knob" id="tv-knob" style="left:${s.isLive ? '100%' : '0%'}"></div></div>` : ''}
          <div class="ctrl-row">
            <div class="ctrl-left">
              ${s.mode !== 'embed' ? `
                <button type="button" class="p-btn tv-focusable" id="tvw-play">${ICONS.pause}<span>Pause</span></button>
                <button type="button" class="p-btn tv-focusable" id="tvw-r30">${ICONS.rew}<span>30s</span></button>
                <button type="button" class="p-btn tv-focusable" id="tvw-r10">${ICONS.rew}<span>10s</span></button>
                <button type="button" class="p-btn tv-focusable" id="tvw-f10"><span>10s</span>${ICONS.fwd}</button>
                <button type="button" class="p-btn tv-focusable" id="tvw-mute">${ICONS.vol}</button>
                ${s.isLive ? `<button type="button" class="p-btn live-pill tv-focusable" id="tvw-live">● LIVE</button>` : `<span class="p-time" id="tvw-time">0:00</span>`}
              ` : ''}
            </div>
            <div class="ctrl-right">
              ${isTw ? `<button type="button" class="p-btn ${isFol ? '' : 'tw'} tv-focusable" id="tvw-follow">${isFol ? 'Following ✓' : '+ Follow'}</button>` : ''}
              ${isTw ? `<button type="button" class="p-btn tv-focusable" id="tvw-chat">${state.chatOpen ? 'Hide Chat' : 'Show Chat'}</button>` : ''}
            </div>
          </div>
          ${sbSegs.length ? `<div class="sb-legend"><span><i class="sb-dot" style="background:#22c55e"></i>Sponsor</span><span><i class="sb-dot" style="background:#f59e0b"></i>Self-Promo</span><span><i class="sb-dot" style="background:#06b6d4"></i>Intro</span><span><i class="sb-dot" style="background:#a855f7"></i>Outro</span></div>` : ''}
        </div>
      </div>
    </div>
    ${isTw ? `<aside class="live-chat-panel ${state.chatOpen ? '' : 'collapsed'}" id="tv-chat-panel"><div class="lc-head"><span><span class="live-chat-dot"></span>Twitch Chat</span><span id="tv-chat-status" style="color:var(--ct-text-dim);font-size:0.8rem">Connecting...</span></div><div class="lc-list" id="tv-chat-list"></div></aside>` : ''}
  `;

  ov.querySelector('#tvw-back').onclick = closeWatch;
  ov.querySelector('#tvw-home').onclick = () => { closeWatch(); switchTab('home', true); };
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

  if (s.mode === 'embed' || !activeQ?.videoUrl) { setFocus(ov.querySelector('#tvw-back'), false); return; }

  const video = document.getElementById('tv-video');
  if (activeQ.isHls && window.Hls?.isSupported()) {
    const cfg = store.ecoMode
      ? { enableWorker: true, lowLatencyMode: false, maxBufferLength: 10, maxMaxBufferLength: 18, backBufferLength: 60, maxBufferSize: 16 * 1000 * 1000, capLevelToPlayerSize: true }
      : { enableWorker: true, lowLatencyMode: false, maxBufferLength: 18, maxMaxBufferLength: 36, backBufferLength: 300, maxBufferSize: 35 * 1000 * 1000, capLevelToPlayerSize: true };
    if (isTw && window.Hls.DefaultConfig?.loader) {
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
    hls.on(window.Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
  } else { video.src = activeQ.videoUrl; video.play().catch(() => {}); }

  const sync = () => {
    const pb = document.getElementById('tvw-play');
    if (pb) pb.innerHTML = `${video.paused ? ICONS.play : ICONS.pause}<span>${video.paused ? 'Play' : 'Pause'}</span>`;
    const fill = document.getElementById('tv-fill'), knob = document.getElementById('tv-knob');
    let pct = 100;
    if (s.isLive) {
      const has = video.seekable?.length > 0;
      const st = has ? video.seekable.start(0) : 0, en = has ? video.seekable.end(video.seekable.length - 1) : (video.currentTime || 1);
      pct = Math.max(0, Math.min(100, ((video.currentTime - st) / Math.max(1, en - st)) * 100));
      const lb = document.getElementById('tvw-live'), behind = Math.max(0, en - video.currentTime);
      if (lb) { lb.classList.toggle('behind', behind > 22); lb.textContent = behind > 22 ? `-${fmtTime(behind)} · GO LIVE` : '● LIVE'; }
    } else {
      const d = video.duration || s.durationSec || 1;
      pct = Math.max(0, Math.min(100, (video.currentTime / d) * 100));
      const tm = document.getElementById('tvw-time'); if (tm) tm.textContent = `${fmtTime(video.currentTime)} / ${fmtTime(d)}`;
      if (store.sponsorBlock && !video.paused) {
        for (const seg of sbSegs) {
          if (video.currentTime >= seg.start && video.currentTime < seg.end - 0.5 && !sbSkipped.has(seg.uuid)) {
            sbSkipped.add(seg.uuid); video.currentTime = seg.end; toast(`Skipped ${seg.label}`);
          }
        }
      }
    }
    if (fill) fill.style.width = `${pct}%`;
    if (knob) knob.style.left = `${pct}%`;
  };
  const seekD = (d) => {
    const st = video.seekable?.length ? video.seekable.start(0) : 0;
    const en = video.seekable?.length ? video.seekable.end(video.seekable.length - 1) - 0.5 : (video.duration || video.currentTime + 10);
    video.currentTime = Math.max(st, Math.min(en, video.currentTime + d)); sync(); bumpHud(video);
  };
  video.addEventListener('timeupdate', sync);
  video.addEventListener('play', () => { sync(); bumpHud(video); });
  video.addEventListener('pause', () => { sync(); bumpHud(video); });
  ov.querySelector('#tvw-play').onclick = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); bumpHud(video); };
  ov.querySelector('#tvw-r30').onclick = () => seekD(-30);
  ov.querySelector('#tvw-r10').onclick = () => seekD(-10);
  ov.querySelector('#tvw-f10').onclick = () => seekD(10);
  ov.querySelector('#tvw-mute').onclick = (e) => { video.muted = !video.muted; e.currentTarget.innerHTML = video.muted ? ICONS.mute : ICONS.vol; bumpHud(video); };
  ov.querySelector('#tvw-live')?.addEventListener('click', () => {
    if (video.seekable?.length) { video.currentTime = Math.max(0, video.seekable.end(video.seekable.length - 1) - 1); video.play().catch(() => {}); }
    bumpHud(video);
  });

  if (isTw && state.chatOpen) connectChat(s.login);
  setFocus(ov.querySelector('#tvw-play'), false);
  bumpHud(video);
}

// ---------------- LIBRARY & CUSTOMIZATION STUDIO ----------------
function renderLibrary() {
  const pane = document.getElementById('pane-library');
  pane.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="hero-eyebrow">Customization Studio · Local Mode</div>
        <h1>Themes &amp; Firestick Settings</h1>
        <p>All 6 exact ClearTube Desktop themes + Low-RAM Eco Mode for older Firesticks.</p>
      </div>
    </section>
    <div class="tv-sec-title" style="margin-top:0">Theme Preset</div>
    <div class="chips-row">${THEMES.map((t) => `<button type="button" class="chip tv-focusable ${store.theme === t.id ? 'active' : ''}" data-th="${t.id}">${t.name}</button>`).join('')}</div>
    <div class="tv-sec-title">Engine, Updates &amp; Performance</div>
    <div class="chips-row">
      <button type="button" class="chip tv-focusable ${state.updateInfo ? 'primary' : ''}" id="tvl-update">${state.updateInfo ? `⬇ Update to v${esc(state.updateInfo.version)}` : (esc(state.updateStatus) || 'Check for Updates')}</button>
      <button type="button" class="chip tv-focusable" id="tvl-adblock">Adblock Rules: ${esc(getAdblockRulesVersion())}</button>
      <button type="button" class="chip tv-focusable ${store.ecoMode ? 'primary' : ''}" id="tvl-eco">Firestick Eco / Low-RAM: ${store.ecoMode ? 'ON' : 'OFF'}</button>
      <button type="button" class="chip tv-focusable ${store.sponsorBlock ? 'primary' : ''}" id="tvl-sb">SponsorBlock Auto-Skip: ${store.sponsorBlock ? 'ON' : 'OFF'}</button>
    </div>
    ${store.history.length ? `<div class="tv-sec-title">Watch History (${store.history.length})</div><div class="video-grid">${store.history.slice(0, 8).map(ytCardHtml).join('')}</div>` : ''}
  `;
  pane.querySelectorAll('[data-th]').forEach((b) => b.onclick = () => { store.theme = b.dataset.th; saveStore(); applyTheme(); renderLibrary(); toast(`Theme: ${b.textContent}`); });
  pane.querySelector('#tvl-update').onclick = () => state.updateInfo ? installAvailableUpdate() : checkForUpdate(false);
  pane.querySelector('#tvl-adblock').onclick = async () => {
    const r = await syncAdblockRules();
    toast(r.ok ? `Ad-Blocker rules updated (${r.version})!` : `Rules up to date (${r.version})`);
    renderLibrary();
  };
  pane.querySelector('#tvl-eco').onclick = () => { store.ecoMode = !store.ecoMode; saveStore(); applyTheme(); renderLibrary(); toast(store.ecoMode ? 'Firestick Eco Mode ON (16 MB buffer)' : 'Balanced Mode ON (60fps zero-blur)'); };
  pane.querySelector('#tvl-sb').onclick = () => { store.sponsorBlock = !store.sponsorBlock; saveStore(); renderLibrary(); };
  pane.querySelectorAll('[data-yt-play]').forEach((b) => b.onclick = () => openYtVideo(b.dataset.ytPlay, b.dataset.ytT, b.dataset.ytC));
}

// ---------------- INIT ----------------
function init() {
  applyTheme();
  renderSidebarTwitch();
  document.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => switchTab(b.dataset.tab, true));
  document.getElementById('tb-home').onclick = () => switchTab('home', true);
  document.getElementById('tb-back').onclick = () => {
    if (state.watchOpen) closeWatch();
    else if (state.tabStack.length) switchTab(state.tabStack.pop(), true, false);
    else switchTab('home', true);
  };
  document.getElementById('tv-music-pill').onclick = () => { state.musicTab = 'now'; switchTab('music', true); renderMusic(); };

  installSpatialNav({
    isWatchOpen: () => state.watchOpen,
    onWatchArrow: (key) => {
      const v = document.getElementById('tv-video'); if (!v) return false;
      if (!state.hudVisible) {
        if (key === 'ArrowLeft') { v.currentTime = Math.max(v.seekable?.length ? v.seekable.start(0) : 0, v.currentTime - 10); toast('-10s'); bumpHud(v); return true; }
        if (key === 'ArrowRight') { v.currentTime += 10; toast('+10s'); bumpHud(v); return true; }
        bumpHud(v); setFocus(document.getElementById('tvw-play'), false); return true;
      }
      bumpHud(v); return false;
    },
    onBack: () => {
      if (state.watchOpen) closeWatch();
      else if (state.tabStack.length) switchTab(state.tabStack.pop(), true, false);
      else if (state.tab !== 'home') switchTab('home', true);
      else window.Capacitor?.Plugins?.App?.exitApp?.();
    },
    onMediaKey: (k) => {
      const v = document.getElementById('tv-video'), a = document.getElementById('tv-audio-el');
      if (state.watchOpen && v) {
        if (k === 'MediaPlayPause') v.paused ? v.play() : v.pause();
        else if (k === 'MediaRewind') v.currentTime = Math.max(0, v.currentTime - 10);
        else if (k === 'MediaFastForward') v.currentTime += 10;
        bumpHud(v);
      } else if (a && state.musicCur) {
        if (k === 'MediaPlayPause') a.paused ? a.play() : a.pause();
        else if (k === 'MediaTrackNext') playMusic(state.musicQueue, (state.musicIdx + 1) % state.musicQueue.length);
        else if (k === 'MediaTrackPrevious') playMusic(state.musicQueue, (state.musicIdx - 1 + state.musicQueue.length) % state.musicQueue.length);
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && chatWs) { try { chatWs.close(); } catch {} chatWs = null; }
    else if (!document.hidden && state.watchOpen && state.watchSource === 'twitch' && state.chatOpen && state.watchItem?.login) connectChat(state.watchItem.login);
  });

  if (window.Capacitor?.Plugins?.App?.addListener) {
    window.Capacitor.Plugins.App.addListener('backButton', () => {
      if (state.watchOpen) closeWatch();
      else if (state.tabStack.length) switchTab(state.tabStack.pop(), true, false);
      else if (state.tab !== 'home') switchTab('home', true);
      else window.Capacitor.Plugins.App.exitApp?.();
    });
  }

  loadHome('All');
  setTimeout(() => { checkForUpdate(true); syncAdblockRules(); }, 3500);
}
init();
