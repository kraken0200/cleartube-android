/* ==========================================================================
   ClearTube Shared Features — Channel Pages, Subscribe, Takeout Importers
   (Subscriptions CSV, Watch History JSON, YouTube Music Playlists URL & CSV)
   ========================================================================== */

const YT_CTX = { client: { clientName: 'WEB', clientVersion: '2.20250401.00.00', hl: 'en', gl: 'US' } };
const YTM_CTX = { client: { clientName: 'WEB_REMIX', clientVersion: '1.20250401.01.00', hl: 'en', gl: 'US' } };
const TAB_PARAMS = {
  videos: 'EgZ2aWRlb3PyBgQKAjoA',
  shorts: 'EgZzaG9ydHPyBgUKA5oBAA%3D%3D',
  live: 'EgdzdHJlYW1z8gYECgJ6AA%3D%3D',
  series: 'EglwbGF5bGlzdHPyBgoKCEIGCgIQaCIA',
  playlists: 'EglwbGF5bGlzdHPyBgoKCEIGCgIQaCIA'
};

function runs(obj) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  if (obj.simpleText) return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('');
  return '';
}

function parseCsvLine(line) {
  const cols = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) { cols.push(cur); cur = ''; }
    else cur += ch;
  }
  cols.push(cur);
  return cols;
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function walkChannelVideos(node, out = [], seen = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const x of node) walkChannelVideos(x, out, seen); return out; }
  const v = node.videoRenderer || node.gridVideoRenderer;
  if (v?.videoId && !seen.has(v.videoId)) {
    seen.add(v.videoId);
    const dur = runs(v.lengthText);
    const isLive = !dur && (v.badges || []).some((b) => /LIVE/i.test(b?.metadataBadgeRenderer?.label || ''));
    out.push({
      videoId: v.videoId,
      title: runs(v.title) || 'Video',
      views: runs(v.shortViewCountText || v.viewCountText),
      age: runs(v.publishedTimeText),
      duration: isLive ? 'LIVE' : dur,
      isLive,
      thumbnail: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`
    });
    return out;
  }
  const r = node.reelItemRenderer;
  if (r?.videoId && !seen.has(r.videoId)) {
    seen.add(r.videoId);
    out.push({
      videoId: r.videoId,
      title: runs(r.headline) || 'Short',
      views: runs(r.viewCountText),
      duration: 'SHORT',
      isShort: true,
      thumbnail: `https://i.ytimg.com/vi/${r.videoId}/mqdefault.jpg`
    });
    return out;
  }
  const lv = node.lockupViewModel;
  if (lv?.contentId && /^[\w-]{11}$/.test(lv.contentId) && !seen.has(lv.contentId)) {
    if (!lv.contentType || lv.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
      seen.add(lv.contentId);
      const lmd = lv.metadata?.lockupMetadataViewModel || {};
      const title = lmd.title?.content || runs(lmd.title) || 'Video';
      const parts = lmd.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts || [];
      const views = parts.find((p) => /view|watching/i.test(p?.text?.content || ''))?.text?.content || parts[0]?.text?.content || '';
      const age = parts.find((p) => /ago|streamed|premier/i.test(p?.text?.content || ''))?.text?.content || parts[1]?.text?.content || '';
      let dur = '';
      let isLive = false;
      for (const ov of (lv.contentImage?.thumbnailViewModel?.overlays || [])) {
        for (const bg of (ov.thumbnailBottomOverlayViewModel?.badges || [])) {
          const b = bg.thumbnailBadgeViewModel;
          if (!b) continue;
          if (/LIVE/i.test(b.badgeStyle || '') || /^LIVE$/i.test((b.text || '').trim())) { isLive = true; dur = 'LIVE'; }
          else if (!dur && b.text) dur = b.text;
        }
      }
      out.push({
        videoId: lv.contentId,
        title,
        views,
        age,
        duration: dur,
        isLive,
        thumbnail: `https://i.ytimg.com/vi/${lv.contentId}/mqdefault.jpg`
      });
      return out;
    }
  }
  const sl = node.shortsLockupViewModel;
  if (sl) {
    const vid = sl.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId
      || (String(sl.entityId || '').match(/([\w-]{11})$/) || [])[1] || '';
    if (vid && !seen.has(vid)) {
      seen.add(vid);
      const acc = String(sl.accessibilityText || '');
      const title = sl.overlayMetadata?.primaryText?.content
        || acc.replace(/,\s*[\d.,KMB\s]+views?\s*-\s*play Short$/i, '').trim()
        || 'Short';
      const views = sl.overlayMetadata?.secondaryText?.content
        || (acc.match(/([\d.,]+(?:\s*(?:thousand|million|billion|[KMB]))?\s*views?)/i) || [])[1]
        || '';
      out.push({
        videoId: vid,
        title,
        views,
        duration: 'SHORT',
        isShort: true,
        thumbnail: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`
      });
      return out;
    }
  }
  for (const k of Object.keys(node)) walkChannelVideos(node[k], out, seen);
  return out;
}

function normalizeSeriesThumb(url) {
  let u = String(url || '').trim();
  if (!u) return '';
  if (u.startsWith('//')) u = `https:${u}`;
  const m = u.match(/^https?:\/\/i\.ytimg\.com\/vi\/([\w-]{11})/i);
  if (m) return `https://i.ytimg.com/vi/${m[1]}/mqdefault.jpg`;
  return u;
}

function walkChannelPlaylists(node, out = [], seen = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const x of node) walkChannelPlaylists(x, out, seen); return out; }
  const lv = node.lockupViewModel;
  if (lv?.contentId && /^(PL|OLAK|UU|FL|RD)/i.test(lv.contentId) && !seen.has(lv.contentId)) {
    const ct = lv.contentType || '';
    if (!ct || /PLAYLIST|PODCAST|COURSE/i.test(ct)) {
      seen.add(lv.contentId);
      const lmd = lv.metadata?.lockupMetadataViewModel || {};
      const title = lmd.title?.content || runs(lmd.title) || 'Series';
      const imgModel = lv.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel
        || lv.contentImage?.thumbnailViewModel;
      const srcs = imgModel?.image?.sources || [];
      const rawThumb = srcs.slice(-1)[0]?.url || srcs[0]?.url || '';
      const vidMatch = rawThumb.match(/\/vi\/([\w-]{11})/i);
      let countText = '';
      for (const ov of (imgModel?.overlays || [])) {
        for (const bg of (ov.thumbnailOverlayBadgeViewModel?.thumbnailBadges || [])) {
          const t = bg?.thumbnailBadgeViewModel?.text;
          if (t && !countText) countText = t;
        }
        for (const bg of (ov.thumbnailBottomOverlayViewModel?.badges || [])) {
          const t = bg?.thumbnailBadgeViewModel?.text;
          if (t && !countText) countText = t;
        }
      }
      const rows = lmd.metadata?.contentMetadataViewModel?.metadataRows || [];
      const metaParts = [];
      for (const r of rows) {
        for (const p of (r.metadataParts || [])) {
          const t = p?.text?.content || '';
          if (t && !/view full playlist/i.test(t)) metaParts.push(t);
        }
      }
      out.push({
        playlistId: lv.contentId,
        videoId: vidMatch ? vidMatch[1] : '',
        title,
        videoCountText: countText || metaParts.find((x) => /video|episode|lesson/i.test(x)) || '',
        subtitle: metaParts.slice(0, 2).join(' · '),
        thumbnail: normalizeSeriesThumb(rawThumb)
      });
      return out;
    }
  }
  const gp = node.gridPlaylistRenderer || node.playlistRenderer;
  if (gp?.playlistId && !seen.has(gp.playlistId)) {
    seen.add(gp.playlistId);
    const title = runs(gp.title) || 'Series';
    const rawThumb = gp.thumbnail?.thumbnails?.slice(-1)[0]?.url
      || gp.thumbnails?.[0]?.thumbnails?.slice(-1)[0]?.url || '';
    const vidMatch = rawThumb.match(/\/vi\/([\w-]{11})/i);
    const countText = runs(gp.videoCountText || gp.videoCountShortText)
      || (gp.videoCount ? `${gp.videoCount} videos` : '');
    out.push({
      playlistId: gp.playlistId,
      videoId: vidMatch ? vidMatch[1] : '',
      title,
      videoCountText: countText,
      subtitle: runs(gp.publishedTimeText || gp.shortBylineText) || '',
      thumbnail: normalizeSeriesThumb(rawThumb)
    });
    return out;
  }
  for (const k of Object.keys(node)) walkChannelPlaylists(node[k], out, seen);
  return out;
}

function walkPlaylistEpisodes(node, out = [], seen = new Set()) {
  const fromLockup = walkChannelVideos(node, out, seen);
  const walkPv = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walkPv); return; }
    const pv = n.playlistVideoRenderer;
    if (pv?.videoId && !seen.has(pv.videoId)) {
      seen.add(pv.videoId);
      const dur = runs(pv.lengthText);
      const title = runs(pv.title) || 'Video';
      out.push({
        videoId: pv.videoId,
        title,
        views: runs(pv.videoInfo) || '',
        age: '',
        duration: dur,
        isLive: false,
        thumbnail: `https://i.ytimg.com/vi/${pv.videoId}/mqdefault.jpg`
      });
      return;
    }
    for (const k of Object.keys(n)) walkPv(n[k]);
  };
  walkPv(node);
  return fromLockup;
}

export async function ytGetChannelMore(continuationToken, tab = 'videos', channelMeta = {}) {
  if (!continuationToken) return { items: [], continuation: null };
  const next = await postJson('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    context: YT_CTX,
    continuation: continuationToken
  });
  const isSeries = tab === 'series' || tab === 'playlists';
  const items = isSeries
    ? walkChannelPlaylists(next)
    : walkChannelVideos(next).map((it) => ({
        ...it,
        channel: channelMeta.name || it.channel || '',
        channelId: channelMeta.channelId || it.channelId || '',
        avatar: channelMeta.avatar || ''
      }));
  return { items, continuation: findContinuation(next) };
}

export async function ytGetPlaylistSeries(playlistId, continuation = null) {
  const cleanId = String(playlistId || '').replace(/^VL/, '').trim();
  if (!cleanId) throw new Error('Invalid series ID.');
  const payload = continuation
    ? { context: YT_CTX, continuation }
    : { context: YT_CTX, browseId: `VL${cleanId}` };
  const data = await postJson('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', payload);
  const title = !continuation
    ? (runs(data?.header?.playlistHeaderRenderer?.title)
        || data?.metadata?.playlistMetadataRenderer?.title
        || runs(data?.header?.pageHeaderRenderer?.pageTitle)
        || 'Series')
    : '';
  const description = !continuation
    ? (runs(data?.header?.playlistHeaderRenderer?.descriptionText)
        || data?.metadata?.playlistMetadataRenderer?.description
        || '')
    : '';
  const videoCountText = !continuation
    ? (runs(data?.header?.playlistHeaderRenderer?.numVideosText)
        || runs(data?.header?.playlistHeaderRenderer?.stats?.[0])
        || '')
    : '';
  const items = walkPlaylistEpisodes(data?.contents || data);
  return {
    playlistId: cleanId,
    title,
    description,
    videoCountText,
    continuation: findContinuation(data?.contents || data),
    items
  };
}

export async function ytGetChannel(channelIdOrInput, tab = 'videos') {
  let browseId = String(channelIdOrInput || '').trim();
  if (!/^UC[\w-]{20,}$/.test(browseId)) {
    const url = browseId.startsWith('http')
      ? browseId
      : browseId.startsWith('@')
      ? `https://www.youtube.com/${browseId}`
      : `https://www.youtube.com/@${browseId.replace(/^\/+/, '')}`;
    const resolved = await postJson('https://www.youtube.com/youtubei/v1/navigation/resolve_url?prettyPrint=false', {
      context: YT_CTX,
      url
    });
    browseId = resolved?.endpoint?.browseEndpoint?.browseId || '';
    if (!browseId) throw new Error('Could not resolve YouTube channel.');
  }

  const data = await postJson('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    context: YT_CTX,
    browseId,
    params: TAB_PARAMS[tab] || TAB_PARAMS.videos
  });

  const md = data?.metadata?.channelMetadataRenderer || {};
  const ph = data?.header?.pageHeaderRenderer;
  const c4 = data?.header?.c4TabbedHeaderRenderer;

  let name = md.title || c4?.title || ph?.pageTitle || 'Channel';
  let avatar = md.avatar?.thumbnails?.slice(-1)[0]?.url || c4?.avatar?.thumbnails?.slice(-1)[0]?.url || '';
  let banner = c4?.banner?.thumbnails?.slice(-1)[0]?.url || '';
  let handle = '';
  let subscribersText = runs(c4?.subscriberCountText);
  let videosCountText = runs(c4?.videosCountText);
  const description = md.description || '';

  if (ph?.content?.pageHeaderViewModel) {
    const vm = ph.content.pageHeaderViewModel;
    const avSrcs = vm.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources || [];
    if (!avatar && avSrcs.length) avatar = avSrcs[Math.min(1, avSrcs.length - 1)]?.url || avSrcs[0]?.url || '';
    const bnSrcs = vm.banner?.imageBannerViewModel?.image?.sources || [];
    if (!banner && bnSrcs.length) banner = bnSrcs[Math.min(1, bnSrcs.length - 1)]?.url || bnSrcs[0]?.url || '';
    const rows = vm.metadata?.contentMetadataViewModel?.metadataRows || [];
    for (const row of rows) {
      for (const p of (row.metadataParts || [])) {
        const t = p?.text?.content || '';
        if (t.startsWith('@')) handle = t;
        else if (/subscriber/i.test(t) && !subscribersText) subscribersText = t;
        else if (/video/i.test(t) && !videosCountText) videosCountText = t;
      }
    }
  }

  const isSeries = tab === 'series' || tab === 'playlists';
  const items = isSeries
    ? walkChannelPlaylists(data?.contents || data)
    : walkChannelVideos(data?.contents || data).slice(0, 48).map((it) => ({
        ...it,
        channel: name,
        channelId: browseId,
        avatar
      }));

  return {
    channelId: browseId,
    name,
    handle: handle || md.vanityChannelUrl?.split('/').pop() || '',
    avatar,
    banner,
    subscribersText,
    videosCountText,
    description,
    tab,
    continuation: findContinuation(data?.contents || data),
    url: `https://www.youtube.com/channel/${browseId}`,
    items
  };
}

export async function fetchSubscribedFeed(subs = [], perChannelLimit = 10) {
  const pick = (subs || []).filter((s) => s?.channelId).slice(0, 14);
  if (!pick.length) return { items: [], cursors: [] };
  const results = await Promise.all(
    pick.map((s) =>
      ytGetChannel(s.channelId, 'videos')
        .then((c) => ({
          channelId: c.channelId,
          name: c.name,
          avatar: c.avatar,
          continuation: c.continuation || null,
          items: c.items.slice(0, perChannelLimit)
        }))
        .catch(() => null)
    )
  );
  const valid = results.filter(Boolean);
  const out = [];
  const seen = new Set();
  for (let round = 0; round < perChannelLimit; round++) {
    for (const ch of valid) {
      const it = ch.items[round];
      if (it?.videoId && !seen.has(it.videoId)) {
        seen.add(it.videoId);
        out.push(it);
      }
    }
  }
  const cursors = valid
    .filter((c) => c.continuation)
    .map((c) => ({ channelId: c.channelId, name: c.name, avatar: c.avatar, token: c.continuation }));
  return { items: out, cursors };
}

export async function fetchMoreSubscribedFeed(cursors = [], existingIds = new Set()) {
  const active = (cursors || []).filter((c) => c?.token).slice(0, 10);
  if (!active.length) return { items: [], cursors: [] };
  const results = await Promise.all(
    active.map(async (c) => {
      try {
        const next = await postJson('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
          context: YT_CTX,
          continuation: c.token
        });
        const items = walkChannelVideos(next).slice(0, 12).map((it) => ({
          ...it,
          channel: c.name,
          channelId: c.channelId,
          avatar: c.avatar
        }));
        const nextToken = findContinuation(next);
        return {
          items,
          cursor: nextToken && nextToken !== c.token ? { ...c, token: nextToken } : null
        };
      } catch {
        return { items: [], cursor: null };
      }
    })
  );
  const out = [];
  const seen = new Set(existingIds);
  const maxLen = Math.max(0, ...results.map((r) => r.items.length));
  for (let round = 0; round < maxLen; round++) {
    for (const r of results) {
      const it = r.items[round];
      if (it?.videoId && !seen.has(it.videoId)) {
        seen.add(it.videoId);
        out.push(it);
      }
    }
  }
  const nextCursors = results.map((r) => r.cursor).filter(Boolean);
  return { items: out, cursors: nextCursors };
}

export function parseTakeoutSubsCsv(csvText) {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const idIdx = header.findIndex((h) => h.includes('channel id') || h === 'id');
  const urlIdx = header.findIndex((h) => h.includes('channel url') || h === 'url');
  const nameIdx = header.findIndex((h) => h.includes('title') || h.includes('name'));
  const out = [];
  const seen = new Set();
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const cid = (idIdx >= 0 ? cols[idIdx] : '').trim();
    const name = (nameIdx >= 0 ? cols[nameIdx] : '').trim();
    const url = (urlIdx >= 0 ? cols[urlIdx] : '').trim() || (cid ? `https://www.youtube.com/channel/${cid}` : '');
    if (!cid || seen.has(cid)) continue;
    seen.add(cid);
    out.push({ channelId: cid, name: name || cid, url, avatar: '', addedAt: new Date().toISOString() });
  }
  return out;
}

export function parseTakeoutHistoryJson(jsonText) {
  const arr = JSON.parse(String(jsonText || '[]'));
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const row of arr) {
    if (out.length >= 150) break;
    const url = row?.titleUrl || '';
    const m = url.match(/[?&]v=([\w-]{11})/);
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    const title = String(row.title || '').replace(/^Watched\s+/i, '').trim() || 'Video';
    const channel = row?.subtitles?.[0]?.name || '';
    const chUrl = row?.subtitles?.[0]?.url || '';
    const cid = (chUrl.match(/\/channel\/(UC[\w-]{20,})/) || [])[1] || '';
    out.push({
      videoId: m[1],
      title,
      channel,
      channelId: cid,
      thumbnail: `https://i.ytimg.com/vi/${m[1]}/mqdefault.jpg`
    });
  }
  return out;
}

export function extractPlaylistId(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/[?&]list=([\w-]+)/i);
  if (m) return m[1];
  if (/^(PL|OLAK|RD|UU|FL|LL)[\w-]{8,}$/i.test(s)) return s;
  return '';
}

function walkPlaylistItems(node, out = [], seen = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const x of node) walkPlaylistItems(x, out, seen); return out; }
  const r = node.musicResponsiveListItemRenderer;
  if (r) {
    const vid = r.playlistItemData?.videoId
      || r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;
    if (vid && !seen.has(vid)) {
      seen.add(vid);
      const title = runs(r.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text) || 'Track';
      const sub = runs(r.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text);
      const thumbs = r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
      let thumbUrl = thumbs.slice(-1)[0]?.url || '';
      if (thumbUrl.startsWith('//')) thumbUrl = `https:${thumbUrl}`;
      if (/^https?:\/\/i\.ytimg\.com\/vi\//i.test(thumbUrl)) thumbUrl = `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`;
      else if (/googleusercontent\.com/i.test(thumbUrl)) thumbUrl = thumbUrl.replace(/=w\d+-h\d+/i, '=w120-h120');
      const unavail = r.musicItemRendererDisplayPolicy === 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT'
        || /^\[(deleted|private) video\]$/i.test(title);
      out.push({
        videoId: vid,
        title,
        artist: sub.split('•')[0]?.trim() || 'Artist',
        thumbnail: thumbUrl || `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
        unavailable: unavail,
        unavailableReason: unavail ? 'Removed' : ''
      });
    }
    return out;
  }
  const pv = node.playlistVideoRenderer;
  if (pv?.videoId && !seen.has(pv.videoId)) {
    seen.add(pv.videoId);
    const title = runs(pv.title) || 'Track';
    const unavail = /^\[(deleted|private) video\]$/i.test(title);
    out.push({
      videoId: pv.videoId,
      title,
      artist: runs(pv.shortBylineText) || 'Artist',
      thumbnail: `https://i.ytimg.com/vi/${pv.videoId}/mqdefault.jpg`,
      unavailable: unavail,
      unavailableReason: unavail ? 'Removed' : ''
    });
    return out;
  }
  for (const k of Object.keys(node)) walkPlaylistItems(node[k], out, seen);
  return out;
}

function findContinuation(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const x of node) { const c = findContinuation(x); if (c) return c; }
    return null;
  }
  if (node.continuationEndpoint?.continuationCommand?.token) {
    return node.continuationEndpoint.continuationCommand.token;
  }
  if (node.continuationItemViewModel?.continuationCommand?.token) {
    return node.continuationItemViewModel.continuationCommand.token;
  }
  if (node.continuationItemViewModel?.trigger?.continuationCommand?.token) {
    return node.continuationItemViewModel.trigger.continuationCommand.token;
  }
  if (node.nextContinuationData?.continuation) return node.nextContinuationData.continuation;
  for (const k of Object.keys(node)) {
    const c = findContinuation(node[k]);
    if (c) return c;
  }
  return null;
}

export async function ytmImportPlaylistByUrl(rawUrlOrId) {
  const plId = extractPlaylistId(rawUrlOrId);
  if (!plId) throw new Error('Enter a valid YouTube Music / YouTube playlist URL or ID.');

  const first = await postJson('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    context: YTM_CTX,
    browseId: plId.startsWith('VL') ? plId : `VL${plId}`
  });

  const title = runs(first?.header?.musicDetailHeaderRenderer?.title)
    || runs(first?.header?.musicResponsiveHeaderRenderer?.title)
    || runs(first?.header?.musicEditablePlaylistDetailHeaderRenderer?.header?.musicDetailHeaderRenderer?.title)
    || `Playlist (${plId.slice(0, 8)})`;

  const seen = new Set();
  const tracks = [];
  const push = (list) => {
    for (const t of list) {
      if (!seen.has(t.videoId)) { seen.add(t.videoId); tracks.push(t); }
    }
  };
  push(walkPlaylistItems(first));

  let cont = findContinuation(first);
  let pages = 0;
  while (cont && pages < 5 && tracks.length < 400) {
    pages++;
    try {
      const next = await postJson('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
        context: YTM_CTX,
        continuation: cont
      });
      const before = tracks.length;
      push(walkPlaylistItems(next));
      if (tracks.length === before) break;
      cont = findContinuation(next);
    } catch { break; }
  }

  if (!tracks.length) throw new Error('No tracks found (is the playlist private?). Try Google Takeout CSV instead!');
  return {
    id: `imp-${plId}-${Date.now()}`,
    name: title,
    sourceId: plId,
    items: tracks,
    createdAt: new Date().toISOString()
  };
}

export function parseTakeoutMusicCsv(csvText, fallbackName = 'Imported Playlist') {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { name: fallbackName, items: [] };
  const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const vidIdx = header.findIndex((h) => h === 'video id' || h === 'videoid' || h === 'video_id');
  const titleIdx = header.findIndex((h) => h === 'song title' || h === 'title');
  const artistIdx = header.findIndex((h) => h === 'artist name 1' || h === 'artist' || h === 'artist name');
  if (vidIdx < 0) return { name: fallbackName, items: [] };
  const items = [];
  const seen = new Set();
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const vid = (cols[vidIdx] || '').trim();
    if (!/^[\w-]{11}$/.test(vid) || seen.has(vid)) continue;
    seen.add(vid);
    items.push({
      videoId: vid,
      title: (titleIdx >= 0 ? cols[titleIdx] : '').trim() || '',
      artist: (artistIdx >= 0 ? cols[artistIdx] : '').trim() || '',
      thumbnail: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`
    });
  }
  return { name: fallbackName, items };
}

export async function hydrateMusicTracks(tracks = [], maxCount = 60) {
  const need = tracks.filter((t) => !t.title || !t.artist).slice(0, maxCount);
  for (let i = 0; i < need.length; i += 6) {
    await Promise.all(need.slice(i, i + 6).map(async (t) => {
      try {
        const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${t.videoId}`)}&format=json`);
        if (res.status === 404) { t.unavailable = true; t.unavailableReason = 'Removed'; if (!t.title) t.title = `Removed (${t.videoId})`; return; }
        if (res.status === 401 || res.status === 403) { t.unavailable = true; t.unavailableReason = 'Private'; if (!t.title) t.title = `Private (${t.videoId})`; return; }
        if (!res.ok) return;
        const j = await res.json();
        if (!t.title && j.title) t.title = j.title;
        if (!t.artist && j.author_name) t.artist = j.author_name;
        if (j.thumbnail_url) t.thumbnail = j.thumbnail_url;
      } catch {}
    }));
  }
  return tracks;
}

// ---------------- Enhanced Watch Metadata (Title, Channel, Description, Bio & Comments) ----------------
function findCommentsToken(node) {
  if (!node || typeof node !== 'object') return null;
  if (node.itemSectionRenderer?.targetId === 'comments-section') {
    const m = JSON.stringify(node).match(/"token":"([^"]{20,})"/);
    return m ? m[1] : null;
  }
  if (Array.isArray(node)) {
    for (const x of node) { const t = findCommentsToken(x); if (t) return t; }
    return null;
  }
  for (const k of Object.keys(node)) {
    const t = findCommentsToken(node[k]);
    if (t) return t;
  }
  return null;
}

export async function ytGetComments(continuationToken) {
  if (!continuationToken) return { comments: [], nextToken: null };
  try {
    const c = await postJson('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
      context: YT_CTX,
      continuation: continuationToken
    });
    const out = [];
    const muts = c?.frameworkUpdates?.entityBatchUpdate?.mutations || [];
    for (const m of muts) {
      const p = m?.payload?.commentEntityPayload;
      if (!p?.properties?.content?.content) continue;
      out.push({
        author: p.author?.displayName || 'Viewer',
        avatar: p.author?.avatarThumbnailUrl || '',
        text: p.properties.content.content,
        likes: String(p.toolbar?.likeCountNotliked || '').trim(),
        time: p.properties?.publishedTime || ''
      });
    }
    if (!out.length) {
      const walkLegacy = (n) => {
        if (!n || typeof n !== 'object') return;
        if (n.commentRenderer) {
          const r = n.commentRenderer;
          out.push({
            author: runs(r.authorText) || 'Viewer',
            avatar: r.authorThumbnail?.thumbnails?.slice(-1)[0]?.url || '',
            text: runs(r.contentText),
            likes: runs(r.voteCount),
            time: runs(r.publishedTimeText)
          });
          return;
        }
        if (Array.isArray(n)) n.forEach(walkLegacy);
        else Object.values(n).forEach(walkLegacy);
      };
      walkLegacy(c);
    }
    // Extract next continuation token to load ALL remaining comments!
    let nextToken = null;
    const findNext = (n) => {
      if (!n || typeof n !== 'object' || nextToken) return;
      if (n.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token) {
        nextToken = n.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
        return;
      }
      if (Array.isArray(n)) n.forEach(findNext);
      else Object.values(n).forEach(findNext);
    };
    findNext(c);
    if (nextToken === continuationToken) nextToken = null;
    return { comments: out, nextToken };
  } catch { return { comments: [], nextToken: null }; }
}

export async function ytGetWatchMeta(videoId) {
  const next = await postJson('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
    context: YT_CTX,
    videoId
  });
  const res = next?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
  const pri = res.find((x) => x.videoPrimaryInfoRenderer)?.videoPrimaryInfoRenderer || {};
  const sec = res.find((x) => x.videoSecondaryInfoRenderer)?.videoSecondaryInfoRenderer || {};
  const owner = sec?.owner?.videoOwnerRenderer || {};
  const channelId = owner?.navigationEndpoint?.browseEndpoint?.browseId || '';
  let rawAv = owner?.thumbnail?.thumbnails?.slice(-1)[0]?.url
    || sec?.owner?.videoOwnerRenderer?.thumbnail?.thumbnails?.[0]?.url || '';
  if (rawAv && rawAv.startsWith('//')) rawAv = `https:${rawAv}`;
  const meta = {
    title: runs(pri.title) || '',
    viewsText: pri?.viewCount?.videoViewCountRenderer?.viewCount?.simpleText
      || runs(pri?.viewCount?.videoViewCountRenderer?.shortViewCountText) || '',
    dateText: pri?.dateText?.simpleText || runs(pri?.relativeDateText) || '',
    channel: runs(owner.title) || '',
    channelId,
    avatar: rawAv,
    subscribersText: owner?.subscriberCountText?.simpleText || runs(owner?.subscriberCountText) || '',
    description: sec?.attributedDescription?.content || runs(sec?.description) || '',
    commentsToken: findCommentsToken(next),
    channelBio: ''
  };
  return meta;
}

// ---------------- Universal Subs Importer (Takeout CSV, FreeTube .db/.json & OPML) ----------------
export function parseAnySubsFile(rawText, fileName = '') {
  const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  const lower = String(fileName || '').toLowerCase();
  if (!text) return [];

  // 1. OPML XML (FreeTube / NewPipe / RSS exports)
  if (lower.endsWith('.opml') || text.startsWith('<?xml') || text.includes('<opml')) {
    const out = [], seen = new Set();
    const re = /<outline[^>]*>/gi;
    let m;
    while ((m = re.exec(text))) {
      const tag = m[0];
      const name = (tag.match(/(?:text|title)="([^"]+)"/i) || [])[1] || '';
      const xmlUrl = (tag.match(/xmlUrl="([^"]+)"/i) || [])[1] || '';
      const cid = (xmlUrl.match(/channel_id=(UC[\w-]{20,})/) || [])[1] || '';
      if (cid && !seen.has(cid)) {
        seen.add(cid);
        out.push({ channelId: cid, name: name || cid, avatar: '', url: `https://www.youtube.com/channel/${cid}`, addedAt: new Date().toISOString() });
      }
    }
    if (out.length) return out;
  }

  // 2. FreeTube JSON or JSON-Lines (.db) profile export
  if (lower.endsWith('.db') || lower.endsWith('.json') || text.startsWith('{') || text.startsWith('[')) {
    const out = [], seen = new Set();
    const addObj = (obj) => {
      if (!obj || typeof obj !== 'object') return;
      if (Array.isArray(obj.subscriptions)) { obj.subscriptions.forEach(addObj); return; }
      const cid = String(obj.id || obj.channelId || '').trim();
      if (/^UC[\w-]{20,}$/.test(cid) && !seen.has(cid)) {
        seen.add(cid);
        out.push({
          channelId: cid,
          name: String(obj.name || obj.title || cid).trim(),
          avatar: String(obj.thumbnail || obj.avatar || '').trim(),
          url: `https://www.youtube.com/channel/${cid}`,
          addedAt: new Date().toISOString()
        });
      }
    };
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) parsed.forEach(addObj); else addObj(parsed);
    } catch {
      for (const line of text.split(/\r?\n/)) {
        const t = line.trim();
        if (!t) continue;
        try { addObj(JSON.parse(t)); } catch {}
      }
    }
    if (out.length) return out;
  }

  // 3. Fallback: Google Takeout subscriptions.csv
  return parseTakeoutSubsCsv(text);
}
