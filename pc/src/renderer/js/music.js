import { icon } from './icons.js';

const MOODS = ['Discover', 'Chill', 'Lo-Fi', 'Workout', 'Focus', 'Hip-Hop', 'Pop', 'Rock', 'Electronic', 'Jazz'];
const FILTERS = [
  { id: 'all', label: 'All Versions' },
  { id: 'songs', label: 'Songs' },
  { id: 'videos', label: 'Videos / Remixes' },
  { id: 'albums', label: 'Albums' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'artists', label: 'Artists' }
];
const EDITION_CHIPS = [
  { label: '+ Slowed & Reverb', append: 'slowed reverb' },
  { label: '+ Ultimate / Extended', append: 'ultimate extended version' },
  { label: '+ Sped Up', append: 'sped up' },
  { label: '+ Instrumental', append: 'instrumental' },
  { label: '+ Remix', append: 'remix' },
  { label: '+ Live', append: 'live' }
];

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function createMusicController({ getLocalData, setLocalData, getSettings, toast, pauseVideoPlayer, showMusicPane, getActiveView, openImportModal, openMusicStudio }) {
  const m = {
    subTab: 'explore', // explore | search | now | liked | playlists | history | collection | artist
    mood: 'Discover',
    shelves: [],
    homeCont: null,
    homeLimit: Number(getSettings?.().musicQuickPicksCount) || 8,
    homeLoading: false,
    searchQuery: '',
    searchFilter: 'all',
    searchItems: [],
    searchCont: null,
    searchLoading: false,
    searchLoadingMore: false,
    collection: null,
    colLoading: false,
    colLoadingMore: false,
    artist: null,
    artistLoading: false,
    currentTrack: null,
    trackLoading: false,
    queue: [],
    queueIdx: -1,
    shuffle: false,
    repeat: 'off', // off | all | one
    playing: false,
    volume: 0.85,
    muted: false,
    lyrics: { loading: false, found: false, text: '', source: '' },
    sideTab: 'lyrics', // lyrics | queue
    activePlaylistId: null,
    pickerTrack: null
  };

  let observer = null;
  let audioBound = false;
  let playSeq = 0;
  let retriedVid = '';

  function classifyUnavailable(msg) {
    const s = String(msg || '');
    if (/age|confirm your age/i.test(s)) return 'Age-restricted';
    if (/private video/i.test(s)) return 'Private';
    if (/copyright|claim|terminated|blocked/i.test(s)) return 'Taken down';
    if (/removed|deleted|no longer available|video unavailable|not available/i.test(s)) return 'Removed';
    return '';
  }

  async function markUnavailableAndNotify(track, reason) {
    if (!track?.videoId) return;
    track.unavailable = true;
    track.unavailableReason = reason;
    const updated = await window.clearTube?.local?.markTrackUnavailable?.(track.videoId, reason);
    if (updated) setLocalData(updated);
    toast(`"${track.title}" — ${reason}`);
    if (getActiveView() === 'music') render();
  }

  const getAudio = () => document.getElementById('ct-music-audio');
  const getPane = () => document.getElementById('pane-music');
  const getLikedSet = () => new Set((getLocalData()?.likedSongs || []).map((s) => s.videoId));

  function disconnectObs() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function attachObs(sentinelId, onHit) {
    disconnectObs();
    const el = document.getElementById(sentinelId);
    if (!el) return;
    observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && getActiveView() === 'music') {
        onHit();
      }
    }, { root: document.getElementById('stage-scroll'), rootMargin: '420px' });
    observer.observe(el);
  }

  function bindDockOnce() {
    if (audioBound) return;
    audioBound = true;
    const audio = getAudio();
    if (!audio) return;

    // Hydrate dock icons
    const iconMap = {
      'm-dock-shuffle': 'shuffle',
      'm-dock-prev': 'skipPrev',
      'm-dock-play': 'play',
      'm-dock-next': 'skipNext',
      'm-dock-repeat': 'repeat',
      'm-dock-like': 'heart',
      'm-dock-lyrics': 'lyrics',
      'm-dock-dl': 'download',
      'm-dock-mute': 'volume',
      'm-dock-close': 'close'
    };
    for (const [id, ic] of Object.entries(iconMap)) {
      const el = document.getElementById(id);
      if (el) el.innerHTML = icon(ic);
    }

    audio.volume = m.volume;

    audio.addEventListener('play', () => { m.playing = true; syncTransportUi(); });
    audio.addEventListener('pause', () => { m.playing = false; syncTransportUi(); });
    audio.addEventListener('ended', () => {
      if (m.repeat === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      } else {
        nextTrack(true);
      }
    });
    audio.addEventListener('timeupdate', () => syncProgressUi());
    audio.addEventListener('loadedmetadata', () => syncProgressUi());
    audio.addEventListener('error', () => {
      const activeSrc = audio.getAttribute('src') || '';
      if (!m.currentTrack || !activeSrc) return;
      const track = m.currentTrack;
      // Retry ONCE with a fresh proxied stream URL before reporting an error
      if (!track.isOffline && retriedVid !== track.videoId) {
        retriedVid = track.videoId;
        playTrack(track, m.queue, false, true);
        return;
      }
      toast(`Could not stream "${track.title}" — skipping to next track`);
      nextTrack(true);
    });

    document.getElementById('m-dock-open-now')?.addEventListener('click', () => {
      m.subTab = 'now';
      showMusicPane();
      render();
    });
    document.getElementById('m-dock-play')?.addEventListener('click', togglePlay);
    document.getElementById('m-dock-prev')?.addEventListener('click', prevTrack);
    document.getElementById('m-dock-next')?.addEventListener('click', () => nextTrack(false));
    document.getElementById('m-dock-shuffle')?.addEventListener('click', toggleShuffle);
    document.getElementById('m-dock-repeat')?.addEventListener('click', cycleRepeat);
    document.getElementById('m-dock-like')?.addEventListener('click', () => m.currentTrack && toggleLike(m.currentTrack));
    document.getElementById('m-dock-lyrics')?.addEventListener('click', () => {
      m.subTab = 'now';
      m.sideTab = 'lyrics';
      showMusicPane();
      render();
    });
    document.getElementById('m-dock-dl')?.addEventListener('click', () => m.currentTrack && downloadTrack(m.currentTrack));
    document.getElementById('m-dock-mute')?.addEventListener('click', toggleMute);
    document.getElementById('m-dock-vol')?.addEventListener('input', (e) => setVolume(Number(e.target.value)));
    document.getElementById('m-dock-scrub')?.addEventListener('input', (e) => seekPct(Number(e.target.value)));
    document.getElementById('m-dock-close')?.addEventListener('click', stopAndHide);
  }

  function syncProgressUi() {
    const audio = getAudio();
    if (!audio) return;
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    const cur = audio.currentTime || 0;
    const pct = dur ? Math.min(100, (cur / dur) * 100) : 0;

    const dScrub = document.getElementById('m-dock-scrub');
    const dCur = document.getElementById('m-dock-cur');
    const dDur = document.getElementById('m-dock-dur');
    if (dScrub) dScrub.value = pct;
    if (dCur) dCur.textContent = fmt(cur);
    if (dDur) dDur.textContent = dur ? fmt(dur) : (m.currentTrack?.duration || '0:00');

    const nScrub = document.getElementById('m-now-scrub');
    const nCur = document.getElementById('m-now-cur');
    const nDur = document.getElementById('m-now-dur');
    if (nScrub) nScrub.value = pct;
    if (nCur) nCur.textContent = fmt(cur);
    if (nDur) nDur.textContent = dur ? fmt(dur) : (m.currentTrack?.duration || '0:00');
  }

  function syncTransportUi() {
    const dock = document.getElementById('music-dock');
    if (dock) dock.classList.toggle('open', Boolean(m.currentTrack));

    if (m.currentTrack) {
      const art = document.getElementById('m-dock-art');
      const title = document.getElementById('m-dock-title');
      const artist = document.getElementById('m-dock-artist');
      if (art) { art.src = m.currentTrack.thumbnail || ''; art.classList.toggle('spinning', m.playing); }
      if (title) title.textContent = m.currentTrack.title || '';
      if (artist) artist.textContent = m.currentTrack.artist || 'YouTube Music';
    }
    const nowArt = document.querySelector('.m-now-art');
    if (nowArt) nowArt.classList.toggle('spinning', m.playing);
    if (dock) dock.classList.toggle('on-music-tab', getActiveView() === 'music');

    const playIc = icon(m.playing ? 'pause' : 'play');
    const dPlay = document.getElementById('m-dock-play');
    const nPlay = document.getElementById('m-now-play');
    if (dPlay) dPlay.innerHTML = playIc;
    if (nPlay) nPlay.innerHTML = playIc;

    document.getElementById('m-dock-shuffle')?.classList.toggle('active', m.shuffle);
    document.getElementById('m-now-shuffle')?.classList.toggle('active', m.shuffle);

    const dRep = document.getElementById('m-dock-repeat');
    const nRep = document.getElementById('m-now-repeat');
    if (dRep) { dRep.dataset.repeat = m.repeat; dRep.classList.toggle('active', m.repeat !== 'off'); }
    if (nRep) { nRep.dataset.repeat = m.repeat; nRep.classList.toggle('active', m.repeat !== 'off'); }

    const liked = Boolean(m.currentTrack && getLikedSet().has(m.currentTrack.videoId));
    const dLike = document.getElementById('m-dock-like');
    if (dLike) { dLike.innerHTML = icon(liked ? 'heartFilled' : 'heart'); dLike.classList.toggle('active', liked); }
    const nLike = document.getElementById('m-now-like');
    if (nLike) { nLike.innerHTML = `${icon(liked ? 'heartFilled' : 'heart')}<span>${liked ? 'Liked' : 'Like'}</span>`; nLike.classList.toggle('btn-primary', liked); }

    const muteEl = document.getElementById('m-dock-mute');
    if (muteEl) muteEl.innerHTML = icon(m.muted || m.volume === 0 ? 'mute' : 'volume');
    const volEl = document.getElementById('m-dock-vol');
    if (volEl) volEl.value = m.muted ? 0 : m.volume;

    // Highlight active track rows without full re-render
    const curId = m.currentTrack?.videoId || '';
    document.querySelectorAll('#pane-music .m-track-row').forEach((row) => {
      const isCur = row.dataset.vid === curId;
      row.classList.toggle('active', isCur);
      const eq = row.querySelector('.m-track-eq');
      if (isCur && m.playing && !eq) {
        const th = row.querySelector('.m-track-thumb');
        if (th) th.insertAdjacentHTML('beforeend', '<div class="m-track-eq"><i></i><i></i><i></i></div>');
      } else if ((!isCur || !m.playing) && eq) {
        eq.remove();
      }
    });
  }

  function seekPct(pct) {
    const audio = getAudio();
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    audio.currentTime = Math.max(0, Math.min(1, pct / 100)) * audio.duration;
  }

  function setVolume(val) {
    m.volume = Math.max(0, Math.min(1, val));
    m.muted = m.volume === 0;
    const audio = getAudio();
    if (audio) { audio.volume = m.volume; audio.muted = m.muted; }
    syncTransportUi();
  }

  function toggleMute() {
    m.muted = !m.muted;
    const audio = getAudio();
    if (audio) audio.muted = m.muted;
    syncTransportUi();
  }

  function togglePlay() {
    const audio = getAudio();
    if (!audio || !m.currentTrack) return;
    if (audio.paused) {
      pauseVideoPlayer?.();
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }

  function pauseMusic() {
    const audio = getAudio();
    if (audio && !audio.paused) audio.pause();
  }

  function stopAndHide() {
    const audio = getAudio();
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    m.currentTrack = null;
    m.playing = false;
    syncTransportUi();
    if (m.subTab === 'now') { m.subTab = 'explore'; render(); }
  }

  function toggleShuffle() {
    m.shuffle = !m.shuffle;
    toast(m.shuffle ? 'Shuffle on' : 'Shuffle off');
    syncTransportUi();
  }

  function endModeLabel() {
    return m.repeat === 'one' ? 'Loop Song' : m.repeat === 'all' ? 'Loop Playlist' : 'Auto: Recommended';
  }

  function cycleRepeat() {
    const order = ['off', 'all', 'one'];
    m.repeat = order[(order.indexOf(m.repeat) + 1) % order.length];
    toast(`After last song: ${endModeLabel()}`);
    syncTransportUi();
    if (getActiveView() === 'music' && m.subTab === 'playlists') render();
  }

  function prefetchNextTrack() {
    if (!m.queue.length || m.queueIdx < 0) return;
    const next = m.queue[m.queueIdx + 1];
    if (next?.videoId) window.clearTube?.engine.prefetch(`https://www.youtube.com/watch?v=${next.videoId}`);
  }

  async function playTrack(track, newQueue = null, startRadio = false, forceRefresh = false) {
    if (!track?.videoId) return;
    bindDockOnce();
    pauseVideoPlayer?.();

    const mySeq = ++playSeq;
    if (!forceRefresh) retriedVid = '';

    if (Array.isArray(newQueue) && newQueue.length) {
      m.queue = [...newQueue];
      m.queueIdx = m.queue.findIndex((t) => t.videoId === track.videoId);
      if (m.queueIdx < 0) { m.queue.unshift(track); m.queueIdx = 0; }
    } else if (m.queue.some((t) => t.videoId === track.videoId)) {
      m.queueIdx = m.queue.findIndex((t) => t.videoId === track.videoId);
    } else {
      m.queue = [track];
      m.queueIdx = 0;
      startRadio = true;
    }

    m.currentTrack = track;
    m.trackLoading = true;
    m.lyrics = { loading: true, found: false, text: '', source: '' };
    syncTransportUi();
    if (getActiveView() === 'music' && m.subTab === 'now') render();

    try {
      // Check offline library FIRST — instant playback with zero internet!
      const offline = track.fileUrl ? track : await window.clearTube.downloads?.find?.(track.videoId, 'audio');
      if (mySeq !== playSeq) return;

      let src = '';
      if (offline?.fileUrl) {
        src = offline.fileUrl;
        track = { ...track, isOffline: true, thumbnail: offline.thumbUrl || track.thumbnail };
        m.currentTrack = track;
      } else {
        const res = await window.clearTube.engine.getStream(`https://www.youtube.com/watch?v=${track.videoId}`, forceRefresh);
        if (mySeq !== playSeq) return;
        if (!res?.ok || (!res.stream?.audioOnlyUrl && !res.stream?.videoUrl)) {
          const reason = classifyUnavailable(res?.error);
          if (reason) {
            await markUnavailableAndNotify(track, reason);
            m.trackLoading = false;
            return;
          }
          throw new Error(res?.error || 'Could not extract audio stream');
        }
        src = res.stream.audioOnlyUrl || res.stream.videoUrl;
      }
      if (mySeq !== playSeq) return;

      const audio = getAudio();
      audio.src = src;
      audio.volume = m.muted ? 0 : m.volume;
      audio.muted = m.muted;
      audio.load();

      // Reliable autoplay — immediate call plus one-time canplay fallback if buffering
      const attemptPlay = () => {
        if (mySeq !== playSeq) return;
        audio.play().then(() => {
          if (mySeq === playSeq) { m.playing = true; syncTransportUi(); }
        }).catch((err) => {
          if (mySeq !== playSeq) return;
          if (err?.name === 'NotAllowedError' || err?.name === 'AbortError') {
            audio.addEventListener('canplay', () => {
              if (mySeq === playSeq) audio.play().catch(() => {});
            }, { once: true });
          }
        });
      };
      attemptPlay();
      audio.addEventListener('canplay', () => {
        if (mySeq === playSeq && audio.paused) audio.play().catch(() => {});
      }, { once: true });

      m.trackLoading = false;
      m.playing = true;

      if (!offline?.fileUrl) {
        const updatedLocal = await window.clearTube.local.addMusicHistory(track);
        if (updatedLocal && mySeq === playSeq) setLocalData(updatedLocal);
      }
      syncTransportUi();
      if (getActiveView() === 'music' && m.subTab === 'now') render();

      // Only hit network for Lyrics/Radio when online (not offline mode)
      if (!offline?.fileUrl) {
        window.clearTube.music.getLyrics(track.videoId).then((lr) => {
          if (mySeq !== playSeq) return;
          m.lyrics = { loading: false, found: Boolean(lr?.found), text: lr?.text || '', source: lr?.source || '' };
          if (getActiveView() === 'music' && m.subTab === 'now' && m.sideTab === 'lyrics') renderNowSide();
        }).catch(() => {});

        if (startRadio || m.queue.length <= 2) {
          window.clearTube.music.getRadio(track.videoId).then((rd) => {
            if (mySeq !== playSeq) return;
            if (rd?.tracks?.length) {
              const seen = new Set(m.queue.map((t) => t.videoId));
              const extras = rd.tracks.filter((t) => t.videoId && !seen.has(t.videoId));
              m.queue.push(...extras);
              if (getActiveView() === 'music' && m.subTab === 'now' && m.sideTab === 'queue') renderNowSide();
            }
            prefetchNextTrack();
          }).catch(() => {});
        } else {
          prefetchNextTrack();
        }
      } else {
        m.lyrics = { loading: false, found: false, text: '', source: '' };
      }
    } catch (err) {
      if (mySeq !== playSeq) return;
      m.trackLoading = false;
      const reason = classifyUnavailable(err?.message);
      if (reason) await markUnavailableAndNotify(track, reason);
      else toast(err?.message || 'Failed to play track');
    }
  }

  function prevTrack() {
    const audio = getAudio();
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      audio.play().catch(() => {});
      return;
    }
    if (!m.queue.length) return;
    let idx = m.queueIdx > 0 ? m.queueIdx - 1 : (m.repeat === 'all' ? m.queue.length - 1 : 0);
    // Skip past already-flagged removed/unavailable tracks
    let guard = 0;
    while (guard < m.queue.length && m.queue[idx]?.unavailable) {
      idx = idx > 0 ? idx - 1 : m.queue.length - 1;
      guard++;
    }
    playTrack(m.queue[idx], m.queue, false);
  }

  function nextTrack(fromAuto = false) {
    if (!m.queue.length) return;
    if (m.shuffle && m.queue.length > 1) {
      const candidates = m.queue.map((t, i) => ({ t, i })).filter(({ t, i }) => i !== m.queueIdx && !t.unavailable);
      if (candidates.length) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        playTrack(pick.t, m.queue, false);
        return;
      }
    }
    let idx = m.queueIdx + 1;
    while (idx < m.queue.length && m.queue[idx]?.unavailable) idx++;
    if (idx < m.queue.length) {
      playTrack(m.queue[idx], m.queue, false);
    } else if (m.repeat === 'all') {
      const firstOk = m.queue.find((t) => !t.unavailable) || m.queue[0];
      playTrack(firstOk, m.queue, false);
    } else if (fromAuto && m.currentTrack) {
      // Auto-extend with Radio mix when reaching end of queue
      window.clearTube.music.getRadio(m.currentTrack.videoId).then((rd) => {
        const seen = new Set(m.queue.map((t) => t.videoId));
        const fresh = (rd?.tracks || []).filter((t) => t.videoId && !seen.has(t.videoId) && !t.unavailable);
        if (fresh.length) {
          m.queue.push(...fresh);
          playTrack(fresh[0], m.queue, false);
        }
      });
    }
  }

  async function toggleLike(track) {
    const res = await window.clearTube.local.toggleLikedSong(track);
    if (res?.data) setLocalData(res.data);
    toast(res?.liked ? `Liked "${track.title}"` : `Removed from Liked Songs`);
    syncTransportUi();
    if (getActiveView() === 'music' && m.subTab === 'liked') render();
  }

  async function downloadTrack(track) {
    toast(`Saving "${track.title}" offline...`);
    const r = await window.clearTube.downloads.start({
      videoId: track.videoId,
      kind: 'audio',
      url: `https://www.youtube.com/watch?v=${track.videoId}`,
      title: track.title,
      artist: track.artist || 'YouTube Music',
      album: track.album || '',
      duration: track.duration || '',
      thumbnail: track.thumbnail || ''
    });
    if (r?.ok) {
      toast(r.alreadyExists ? 'Already saved offline!' : `Saved "${track.title}" for offline playback!`);
    } else if (!r?.canceled) {
      toast(`Download error: ${r?.error || 'failed'}`);
    }
  }

  async function loadHome(mood = m.mood) {
    m.mood = mood;
    m.subTab = 'explore';
    m.homeLimit = Number(getSettings?.().musicQuickPicksCount) || 8;
    m.homeLoading = true;
    render();
    try {
      const res = await window.clearTube.music.getHome(mood);
      if (res?.ok) {
        m.shelves = res.shelves || [];
        m.homeCont = res.continuation || null;
      }
    } finally {
      m.homeLoading = false;
      render();
    }
  }

  async function loadMoreHomeSongs() {
    const shelf = m.shelves[0];
    if (!shelf) return;
    // First reveal already-fetched Quick Picks before hitting network
    if (shelf.items.length > m.homeLimit) {
      m.homeLimit += 12;
      render();
      return;
    }
    if (!m.homeCont || m.searchLoadingMore) return;
    m.searchLoadingMore = true;
    const btn = document.getElementById('btn-m-home-more');
    if (btn) { btn.disabled = true; btn.textContent = 'Loading more songs...'; }
    try {
      const res = await window.clearTube.music.searchMore(m.homeCont);
      if (res?.ok && res.items?.length) {
        const seen = new Set(shelf.items.map((x) => x.videoId));
        const fresh = res.items.filter((x) => x.videoId && !seen.has(x.videoId));
        shelf.items.push(...fresh);
        m.homeLimit = shelf.items.length;
        m.homeCont = res.continuation || null;
        render();
      } else {
        m.homeCont = null;
        render();
      }
    } finally {
      m.searchLoadingMore = false;
    }
  }

  async function runSearch(query, filter = m.searchFilter) {
    const q = String(query ?? m.searchQuery).trim();
    if (!q) { m.subTab = 'explore'; render(); return; }
    m.searchQuery = q;
    m.searchFilter = filter;
    m.subTab = 'search';
    m.searchLoading = true;
    m.searchCont = null;
    render();
    try {
      const res = await window.clearTube.music.search(q, filter);
      if (res?.ok) {
        m.searchItems = res.items || [];
        m.searchCont = res.continuation || null;
      }
    } finally {
      m.searchLoading = false;
      render();
    }
  }

  async function loadMoreSearch() {
    if (!m.searchCont || m.searchLoadingMore) return;
    m.searchLoadingMore = true;
    try {
      const res = await window.clearTube.music.searchMore(m.searchCont);
      if (res?.ok && res.items?.length) {
        const seen = new Set(m.searchItems.map((x) => x.videoId || x.browseId));
        const fresh = res.items.filter((x) => {
          const id = x.videoId || x.browseId;
          if (!id || seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        m.searchItems.push(...fresh);
        m.searchCont = res.continuation || null;
        if (m.searchFilter === 'all' || m.searchFilter === 'songs' || m.searchFilter === 'videos') {
          const list = document.getElementById('m-search-list');
          if (list && fresh.length) {
            list.insertAdjacentHTML('beforeend', fresh.map((t, i) => renderTrackRow(t, i, 'search')).join(''));
            bindTrackRows(list, m.searchItems);
          }
        } else {
          const grid = document.getElementById('m-search-grid');
          if (grid && fresh.length) {
            grid.insertAdjacentHTML('beforeend', fresh.map(renderCard).join(''));
            bindCards(grid);
          }
        }
      } else m.searchCont = null;
    } finally {
      m.searchLoadingMore = false;
      const bar = document.getElementById('m-search-more-bar');
      if (bar) {
        if (m.searchCont) {
          bar.innerHTML = `<button type="button" class="btn" id="btn-m-search-more">Load More</button><div id="m-search-sentinel" style="height:1px;width:1px"></div>`;
          bar.querySelector('#btn-m-search-more')?.addEventListener('click', loadMoreSearch);
          attachObs('m-search-sentinel', loadMoreSearch);
        } else { bar.innerHTML = `<span class="section-meta">End of results (${m.searchItems.length})</span>`; disconnectObs(); }
      }
    }
  }

  async function openCollection(browseId) {
    if (!browseId) return;
    m.subTab = 'collection';
    m.colLoading = true;
    m.collection = null;
    render();
    try {
      const res = await window.clearTube.music.getCollection(browseId);
      if (res?.ok && res.collection) m.collection = res.collection;
      else toast(res?.error || 'Could not load album/playlist');
    } finally {
      m.colLoading = false;
      render();
    }
  }

  async function loadMoreCollection() {
    if (!m.collection?.continuation || m.colLoadingMore) return;
    m.colLoadingMore = true;
    try {
      const res = await window.clearTube.music.getCollectionMore(m.collection.continuation);
      if (res?.ok && res.tracks?.length) {
        const seen = new Set(m.collection.tracks.map((t) => t.videoId));
        const fresh = res.tracks.filter((t) => t.videoId && !seen.has(t.videoId));
        m.collection.tracks.push(...fresh);
        m.collection.continuation = res.continuation || null;
        const list = document.getElementById('m-col-track-list');
        if (list && fresh.length) {
          list.insertAdjacentHTML('beforeend', fresh.map((t, i) => renderTrackRow(t, i, 'col')).join(''));
          bindTrackRows(list, m.collection.tracks);
        }
      } else m.collection.continuation = null;
    } finally {
      m.colLoadingMore = false;
      const bar = document.getElementById('m-col-more-bar');
      if (bar) {
        if (m.collection?.continuation) {
          bar.innerHTML = `<button type="button" class="btn" id="btn-m-col-more">Load More Tracks</button><div id="m-col-sentinel" style="height:1px;width:1px"></div>`;
          bar.querySelector('#btn-m-col-more')?.addEventListener('click', loadMoreCollection);
          attachObs('m-col-sentinel', loadMoreCollection);
        } else { bar.innerHTML = ''; disconnectObs(); }
      }
    }
  }

  async function openArtist(channelId) {
    if (!channelId) return;
    m.subTab = 'artist';
    m.artistLoading = true;
    m.artist = null;
    render();
    try {
      const res = await window.clearTube.music.getArtist(channelId);
      if (res?.ok && res.artist) m.artist = res.artist;
      else toast(res?.error || 'Could not load artist');
    } finally {
      m.artistLoading = false;
      render();
    }
  }

  function renderCard(item) {
    const isArtist = item.kind === 'artist';
    const dataAttr = isArtist
      ? `data-m-artist="${esc(item.browseId || item.channelId)}"`
      : item.kind === 'album' || item.kind === 'playlist'
        ? `data-m-col="${esc(item.browseId)}"`
        : `data-m-song="${esc(item.videoId)}"`;
    return `
      <article class="m-card ${isArtist ? 'artist' : ''}" ${dataAttr}>
        <div class="m-card-art-wrap">
          ${item.thumbnail ? `<img src="${esc(item.thumbnail)}" alt="" class="m-card-art" loading="lazy">` : ''}
          <button type="button" class="m-card-play" aria-label="Play">${icon('play')}</button>
        </div>
        <h3 class="m-card-title">${esc(item.title || item.name)}</h3>
        <div class="m-card-sub">${esc(item.subtitle || item.artist || '')}</div>
      </article>
    `;
  }

  function renderTrackRow(t, _idx, ctx = 'default', extraBtnHtml = '') {
    const liked = getLikedSet().has(t.videoId);
    const active = m.currentTrack?.videoId === t.videoId;
    const unavail = Boolean(t.unavailable);
    const reasonLabel = t.unavailableReason || 'Removed';
    const altQuery = `${t.artist && t.artist !== 'YouTube Music' ? `${t.artist} ` : ''}${String(t.title || '').replace(/\([^)]*\)/g, '').trim()}`;
    return `
      <div class="m-track-row ${active ? 'active' : ''} ${unavail ? 'unavailable' : ''}" data-vid="${esc(t.videoId)}" data-ctx="${ctx}">
        <div class="m-track-thumb">
          <img src="${esc(t.thumbnail)}" alt="" loading="lazy">
          ${active && m.playing ? '<div class="m-track-eq"><i></i><i></i><i></i></div>' : ''}
        </div>
        <div class="m-track-main">
          <div class="m-track-title">
            ${esc(t.title)}
            ${unavail ? `<span class="m-unavail-badge">${esc(reasonLabel)}</span>` : ''}
            ${!unavail && t.edition ? `<span class="m-edition-badge">${esc(t.edition)}</span>` : ''}
          </div>
          <div class="m-track-artist">
            ${t.artistId ? `<button type="button" class="m-link" data-m-artist="${esc(t.artistId)}">${esc(t.artist)}</button>` : esc(t.artist || '')}
          </div>
        </div>
        <div class="m-track-album">
          ${t.albumId ? `<button type="button" class="m-link" data-m-col="${esc(t.albumId)}">${esc(t.album)}</button>` : esc(t.album || t.plays || '')}
        </div>
        <div class="m-track-dur">${esc(t.duration || '')}</div>
        <div class="m-track-actions">
          ${unavail ? `<button type="button" class="m-find-alt-btn" data-m-find-alt="${esc(altQuery)}" title="Search alternate versions">Find Alt</button>` : ''}
          <button type="button" class="m-icon-btn ${liked ? 'active' : ''}" data-m-like="${esc(t.videoId)}" title="Like">${icon(liked ? 'heartFilled' : 'heart')}</button>
          <button type="button" class="m-icon-btn" data-m-qadd="${esc(t.videoId)}" title="Add to Music Queue">${icon('queue')}</button>
          <button type="button" class="m-icon-btn" data-m-pladd="${esc(t.videoId)}" title="Add to Music Playlist">${icon('plus')}</button>
          <button type="button" class="m-icon-btn" data-m-dl="${esc(t.videoId)}" title="Download M4A">${icon('download')}</button>
          ${extraBtnHtml}
        </div>
      </div>
    `;
  }

  function bindCards(container, sourceList = []) {
    container.querySelectorAll('[data-m-col]').forEach((el) => {
      el.addEventListener('click', (e) => { e.stopPropagation(); openCollection(el.dataset.mCol); });
    });
    container.querySelectorAll('[data-m-artist]').forEach((el) => {
      el.addEventListener('click', (e) => { e.stopPropagation(); openArtist(el.dataset.mArtist); });
    });
    container.querySelectorAll('[data-m-song]').forEach((el) => {
      el.addEventListener('click', () => {
        const vid = el.dataset.mSong;
        const found = sourceList.find((x) => x.videoId === vid) || m.shelves.flatMap((s) => s.items).find((x) => x.videoId === vid);
        if (found) playTrack(found, null, true);
      });
    });
  }

  function bindTrackRows(container, tracks) {
    const byId = new Map((tracks || []).map((t) => [t.videoId, t]));
    container.querySelectorAll('.m-track-row').forEach((row) => {
      const vid = row.dataset.vid;
      const track = byId.get(vid);
      if (!track) return;
      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        playTrack(track, tracks, false);
      });
    });
    container.querySelectorAll('[data-m-artist]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); openArtist(b.dataset.mArtist); }));
    container.querySelectorAll('[data-m-find-alt]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); runSearch(b.dataset.mFindAlt, 'all'); }));
    container.querySelectorAll('[data-m-col]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); openCollection(b.dataset.mCol); }));
    container.querySelectorAll('[data-m-like]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = byId.get(b.dataset.mLike);
      if (!t) return;
      toggleLike(t).then(() => {
        const liked = getLikedSet().has(t.videoId);
        b.classList.toggle('active', liked);
        b.innerHTML = icon(liked ? 'heartFilled' : 'heart');
      });
    }));
    container.querySelectorAll('[data-m-qadd]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = byId.get(b.dataset.mQadd);
      if (!t) return;
      m.queue.push(t);
      toast(`Queued "${t.title}"`);
      if (m.subTab === 'now' && m.sideTab === 'queue') renderNowSide();
    }));
    container.querySelectorAll('[data-m-pladd]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const t = byId.get(b.dataset.mPladd);
      if (!t) return;
      const pls = getLocalData()?.musicPlaylists || [];
      if (!pls.length) return toast('Create a Music Playlist first');
      if (pls.length === 1) {
        const updated = await window.clearTube.local.addToMusicPlaylist(pls[0].id, t);
        if (updated) setLocalData(updated);
        return toast(`Added "${t.title}" to "${pls[0].name}"`);
      }
      // Remove any existing picker menu
      document.getElementById('m-pl-picker')?.remove();
      const rect = b.getBoundingClientRect();
      const menu = document.createElement('div');
      menu.id = 'm-pl-picker';
      menu.className = 'm-pl-picker';
      menu.style.top = `${Math.min(window.innerHeight - 240, rect.bottom + 6)}px`;
      menu.style.left = `${Math.max(12, Math.min(window.innerWidth - 220, rect.right - 200))}px`;
      menu.innerHTML = `<div class="m-pl-picker-hdr">Add to Playlist</div>` + pls.map((p) => `<button type="button" class="m-pl-picker-item" data-pick-pl="${esc(p.id)}">${esc(p.name)} <span>(${p.items.length})</span></button>`).join('');
      document.body.appendChild(menu);
      menu.querySelectorAll('[data-pick-pl]').forEach((pb) => pb.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const updated = await window.clearTube.local.addToMusicPlaylist(pb.dataset.pickPl, t);
        if (updated) setLocalData(updated);
        const plName = pls.find((p) => p.id === pb.dataset.pickPl)?.name || 'playlist';
        toast(`Added to "${plName}"`);
        menu.remove();
      }));
      setTimeout(() => {
        const dismiss = (ev) => {
          if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', dismiss); }
        };
        document.addEventListener('click', dismiss);
      }, 0);
    }));
    container.querySelectorAll('[data-m-dl]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = byId.get(b.dataset.mDl);
      if (t) downloadTrack(t);
    }));
  }

  function renderNowSide() {
    const body = document.getElementById('m-now-side-body');
    if (!body) return;
    if (m.sideTab === 'lyrics') {
      if (m.lyrics.loading) {
        body.innerHTML = `<div class="yt-loading-card" style="margin:auto"><div class="yt-spinner"></div><div class="video-meta">Fetching lyrics...</div></div>`;
      } else if (m.lyrics.found && m.lyrics.text) {
        body.innerHTML = `<div class="m-lyrics-body">${esc(m.lyrics.text)}</div>${m.lyrics.source ? `<div class="m-lyrics-source">${esc(m.lyrics.source)}</div>` : ''}`;
      } else {
        body.innerHTML = `<div class="video-meta" style="margin:auto;text-align:center">No lyrics available for this track.</div>`;
      }
    } else {
      body.innerHTML = `<div class="m-queue-scroll"><div class="m-track-list" id="m-now-queue-list">${m.queue.map((t, i) => renderTrackRow(t, i, 'queue', `<button type="button" class="m-icon-btn" data-m-qrm="${esc(t.videoId)}" title="Remove">×</button>`)).join('')}</div></div>`;
      const ql = body.querySelector('#m-now-queue-list');
      if (ql) {
        bindTrackRows(ql, m.queue);
        ql.querySelectorAll('[data-m-qrm]').forEach((b) => b.addEventListener('click', (e) => {
          e.stopPropagation();
          const vid = b.dataset.mQrm;
          const idx = m.queue.findIndex((x) => x.videoId === vid);
          if (idx >= 0) {
            m.queue.splice(idx, 1);
            if (idx < m.queueIdx) m.queueIdx--;
            renderNowSide();
          }
        }));
      }
    }
  }

  function renderBodyHtml() {
    const local = getLocalData() || {};
    if (m.subTab === 'explore') {
      if (m.homeLoading && !m.shelves.length) {
        return `<div class="yt-loading-card"><div class="yt-spinner"></div><div class="video-meta">Loading ad-free YouTube Music...</div></div>`;
      }
      const moodsHtml = `<div class="chips-row">${MOODS.map((md) => `<button type="button" class="chip ${m.mood === md ? 'active' : ''}" data-m-mood="${esc(md)}">${esc(md)}</button>`).join('')}</div>`;
      const shelvesHtml = m.shelves.map((shelf, si) => {
        const allSongs = si === 0 && shelf.items.every((x) => x.videoId);
        if (allSongs) {
          const visible = shelf.items.slice(0, m.homeLimit);
          const remaining = shelf.items.length - visible.length;
          const canShowMore = remaining > 0 || Boolean(m.homeCont);
          return `
            <section style="display:flex;flex-direction:column;gap:10px">
              <div class="section-head">
                <h2 class="section-title">${icon('music')}<span>${esc(shelf.title)}</span></h2>
                <button type="button" class="btn" id="btn-m-play-quick">${icon('play')}<span>Play All</span></button>
              </div>
              <div class="m-track-list" id="m-explore-track-list">${visible.map((t, i) => renderTrackRow(t, i, 'explore')).join('')}</div>
              ${canShowMore ? `<div class="load-more-bar" id="m-home-more-bar"><button type="button" class="btn" id="btn-m-home-more">${remaining > 0 ? `Show More Quick Picks (+${remaining})` : 'Load More Songs'}</button></div>` : ''}
            </section>
          `;
        }
        return `
          <section class="m-rec-shelf" style="display:flex;flex-direction:column;gap:10px">
            <div class="section-head"><h2 class="section-title">${icon('sparkles')}<span>${esc(shelf.title)}</span></h2><span class="section-meta">${shelf.items.length}</span></div>
            <div class="m-card-grid">${shelf.items.map(renderCard).join('')}</div>
          </section>
        `;
      }).join('');
      return `${moodsHtml}${shelvesHtml}`;
    }

    if (m.subTab === 'search') {
      const filtersHtml = `<div class="chips-row">${FILTERS.map((f) => `<button type="button" class="chip ${m.searchFilter === f.id ? 'active' : ''}" data-m-filter="${f.id}">${f.label}</button>`).join('')}</div>`;
      const editionsHtml = `<div class="chips-row">${EDITION_CHIPS.map((ec) => `<button type="button" class="chip m-ed-chip" data-m-edition="${esc(ec.append)}">${esc(ec.label)}</button>`).join('')}</div>`;
      if (m.searchLoading) return `${filtersHtml}${editionsHtml}<div class="yt-loading-card"><div class="yt-spinner"></div><div class="video-meta">Searching every version on YouTube Music...</div></div>`;
      const isTrackList = m.searchFilter === 'all' || m.searchFilter === 'songs' || m.searchFilter === 'videos';
      return `
        ${filtersHtml}
        ${isTrackList ? editionsHtml : ''}
        <div class="section-head">
          <h2 class="section-title">${icon('search')}<span>"${esc(m.searchQuery)}"</span></h2>
          <span class="section-meta">${m.searchItems.length} results</span>
        </div>
        ${m.searchItems.length
          ? (isTrackList
              ? `<div class="m-track-list" id="m-search-list">${m.searchItems.map((t, i) => renderTrackRow(t, i, 'search')).join('')}</div>`
              : `<div class="m-card-grid" id="m-search-grid">${m.searchItems.map(renderCard).join('')}</div>`)
          : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">No results found.</p></div>`}
        <div class="load-more-bar" id="m-search-more-bar">${m.searchCont ? `<button type="button" class="btn" id="btn-m-search-more">Load More</button><div id="m-search-sentinel" style="height:1px;width:1px"></div>` : ''}</div>
      `;
    }

    if (m.subTab === 'now') {
      if (!m.currentTrack) {
        return `<div class="yt-loading-card"><div class="hero-eyebrow">Nothing Playing</div><h2 class="hero-title" style="justify-content:center">Pick any song to start listening</h2><button type="button" class="btn btn-primary" id="btn-m-go-explore">${icon('music')}<span>Explore Music</span></button></div>`;
      }
      const t = m.currentTrack;
      const liked = getLikedSet().has(t.videoId);
      return `
        <div class="m-now-layout">
          <section class="m-now-stage">
            <img src="${esc(t.thumbnail)}" alt="" class="m-now-art ${m.playing ? 'spinning' : ''}">
            <div>
              <h2 class="m-now-title">${esc(t.title)}${t.isOffline ? '<span class="offline-badge-inline">OFFLINE</span>' : ''}</h2>
              <div class="video-meta" style="margin-top:4px">
                ${t.artistId ? `<button type="button" class="m-link" data-m-artist="${esc(t.artistId)}">${esc(t.artist)}</button>` : esc(t.artist)}
                ${t.album ? ` · ${t.albumId ? `<button type="button" class="m-link" data-m-col="${esc(t.albumId)}">${esc(t.album)}</button>` : esc(t.album)}` : ''}
              </div>
            </div>
            <div class="m-now-scrub">
              <input type="range" class="m-scrub-range" id="m-now-scrub" min="0" max="100" step="0.1" value="0">
              <div class="m-scrub-times"><span id="m-now-cur">0:00</span><span id="m-now-dur">${esc(t.duration || '0:00')}</span></div>
            </div>
            <div class="m-now-controls">
              <button type="button" class="m-icon-btn ${m.shuffle ? 'active' : ''}" id="m-now-shuffle" title="Shuffle">${icon('shuffle')}</button>
              <button type="button" class="m-icon-btn" id="m-now-prev" title="Previous">${icon('skipPrev')}</button>
              <button type="button" class="m-play-circle" id="m-now-play" title="Play / Pause">${icon(m.playing ? 'pause' : 'play')}</button>
              <button type="button" class="m-icon-btn" id="m-now-next" title="Next">${icon('skipNext')}</button>
              <button type="button" class="m-icon-btn m-repeat-badge ${m.repeat !== 'off' ? 'active' : ''}" id="m-now-repeat" data-repeat="${m.repeat}" title="Repeat">${icon('repeat')}</button>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
              <button type="button" class="btn ${liked ? 'btn-primary' : ''}" id="m-now-like">${icon(liked ? 'heartFilled' : 'heart')}<span>${liked ? 'Liked' : 'Like'}</span></button>
              <button type="button" class="btn" id="m-now-radio">${icon('radio')}<span>Start Radio</span></button>
              <button type="button" class="btn" id="m-now-dl">${icon('download')}<span>M4A</span></button>
            </div>
          </section>
          <section class="m-now-side">
            <div class="m-subnav">
              <button type="button" class="m-subtab ${m.sideTab === 'lyrics' ? 'active' : ''}" data-m-side="lyrics">${icon('lyrics')}<span>Lyrics</span></button>
              <button type="button" class="m-subtab ${m.sideTab === 'queue' ? 'active' : ''}" data-m-side="queue">${icon('queue')}<span>Up Next (${m.queue.length})</span></button>
            </div>
            <div id="m-now-side-body" style="flex:1;min-height:0;display:flex;flex-direction:column"></div>
          </section>
        </div>
      `;
    }

    if (m.subTab === 'collection') {
      if (m.colLoading) return `<div class="yt-loading-card"><div class="yt-spinner"></div><div class="video-meta">Loading tracks...</div></div>`;
      if (!m.collection) return `<div class="watch-meta-card"><p class="video-meta">Could not load album/playlist.</p></div>`;
      const c = m.collection;
      return `
        <section class="m-detail-hero">
          ${c.thumbnail ? `<img src="${esc(c.thumbnail)}" alt="" class="m-detail-art">` : ''}
          <div class="m-detail-info">
            <div class="hero-eyebrow">${esc(c.kind === 'album' ? 'Album' : 'Playlist')}</div>
            <h1 class="m-detail-title">${esc(c.title)}</h1>
            <div class="video-meta">${esc([c.subtitle, c.secondSubtitle].filter(Boolean).join(' · '))}</div>
            <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-primary" id="btn-m-col-play">${icon('play')}<span>Play All</span></button>
              <button type="button" class="btn" id="btn-m-col-shuffle">${icon('shuffle')}<span>Shuffle</span></button>
              <button type="button" class="btn" id="btn-m-col-save">${icon('plus')}<span>Save to Library</span></button>
              <button type="button" class="btn" id="btn-m-back">${icon('back')}<span>Back</span></button>
            </div>
          </div>
        </section>
        <div class="m-track-list" id="m-col-track-list">${c.tracks.map((t, i) => renderTrackRow(t, i, 'col')).join('')}</div>
        <div class="load-more-bar" id="m-col-more-bar">${c.continuation ? `<button type="button" class="btn" id="btn-m-col-more">Load More Tracks</button><div id="m-col-sentinel" style="height:1px;width:1px"></div>` : ''}</div>
      `;
    }

    if (m.subTab === 'artist') {
      if (m.artistLoading) return `<div class="yt-loading-card"><div class="yt-spinner"></div><div class="video-meta">Loading artist...</div></div>`;
      if (!m.artist) return `<div class="watch-meta-card"><p class="video-meta">Artist unavailable.</p></div>`;
      const a = m.artist;
      return `
        <section class="m-detail-hero">
          ${a.banner ? `<img src="${esc(a.banner)}" alt="" class="m-detail-art round">` : ''}
          <div class="m-detail-info">
            <div class="hero-eyebrow">Artist</div>
            <h1 class="m-detail-title">${esc(a.name)}</h1>
            <div class="video-meta">${esc(a.subscribers ? (/subscriber/i.test(a.subscribers) ? a.subscribers : `${a.subscribers} subscribers`) : '')}</div>
            ${a.description ? `<p class="video-meta" style="margin:4px 0 0;max-width:640px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(a.description)}</p>` : ''}
            <div style="display:flex;gap:8px;margin-top:8px">
              ${a.topSongs.length ? `<button type="button" class="btn btn-primary" id="btn-m-art-play">${icon('play')}<span>Play Top Songs</span></button>` : ''}
              <button type="button" class="btn" id="btn-m-back">${icon('back')}<span>Back</span></button>
            </div>
          </div>
        </section>
        ${a.topSongs.length ? `<section style="display:flex;flex-direction:column;gap:8px"><h2 class="section-title">${icon('music')}<span>Top Songs</span></h2><div class="m-track-list" id="m-art-songs">${a.topSongs.map((t, i) => renderTrackRow(t, i, 'artist')).join('')}</div></section>` : ''}
        ${a.shelves.map((s) => `<section style="display:flex;flex-direction:column;gap:10px"><h2 class="section-title">${icon('sparkles')}<span>${esc(s.title)}</span></h2><div class="m-card-grid">${s.items.map(renderCard).join('')}</div></section>`).join('')}
      `;
    }

    if (m.subTab === 'liked') {
      const liked = local.likedSongs || [];
      return `
        <div class="section-head">
          <h2 class="section-title">${icon('heartFilled')}<span>Liked Songs (${liked.length})</span></h2>
          ${liked.length ? `<div style="display:flex;gap:8px"><button type="button" class="btn btn-primary" id="btn-m-liked-play">${icon('play')}<span>Play All</span></button><button type="button" class="btn" id="btn-m-liked-shuffle">${icon('shuffle')}<span>Shuffle</span></button></div>` : ''}
        </div>
        ${liked.length ? `<div class="m-track-list" id="m-liked-list">${liked.map((t, i) => renderTrackRow(t, i, 'liked')).join('')}</div>` : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">Click the ♥ button on any song to build your private ad-free Liked Songs collection.</p></div>`}
      `;
    }

    if (m.subTab === 'playlists') {
      const pls = local.musicPlaylists || [];
      return `
        <form id="m-create-pl-form" class="watch-meta-card" style="display:flex;gap:8px;flex-wrap:wrap">
          <input type="text" id="m-pl-name" class="local-input" style="flex:1;min-width:180px" placeholder="New music playlist name..." required>
          <button type="submit" class="btn btn-primary">${icon('plus')}<span>Create Playlist</span></button>
        </form>
        <div class="watch-meta-card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <span class="video-meta" style="margin:0">When a playlist reaches its last song:</span>
          <button type="button" class="btn ${m.repeat !== 'off' ? 'btn-primary' : ''}" id="btn-m-endmode">${icon('repeat')}<span>${endModeLabel()}</span></button>
        </div>
        <form id="m-import-pl-form" class="watch-meta-card" style="display:flex;gap:8px;flex-wrap:wrap">
          <input type="text" id="m-pl-url" class="local-input" style="flex:1;min-width:220px" placeholder="Paste YouTube Music playlist URL or ID..." required>
          <button type="submit" class="btn btn-primary">${icon('upload')}<span>Import URL</span></button>
          <button type="button" class="btn" id="btn-m-import-csv">${icon('upload')}<span>Import CSV(s)</span></button>
        </form>
        ${pls.map((pl) => `
          <section class="watch-meta-card" style="display:flex;flex-direction:column;gap:10px">
            <div class="section-head">
              <h2 class="section-title">${icon('list')}<span>${esc(pl.name)} (${pl.items.length})</span></h2>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${pl.items.length ? `<button type="button" class="btn btn-primary" data-mpl-play="${esc(pl.id)}">${icon('play')}<span>Play</span></button>` : ''}
                ${pl.items.length ? `<button type="button" class="btn" data-mpl-check="${esc(pl.id)}" title="Scan playlist for removed or taken-down videos">Check Removed</button>` : ''}
                <button type="button" class="btn" data-mpl-addcur="${esc(pl.id)}">${icon('plus')}<span>Add Current</span></button>
                <button type="button" class="btn" data-mpl-del="${esc(pl.id)}" title="Delete">${icon('trash')}</button>
              </div>
            </div>
            ${pl.items.length
              ? `<div class="m-track-list" data-mpl-list="${esc(pl.id)}">${pl.items.map((t, i) => renderTrackRow(t, i, `mpl-${pl.id}`, `<button type="button" class="m-icon-btn" data-mpl-rm="${esc(pl.id)}" data-mpl-vid="${esc(t.videoId)}" title="Remove">×</button>`)).join('')}</div>`
              : `<p class="video-meta" style="margin:0">Empty — click + on any song or paste a YouTube Music playlist URL above.</p>`}
          </section>
        `).join('')}
      `;
    }

    // History
    const hist = local.musicHistory || [];
    return `
      <div class="section-head">
        <h2 class="section-title">${icon('clock')}<span>Recently Played (${hist.length})</span></h2>
        ${hist.length ? `<button type="button" class="btn" id="btn-m-hist-clear">${icon('trash')}<span>Clear</span></button>` : ''}
      </div>
      ${hist.length ? `<div class="m-track-list" id="m-hist-list">${hist.map((t, i) => renderTrackRow(t, i, 'hist')).join('')}</div>` : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">Songs you listen to will appear here.</p></div>`}
    `;
  }

  function render() {
    const pane = getPane();
    if (!pane) return;
    disconnectObs();
    const local = getLocalData() || {};
    const likedCount = (local.likedSongs || []).length;

    pane.innerHTML = `
      <div class="view-wrap">
        <section class="hero-banner" style="padding:18px 22px">
          <div style="min-width:200px">
            <div class="hero-eyebrow">ClearTube Music · 100% Ad-Free</div>
            <h1 class="hero-title" style="font-size:1.45em">${icon('music')} YouTube Music</h1>
          </div>
          <form class="m-search-form" id="m-search-form">
            ${icon('search')}
            <input type="text" id="m-search-input" placeholder="Search songs, artists, albums, playlists..." value="${esc(m.searchQuery)}">
          </form>
        </section>

        <div class="m-subnav">
          <button type="button" class="m-subtab ${m.subTab === 'explore' ? 'active' : ''}" data-m-tab="explore">${icon('sparkles')}<span>Explore</span></button>
          <button type="button" class="m-subtab ${m.subTab === 'now' ? 'active' : ''}" data-m-tab="now">${icon('headphones')}<span>Now Playing</span></button>
          <button type="button" class="m-subtab ${m.subTab === 'liked' ? 'active' : ''}" data-m-tab="liked">${icon('heart')}<span>Liked (${likedCount})</span></button>
          <button type="button" class="m-subtab ${m.subTab === 'playlists' ? 'active' : ''}" data-m-tab="playlists">${icon('list')}<span>Playlists</span></button>
          <button type="button" class="m-subtab ${m.subTab === 'history' ? 'active' : ''}" data-m-tab="history">${icon('clock')}<span>History</span></button>
          <div style="margin-left:auto;display:flex;align-items:center;gap:6px">
            <button type="button" class="m-subtab" id="btn-m-open-import">${icon('upload')}<span>Import Playlist</span></button>
            <button type="button" class="m-subtab" id="btn-m-customize" title="Customize YouTube Music">${icon('palette')}<span>Customize</span></button>
          </div>
        </div>

        ${renderBodyHtml()}
      </div>
    `;

    // Wire header & nav
    pane.querySelector('#m-search-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = (pane.querySelector('#m-search-input')?.value || '').trim();
      if (/youtube\.com\/playlist\?list=|music\.youtube\.com\/playlist\?list=/i.test(raw)) {
        toast('Importing YouTube Music playlist...');
        const res = await window.clearTube.music.importPlaylist(raw);
        if (res?.ok && res.data) {
          setLocalData(res.data);
          toast(`Imported "${res.title}" (${res.count} songs)!`);
          m.subTab = 'playlists';
          render();
        } else toast(res?.error || 'Import failed');
        return;
      }
      runSearch(raw, m.searchFilter);
    });
    pane.querySelectorAll('[data-m-tab]').forEach((b) => b.addEventListener('click', () => {
      m.subTab = b.dataset.mTab;
      if (m.subTab === 'explore' && !m.shelves.length) loadHome(m.mood);
      else render();
    }));
    pane.querySelectorAll('[data-m-mood]').forEach((b) => b.addEventListener('click', () => loadHome(b.dataset.mMood)));
    pane.querySelectorAll('[data-m-filter]').forEach((b) => b.addEventListener('click', () => runSearch(m.searchQuery, b.dataset.mFilter)));
    pane.querySelectorAll('[data-m-edition]').forEach((b) => b.addEventListener('click', () => {
      const add = b.dataset.mEdition;
      const base = m.searchQuery.replace(/\b(slowed|reverb|sped up|ultimate|extended|version|instrumental|remix|live)\b/gi, '').replace(/\s+/g, ' ').trim();
      runSearch(`${base || m.searchQuery} ${add}`.trim(), 'all');
    }));
    pane.querySelector('#btn-m-open-import')?.addEventListener('click', () => openImportModal?.());
    pane.querySelector('#btn-m-customize')?.addEventListener('click', () => openMusicStudio?.());
    pane.querySelector('#btn-m-back')?.addEventListener('click', () => { m.subTab = m.searchQuery ? 'search' : 'explore'; render(); });
    pane.querySelector('#btn-m-go-explore')?.addEventListener('click', () => { m.subTab = 'explore'; if (!m.shelves.length) loadHome('Discover'); else render(); });

    // Explore bindings (manual Load More button — never pushes recommendation shelves down automatically!)
    if (m.subTab === 'explore') {
      const quickShelf = m.shelves[0];
      const list = pane.querySelector('#m-explore-track-list');
      if (list && quickShelf) bindTrackRows(list, quickShelf.items);
      pane.querySelector('#btn-m-play-quick')?.addEventListener('click', () => quickShelf?.items?.[0] && playTrack(quickShelf.items[0], quickShelf.items, false));
      pane.querySelector('#btn-m-home-more')?.addEventListener('click', loadMoreHomeSongs);
      bindCards(pane, quickShelf?.items || []);
    }

    // Search bindings
    if (m.subTab === 'search') {
      const list = pane.querySelector('#m-search-list');
      if (list) bindTrackRows(list, m.searchItems);
      else bindCards(pane, m.searchItems);
      pane.querySelector('#btn-m-search-more')?.addEventListener('click', loadMoreSearch);
      if (m.searchCont) attachObs('m-search-sentinel', loadMoreSearch);
    }

    // Now Playing bindings
    if (m.subTab === 'now' && m.currentTrack) {
      pane.querySelector('#m-now-play')?.addEventListener('click', togglePlay);
      pane.querySelector('#m-now-prev')?.addEventListener('click', prevTrack);
      pane.querySelector('#m-now-next')?.addEventListener('click', () => nextTrack(false));
      pane.querySelector('#m-now-shuffle')?.addEventListener('click', toggleShuffle);
      pane.querySelector('#m-now-repeat')?.addEventListener('click', cycleRepeat);
      pane.querySelector('#m-now-like')?.addEventListener('click', () => toggleLike(m.currentTrack));
      pane.querySelector('#m-now-dl')?.addEventListener('click', () => downloadTrack(m.currentTrack));
      pane.querySelector('#m-now-radio')?.addEventListener('click', async () => {
        toast('Starting Song Radio...');
        const rd = await window.clearTube.music.getRadio(m.currentTrack.videoId);
        if (rd?.tracks?.length) {
          m.queue = rd.tracks;
          m.queueIdx = m.queue.findIndex((t) => t.videoId === m.currentTrack.videoId);
          if (m.queueIdx < 0) m.queueIdx = 0;
          m.sideTab = 'queue';
          render();
          toast(`Loaded ${m.queue.length} Radio tracks!`);
        }
      });
      pane.querySelector('#m-now-scrub')?.addEventListener('input', (e) => seekPct(Number(e.target.value)));
      pane.querySelectorAll('[data-m-side]').forEach((b) => b.addEventListener('click', () => {
        m.sideTab = b.dataset.mSide;
        pane.querySelectorAll('[data-m-side]').forEach((x) => x.classList.toggle('active', x.dataset.mSide === m.sideTab));
        renderNowSide();
      }));
      pane.querySelectorAll('[data-m-artist]').forEach((b) => b.addEventListener('click', () => openArtist(b.dataset.mArtist)));
      pane.querySelectorAll('[data-m-col]').forEach((b) => b.addEventListener('click', () => openCollection(b.dataset.mCol)));
      renderNowSide();
      syncProgressUi();
    }

    // Collection bindings
    if (m.subTab === 'collection' && m.collection) {
      const c = m.collection;
      const list = pane.querySelector('#m-col-track-list');
      if (list) bindTrackRows(list, c.tracks);
      pane.querySelector('#btn-m-col-play')?.addEventListener('click', () => c.tracks[0] && playTrack(c.tracks[0], c.tracks, false));
      pane.querySelector('#btn-m-col-shuffle')?.addEventListener('click', () => {
        if (!c.tracks.length) return;
        m.shuffle = true;
        playTrack(c.tracks[Math.floor(Math.random() * c.tracks.length)], c.tracks, false);
      });
      pane.querySelector('#btn-m-col-save')?.addEventListener('click', async () => {
        const updated = await window.clearTube.local.createMusicPlaylist(c.title, c.tracks);
        if (updated) setLocalData(updated);
        toast(`Saved "${c.title}" (${c.tracks.length} tracks)`);
      });
      pane.querySelector('#btn-m-col-more')?.addEventListener('click', loadMoreCollection);
      if (c.continuation) attachObs('m-col-sentinel', loadMoreCollection);
    }

    // Artist bindings
    if (m.subTab === 'artist' && m.artist) {
      const a = m.artist;
      const list = pane.querySelector('#m-art-songs');
      if (list) bindTrackRows(list, a.topSongs);
      pane.querySelector('#btn-m-art-play')?.addEventListener('click', () => a.topSongs[0] && playTrack(a.topSongs[0], a.topSongs, false));
      bindCards(pane);
    }

    // Liked Songs bindings
    if (m.subTab === 'liked') {
      const liked = local.likedSongs || [];
      const list = pane.querySelector('#m-liked-list');
      if (list) bindTrackRows(list, liked);
      pane.querySelector('#btn-m-liked-play')?.addEventListener('click', () => liked[0] && playTrack(liked[0], liked, false));
      pane.querySelector('#btn-m-liked-shuffle')?.addEventListener('click', () => {
        if (!liked.length) return;
        m.shuffle = true;
        playTrack(liked[Math.floor(Math.random() * liked.length)], liked, false);
      });
    }

    // Playlists bindings
    if (m.subTab === 'playlists') {
      pane.querySelector('#m-create-pl-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = pane.querySelector('#m-pl-name')?.value || '';
        const updated = await window.clearTube.local.createMusicPlaylist(name, []);
        if (updated) setLocalData(updated);
        toast(`Created "${name}"`);
        render();
      });
      pane.querySelector('#btn-m-endmode')?.addEventListener('click', cycleRepeat);
      pane.querySelector('#m-import-pl-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const url = pane.querySelector('#m-pl-url')?.value || '';
        toast('Importing all songs from playlist...');
        const res = await window.clearTube.music.importPlaylist(url);
        if (res?.ok && res.data) {
          setLocalData(res.data);
          toast(`Imported "${res.title}" (${res.count} songs)!`);
          render();
        } else toast(res?.error || 'Import failed');
      });
      pane.querySelector('#btn-m-import-csv')?.addEventListener('click', async () => {
        toast('Opening CSV picker...');
        const res = await window.clearTube.music.importPlaylistCsv();
        if (res?.ok && res.data) {
          setLocalData(res.data);
          toast(`Imported ${res.importedPlaylists} playlist(s) (${res.totalTracks} songs)!`);
          render();
        } else if (res?.error && !res.canceled) toast(res.error);
      });
      const pls = local.musicPlaylists || [];
      pane.querySelectorAll('[data-mpl-list]').forEach((el) => {
        const pl = pls.find((p) => p.id === el.dataset.mplList);
        if (pl) bindTrackRows(el, pl.items);
      });
      pane.querySelectorAll('[data-mpl-play]').forEach((b) => b.addEventListener('click', () => {
        const pl = pls.find((p) => p.id === b.dataset.mplPlay);
        const firstOk = pl?.items?.find((t) => !t.unavailable) || pl?.items?.[0];
        if (firstOk) playTrack(firstOk, pl.items, false);
      }));
      pane.querySelectorAll('[data-mpl-check]').forEach((b) => b.addEventListener('click', async () => {
        b.disabled = true;
        b.textContent = 'Checking...';
        const res = await window.clearTube.music.checkPlaylistRemoved(b.dataset.mplCheck);
        if (res?.ok && res.data) {
          setLocalData(res.data);
          toast(res.removedCount ? `Found ${res.removedCount} removed / unavailable song(s)!` : 'All songs are available!');
          render();
        } else {
          b.disabled = false;
          b.textContent = 'Check Removed';
          toast(res?.error || 'Check failed');
        }
      }));
      pane.querySelectorAll('[data-mpl-addcur]').forEach((b) => b.addEventListener('click', async () => {
        if (!m.currentTrack) return toast('Play a song first');
        const updated = await window.clearTube.local.addToMusicPlaylist(b.dataset.mplAddcur, m.currentTrack);
        if (updated) setLocalData(updated);
        toast('Added current track!');
        render();
      }));
      pane.querySelectorAll('[data-mpl-del]').forEach((b) => b.addEventListener('click', async () => {
        const updated = await window.clearTube.local.deleteMusicPlaylist(b.dataset.mplDel);
        if (updated) setLocalData(updated);
        render();
      }));
      pane.querySelectorAll('[data-mpl-rm]').forEach((b) => b.addEventListener('click', async (e) => {
        e.stopPropagation();
        const updated = await window.clearTube.local.removeFromMusicPlaylist(b.dataset.mplRm, b.dataset.mplVid);
        if (updated) setLocalData(updated);
        render();
      }));
    }

    // History bindings
    if (m.subTab === 'history') {
      const hist = local.musicHistory || [];
      const list = pane.querySelector('#m-hist-list');
      if (list) bindTrackRows(list, hist);
      pane.querySelector('#btn-m-hist-clear')?.addEventListener('click', async () => {
        const updated = await window.clearTube.local.clearMusicHistory();
        if (updated) setLocalData(updated);
        render();
        toast('Music history cleared');
      });
    }

    syncTransportUi();
  }

  return {
    init: () => {
      bindDockOnce();
      render();
    },
    ensureLoaded: () => {
      bindDockOnce();
      if (!m.shelves.length && !m.homeLoading) loadHome('Discover');
      else render();
    },
    render,
    playTrack,
    search: (q, filter = 'all') => runSearch(q, filter),
    openCollection,
    openArtist,
    pauseMusic,
    isPlaying: () => Boolean(m.currentTrack && m.playing),
    hasTrack: () => Boolean(m.currentTrack),
    togglePlay,
    nextTrack: () => nextTrack(false),
    prevTrack,
    getState: () => ({
      subTab: m.subTab,
      currentTrack: m.currentTrack,
      playing: m.playing,
      queueLen: m.queue.length,
      lyricsFound: m.lyrics.found,
      shelvesCount: m.shelves.length
    }),
    openPlaylistsTab: () => {
      m.subTab = 'playlists';
      render();
    },
    syncDockVisibility: () => syncTransportUi(),
    applySettings: (s) => {
      if (Number(s?.musicQuickPicksCount)) m.homeLimit = Number(s.musicQuickPicksCount);
      if (s?.musicDefaultSide === 'lyrics' || s?.musicDefaultSide === 'queue') {
        m.sideTab = s.musicDefaultSide;
      }
      if (getActiveView() === 'music' && m.subTab === 'explore') render();
      syncTransportUi();
    }
  };
}
