import { icon } from './icons.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function twAvatarHtml(src, name, cls = 'video-avatar', style = 'width:34px;min-width:34px;height:34px') {
  const letter = esc((name || 'T').trim().charAt(0).toUpperCase() || 'T');
  const fallback = `<span class="${cls}" style="${style};display:inline-flex;align-items:center;justify-content:center;font-weight:800;color:#fff;background:linear-gradient(135deg,#9147ff,#5c16c5);border-radius:99px">${letter}</span>`;
  if (!src || !/^https?:\/\//i.test(src)) return fallback;
  return `<span class="${cls}" style="${style};position:relative;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;border-radius:99px;background:linear-gradient(135deg,#9147ff,#5c16c5);color:#fff;font-weight:800">${letter}<img src="${esc(src)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:99px" loading="lazy"></span>`;
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (x) => String(x).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

function parseIrcMessage(raw) {
  // Parse Twitch IRCv3 tags + PRIVMSG
  let tags = {};
  let rest = raw;
  if (rest.startsWith('@')) {
    const sp = rest.indexOf(' ');
    const rawTags = rest.slice(1, sp);
    rest = rest.slice(sp + 1);
    for (const part of rawTags.split(';')) {
      const eq = part.indexOf('=');
      if (eq >= 0) tags[part.slice(0, eq)] = part.slice(eq + 1);
    }
  }
  const m = rest.match(/:([^!]+)![^\s]+ PRIVMSG #[^\s]+ :(.*)/);
  if (!m) return null;
  const badgeStr = tags.badges || '';
  const badges = [];
  if (badgeStr.includes('broadcaster/')) badges.push({ cls: 'broadcaster', text: 'HOST' });
  else if (badgeStr.includes('moderator/')) badges.push({ cls: 'mod', text: 'MOD' });
  else if (badgeStr.includes('vip/')) badges.push({ cls: 'vip', text: 'VIP' });
  if (badgeStr.includes('subscriber/') || badgeStr.includes('founder/')) badges.push({ cls: 'sub', text: 'SUB' });

  return {
    id: tags.id || `${Date.now()}-${Math.random()}`,
    author: tags['display-name'] || m[1],
    color: tags.color || '#a970ff',
    badges,
    text: m[2]
  };
}

export function createTwitchController({
  getLocalData,
  setLocalData,
  getSettings,
  updateSettings,
  toast,
  showTwitchPane,
  goHome,
  getActiveView,
  pauseVideoPlayer,
  pauseMusicPlayer,
  toggleFullscreen,
  getIsFullscreen,
  getIsMini,
  onFollowsChange
}) {
  const t = {
    subView: 'browse', // browse | following | search | channel | watch
    viewHistory: [],
    loaded: false,
    loading: false,
    loadingMore: false,
    game: '',
    streams: [],
    categories: [],
    endCursor: null,
    hasNextPage: true,
    nextCatIdx: 0,
    singleGameSortDone: false,
    searchQuery: '',
    searchResults: { streams: [], channels: [], categories: [] },
    followStatuses: {},
    activeChannel: null,
    activeStream: null,
    streamLoading: false,
    streamError: null,
    selectedQualityIdx: 0,
    audioOnly: false,
    volume: 0.85,
    muted: false,
    playing: false,
    chatCollapsed: false,
    chatHovered: false,
    adsBlocked: 0
  };

  let hls = null;
  let chatWs = null;
  let chatMsgs = [];
  let chatChannel = '';
  let adPollTimer = null;
  let browseObs = null;

  function disconnectBrowseObs() {
    if (browseObs) {
      browseObs.disconnect();
      browseObs = null;
    }
  }

  function attachBrowseObs() {
    disconnectBrowseObs();
    const sentinel = document.getElementById('tw-scroll-sentinel');
    if (!sentinel || !t.hasNextPage) return;
    browseObs = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && getActiveView() === 'twitch' && t.subView === 'browse') {
        loadMoreBrowse();
      }
    }, { root: document.getElementById('stage-scroll'), rootMargin: '460px' });
    browseObs.observe(sentinel);
  }

  async function toggleFollowChannel(channelObj) {
    const r = await window.clearTube.local.toggleTwitchFollow({
      login: channelObj.login,
      displayName: channelObj.displayName || channelObj.login,
      avatar: channelObj.avatar || ''
    });
    if (r?.ok) {
      setLocalData(r.data);
      onFollowsChange?.();
      toast(r.followed ? `Following ${channelObj.displayName || channelObj.login} on ClearTube!` : `Unfollowed ${channelObj.displayName || channelObj.login}`);
      // Update all visible card follow buttons & Following chip count without scroll reset
      document.querySelectorAll(`[data-tw-follow-btn="${CSS.escape(channelObj.login)}"]`).forEach((b) => {
        b.classList.toggle('followed', r.followed);
        b.textContent = r.followed ? 'Following ✓' : '+ Follow';
      });
      const fTab = document.querySelector('[data-tw-tab="following"]');
      if (fTab) fTab.textContent = `Following (${(r.data.twitchFollows || []).length})`;
    }
    return r;
  }

  const getPane = () => document.getElementById('pane-twitch');
  const getVideo = () => document.getElementById('tw-video');
  const isFollowed = (login) => (getLocalData()?.twitchFollows || []).some((f) => f.login.toLowerCase() === String(login || '').toLowerCase());

  function destroyHls() {
    if (hls) {
      try { hls.destroy(); } catch {}
      hls = null;
    }
  }

  function disconnectChat() {
    clearInterval(adPollTimer);
    adPollTimer = null;
    if (chatWs) {
      try { chatWs.close(); } catch {}
      chatWs = null;
    }
    chatChannel = '';
  }

  function connectChat(login) {
    disconnectChat();
    if (!login) return;
    chatMsgs = [];
    chatChannel = login.toLowerCase();

    const statusEl = document.getElementById('tw-chat-status');
    const listEl = document.getElementById('tw-chat-messages');
    if (statusEl) statusEl.textContent = 'Connecting...';
    if (listEl) listEl.innerHTML = '';

    try {
      const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
      chatWs = ws;
      const anonNick = `justinfan${Math.floor(10000 + Math.random() * 89999)}`;

      ws.addEventListener('open', () => {
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
        ws.send(`NICK ${anonNick}`);
        ws.send(`JOIN #${chatChannel}`);
        if (statusEl) statusEl.textContent = 'Live';
      });

      ws.addEventListener('message', (ev) => {
        const lines = String(ev.data || '').split('\r\n');
        let appended = false;
        for (const line of lines) {
          if (!line) continue;
          if (line.startsWith('PING')) {
            ws.send(line.replace('PING', 'PONG'));
            continue;
          }
          if (line.includes('PRIVMSG')) {
            const parsed = parseIrcMessage(line);
            if (!parsed) continue;
            chatMsgs.push(parsed);
            if (chatMsgs.length > 140) chatMsgs.shift();
            if (listEl) {
              const div = document.createElement('div');
              div.className = 'tw-chat-msg';
              const badgesHtml = parsed.badges.map((b) => `<span class="tw-chat-badge ${b.cls}">${b.text}</span>`).join('');
              div.innerHTML = `${badgesHtml}<strong style="color:${esc(parsed.color)}">${esc(parsed.author)}:</strong> ${esc(parsed.text)}`;
              listEl.appendChild(div);
              while (listEl.children.length > 140) listEl.removeChild(listEl.firstElementChild);
              appended = true;
            }
          }
        }
        if (appended && listEl && !t.chatHovered) {
          listEl.scrollTop = listEl.scrollHeight;
        }
      });

      ws.addEventListener('close', () => {
        if (chatWs === ws && statusEl) statusEl.textContent = 'Disconnected';
      });
      ws.addEventListener('error', () => {
        if (statusEl) statusEl.textContent = 'Chat unavailable';
      });
    } catch {
      if (statusEl) statusEl.textContent = 'Chat unavailable';
    }

    adPollTimer = setInterval(async () => {
      if (document.hidden || getActiveView() !== 'twitch') return;
      try {
        const cnt = await window.clearTube?.twitch?.getAdsBlocked?.();
        if (typeof cnt === 'number') {
          t.adsBlocked = cnt;
          const badge = document.getElementById('tw-ad-count');
          if (badge) badge.textContent = cnt > 0 ? `Ad-Free · ${cnt} blocked` : 'Ad-Free Active';
        }
      } catch {}
    }, getSettings().perfMode === 'eco' ? 12000 : 6000);
  }

  function pushSubView(next) {
    if (t.subView !== next) {
      t.viewHistory.push(t.subView);
      if (t.viewHistory.length > 20) t.viewHistory.shift();
    }
    t.subView = next;
  }

  function goBack() {
    if (t.viewHistory.length) {
      const prev = t.viewHistory.pop();
      if (t.subView === 'watch' && prev !== 'watch') {
        // leave video running? pause when leaving watch to browse
        const v = getVideo();
        if (v) v.pause();
        disconnectChat();
      }
      t.subView = prev;
      render();
    } else {
      goHome();
    }
  }

  function navBarHtml(crumb = '') {
    const prev = t.viewHistory[t.viewHistory.length - 1];
    const labelMap = { browse: 'Twitch Browse', following: 'Following', search: 'Search Results', channel: t.activeChannel?.displayName || 'Channel', watch: 'Stream' };
    const backText = prev ? `Back to ${labelMap[prev] || 'Twitch'}` : 'Back to Home';
    return `
      <div class="page-nav-bar">
        <button type="button" class="page-nav-btn primary-back" data-tw-back>${icon('back')}<span>${esc(backText)}</span></button>
        <button type="button" class="page-nav-btn" data-tw-home>${icon('home')}<span>Home</span></button>
        <span class="tw-badge-adfree">${icon('shield')}<span id="tw-ad-count">${t.adsBlocked > 0 ? `Ad-Free · ${t.adsBlocked} blocked` : 'Ad-Free Active'}</span></span>
        ${crumb ? `<span class="page-nav-crumb">${esc(crumb)}</span>` : ''}
      </div>
    `;
  }

  function bindNavBar(pane) {
    pane.querySelector('[data-tw-back]')?.addEventListener('click', goBack);
    pane.querySelector('[data-tw-home]')?.addEventListener('click', () => goHome());
  }

  function renderStreamCard(s) {
    const live = s.kind !== 'vod';
    const followed = isFollowed(s.login);
    return `
      <article class="video-card" data-tw-play="${esc(s.url)}" data-tw-title="${esc(s.title)}">
        <div class="thumb" style="background:var(--ct-surface-2)">
          <img src="${esc(s.thumbnail)}" alt="" class="thumb-art" loading="lazy" decoding="async">
          <div class="thumb-play-hover"><div class="thumb-play-circle">${icon('play')}</div></div>
          <span class="thumb-badge ${live ? 'live-pill' : ''}">${live ? 'LIVE' : esc(s.duration || 'VOD')}</span>
        </div>
        <div class="video-info">
          <button type="button" class="ch-link" data-tw-channel="${esc(s.login)}" title="Open ${esc(s.displayName)}">
            ${twAvatarHtml(s.avatar, s.displayName, 'video-avatar', 'width:34px;min-width:34px;height:34px')}
          </button>
          <div class="video-text" style="min-width:0;flex:1">
            <h3 class="video-title">${esc(s.title)}</h3>
            <div class="video-meta">
              <button type="button" class="ch-link" data-tw-channel="${esc(s.login)}">${esc(s.displayName)}</button>
              · ${esc(s.viewersText)}
            </div>
            <div class="tw-card-foot">
              ${s.game ? `<span class="tw-game-pill">${esc(s.game)}</span>` : ''}
              <button type="button" class="tw-mini-follow ${followed ? 'followed' : ''}" data-tw-follow-btn="${esc(s.login)}" data-tw-f-name="${esc(s.displayName)}" data-tw-f-av="${esc(s.avatar || '')}">${followed ? 'Following ✓' : '+ Follow'}</button>
            </div>
          </div>
        </div>
      </article>
    `;
  }

  function headerHtml() {
    const follows = getLocalData()?.twitchFollows || [];
    return `
      <section class="tw-hero">
        <div>
          <div class="tw-hero-eyebrow">ClearTube Twitch Add-On · Built-In Ad Blocker</div>
          <h1 class="tw-hero-title">${icon('twitch')}<span>ClearTube Twitch</span></h1>
          <p class="tw-hero-desc">Ad-free live streams &amp; VODs with ClearTube's custom frosted-glass player overlay, DVR rewind, real-time chat, Theater &amp; Mini-Player.</p>
        </div>
        <span class="tw-badge-adfree">${icon('shield')}<span>${t.adsBlocked > 0 ? `${t.adsBlocked} Ad Segments Stripped` : 'Embed + HLS Ad Filter Active'}</span></span>
      </section>

      <div class="tw-search-bar">
        <div class="tw-tabs">
          <button type="button" class="chip ${t.subView === 'browse' ? 'active' : ''}" data-tw-tab="browse">Browse Live</button>
          <button type="button" class="chip ${t.subView === 'following' ? 'active' : ''}" data-tw-tab="following">Following (${follows.length})</button>
        </div>
        <form class="tw-search-form" id="tw-search-form" autocomplete="off">
          ${icon('search')}
          <input type="text" class="tw-search-input" id="tw-search-input" placeholder="Search streamers, games, or paste twitch.tv URL..." value="${esc(t.searchQuery)}">
          <button type="submit" class="btn tw-btn-primary" style="height:26px;padding:0 12px;font-size:0.78em;border-radius:99px">Search</button>
        </form>
      </div>
    `;
  }

  function bindCommon(pane) {
    pane.querySelectorAll('img').forEach((img) => {
      img.addEventListener('error', () => { img.style.display = 'none'; }, { once: true });
    });
    pane.querySelectorAll('[data-tw-tab]').forEach((b) => b.addEventListener('click', () => {
      const tab = b.dataset.twTab;
      if (tab === 'browse') { t.subView = 'browse'; t.viewHistory = []; ensureLoaded(); render(); }
      else if (tab === 'following') { pushSubView('following'); refreshFollowStatuses(); render(); }
    }));
    pane.querySelector('#tw-search-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = pane.querySelector('#tw-search-input')?.value?.trim() || '';
      if (!q) return;
      if (/twitch\.tv\/(videos\/\d+|[a-zA-Z0-9_]+)/i.test(q)) { openStream(q); return; }
      runSearch(q);
    });
    pane.querySelectorAll('[data-tw-play]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-tw-channel], [data-tw-follow-btn]')) return;
        openStream(el.dataset.twPlay, el.dataset.twTitle);
      });
    });
    pane.querySelectorAll('[data-tw-follow-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFollowChannel({
          login: btn.dataset.twFollowBtn,
          displayName: btn.dataset.twFName || btn.dataset.twFollowBtn,
          avatar: btn.dataset.twFAv || ''
        });
      });
    });
    pane.querySelectorAll('[data-tw-channel]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openChannel(el.dataset.twChannel);
      });
    });
    pane.querySelectorAll('[data-tw-game]').forEach((el) => {
      el.addEventListener('click', () => loadBrowse(el.dataset.twGame === t.game ? '' : el.dataset.twGame));
    });
  }

  function renderBrowse(pane) {
    const catsHtml = t.categories.length ? `
      <div class="section-head"><h2 class="section-title">${icon('sparkles')}<span>Top Categories</span></h2>${t.game ? `<button type="button" class="status-link" id="tw-clear-game">Clear filter: ${esc(t.game)}</button>` : ''}</div>
      <div class="tw-cats-strip">
        ${t.categories.map((c) => `
          <button type="button" class="tw-cat-card ${t.game === c.name ? 'active' : ''}" data-tw-game="${esc(c.name)}">
            <img src="${esc(c.boxArt)}" alt="" class="tw-cat-art" loading="lazy">
            <div class="tw-cat-meta"><div class="tw-cat-name">${esc(c.displayName)}</div><div class="tw-cat-viewers">${esc(c.viewersText)}</div></div>
          </button>
        `).join('')}
      </div>
    ` : '';

    pane.innerHTML = `
      <div class="view-wrap">
        ${headerHtml()}
        ${catsHtml}
        <div class="section-head">
          <h2 class="section-title"><span class="tw-live-dot"></span><span>${t.game ? esc(t.game) : 'Top Live Streams'}</span></h2>
          <span class="section-meta" id="tw-count-label">${t.loading ? 'Loading live streams...' : `${t.streams.length} live channels${t.hasNextPage ? ' · scroll for more' : ''}`}</span>
        </div>
        ${t.loading && !t.streams.length ? `<div class="yt-loading-card"><div class="yt-spinner"></div><div class="video-meta">Fetching live Twitch streams...</div></div>` : `<div class="video-grid" id="tw-streams-grid">${t.streams.map(renderStreamCard).join('')}</div>`}
        <div class="load-more-bar" id="tw-load-more-bar">
          ${t.hasNextPage ? `<button type="button" class="btn" id="tw-load-more">${t.loadingMore ? 'Loading more...' : 'Load More Streams'}</button><div id="tw-scroll-sentinel" style="height:1px;width:1px"></div>` : t.streams.length ? `<span class="section-meta">Loaded ${t.streams.length} unique live streams</span>` : ''}
        </div>
      </div>
    `;
    bindCommon(pane);
    pane.querySelector('#tw-clear-game')?.addEventListener('click', () => loadBrowse(''));
    pane.querySelector('#tw-load-more')?.addEventListener('click', loadMoreBrowse);
    attachBrowseObs();
  }

  function renderFollowing(pane) {
    const follows = getLocalData()?.twitchFollows || [];
    const liveList = follows.map((f) => t.followStatuses[f.login.toLowerCase()]?.stream).filter(Boolean);
    pane.innerHTML = `
      <div class="view-wrap">
        ${navBarHtml('Following')}
        ${headerHtml()}
        <form class="tw-manual-follow" id="tw-manual-follow-form" autocomplete="off">
          <input type="text" class="local-input" id="tw-manual-follow-input" placeholder="Follow any Twitch channel by username or URL (e.g. shroud or twitch.tv/shroud)...">
          <button type="submit" class="btn tw-btn-primary">${icon('plus')}<span>Follow Channel</span></button>
        </form>
        <div class="section-head"><h2 class="section-title"><span class="tw-live-dot"></span><span>Live Now (${liveList.length})</span></h2><button type="button" class="btn" id="tw-refresh-follows">${icon('reload')}<span>Refresh</span></button></div>
        ${liveList.length ? `<div class="video-grid">${liveList.map(renderStreamCard).join('')}</div>` : `<div class="watch-meta-card" style="margin-bottom:16px"><p class="video-meta" style="margin:0">${follows.length ? 'None of your followed Twitch channels are live right now.' : 'Follow any streamer on Twitch inside ClearTube to see when they go live here!'}</p></div>`}
        <div class="section-head"><h2 class="section-title">${icon('user')}<span>Followed Channels (${follows.length})</span></h2></div>
        ${follows.length ? `<div class="tw-follow-grid">${follows.map((f) => {
          const st = t.followStatuses[f.login.toLowerCase()];
          const isLive = Boolean(st?.isLive);
          return `<div class="tw-follow-card" data-tw-channel="${esc(f.login)}">
            ${twAvatarHtml(st?.avatar || f.avatar, f.displayName, 'tw-follow-av', 'width:44px;min-width:44px;height:44px')}
            <div style="min-width:0;flex:1">
              <div style="font-weight:700;font-size:0.9em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(f.displayName)}</div>
              <div class="video-meta">${isLive ? esc(st.stream?.game || 'Live') : 'Offline'}</div>
            </div>
            <span class="tw-live-status-pill ${isLive ? 'live' : 'off'}">${isLive ? 'Live' : 'Off'}</span>
            <button type="button" class="queue-mini-btn danger" data-tw-unfollow="${esc(f.login)}" title="Unfollow">×</button>
          </div>`;
        }).join('')}</div>` : ''}
      </div>
    `;
    bindNavBar(pane);
    bindCommon(pane);
    pane.querySelector('#tw-refresh-follows')?.addEventListener('click', () => refreshFollowStatuses(true));
    pane.querySelectorAll('[data-tw-unfollow]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const data = await window.clearTube.local.removeTwitchFollow(btn.dataset.twUnfollow);
        setLocalData(data);
        onFollowsChange?.();
        toast(`Unfollowed ${btn.dataset.twUnfollow}`);
        render();
      });
    });
    pane.querySelector('#tw-manual-follow-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = pane.querySelector('#tw-manual-follow-input')?.value?.trim() || '';
      if (!raw) return;
      const login = raw.replace(/^.*twitch\.tv\//i, '').replace(/^@/, '').split(/[/?#]/)[0].toLowerCase();
      if (!/^[a-z0-9_]{2,25}$/.test(login)) { toast('Enter a valid Twitch username or URL'); return; }
      const chRes = await window.clearTube?.twitch?.getChannel(login);
      const ch = chRes?.ok ? chRes.channel : { login, displayName: login, avatar: '' };
      if (!isFollowed(ch.login)) await toggleFollowChannel(ch);
      else toast(`Already following ${ch.displayName}`);
      await refreshFollowStatuses(false);
      render();
    });
  }

  function renderSearch(pane) {
    const { streams, channels, categories } = t.searchResults;
    pane.innerHTML = `
      <div class="view-wrap">
        ${navBarHtml(`Search · "${t.searchQuery}"`)}
        ${headerHtml()}
        ${categories?.length ? `<div class="tw-cats-strip">${categories.map((c) => `<button type="button" class="tw-cat-card" data-tw-game="${esc(c.name)}"><img src="${esc(c.boxArt)}" alt="" class="tw-cat-art"><div class="tw-cat-meta"><div class="tw-cat-name">${esc(c.displayName)}</div><div class="tw-cat-viewers">${esc(c.viewersText)}</div></div></button>`).join('')}</div>` : ''}
        <div class="section-head"><h2 class="section-title"><span class="tw-live-dot"></span><span>Live Results for "${esc(t.searchQuery)}"</span></h2><span class="section-meta">${t.loading ? 'Searching...' : `${streams.length} live · ${channels.length} channels`}</span></div>
        ${streams.length ? `<div class="video-grid" style="margin-bottom:18px">${streams.map(renderStreamCard).join('')}</div>` : (t.loading ? `<div class="yt-loading-card"><div class="yt-spinner"></div></div>` : `<div class="watch-meta-card" style="margin-bottom:16px"><p class="video-meta" style="margin:0">No live channels matched right now — check offline channels below.</p></div>`)}
        ${channels.length ? `<div class="section-head"><h2 class="section-title">${icon('user')}<span>Channels</span></h2></div><div class="tw-follow-grid">${channels.map((c) => `
          <div class="tw-follow-card" data-tw-channel="${esc(c.login)}">
            ${twAvatarHtml(c.avatar, c.displayName, 'tw-follow-av', 'width:44px;min-width:44px;height:44px')}
            <div style="min-width:0;flex:1">
              <div style="font-weight:700;font-size:0.9em">${esc(c.displayName)}</div>
              <div class="video-meta">${esc(c.followersText)}</div>
            </div>
            <span class="tw-live-status-pill ${c.isLive ? 'live' : 'off'}">${c.isLive ? 'Live' : 'Off'}</span>
          </div>`).join('')}</div>` : ''}
      </div>
    `;
    bindNavBar(pane);
    bindCommon(pane);
  }

  function renderChannel(pane) {
    const ch = t.activeChannel;
    if (t.loading || !ch) {
      pane.innerHTML = `<div class="view-wrap">${navBarHtml('Channel')}<div class="yt-loading-card"><div class="yt-spinner"></div><div class="video-meta">Loading Twitch channel...</div></div></div>`;
      bindNavBar(pane);
      return;
    }
    const followed = isFollowed(ch.login);
    pane.innerHTML = `
      <div class="view-wrap">
        ${navBarHtml(ch.displayName)}
        <section class="channel-hero">
          <div class="channel-banner" ${ch.banner ? `style="background-image:linear-gradient(to top, rgba(0,0,0,0.5), transparent), url('${esc(ch.banner)}')"` : 'style="background:linear-gradient(125deg, rgba(145,71,255,0.35), var(--ct-bg))"'}></div>
          <div class="channel-header-body">
            <div class="channel-header-left">
              ${twAvatarHtml(ch.avatar, ch.displayName, 'channel-big-avatar', 'width:82px;min-width:82px;height:82px;font-size:1.6em')}
              <div style="min-width:0">
                <h1 class="channel-name">${esc(ch.displayName)} ${ch.isLive ? `<span class="tw-live-status-pill live" style="vertical-align:middle">● LIVE</span>` : ''}</h1>
                <div class="channel-meta-line">@${esc(ch.login)} · ${esc(ch.followersText)}</div>
                ${ch.description ? `<p class="channel-desc-line">${esc(ch.description)}</p>` : ''}
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${ch.isLive ? `<button type="button" class="btn tw-btn-primary" id="tw-ch-watch-live">${icon('play')}<span>Watch Live</span></button>` : ''}
              <button type="button" class="btn ${followed ? '' : 'tw-btn-primary'}" id="tw-ch-follow">${followed ? 'Following ✓' : 'Follow'}</button>
            </div>
          </div>
        </section>
        ${ch.stream ? `<div class="section-head" style="margin-top:16px"><h2 class="section-title"><span class="tw-live-dot"></span><span>Live Now</span></h2></div><div class="video-grid" style="margin-bottom:18px">${renderStreamCard(ch.stream)}</div>` : ''}
        <div class="section-head" style="margin-top:16px"><h2 class="section-title">${icon('clock')}<span>Past Broadcasts (VODs)</span></h2><span class="section-meta">${ch.vods.length} videos</span></div>
        ${ch.vods.length ? `<div class="video-grid">${ch.vods.map(renderStreamCard).join('')}</div>` : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">No past broadcasts available.</p></div>`}
      </div>
    `;
    bindNavBar(pane);
    bindCommon(pane);
    pane.querySelector('#tw-ch-watch-live')?.addEventListener('click', () => openStream(ch.login, ch.stream?.title));
    pane.querySelector('#tw-ch-follow')?.addEventListener('click', async () => {
      await toggleFollowChannel({ login: ch.login, displayName: ch.displayName, avatar: ch.avatar });
      render();
    });
  }

  function renderWatch(pane) {
    if (t.streamLoading) {
      pane.innerHTML = `<div class="view-wrap">${navBarHtml('Loading Stream...')}<div class="yt-loading-card"><div class="yt-spinner"></div><div class="tw-hero-eyebrow">Twitch Ad-Free Engine</div><h2 class="hero-title" style="justify-content:center">Extracting clean HLS stream...</h2></div></div>`;
      bindNavBar(pane);
      return;
    }
    if (t.streamError || !t.activeStream) {
      pane.innerHTML = `<div class="view-wrap">${navBarHtml('Twitch')}<div class="yt-loading-card"><div class="tw-hero-eyebrow">Stream Notice</div><h2 class="hero-title" style="justify-content:center">Couldn't open stream</h2><p class="video-meta" style="margin:0">${esc(t.streamError || 'Channel unavailable')}</p><div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="btn tw-btn-primary" id="tw-err-back">${icon('back')}<span>Go Back</span></button><button type="button" class="btn" id="tw-err-home">${icon('home')}<span>Home</span></button></div></div></div>`;
      bindNavBar(pane);
      pane.querySelector('#tw-err-back')?.addEventListener('click', goBack);
      pane.querySelector('#tw-err-home')?.addEventListener('click', () => goHome());
      return;
    }

    const s = t.activeStream;
    const followed = isFollowed(s.login);
    const activeQ = s.qualities?.[t.selectedQualityIdx] || s.qualities?.[0];
    const audioOnly = Boolean(t.audioOnly || activeQ?.isAudioOnly);

    pane.innerHTML = `
      <div class="view-wrap">
        ${navBarHtml(`${s.displayName}${s.isLive ? ' · LIVE' : ' · VOD'}`)}
        <div class="watch-layout">
          <div class="watch-main">
            <section class="player-shell ${t.playing ? 'playing' : ''}" id="tw-player-shell">
              <div class="player-canvas" id="tw-player-canvas">
                ${audioOnly ? `
                  <div class="audio-only-stage">
                    <img src="${esc(s.avatar || s.thumbnail)}" alt="" class="audio-only-art">
                    <div class="audio-only-title">${esc(s.title)}</div>
                    <div class="audio-only-sub">Audio-Only Mode · ${esc(s.displayName)}</div>
                  </div>
                  <video id="tw-video" class="player-video" style="opacity:0;pointer-events:none" playsinline></video>
                ` : `
                  <video id="tw-video" class="player-video" poster="${esc(s.thumbnail)}" playsinline></video>
                `}
                <div class="player-controls" id="tw-player-controls">
                  <div class="scrub-wrap" id="tw-scrub-wrap">
                    <div class="scrub-tooltip" id="tw-scrub-tooltip">${s.isLive ? 'LIVE' : '0:00'}</div>
                    <div class="scrub-track">
                      <div class="scrub-buffer" id="tw-scrub-buffer" style="width:0%"></div>
                      <div class="scrub-fill" id="tw-scrub-fill" style="width:${s.isLive ? '100%' : '0%'};background:var(--tw-accent)"></div>
                      <div class="scrub-knob" id="tw-scrub-knob" style="left:${s.isLive ? '100%' : '0%'};background:#fff"></div>
                    </div>
                  </div>
                  <div class="ctrl-row">
                    <div class="ctrl-left">
                      <button type="button" class="p-btn" id="tw-play-btn">${icon('play')}</button>
                      <button type="button" class="p-dvr-btn" id="tw-rew-btn" title="Go back 10s">${icon('rewind')}<span>10</span></button>
                      <button type="button" class="p-dvr-btn" id="tw-fwd-btn" title="Forward 10s"><span>10</span>${icon('fastForward')}</button>
                      <button type="button" class="p-btn" id="tw-mute-btn">${icon(t.muted ? 'mute' : 'volume')}</button>
                      <input type="range" class="vol-slider" id="tw-vol-slider" min="0" max="1" step="0.02" value="${t.muted ? 0 : t.volume}">
                      ${s.isLive
                        ? `<button type="button" class="p-live-badge" id="tw-live-btn" title="Jump back to Live edge">● LIVE</button>`
                        : `<span class="p-time" id="tw-time">0:00 / ${esc(s.duration)}</span>`}
                    </div>
                    <div class="ctrl-right">
                      <button type="button" class="p-btn ${audioOnly ? 'active' : ''}" id="tw-audio-btn" title="Audio-Only Mode">${icon('headphones')}</button>
                      ${s.qualities?.length > 1 ? `<select id="tw-quality" class="quality-select">${s.qualities.map((q, i) => `<option value="${i}" ${i === t.selectedQualityIdx ? 'selected' : ''}>${esc(q.label)}</option>`).join('')}</select>` : ''}
                      <button type="button" class="p-btn" id="tw-shot-btn" title="Screenshot">${icon('camera')}</button>
                      <button type="button" class="p-btn ${getSettings().theaterMode ? 'active' : ''}" id="tw-theater-btn" title="Theater Mode">${icon('theater')}</button>
                      <button type="button" class="p-btn" id="tw-pip-btn" title="Mini-Player">${icon('pip')}</button>
                      <button type="button" class="p-btn ${getIsFullscreen() ? 'active' : ''}" id="tw-fs-btn" title="Fullscreen (F)">${icon(getIsFullscreen() ? 'minimize' : 'maximize')}</button>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section class="watch-meta-card">
              <h1 class="watch-title">${esc(s.title)}</h1>
              <div class="watch-channel-bar">
                <div class="watch-channel-left">
                  <button type="button" class="ch-link" data-tw-channel="${esc(s.login)}">${twAvatarHtml(s.avatar, s.displayName, 'video-avatar', 'width:38px;min-width:38px;height:38px')}</button>
                  <div>
                    <button type="button" class="ch-link" data-tw-channel="${esc(s.login)}" style="font-weight:700;font-size:0.96em">${esc(s.displayName)}</button>
                    <div class="video-meta">${esc(s.viewersText)}${s.game ? ` · ${esc(s.game)}` : ''}${s.followersText ? ` · ${esc(s.followersText)}` : ''}</div>
                  </div>
                  <button type="button" class="btn ${followed ? '' : 'tw-btn-primary'}" style="margin-left:6px;padding:6px 14px" id="tw-watch-follow">${followed ? 'Following ✓' : 'Follow'}</button>
                </div>
                <div class="watch-actions">
                  <span class="tw-badge-adfree">${icon('shield')}<span>Ad-Free</span></span>
                  <button type="button" class="pill-action" id="tw-watch-share">${icon('share')}<span>Share</span></button>
                  <button type="button" class="pill-action" id="tw-watch-open-ch">${icon('user')}<span>Channel &amp; VODs</span></button>
                </div>
              </div>
            </section>
          </div>

          <aside class="watch-sidebar">
            ${s.isLive ? `
              <div class="upnext-card live-chat-card ${t.chatCollapsed ? 'collapsed' : ''}" id="tw-live-chat-card" style="max-height:540px">
                <div class="section-head">
                  <h3 class="section-title" style="font-size:0.95em"><span class="live-chat-dot"></span><span>Twitch Chat</span></h3>
                  <div style="display:flex;align-items:center;gap:8px">
                    <span class="section-meta" id="tw-chat-status">Connecting...</span>
                    <button type="button" class="status-link" id="tw-chat-toggle">${t.chatCollapsed ? 'Show' : 'Hide'}</button>
                  </div>
                </div>
                <div class="live-chat-messages" id="tw-chat-messages"></div>
              </div>
            ` : `
              <div class="upnext-card">
                <div class="section-head"><h3 class="section-title" style="font-size:0.95em">Channel VOD</h3></div>
                <p class="video-meta" style="margin:0">Playing ad-free archived broadcast from <strong>${esc(s.displayName)}</strong>. Use the scrub bar or ±10s buttons to jump anywhere.</p>
              </div>
            `}
          </aside>
        </div>
      </div>
    `;

    bindNavBar(pane);
    bindCommon(pane);
    bindPlayerElement(activeQ);

    pane.querySelector('#tw-watch-follow')?.addEventListener('click', async () => {
      const r = await toggleFollowChannel({ login: s.login, displayName: s.displayName, avatar: s.avatar });
      if (r?.ok) {
        const b = pane.querySelector('#tw-watch-follow');
        if (b) { b.classList.toggle('tw-btn-primary', !r.followed); b.textContent = r.followed ? 'Following ✓' : 'Follow'; }
      }
    });
    pane.querySelector('#tw-watch-share')?.addEventListener('click', () => { navigator.clipboard?.writeText(s.url); toast('Twitch link copied!'); });
    pane.querySelector('#tw-watch-open-ch')?.addEventListener('click', () => openChannel(s.login));
    const lcMsgs = pane.querySelector('#tw-chat-messages');
    lcMsgs?.addEventListener('pointerenter', () => { t.chatHovered = true; });
    lcMsgs?.addEventListener('pointerleave', () => { t.chatHovered = false; });
    pane.querySelector('#tw-chat-toggle')?.addEventListener('click', (e) => {
      t.chatCollapsed = !t.chatCollapsed;
      pane.querySelector('#tw-live-chat-card')?.classList.toggle('collapsed', t.chatCollapsed);
      e.currentTarget.textContent = t.chatCollapsed ? 'Show' : 'Hide';
    });

    if (s.isLive) connectChat(s.login);
  }

  function bindPlayerElement(activeQ) {
    destroyHls();
    const video = getVideo();
    const shell = document.getElementById('tw-player-shell');
    const s = t.activeStream;
    if (!video || !shell || !activeQ?.videoUrl) return;

    if (window.Hls && window.Hls.isSupported()) {
      const perf = getSettings().perfMode || 'balanced';
      hls = new window.Hls(
        perf === 'eco'
          ? { enableWorker: true, lowLatencyMode: false, maxBufferLength: 15, maxMaxBufferLength: 30, backBufferLength: 180, maxBufferSize: 25 * 1000 * 1000, capLevelToPlayerSize: true }
          : perf === 'max'
          ? { enableWorker: true, lowLatencyMode: false, maxBufferLength: 60, maxMaxBufferLength: 180, backBufferLength: 1800, maxBufferSize: 180 * 1000 * 1000 }
          : { enableWorker: true, lowLatencyMode: false, maxBufferLength: 24, maxMaxBufferLength: 60, backBufferLength: 600, maxBufferSize: 60 * 1000 * 1000, capLevelToPlayerSize: true }
      );
      hls.on(window.Hls.Events.ERROR, (_e, d) => {
        if (!d.fatal) return;
        if (d.type === window.Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
        else if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
      });
      hls.loadSource(activeQ.videoUrl);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        video.muted = t.muted;
        video.volume = t.muted ? 0 : t.volume;
        video.play().catch(() => {});
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = activeQ.videoUrl;
      video.play().catch(() => {});
    }

    const syncUi = () => {
      t.playing = !video.paused;
      shell.classList.toggle('playing', t.playing);
      const pb = document.getElementById('tw-play-btn');
      if (pb) pb.innerHTML = icon(t.playing ? 'pause' : 'play');

      const fill = document.getElementById('tw-scrub-fill');
      const knob = document.getElementById('tw-scrub-knob');
      const buf = document.getElementById('tw-scrub-buffer');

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
        const lb = document.getElementById('tw-live-btn');
        if (lb) {
          if (behind > 22) {
            lb.classList.add('behind');
            lb.textContent = `-${fmtTime(behind)} · GO LIVE`;
          } else {
            lb.classList.remove('behind');
            lb.textContent = '● LIVE';
          }
        }
      } else {
        const dur = video.duration || s?.durationSec || 1;
        const pct = Math.max(0, Math.min(100, (video.currentTime / dur) * 100));
        if (fill) fill.style.width = `${pct}%`;
        if (knob) knob.style.left = `${pct}%`;
        const tm = document.getElementById('tw-time');
        if (tm) tm.textContent = `${fmtTime(video.currentTime)} / ${fmtTime(dur)}`;
        if (video.buffered?.length && buf) {
          buf.style.width = `${Math.min(100, (video.buffered.end(video.buffered.length - 1) / dur) * 100)}%`;
        }
      }
    };

    video.addEventListener('play', () => { pauseVideoPlayer?.(); pauseMusicPlayer?.(); syncUi(); });
    video.addEventListener('pause', syncUi);
    video.addEventListener('timeupdate', syncUi);

    const togglePlay = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); };
    const seekDelta = (delta) => {
      const hasSeek = video.seekable?.length > 0;
      const start = hasSeek ? video.seekable.start(0) : 0;
      const end = hasSeek ? video.seekable.end(video.seekable.length - 1) : (video.duration || video.currentTime + 10);
      video.currentTime = Math.max(start, Math.min(end - 0.5, video.currentTime + delta));
      syncUi();
    };

    const canvas = document.getElementById('tw-player-canvas');
    canvas?.addEventListener('click', (e) => { if (!e.target.closest('.player-controls, button, select, input')) togglePlay(); });
    canvas?.addEventListener('dblclick', (e) => {
      if (e.target.closest('.player-controls, button, select')) return;
      if (getIsMini()) { window.clearTube?.window.toggleMini(); return; }
      const rect = canvas.getBoundingClientRect();
      const xPct = (e.clientX - rect.left) / rect.width;
      if (xPct < 0.25) seekDelta(-10);
      else if (xPct > 0.75) seekDelta(10);
      else toggleFullscreen();
    });
    canvas?.addEventListener('wheel', (e) => {
      if (!getSettings().scrollVolumeEnabled) return;
      e.preventDefault();
      t.muted = false;
      t.volume = Math.max(0, Math.min(1, t.volume + (e.deltaY < 0 ? 0.05 : -0.05)));
      video.muted = false; video.volume = t.volume;
      const sl = document.getElementById('tw-vol-slider');
      if (sl) sl.value = t.volume;
    }, { passive: false });

    document.getElementById('tw-play-btn')?.addEventListener('click', togglePlay);
    document.getElementById('tw-rew-btn')?.addEventListener('click', () => seekDelta(-10));
    document.getElementById('tw-fwd-btn')?.addEventListener('click', () => seekDelta(10));
    document.getElementById('tw-live-btn')?.addEventListener('click', () => {
      if (video.seekable?.length) {
        video.currentTime = Math.max(0, video.seekable.end(video.seekable.length - 1) - 1);
        video.play().catch(() => {});
        syncUi();
      }
    });
    document.getElementById('tw-mute-btn')?.addEventListener('click', (e) => {
      t.muted = !t.muted; video.muted = t.muted;
      e.currentTarget.innerHTML = icon(t.muted ? 'mute' : 'volume');
      const sl = document.getElementById('tw-vol-slider');
      if (sl) sl.value = t.muted ? 0 : t.volume;
    });
    document.getElementById('tw-vol-slider')?.addEventListener('input', (e) => {
      t.volume = Number(e.target.value); t.muted = t.volume === 0;
      video.muted = t.muted; video.volume = t.volume;
      const m = document.getElementById('tw-mute-btn');
      if (m) m.innerHTML = icon(t.muted ? 'mute' : 'volume');
    });
    document.getElementById('tw-audio-btn')?.addEventListener('click', () => { t.audioOnly = !t.audioOnly; render(); });
    document.getElementById('tw-quality')?.addEventListener('change', (e) => {
      t.selectedQualityIdx = Number(e.target.value);
      t.audioOnly = Boolean(s.qualities?.[t.selectedQualityIdx]?.isAudioOnly);
      render();
    });
    document.getElementById('tw-shot-btn')?.addEventListener('click', async () => {
      if (!video.videoWidth) return;
      const c = document.createElement('canvas');
      c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      const r = await window.clearTube?.window.savePng(c.toDataURL('image/png'));
      if (r?.ok) toast('Screenshot saved!');
    });
    document.getElementById('tw-theater-btn')?.addEventListener('click', () => updateSettings({ theaterMode: !getSettings().theaterMode }, true));
    document.getElementById('tw-pip-btn')?.addEventListener('click', () => { if (getIsFullscreen()) toggleFullscreen(false); window.clearTube?.window.toggleMini(); });
    document.getElementById('tw-fs-btn')?.addEventListener('click', () => toggleFullscreen());

    const scrub = document.getElementById('tw-scrub-wrap');
    const tip = document.getElementById('tw-scrub-tooltip');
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
        if (!tip) return;
        const rect = scrub.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
        const { end, span } = getRange();
        tip.style.left = `${pct * 100}%`;
        if (s?.isLive) {
          const behind = (1 - pct) * span;
          tip.textContent = behind < 6 ? 'LIVE' : `-${fmtTime(behind)}`;
        } else {
          tip.textContent = fmtTime(pct * span);
        }
      });
      const seek = (ev) => {
        const rect = scrub.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
        const { start, span } = getRange();
        video.currentTime = start + pct * span;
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

  function render() {
    const pane = getPane();
    if (!pane) return;
    if (t.subView === 'following') return renderFollowing(pane);
    if (t.subView === 'search') return renderSearch(pane);
    if (t.subView === 'channel') return renderChannel(pane);
    if (t.subView === 'watch') return renderWatch(pane);
    return renderBrowse(pane);
  }

  async function loadBrowse(game = '') {
    t.game = game;
    t.loading = true;
    t.nextCatIdx = 0;
    t.singleGameSortDone = false;
    t.hasNextPage = true;
    t.subView = 'browse';
    render();
    try {
      const res = await window.clearTube?.twitch?.getBrowse({ game, limit: 30, sort: 'VIEWER_COUNT' });
      if (res?.ok) {
        t.streams = res.streams || [];
        if (!game && res.categories?.length) t.categories = res.categories;
        t.hasNextPage = game ? true : (t.categories.length > 0);
        t.loaded = true;
      } else {
        t.hasNextPage = false;
        toast(res?.error || 'Could not load Twitch streams');
      }
    } finally {
      t.loading = false;
      if (getActiveView() === 'twitch' && t.subView === 'browse') render();
    }
  }

  async function loadMoreBrowse() {
    if (!t.hasNextPage || t.loadingMore) return;
    t.loadingMore = true;
    const btn = document.getElementById('tw-load-more');
    if (btn) { btn.disabled = true; btn.textContent = 'Loading more...'; }
    try {
      let res = null;
      if (t.game) {
        if (!t.singleGameSortDone) {
          t.singleGameSortDone = true;
          res = await window.clearTube?.twitch?.getBrowse({ game: t.game, limit: 30, sort: 'RECENT' });
        }
        t.hasNextPage = false;
      } else {
        // Chain through top categories for seamless infinite live scrolling (zero Twitch integrity blocks!)
        while (t.nextCatIdx < t.categories.length) {
          const cat = t.categories[t.nextCatIdx++];
          res = await window.clearTube?.twitch?.getBrowse({ game: cat.name, limit: 30, sort: 'VIEWER_COUNT' });
          const seen = new Set(t.streams.map((s) => s.login));
          const fresh = (res?.streams || []).filter((s) => s.login && !seen.has(s.login));
          if (fresh.length) {
            t.streams.push(...fresh);
            const grid = document.getElementById('tw-streams-grid');
            if (grid) {
              const tmp = document.createElement('div');
              tmp.innerHTML = fresh.map(renderStreamCard).join('');
              while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
              bindCommon(grid);
            }
            const lbl = document.getElementById('tw-count-label');
            if (lbl) lbl.textContent = `${t.streams.length} live channels · scroll for more`;
            break;
          }
        }
        if (t.nextCatIdx >= t.categories.length) t.hasNextPage = false;
      }
      if (t.game && res?.streams?.length) {
        const seen = new Set(t.streams.map((s) => s.login));
        const fresh = res.streams.filter((s) => s.login && !seen.has(s.login));
        if (fresh.length) {
          t.streams.push(...fresh);
          const grid = document.getElementById('tw-streams-grid');
          if (grid) {
            const tmp = document.createElement('div');
            tmp.innerHTML = fresh.map(renderStreamCard).join('');
            while (tmp.firstElementChild) grid.appendChild(tmp.firstElementChild);
            bindCommon(grid);
          }
          const lbl = document.getElementById('tw-count-label');
          if (lbl) lbl.textContent = `${t.streams.length} live channels`;
        }
      }
    } finally {
      t.loadingMore = false;
      const bar = document.getElementById('tw-load-more-bar');
      if (bar) {
        if (t.hasNextPage) {
          bar.innerHTML = `<button type="button" class="btn" id="tw-load-more">Load More Streams</button><div id="tw-scroll-sentinel" style="height:1px;width:1px"></div>`;
          bar.querySelector('#tw-load-more')?.addEventListener('click', loadMoreBrowse);
          attachBrowseObs();
        } else {
          bar.innerHTML = `<span class="section-meta">Loaded ${t.streams.length} unique live streams</span>`;
          disconnectBrowseObs();
        }
      }
    }
  }

  async function runSearch(query) {
    t.searchQuery = query;
    t.loading = true;
    pushSubView('search');
    render();
    try {
      const res = await window.clearTube?.twitch?.search(query);
      if (res?.ok) t.searchResults = res;
      else toast(res?.error || 'Twitch search failed');
    } finally {
      t.loading = false;
      if (getActiveView() === 'twitch' && t.subView === 'search') render();
    }
  }

  async function openChannel(login) {
    t.loading = true;
    t.activeChannel = null;
    pushSubView('channel');
    render();
    try {
      const res = await window.clearTube?.twitch?.getChannel(login);
      if (res?.ok) t.activeChannel = res.channel;
      else toast(res?.error || 'Channel unavailable');
    } finally {
      t.loading = false;
      if (getActiveView() === 'twitch' && t.subView === 'channel') render();
    }
  }

  async function openStream(input, titleHint = '') {
    pauseVideoPlayer?.();
    pauseMusicPlayer?.();
    disconnectChat();
    destroyHls();
    showTwitchPane();
    t.streamLoading = true;
    t.streamError = null;
    t.activeStream = null;
    t.selectedQualityIdx = 0;
    t.audioOnly = false;
    pushSubView('watch');
    render();
    try {
      const res = await window.clearTube?.twitch?.getStream(input, true);
      if (!res?.ok || !res.stream) throw new Error(res?.error || `Stream "${titleHint || input}" unavailable`);
      t.activeStream = res.stream;
      t.adsBlocked = res.stream.adsBlocked || t.adsBlocked;
    } catch (err) {
      t.streamError = err?.message || 'Failed to load stream';
    } finally {
      t.streamLoading = false;
      render();
    }
  }

  async function refreshFollowStatuses(showToast = false) {
    const follows = getLocalData()?.twitchFollows || [];
    if (!follows.length) return;
    const res = await window.clearTube?.twitch?.checkFollowed(follows.map((f) => f.login));
    if (res?.ok) {
      t.followStatuses = res.statuses || {};
      if (showToast) toast('Twitch follow statuses refreshed!');
      if (getActiveView() === 'twitch' && t.subView === 'following') render();
    }
  }

  function ensureLoaded() {
    if (!t.loaded && !t.loading) loadBrowse('');
    refreshFollowStatuses(false);
  }

  function pauseTwitch() {
    const v = getVideo();
    if (v && !v.paused) v.pause();
  }

  function isPlaying() {
    const v = getVideo();
    return Boolean(v && !v.paused);
  }

  return {
    init() { render(); },
    ensureLoaded,
    openStream,
    openChannel,
    runSearch,
    pauseTwitch,
    isPlaying,
    render,
    getSubView: () => t.subView
  };
}
