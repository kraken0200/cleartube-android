const { net } = require('electron');

const YTM_BASE = 'https://music.youtube.com/youtubei/v1';
const YTM_HEADERS = {
  'Content-Type': 'application/json',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36',
  'Origin': 'https://music.youtube.com',
  'Referer': 'https://music.youtube.com/'
};
const CTX = {
  client: {
    clientName: 'WEB_REMIX',
    clientVersion: '1.20250101.01.00',
    hl: 'en',
    gl: 'US'
  }
};

const SEARCH_PARAMS = {
  songs: 'EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D',
  videos: 'EgWKAQIQAWoKEAMQBBAJEAoQBQ%3D%3D',
  albums: 'EgWKAQIYAWoKEAMQBBAJEAoQBQ%3D%3D',
  playlists: 'EgWKAQIoAWoKEAMQBBAJEAoQBQ%3D%3D',
  artists: 'EgWKAQIgAWoKEAMQBBAJEAoQBQ%3D%3D'
};

const cache = new Map();
const CACHE_TTL = 5 * 60 * 1000;

function getCached(key) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.val;
  return null;
}
function setCached(key, val) {
  cache.set(key, { at: Date.now(), val });
  return val;
}

async function ytmPost(endpoint, body = {}, queryParams = '') {
  const sep = queryParams ? `&${queryParams}` : '';
  const res = await net.fetch(`${YTM_BASE}/${endpoint}?prettyPrint=false${sep}`, {
    method: 'POST',
    headers: YTM_HEADERS,
    body: JSON.stringify({ context: CTX, ...body })
  });
  if (!res.ok) throw new Error(`YouTube Music HTTP ${res.status}`);
  return res.json();
}

function upgradeThumb(url) {
  if (!url) return '';
  return String(url)
    .replace(/=w\d+-h\d+[^&?]*/i, '=w544-h544-l90-rj')
    .replace(/=s\d+-/i, '=s544-');
}

function pickBestThumb(thumbs) {
  if (!Array.isArray(thumbs) || !thumbs.length) return '';
  return upgradeThumb(thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || '');
}

function runsText(obj) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  if (obj.simpleText) return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('');
  return '';
}

function parseResponsiveItem(item, filterHint = 'songs', albumMeta = null) {
  const r = item?.musicResponsiveListItemRenderer;
  if (!r) return null;

  const col0Runs = r.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const col1Runs = r.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const col2Runs = r.flexColumns?.[2]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const fixedText = runsText(r.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text);

  const title = col0Runs.map((x) => x.text).join('').trim() || 'Untitled';
  const thumbnail = pickBestThumb(r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails) || albumMeta?.thumbnail || '';
  const browseId = r.navigationEndpoint?.browseEndpoint?.browseId || '';
  const videoId =
    r.playlistItemData?.videoId ||
    col0Runs.find((x) => x.navigationEndpoint?.watchEndpoint?.videoId)?.navigationEndpoint?.watchEndpoint?.videoId ||
    r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
    '';

  // Extract artist & album links from column 1
  let artist = '';
  let artistId = '';
  let album = albumMeta?.title || '';
  let albumId = albumMeta?.browseId || '';
  let duration = fixedText || '';

  for (const run of col1Runs) {
    const t = String(run.text || '').trim();
    const bid = run.navigationEndpoint?.browseEndpoint?.browseId || '';
    if (bid.startsWith('UC') && !artistId) {
      artist = t;
      artistId = bid;
    } else if (bid.startsWith('MPRE') && !albumId) {
      album = t;
      albumId = bid;
    } else if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(t) && !duration) {
      duration = t;
    }
  }
  if (!artist) {
    const parts = runsText({ runs: col1Runs }).split('•').map((s) => s.trim()).filter(Boolean);
    const cleaned = parts.filter((p) => !/^(Song|Video|Album|Single|EP|Playlist|Artist|\d{4}|\d+:\d+|.*plays|.*views|.*subscribers)$/i.test(p));
    artist = cleaned[0] || albumMeta?.artist || '';
  }

  const plays = runsText({ runs: col2Runs }).trim();
  const subtitle = runsText({ runs: col1Runs }).trim();
  const greyed = r.musicItemRendererDisplayPolicy === 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT';
  const deletedTitle = /^\[(deleted|private|unavailable) video\]$|^a video that has been removed$|^song unavailable$/i.test(title);
  const isUnavailable = Boolean(greyed || deletedTitle);
  const unavailableReason = isUnavailable
    ? (/private/i.test(title) ? 'Private' : /deleted|removed/i.test(title) ? 'Removed' : 'Taken down')
    : '';

  if (filterHint === 'albums' || (browseId.startsWith('MPRE') && !videoId)) {
    return {
      kind: 'album',
      browseId: browseId || albumId,
      title,
      artist: artist || subtitle,
      artistId,
      subtitle,
      thumbnail,
      year: (subtitle.match(/\b(19|20)\d{2}\b/) || [])[0] || ''
    };
  }
  if (filterHint === 'playlists' || (browseId.startsWith('VL') || browseId.startsWith('PL'))) {
    return {
      kind: 'playlist',
      browseId: browseId.startsWith('VL') ? browseId : `VL${browseId}`,
      title,
      artist: artist || subtitle,
      subtitle,
      thumbnail
    };
  }
  if (filterHint === 'artists' || (browseId.startsWith('UC') && !videoId)) {
    return {
      kind: 'artist',
      browseId,
      channelId: browseId,
      name: title,
      title,
      subtitle,
      thumbnail
    };
  }
  if (!videoId) return null;

  return {
    kind: filterHint === 'videos' ? 'video' : 'song',
    videoId,
    title,
    artist: artist || 'YouTube Music',
    artistId,
    album,
    albumId,
    duration,
    plays,
    subtitle,
    thumbnail: thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    url: `https://music.youtube.com/watch?v=${videoId}`,
    unavailable: isUnavailable,
    unavailableReason
  };
}

function parseTwoRowItem(item) {
  const r = item?.musicTwoRowItemRenderer;
  if (!r) return null;
  const title = runsText(r.title).trim() || 'Untitled';
  const subtitle = runsText(r.subtitle).trim();
  const thumbnail = pickBestThumb(r.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails);
  const videoId = r.navigationEndpoint?.watchEndpoint?.videoId || '';
  const browseId = r.navigationEndpoint?.browseEndpoint?.browseId || '';
  const artistRun = (r.subtitle?.runs || []).find((x) => x.navigationEndpoint?.browseEndpoint?.browseId?.startsWith('UC'));

  if (browseId.startsWith('MPRE')) {
    return {
      kind: 'album',
      browseId,
      title,
      artist: artistRun?.text || subtitle.split('•')[0]?.trim() || '',
      artistId: artistRun?.navigationEndpoint?.browseEndpoint?.browseId || '',
      subtitle,
      thumbnail
    };
  }
  if (browseId.startsWith('VL') || browseId.startsWith('PL') || browseId.startsWith('RDCLAK')) {
    return {
      kind: 'playlist',
      browseId,
      title,
      artist: subtitle,
      subtitle,
      thumbnail
    };
  }
  if (browseId.startsWith('UC')) {
    return {
      kind: 'artist',
      browseId,
      channelId: browseId,
      name: title,
      title,
      subtitle,
      thumbnail
    };
  }
  if (!videoId) return null;
  return {
    kind: 'song',
    videoId,
    title,
    artist: artistRun?.text || subtitle.split('•')[0]?.trim() || 'YouTube Music',
    artistId: artistRun?.navigationEndpoint?.browseEndpoint?.browseId || '',
    album: '',
    duration: '',
    subtitle,
    thumbnail: thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    url: `https://music.youtube.com/watch?v=${videoId}`,
    unavailable: isUnavailable,
    unavailableReason
  };
}

function parseShelfContinuation(ms) {
  const cont = ms?.continuations?.[0]?.nextContinuationData;
  if (!cont?.continuation) return null;
  return {
    token: cont.continuation,
    itct: cont.clickTrackingParams || ''
  };
}

function detectEditionBadge(title) {
  const s = String(title || '');
  if (/slowed.*reverb|reverb.*slowed/i.test(s)) return 'Slowed + Reverb';
  if (/\bslowed\b/i.test(s)) return 'Slowed';
  if (/sped\s*up|speed\s*up|nightcore/i.test(s)) return 'Sped Up';
  if (/ultimate\s*(edition|version)|deluxe\s*(edition|version)/i.test(s)) return 'Ultimate Ed.';
  if (/extended\s*(edition|version|mix)/i.test(s)) return 'Extended';
  if (/\b8d\b|bass\s*boosted/i.test(s)) return '8D / Boosted';
  if (/instrumental|karaoke/i.test(s)) return 'Instrumental';
  if (/\bacapella\b|vocals?\s*only/i.test(s)) return 'Acapella';
  if (/\blive\b|\bconcert\b/i.test(s) && !/live\s*your/i.test(s)) return 'Live';
  if (/\bremix\b|\bmashup\b|\bedit\b/i.test(s) && !/radio edit/i.test(s)) return 'Remix / Edit';
  if (/acoustic|unplugged/i.test(s)) return 'Acoustic';
  return '';
}

function parseCardShelf(card) {
  if (!card?.title) return null;
  const title = runsText(card.title).trim();
  const vid =
    card.onTap?.watchEndpoint?.videoId ||
    card.buttons?.find((b) => b.buttonRenderer?.command?.watchEndpoint?.videoId)?.buttonRenderer?.command?.watchEndpoint?.videoId ||
    '';
  if (!vid) return null;
  const subRuns = card.subtitle?.runs || [];
  const artistRun = subRuns.find((r) => r.navigationEndpoint?.browseEndpoint?.browseId?.startsWith('UC'));
  const durRun = subRuns.find((r) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(String(r.text || '').trim()));
  const thumbnail = pickBestThumb(card.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails);
  const subtitle = runsText(card.subtitle).trim();
  return {
    kind: /\bvideo\b/i.test(subtitle) ? 'video' : 'song',
    videoId: vid,
    title,
    artist: artistRun?.text || subtitle.split('•')[1]?.trim() || subtitle.split('•')[0]?.trim() || 'YouTube Music',
    artistId: artistRun?.navigationEndpoint?.browseEndpoint?.browseId || '',
    album: '',
    duration: durRun?.text || '',
    subtitle,
    edition: detectEditionBadge(title),
    thumbnail: thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
    url: `https://music.youtube.com/watch?v=${vid}`
  };
}

async function searchMusic(query, filter = 'all') {
  const q = String(query || '').trim();
  if (!q) return { items: [], continuation: null, filter };
  const f = filter === 'all' || SEARCH_PARAMS[filter] ? filter : 'all';
  const cacheKey = `search:${f}:${q.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  // "all" combines Top Result card + Songs + Videos so EVERY edition (Ultimate, Slowed+Reverb, Remixes, Extended) appears!
  if (f === 'all') {
    const [rawRes, songsRes, videosRes] = await Promise.allSettled([
      ytmPost('search', { query: q }),
      ytmPost('search', { query: q, params: SEARCH_PARAMS.songs }),
      ytmPost('search', { query: q, params: SEARCH_PARAMS.videos })
    ]);

    const seen = new Set();
    const items = [];
    const add = (item) => {
      if (!item?.videoId || seen.has(item.videoId)) return;
      seen.add(item.videoId);
      if (!item.edition) item.edition = detectEditionBadge(item.title);
      items.push(item);
    };

    if (rawRes.status === 'fulfilled') {
      const secs = rawRes.value?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
      for (const s of secs) {
        if (s.musicCardShelfRenderer) {
          add(parseCardShelf(s.musicCardShelfRenderer));
          for (const sub of s.musicCardShelfRenderer.contents || []) {
            add(parseResponsiveItem(sub, 'songs'));
          }
        }
        if (s.musicShelfRenderer) {
          for (const c of s.musicShelfRenderer.contents || []) {
            const parsed = parseResponsiveItem(c, 'songs');
            if (parsed?.videoId) add(parsed);
          }
        }
      }
    }

    // Interleave Videos (editions/remixes/slowed) and Songs (official releases) so both shine right at the top!
    const vShelf = videosRes.status === 'fulfilled'
      ? (videosRes.value?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || []).find((x) => x.musicShelfRenderer)?.musicShelfRenderer
      : null;
    const sShelf = songsRes.status === 'fulfilled'
      ? (songsRes.value?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || []).find((x) => x.musicShelfRenderer)?.musicShelfRenderer
      : null;

    const vItems = (vShelf?.contents || []).map((c) => parseResponsiveItem(c, 'videos')).filter(Boolean);
    const sItems = (sShelf?.contents || []).map((c) => parseResponsiveItem(c, 'songs')).filter(Boolean);
    const maxLen = Math.max(vItems.length, sItems.length);
    for (let i = 0; i < maxLen; i++) {
      if (sItems[i]) add(sItems[i]);
      if (vItems[i]) add(vItems[i]);
    }

    const vCont = parseShelfContinuation(vShelf);
    const sCont = parseShelfContinuation(sShelf);
    const continuation = vCont ? { ...vCont, filter: 'videos' } : (sCont ? { ...sCont, filter: 'songs' } : null);

    return setCached(cacheKey, { items, filter: 'all', continuation });
  }

  const json = await ytmPost('search', { query: q, params: SEARCH_PARAMS[f] });
  const sections =
    json?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
  const shelf = sections.find((x) => x.musicShelfRenderer)?.musicShelfRenderer;
  const items = (shelf?.contents || [])
    .map((c) => {
      const parsed = parseResponsiveItem(c, f);
      if (parsed && parsed.videoId) parsed.edition = detectEditionBadge(parsed.title);
      return parsed;
    })
    .filter(Boolean);
  const cont = parseShelfContinuation(shelf);

  return setCached(cacheKey, {
    items,
    filter: f,
    continuation: cont ? { ...cont, filter: f } : null
  });
}

async function searchMusicMore(continuation) {
  if (!continuation?.token) return { items: [], continuation: null };
  const f = continuation.filter || 'songs';
  const qp = `ctoken=${encodeURIComponent(continuation.token)}&continuation=${encodeURIComponent(continuation.token)}&itct=${encodeURIComponent(continuation.itct || '')}`;
  const json = await ytmPost('search', {}, qp);
  const sc = json?.continuationContents?.musicShelfContinuation;
  const items = (sc?.contents || [])
    .map((c) => {
      const parsed = parseResponsiveItem(c, f);
      if (parsed && parsed.videoId) parsed.edition = detectEditionBadge(parsed.title);
      return parsed;
    })
    .filter(Boolean);
  const cont = parseShelfContinuation(sc);
  return {
    items,
    filter: f,
    continuation: cont ? { ...cont, filter: f } : null
  };
}

async function getMusicHome(mood = 'Discover') {
  const cacheKey = `home:${mood}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const shelves = [];
  if (mood === 'Discover') {
    try {
      const json = await ytmPost('browse', { browseId: 'FEmusic_home' });
      const sl = json?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer;
      const pushShelvesFrom = (secs) => {
        for (const s of secs || []) {
          const car = s.musicCarouselShelfRenderer;
          if (!car) continue;
          const title = runsText(car.header?.musicCarouselShelfBasicHeaderRenderer?.title).trim();
          const items = (car.contents || []).map((c) => parseTwoRowItem(c) || parseResponsiveItem(c)).filter(Boolean);
          if (title && items.length && !shelves.some((x) => x.title === title)) {
            shelves.push({ title, items });
          }
        }
      };
      pushShelvesFrom(sl?.contents);
      // Fetch one continuation page of FEmusic_home so New Year's Eve / themed recommendation shelves always show!
      const cont = sl?.continuations?.[0]?.nextContinuationData;
      if (cont?.continuation) {
        try {
          const qp = `ctoken=${encodeURIComponent(cont.continuation)}&continuation=${encodeURIComponent(cont.continuation)}&itct=${encodeURIComponent(cont.clickTrackingParams || '')}`;
          const more = await ytmPost('browse', {}, qp);
          pushShelvesFrom(more?.continuationContents?.sectionListContinuation?.contents);
        } catch {
          // non-fatal
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Always add rich Quick Picks song shelf matching the selected mood
  const moodQueryMap = {
    Discover: 'popular single songs billboard hits',
    Chill: 'chill indie relaxing songs',
    'Lo-Fi': 'lofi chill beats study',
    Workout: 'high energy workout music',
    Focus: 'deep focus instrumental ambient',
    'Hip-Hop': 'popular hip hop rap songs',
    Pop: 'trending pop hits',
    Rock: 'best rock songs classics modern',
    Electronic: 'electronic dance synthwave music',
    Jazz: 'smooth jazz cafe music'
  };
  const q = moodQueryMap[mood] || `${mood} music`;
  const quick = await searchMusic(q, 'songs');
  if (quick.items.length) {
    shelves.unshift({ title: mood === 'Discover' ? 'Quick Picks' : `${mood} Songs`, items: quick.items, continuation: quick.continuation });
  }

  // Also grab albums/playlists for richer discovery when browsing a mood
  if (mood !== 'Discover') {
    try {
      const pls = await searchMusic(`${mood} playlist`, 'playlists');
      if (pls.items.length) shelves.push({ title: `${mood} Playlists`, items: pls.items.slice(0, 12) });
    } catch {
      // non-fatal
    }
  }

  return setCached(cacheKey, { mood, shelves, continuation: quick.continuation || null });
}

async function getMusicCollection(rawId) {
  let browseId = String(rawId || '').trim();
  if (!browseId) throw new Error('Missing album or playlist ID');
  if (/^(PL|OLAK|RDCLAK|FL|UU)/.test(browseId)) browseId = `VL${browseId}`;

  const cacheKey = `col:${browseId}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const json = await ytmPost('browse', { browseId });
  const twoCol = json?.contents?.twoColumnBrowseResultsRenderer;
  const header =
    twoCol?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.musicResponsiveHeaderRenderer ||
    json?.header?.musicDetailHeaderRenderer ||
    json?.header?.musicEditablePlaylistDetailHeaderRenderer?.header?.musicDetailHeaderRenderer ||
    {};

  const title = runsText(header.title).trim() || 'Collection';
  const subtitle = runsText(header.subtitle).trim();
  const secondSubtitle = runsText(header.secondSubtitle).trim();
  const artistRuns = header.straplineTextOne?.runs || header.subtitle?.runs || [];
  const artistRun = artistRuns.find((r) => r.navigationEndpoint?.browseEndpoint?.browseId?.startsWith('UC'));
  const artist = artistRun?.text || subtitle.split('•')[0]?.trim() || '';
  const artistId = artistRun?.navigationEndpoint?.browseEndpoint?.browseId || '';
  const thumbnail = pickBestThumb(header.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || header.thumbnail?.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails);

  const secContents =
    twoCol?.secondaryContents?.sectionListRenderer?.contents ||
    json?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents ||
    [];
  const shelf =
    secContents.find((x) => x.musicShelfRenderer)?.musicShelfRenderer ||
    secContents.find((x) => x.musicPlaylistShelfRenderer)?.musicPlaylistShelfRenderer;

  const meta = { title, browseId, artist, thumbnail };
  const tracks = (shelf?.contents || []).map((c) => parseResponsiveItem(c, 'songs', meta)).filter((x) => x && x.videoId);
  const cont = parseShelfContinuation(shelf);

  return setCached(cacheKey, {
    browseId,
    title,
    subtitle,
    secondSubtitle,
    artist,
    artistId,
    thumbnail,
    kind: browseId.startsWith('MPRE') ? 'album' : 'playlist',
    tracks,
    continuation: cont ? { ...cont, browseId, meta } : null
  });
}

async function getMusicCollectionMore(continuation) {
  if (!continuation?.token) return { tracks: [], continuation: null };
  const qp = `ctoken=${encodeURIComponent(continuation.token)}&continuation=${encodeURIComponent(continuation.token)}&itct=${encodeURIComponent(continuation.itct || '')}`;
  const json = await ytmPost('browse', {}, qp);
  const sc =
    json?.continuationContents?.musicPlaylistShelfContinuation ||
    json?.continuationContents?.musicShelfContinuation;
  const tracks = (sc?.contents || []).map((c) => parseResponsiveItem(c, 'songs', continuation.meta)).filter((x) => x && x.videoId);
  const cont = parseShelfContinuation(sc);
  return {
    tracks,
    continuation: cont ? { ...cont, browseId: continuation.browseId, meta: continuation.meta } : null
  };
}

async function getMusicArtist(channelId) {
  const id = String(channelId || '').trim();
  if (!id) throw new Error('Missing artist channel ID');
  const cacheKey = `artist:${id}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const json = await ytmPost('browse', { browseId: id });
  const hdr = json?.header?.musicImmersiveHeaderRenderer || json?.header?.musicVisualHeaderRenderer || {};
  const name = runsText(hdr.title).trim() || 'Artist';
  const subscribers = runsText(hdr.subscriptionButton?.subscribeButtonRenderer?.subscriberCountText).trim();
  const description = runsText(hdr.description).trim();
  const banner = pickBestThumb(hdr.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || hdr.background?.musicThumbnailRenderer?.thumbnail?.thumbnails);

  const secs =
    json?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];

  const songShelf = secs.find((x) => x.musicShelfRenderer)?.musicShelfRenderer;
  const topSongs = (songShelf?.contents || []).map((c) => parseResponsiveItem(c, 'songs', { artist: name })).filter((x) => x && x.videoId);

  const shelves = [];
  for (const s of secs) {
    const car = s.musicCarouselShelfRenderer;
    if (!car) continue;
    const title = runsText(car.header?.musicCarouselShelfBasicHeaderRenderer?.title).trim();
    const items = (car.contents || []).map((c) => parseTwoRowItem(c)).filter(Boolean);
    if (title && items.length) shelves.push({ title, items });
  }

  return setCached(cacheKey, { channelId: id, name, subscribers, description, banner, topSongs, shelves });
}

async function getMusicRadio(videoId) {
  const vid = String(videoId || '').trim();
  if (!vid) return { tracks: [], lyricsBrowseId: null };
  const json = await ytmPost('next', { videoId: vid, playlistId: `RDAMVM${vid}` });
  const tabs = json?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs || [];
  const queueItems = tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents || [];

  const tracks = [];
  for (const q of queueItems) {
    const pv = q.playlistPanelVideoRenderer;
    if (!pv?.videoId) continue;
    const bylineRuns = pv.shortBylineText?.runs || pv.longBylineText?.runs || [];
    const artistRun = bylineRuns.find((r) => r.navigationEndpoint?.browseEndpoint?.browseId?.startsWith('UC'));
    const albumRun = bylineRuns.find((r) => r.navigationEndpoint?.browseEndpoint?.browseId?.startsWith('MPRE'));
    tracks.push({
      kind: 'song',
      videoId: pv.videoId,
      title: runsText(pv.title).trim() || 'Untitled',
      artist: artistRun?.text || runsText(pv.shortBylineText).split('•')[0]?.trim() || 'YouTube Music',
      artistId: artistRun?.navigationEndpoint?.browseEndpoint?.browseId || '',
      album: albumRun?.text || '',
      albumId: albumRun?.navigationEndpoint?.browseEndpoint?.browseId || '',
      duration: runsText(pv.lengthText).trim(),
      thumbnail: pickBestThumb(pv.thumbnail?.thumbnails) || `https://i.ytimg.com/vi/${pv.videoId}/hqdefault.jpg`,
      url: `https://music.youtube.com/watch?v=${pv.videoId}`
    });
  }

  const lyricsTab = tabs.find((t) => /lyrics/i.test(t.tabRenderer?.title || ''));
  const lyricsBrowseId = lyricsTab?.tabRenderer?.endpoint?.browseEndpoint?.browseId || null;

  return { tracks, lyricsBrowseId };
}

async function getMusicLyrics(videoId) {
  const vid = String(videoId || '').trim();
  if (!vid) return { found: false, text: '', source: '' };
  const cacheKey = `lyrics:${vid}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  try {
    const nx = await ytmPost('next', { videoId: vid, playlistId: `RDAMVM${vid}` });
    const tabs = nx?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs || [];
    const lyricsTab = tabs.find((t) => /lyrics/i.test(t.tabRenderer?.title || ''));
    const browseId = lyricsTab?.tabRenderer?.endpoint?.browseEndpoint?.browseId;
    if (!browseId) return setCached(cacheKey, { found: false, text: '', source: '' });

    const lyr = await ytmPost('browse', { browseId });
    const sec = lyr?.contents?.sectionListRenderer?.contents?.[0]?.musicDescriptionShelfRenderer;
    const text = runsText(sec?.description).trim();
    const source = runsText(sec?.footer).trim();
    return setCached(cacheKey, { found: Boolean(text), text, source });
  } catch {
    return { found: false, text: '', source: '' };
  }
}

function extractPlaylistId(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/[?&]list=([\w-]+)/i);
  if (m) return m[1];
  return s.replace(/^VL/i, '');
}

async function getFullMusicPlaylist(rawUrlOrId, ytdlpFallback = null, maxTracks = 1500) {
  const cleanId = extractPlaylistId(rawUrlOrId);
  if (!cleanId) throw new Error('Enter a valid YouTube Music or YouTube playlist URL or ID.');

  let title = '';
  let thumbnail = '';
  let tracks = [];
  const seen = new Set();
  const pushUnique = (list) => {
    for (const t of list || []) {
      if (!t?.videoId || seen.has(t.videoId)) continue;
      seen.add(t.videoId);
      tracks.push({
        videoId: t.videoId,
        title: t.title || 'Untitled Track',
        artist: t.artist || t.channel || 'YouTube Music',
        artistId: t.artistId || '',
        album: t.album || '',
        duration: t.duration || '',
        thumbnail: t.thumbnail || `https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg`,
        url: `https://music.youtube.com/watch?v=${t.videoId}`
      });
      if (tracks.length >= maxTracks) break;
    }
  };

  // Primary: YouTube Music InnerTube (follows all continuation pages!)
  try {
    const first = await getMusicCollection(cleanId);
    title = first.title || 'Imported Playlist';
    thumbnail = first.thumbnail || '';
    pushUnique(first.tracks);
    let cont = first.continuation;
    let pages = 0;
    while (cont && tracks.length < maxTracks && pages < 20) {
      pages++;
      const more = await getMusicCollectionMore(cont);
      if (!more?.tracks?.length) break;
      const before = tracks.length;
      pushUnique(more.tracks);
      if (tracks.length === before) break;
      cont = more.continuation;
    }
  } catch {
    // Fall through to yt-dlp / youtubei fallback
  }

  // Fallback: standard YouTube playlist parser (handles playlists YTM rejects)
  if (!tracks.length && ytdlpFallback?.getPlaylistVideos) {
    const pl = await ytdlpFallback.getPlaylistVideos(cleanId);
    title = pl.title || title || 'Imported Playlist';
    pushUnique(pl.items);
    let cont = pl.continuation;
    let pages = 0;
    while (cont && tracks.length < maxTracks && pages < 20) {
      pages++;
      const more = await ytdlpFallback.getPlaylistMore(cont);
      if (!more?.items?.length) break;
      const before = tracks.length;
      pushUnique(more.items);
      if (tracks.length === before) break;
      cont = more.continuation;
    }
  }

  if (!tracks.length) {
    throw new Error('Could not find any songs. Make sure the playlist is Public or Unlisted — or import its CSV from Google Takeout.');
  }
  return { id: cleanId, title: title || 'Imported Playlist', thumbnail, tracks };
}

function parseCsvLine(line) {
  const cols = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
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

function parseTakeoutPlaylistCsv(csvText, fallbackName = 'Imported Music Playlist') {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { name: fallbackName, tracks: [] };

  const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const vidIdx = header.findIndex((h) => h === 'video id' || h === 'videoid' || h === 'video_id');
  const titleIdx = header.findIndex((h) => h === 'song title' || h === 'title');
  const artistIdx = header.findIndex((h) => h === 'artist name 1' || h === 'artist' || h === 'artist name');
  const albumIdx = header.findIndex((h) => h === 'album title' || h === 'album');

  // If Takeout has a single column / first col matches 11-char ID
  const fallbackIdx = vidIdx >= 0 ? vidIdx : 0;
  const tracks = [];
  const seen = new Set();

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const vid = String(cols[fallbackIdx] || '').trim();
    if (!/^[\w-]{11}$/.test(vid) || seen.has(vid)) continue;
    seen.add(vid);
    tracks.push({
      videoId: vid,
      title: titleIdx >= 0 && cols[titleIdx] ? cols[titleIdx].trim() : '',
      artist: artistIdx >= 0 && cols[artistIdx] ? cols[artistIdx].trim() : '',
      album: albumIdx >= 0 && cols[albumIdx] ? cols[albumIdx].trim() : '',
      duration: '',
      thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      url: `https://music.youtube.com/watch?v=${vid}`
    });
  }

  return { name: fallbackName, tracks };
}

async function hydrateTrackMetadata(tracks, limit = 80, checkAll = false) {
  const target = checkAll ? tracks : tracks.filter((t) => !t.title || t.title === 'Untitled Track');
  const needsMeta = target.slice(0, limit);
  const batchSize = 8;
  for (let i = 0; i < needsMeta.length; i += batchSize) {
    const batch = needsMeta.slice(i, i + batchSize);
    await Promise.allSettled(batch.map(async (t) => {
      try {
        const res = await net.fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${t.videoId}`)}&format=json`);
        if (res.status === 404) {
          t.unavailable = true;
          t.unavailableReason = 'Removed';
          if (!t.title) t.title = `Removed Video (${t.videoId})`;
          return;
        }
        if (res.status === 401 || res.status === 403) {
          t.unavailable = true;
          t.unavailableReason = 'Private';
          if (!t.title) t.title = `Private Video (${t.videoId})`;
          return;
        }
        if (!res.ok) return;
        const j = await res.json();
        t.unavailable = false;
        t.unavailableReason = '';
        if (j?.title) t.title = String(j.title).trim();
        if (j?.author_name && !t.artist) t.artist = String(j.author_name).replace(/\s*-\s*Topic$/i, '').trim();
        if (j?.thumbnail_url) t.thumbnail = j.thumbnail_url;
      } catch {
        // non-fatal
      }
    }));
  }
  for (const t of tracks) {
    if (!t.title) t.title = `Track (${t.videoId})`;
    if (!t.artist) t.artist = 'YouTube Music';
  }
  return tracks;
}

module.exports = {
  getMusicHome,
  searchMusic,
  searchMusicMore,
  getMusicCollection,
  getMusicCollectionMore,
  getMusicArtist,
  getMusicRadio,
  getMusicLyrics,
  extractPlaylistId,
  getFullMusicPlaylist,
  parseTakeoutPlaylistCsv,
  hydrateTrackMetadata
};
