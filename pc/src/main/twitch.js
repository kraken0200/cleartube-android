const { net } = require('electron');
const streamProxy = require('./streamProxy');

const TWITCH_CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
const GQL_URL = 'https://gql.twitch.tv/gql';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

function formatViewers(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(num >= 10_000 ? 0 : 1)}K`;
  return String(num);
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (x) => String(x).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

async function gql(query, variables = {}) {
  const res = await net.fetch(GQL_URL, {
    method: 'POST',
    headers: {
      'Client-ID': TWITCH_CLIENT_ID,
      'Content-Type': 'application/json',
      'User-Agent': UA
    },
    body: JSON.stringify([{ query, variables }])
  });
  if (!res.ok) throw new Error(`Twitch API HTTP ${res.status}`);
  const json = await res.json();
  const payload = Array.isArray(json) ? json[0] : json;
  if (payload?.errors?.length && !payload?.data) {
    throw new Error(payload.errors[0].message || 'Twitch GraphQL error');
  }
  return payload?.data || {};
}

function normalizeStreamNode(node, cursor = null) {
  if (!node?.broadcaster?.login) return null;
  const login = node.broadcaster.login;
  return {
    id: String(node.id || login),
    kind: 'live',
    isLive: true,
    login,
    displayName: node.broadcaster.displayName || login,
    avatar: node.broadcaster.profileImageURL || '',
    title: node.title || `${node.broadcaster.displayName || login} Live`,
    game: node.game?.displayName || node.game?.name || '',
    gameId: node.game?.id || '',
    viewers: Number(node.viewersCount) || 0,
    viewersText: `${formatViewers(node.viewersCount)} watching`,
    thumbnail: node.previewImageURL || `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-440x248.jpg`,
    createdAt: node.createdAt || '',
    url: `https://www.twitch.tv/${login}`,
    cursor
  };
}

function parseTwitchInput(input) {
  const s = String(input || '').trim();
  const vodMatch = s.match(/(?:twitch\.tv\/videos\/|^vod:)(\d+)/i);
  if (vodMatch) return { type: 'vod', id: vodMatch[1] };
  const chMatch = s.match(/twitch\.tv\/([a-zA-Z0-9_]{2,25})(?:[/?#]|$)/i);
  if (chMatch && !['directory', 'videos', 'downloads', 'settings', 'search'].includes(chMatch[1].toLowerCase())) {
    return { type: 'live', login: chMatch[1].toLowerCase() };
  }
  if (/^[a-zA-Z0-9_]{2,25}$/.test(s)) return { type: 'live', login: s.toLowerCase() };
  return null;
}

function parseMasterM3u8(raw) {
  const lines = String(raw || '').split(/\r?\n/);
  const mediaNames = new Map(); // group-id -> NAME
  const qualities = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('#EXT-X-MEDIA:')) {
      const grp = (line.match(/GROUP-ID="([^"]+)"/) || [])[1];
      const name = (line.match(/NAME="([^"]+)"/) || [])[1];
      if (grp && name) mediaNames.set(grp, name);
    } else if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const url = (lines[i + 1] || '').trim();
      if (!url || !/^https?:\/\//i.test(url)) continue;
      const vidGrp = (line.match(/VIDEO="([^"]+)"/) || [])[1] || '';
      const res = (line.match(/RESOLUTION=(\d+)x(\d+)/) || [])[2];
      const fps = Math.round(Number((line.match(/FRAME-RATE=([\d.]+)/) || [])[1]) || 0);
      const bw = Number((line.match(/BANDWIDTH=(\d+)/) || [])[1]) || 0;
      const isAudioOnly = vidGrp.toLowerCase() === 'audio_only';
      let label = mediaNames.get(vidGrp) || (res ? `${res}p${fps >= 50 ? fps : ''}` : isAudioOnly ? 'Audio Only' : 'Auto');
      if (/chunked/i.test(vidGrp) && !/source/i.test(label)) label = `${label} (Source)`;
      qualities.push({
        label,
        height: isAudioOnly ? 0 : (Number(res) || 720),
        bandwidth: bw,
        isAudioOnly,
        rawUrl: url,
        videoUrl: url,
        isHls: true
      });
    }
  }

  qualities.sort((a, b) => {
    if (a.isAudioOnly !== b.isAudioOnly) return a.isAudioOnly ? 1 : -1;
    if (b.height !== a.height) return b.height - a.height;
    return b.bandwidth - a.bandwidth;
  });
  return qualities;
}

async function getBrowse({ game = '', limit = 30, sort = 'VIEWER_COUNT' } = {}) {
  try {
    const cleanGame = String(game || '').trim();
    const safeLimit = Math.max(1, Math.min(30, Number(limit) || 30));
    const safeSort = sort === 'RECENT' ? 'RECENT' : 'VIEWER_COUNT';
    const streamsPromise = cleanGame
      ? gql(
          `query($name: String!, $limit: Int!, $sort: StreamSort!) {
            game(name: $name) {
              id name displayName
              streams(first: $limit, options: { sort: $sort }) {
                edges { cursor node { id title viewersCount createdAt broadcaster { id login displayName profileImageURL(width: 70) } game { id name displayName } previewImageURL(width: 440, height: 248) } }
              }
            }
          }`,
          { name: cleanGame, limit: safeLimit, sort: safeSort }
        )
      : gql(
          `query($limit: Int!, $sort: StreamSort!) {
            streams(first: $limit, options: { sort: $sort }) {
              edges { cursor node { id title viewersCount createdAt broadcaster { id login displayName profileImageURL(width: 70) } game { id name displayName } previewImageURL(width: 440, height: 248) } }
            }
          }`,
          { limit: safeLimit, sort: safeSort }
        );

    const gamesPromise = !cleanGame && safeSort === 'VIEWER_COUNT'
      ? gql(
          `query($limit: Int!) {
            games(first: $limit) {
              edges { node { id name displayName viewersCount boxArtURL(width: 188, height: 250) } }
            }
          }`,
          { limit: 30 }
        )
      : Promise.resolve(null);

    const [sData, gData] = await Promise.all([streamsPromise, gamesPromise]);
    const conn = cleanGame ? sData?.game?.streams : sData?.streams;
    const edges = conn?.edges || [];
    const streams = edges.map((e) => normalizeStreamNode(e.node, e.cursor)).filter(Boolean);
    const categories = (gData?.games?.edges || []).map((e) => ({
      id: e.node.id,
      name: e.node.name,
      displayName: e.node.displayName || e.node.name,
      viewers: Number(e.node.viewersCount) || 0,
      viewersText: `${formatViewers(e.node.viewersCount)} watching`,
      boxArt: e.node.boxArtURL || ''
    }));

    return {
      ok: true,
      streams,
      categories
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to load Twitch streams', streams: [], categories: [] };
  }
}

async function search(query) {
  const q = String(query || '').trim();
  if (!q) return { ok: true, streams: [], channels: [], categories: [] };
  try {
    const data = await gql(
      `query($q: String!) {
        searchFor(userQuery: $q, platform: "web") {
          channels {
            items {
              id login displayName profileImageURL(width: 70)
              followers { totalCount }
              stream {
                id title viewersCount createdAt
                game { id name displayName }
                previewImageURL(width: 440, height: 248)
              }
            }
          }
          categories {
            items { id name displayName viewersCount boxArtURL(width: 188, height: 250) }
          }
        }
      }`,
      { q }
    );
    const chItems = data?.searchFor?.channels?.items || [];
    const streams = [];
    const channels = [];
    for (const c of chItems) {
      channels.push({
        login: c.login,
        displayName: c.displayName || c.login,
        avatar: c.profileImageURL || '',
        followers: Number(c.followers?.totalCount) || 0,
        followersText: `${formatViewers(c.followers?.totalCount || 0)} followers`,
        isLive: Boolean(c.stream),
        title: c.stream?.title || '',
        game: c.stream?.game?.displayName || c.stream?.game?.name || '',
        viewers: Number(c.stream?.viewersCount) || 0,
        viewersText: c.stream ? `${formatViewers(c.stream.viewersCount)} watching` : 'Offline',
        thumbnail: c.stream?.previewImageURL || ''
      });
      if (c.stream) {
        streams.push(normalizeStreamNode({ ...c.stream, broadcaster: c }));
      }
    }
    const categories = (data?.searchFor?.categories?.items || []).slice(0, 10).map((g) => ({
      id: g.id,
      name: g.name,
      displayName: g.displayName || g.name,
      viewers: Number(g.viewersCount) || 0,
      viewersText: `${formatViewers(g.viewersCount)} watching`,
      boxArt: g.boxArtURL || ''
    }));
    return { ok: true, streams: streams.filter(Boolean), channels, categories };
  } catch (err) {
    return { ok: false, error: err?.message || 'Twitch search failed', streams: [], channels: [], categories: [] };
  }
}

async function getChannel(loginRaw) {
  const login = String(loginRaw || '').trim().toLowerCase().replace(/^@/, '');
  if (!login) return { ok: false, error: 'Missing channel login' };
  try {
    const data = await gql(
      `query($login: String!) {
        user(login: $login) {
          id login displayName description bannerImageURL
          profileImageURL(width: 150)
          followers { totalCount }
          stream {
            id title viewersCount createdAt
            game { id name displayName }
            previewImageURL(width: 640, height: 360)
          }
          videos(first: 20, type: ARCHIVE, sort: TIME) {
            edges {
              node {
                id title viewCount lengthSeconds createdAt
                previewThumbnailURL(width: 440, height: 248)
                game { displayName name }
              }
            }
          }
        }
      }`,
      { login }
    );
    const u = data?.user;
    if (!u) return { ok: false, error: `Twitch channel "${login}" not found.` };
    return {
      ok: true,
      channel: {
        id: u.id,
        login: u.login,
        displayName: u.displayName || u.login,
        description: u.description || '',
        avatar: u.profileImageURL || '',
        banner: u.bannerImageURL || '',
        followersText: `${formatViewers(u.followers?.totalCount || 0)} followers`,
        isLive: Boolean(u.stream),
        stream: u.stream ? normalizeStreamNode({ ...u.stream, broadcaster: u }) : null,
        vods: (u.videos?.edges || []).map((e) => ({
          id: e.node.id,
          kind: 'vod',
          isLive: false,
          login: u.login,
          displayName: u.displayName || u.login,
          avatar: u.profileImageURL || '',
          title: e.node.title || 'Past Broadcast',
          game: e.node.game?.displayName || e.node.game?.name || '',
          viewersText: `${formatViewers(e.node.viewCount)} views`,
          durationSec: Number(e.node.lengthSeconds) || 0,
          duration: formatDuration(e.node.lengthSeconds),
          thumbnail: e.node.previewThumbnailURL || '',
          createdAt: e.node.createdAt || '',
          url: `https://www.twitch.tv/videos/${e.node.id}`
        }))
      }
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to load Twitch channel' };
  }
}

async function checkFollowedLive(logins = []) {
  const clean = [...new Set((logins || []).map((l) => String(l || '').trim().toLowerCase()).filter(Boolean))].slice(0, 40);
  if (!clean.length) return { ok: true, statuses: {} };
  try {
    const fields = clean.map((login, i) => `u${i}: user(login: ${JSON.stringify(login)}) { login displayName profileImageURL(width: 70) stream { id title viewersCount createdAt game { displayName name } previewImageURL(width: 440, height: 248) } }`).join('\n');
    const data = await gql(`query { ${fields} }`);
    const statuses = {};
    clean.forEach((login, i) => {
      const u = data?.[`u${i}`];
      if (!u) return;
      statuses[login] = {
        login: u.login,
        displayName: u.displayName || u.login,
        avatar: u.profileImageURL || '',
        isLive: Boolean(u.stream),
        stream: u.stream ? normalizeStreamNode({ ...u.stream, broadcaster: u }) : null
      };
    });
    return { ok: true, statuses };
  } catch (err) {
    return { ok: false, error: err?.message || 'Status check failed', statuses: {} };
  }
}

async function getStream(input, filterAds = true) {
  const parsed = parseTwitchInput(input);
  if (!parsed) return { ok: false, error: 'Invalid Twitch channel or video URL.' };

  try {
    if (parsed.type === 'vod') {
      const [metaData, tokData] = await Promise.all([
        gql(`query($id: ID!) { video(id: $id) { id title viewCount lengthSeconds createdAt previewThumbnailURL(width: 640, height: 360) owner { login displayName profileImageURL(width: 100) } game { displayName name } } }`, { id: parsed.id }),
        gql(
          `query PlaybackAccessToken($vodID: ID!, $playerType: String!) {
            videoPlaybackAccessToken(id: $vodID, params: { platform: "web", playerBackend: "mediaplayer", playerType: $playerType }) { value signature }
          }`,
          { vodID: parsed.id, playerType: 'site' }
        )
      ]);
      const tok = tokData?.videoPlaybackAccessToken;
      if (!tok?.value || !tok?.signature) return { ok: false, error: 'VOD playback token unavailable (may be subscriber-only or deleted).' };
      const qs = new URLSearchParams({
        allow_source: 'true',
        allow_audio_only: 'true',
        nauth: tok.value,
        nauthsig: tok.signature,
        p: String(Math.floor(Math.random() * 999999)),
        player: 'twitchweb'
      });
      const masterRes = await net.fetch(`https://usher.ttvnw.net/vod/${encodeURIComponent(parsed.id)}.m3u8?${qs}`);
      if (!masterRes.ok) return { ok: false, error: `VOD stream unavailable (HTTP ${masterRes.status}).` };
      const qualities = parseMasterM3u8(await masterRes.text());
      if (!qualities.length) return { ok: false, error: 'No playable VOD qualities found.' };
      const v = metaData?.video;
      return {
        ok: true,
        stream: {
          id: parsed.id,
          kind: 'vod',
          isLive: false,
          login: v?.owner?.login || '',
          displayName: v?.owner?.displayName || v?.owner?.login || 'Twitch',
          avatar: v?.owner?.profileImageURL || '',
          title: v?.title || `Twitch VOD #${parsed.id}`,
          game: v?.game?.displayName || v?.game?.name || '',
          viewersText: `${formatViewers(v?.viewCount || 0)} views`,
          durationSec: Number(v?.lengthSeconds) || 0,
          duration: formatDuration(v?.lengthSeconds || 0),
          thumbnail: v?.previewThumbnailURL || '',
          url: `https://www.twitch.tv/videos/${parsed.id}`,
          qualities,
          adsBlocked: streamProxy.getAdsBlockedCount()
        }
      };
    }

    // LIVE STREAM — prefer `embed` playerType (avoids most pre-roll ads!), fallback to `site`
    const chPromise = gql(
      `query($login: String!) {
        user(login: $login) {
          id login displayName profileImageURL(width: 100)
          followers { totalCount }
          stream { id title viewersCount createdAt game { displayName name } previewImageURL(width: 640, height: 360) }
        }
      }`,
      { login: parsed.login }
    );

    let tok = null;
    for (const playerType of ['embed', 'site']) {
      try {
        const td = await gql(
          `query PlaybackAccessToken($login: String!, $playerType: String!) {
            streamPlaybackAccessToken(channelName: $login, params: { platform: "web", playerBackend: "mediaplayer", playerType: $playerType }) { value signature }
          }`,
          { login: parsed.login, playerType }
        );
        if (td?.streamPlaybackAccessToken?.value) {
          tok = td.streamPlaybackAccessToken;
          break;
        }
      } catch {}
    }

    const chData = await chPromise;
    const u = chData?.user;
    if (!u?.stream) {
      return { ok: false, offline: true, error: `${u?.displayName || parsed.login} is currently offline.` };
    }
    if (!tok?.value || !tok?.signature) {
      return { ok: false, error: 'Could not obtain Twitch playback token.' };
    }

    const qs = new URLSearchParams({
      allow_source: 'true',
      allow_audio_only: 'true',
      allow_spectre: 'false',
      p: String(Math.floor(Math.random() * 999999)),
      player: 'twitchweb',
      segment_preference: '4',
      sig: tok.signature,
      token: tok.value
    });
    const masterRes = await net.fetch(`https://usher.ttvnw.net/api/channel/hls/${encodeURIComponent(parsed.login)}.m3u8?${qs}`);
    if (!masterRes.ok) {
      return { ok: false, error: `Twitch HLS unavailable (HTTP ${masterRes.status}).` };
    }
    const rawQualities = parseMasterM3u8(await masterRes.text());
    if (!rawQualities.length) {
      return { ok: false, error: 'No playable live qualities found.' };
    }

    // Wrap each live quality through ClearTube's local ad-stripping HLS proxy!
    const qualities = await Promise.all(
      rawQualities.map(async (q) => ({
        ...q,
        videoUrl: filterAds
          ? await streamProxy.registerHlsPlaylist(q.rawUrl, { 'User-Agent': UA }, true)
          : q.rawUrl
      }))
    );

    return {
      ok: true,
      stream: {
        id: String(u.stream.id || parsed.login),
        kind: 'live',
        isLive: true,
        login: u.login,
        displayName: u.displayName || u.login,
        avatar: u.profileImageURL || '',
        followersText: `${formatViewers(u.followers?.totalCount || 0)} followers`,
        title: u.stream.title || `${u.displayName || u.login} Live`,
        game: u.stream.game?.displayName || u.stream.game?.name || '',
        viewersText: `${formatViewers(u.stream.viewersCount)} watching`,
        thumbnail: u.stream.previewImageURL || '',
        url: `https://www.twitch.tv/${u.login}`,
        qualities,
        adsBlocked: streamProxy.getAdsBlockedCount()
      }
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to extract Twitch stream' };
  }
}

module.exports = {
  getBrowse,
  search,
  getChannel,
  checkFollowedLive,
  getStream,
  getAdsBlockedCount: () => streamProxy.getAdsBlockedCount(),
  parseTwitchInput
};
