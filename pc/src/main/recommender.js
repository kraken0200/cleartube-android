const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'you', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'what', 'all', 'can', 'her', 'his', 'our', 'out',
  'who', 'get', 'got', 'just', 'like', 'how', 'why', 'when', 'where', 'will', 'would',
  'about', 'into', 'over', 'after', 'before', 'new', 'more', 'most', 'very', 'some',
  'time', 'year', 'years', 'day', 'days', 'best', 'top', 'full', 'official', 'video',
  'videos', 'audio', 'music', 'song', 'songs', 'lyrics', 'lyric', 'live', 'stream',
  'part', 'ep', 'episode', 'season', 'chapter', 'hd', '4k', 'uhd', 'feat', 'ft',
  'youtube', 'watch', 'removed', 'private', 'deleted', 'untitled', 'track', 'mix',
  'version', 'edition', 'ultimate', 'slowed', 'reverb', 'sped', 'up', 'remix',
  'made', 'one', 'two', 'three', 'now', 'ever', 'really', 'going', 'back', 'make',
  '2023', '2024', '2025', '2026', '2027', '1080p', '720p', '60fps', 'free', 'reacts', 'reaction'
]);

function bump(map, key, weight) {
  const k = String(key || '').trim();
  if (!k || k.length < 2) return;
  map.set(k, (map.get(k) || 0) + weight);
}

function extractKeywords(text, outMap, weight = 1) {
  const words = String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));
  const seen = new Set();
  for (const w of words) {
    if (seen.has(w)) continue;
    seen.add(w);
    bump(outMap, w, weight);
  }
}

function topKeys(map, limit = 6) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([k]) => k);
}

function buildTasteProfile(localData = {}) {
  const channels = new Map();
  const topics = new Map();
  const musicArtists = new Map();
  const musicTerms = new Map();
  const watchedIds = new Set();

  const history = Array.isArray(localData.history) ? localData.history : [];
  history.slice(0, 120).forEach((h, idx) => {
    if (h.videoId) watchedIds.add(h.videoId);
    const decay = Math.max(0.25, 1 - idx / 120);
    if (h.channel && !/^youtube$/i.test(h.channel)) bump(channels, h.channel, 3.5 * decay);
    extractKeywords(h.title, topics, 1.4 * decay);
  });

  const subs = Array.isArray(localData.subscriptions) ? localData.subscriptions : [];
  subs.slice(0, 60).forEach((s) => {
    if (s.name) bump(channels, s.name, 2.2);
  });

  const watchLater = Array.isArray(localData.watchLater) ? localData.watchLater : [];
  watchLater.slice(0, 40).forEach((w) => {
    if (w.channel) bump(channels, w.channel, 1.8);
    extractKeywords(w.title, topics, 1.0);
  });

  const searches = Array.isArray(localData.searchHistory) ? localData.searchHistory : [];
  searches.slice(0, 12).forEach((q, idx) => {
    const decay = Math.max(0.4, 1 - idx / 15);
    extractKeywords(q, topics, 2.6 * decay);
  });

  // Music signals
  const likedSongs = Array.isArray(localData.likedSongs) ? localData.likedSongs : [];
  likedSongs.slice(0, 80).forEach((t, idx) => {
    const decay = Math.max(0.35, 1 - idx / 100);
    if (t.artist && !/^youtube music$/i.test(t.artist)) bump(musicArtists, t.artist, 4 * decay);
    extractKeywords(t.title, musicTerms, 0.8 * decay);
  });

  const musicHistory = Array.isArray(localData.musicHistory) ? localData.musicHistory : [];
  musicHistory.slice(0, 80).forEach((t, idx) => {
    const decay = Math.max(0.3, 1 - idx / 100);
    if (t.artist && !/^youtube music$/i.test(t.artist)) bump(musicArtists, t.artist, 3 * decay);
    extractKeywords(t.title, musicTerms, 0.6 * decay);
  });

  const musicPls = Array.isArray(localData.musicPlaylists) ? localData.musicPlaylists : [];
  for (const pl of musicPls.slice(0, 10)) {
    for (const t of (pl.items || []).slice(0, 40)) {
      if (t.artist && !/^youtube music$/i.test(t.artist)) bump(musicArtists, t.artist, 1.6);
    }
  }

  const topChannels = topKeys(channels, 6);
  const topTopics = topKeys(topics, 6);
  const topMusicArtists = topKeys(musicArtists, 6);
  const topMusicTerms = topKeys(musicTerms, 5);

  const hasVideoTaste = topChannels.length > 0 || topTopics.length > 0;
  const hasMusicTaste = topMusicArtists.length > 0 || topMusicTerms.length > 0;

  return {
    topChannels,
    topTopics,
    topMusicArtists,
    topMusicTerms,
    watchedIds,
    hasVideoTaste,
    hasMusicTaste
  };
}

function buildVideoRecommendationsConfig(localData = {}) {
  const profile = buildTasteProfile(localData);
  const homeQueries = [];
  const reasonLabels = [];

  if (profile.topChannels[0]) {
    homeQueries.push(`${profile.topChannels[0]}`);
    reasonLabels.push(profile.topChannels[0]);
  }
  if (profile.topChannels[1]) {
    homeQueries.push(`${profile.topChannels[1]}`);
    reasonLabels.push(profile.topChannels[1]);
  }
  if (profile.topTopics.length >= 2) {
    homeQueries.push(`${profile.topTopics[0]} ${profile.topTopics[1]}`);
    reasonLabels.push(profile.topTopics[0]);
  } else if (profile.topTopics[0]) {
    homeQueries.push(profile.topTopics[0]);
    reasonLabels.push(profile.topTopics[0]);
  }
  if (profile.topChannels[2]) {
    homeQueries.push(`${profile.topChannels[2]}`);
  } else if (profile.topTopics[2]) {
    homeQueries.push(`${profile.topTopics[2]} videos`);
  }

  // Fallback if brand new user with zero history/subs
  if (!homeQueries.length) {
    homeQueries.push('popular videos today');
  }

  const shortsQuery = profile.topChannels[0]
    ? `${profile.topChannels[0]} shorts`
    : profile.topTopics[0]
      ? `${profile.topTopics[0]} shorts`
      : 'youtube shorts viral';

  const liveQuery = profile.topTopics[0]
    ? `${profile.topTopics[0]} live stream`
    : profile.topChannels[0]
      ? `${profile.topChannels[0]} live`
      : 'live stream music gaming news';

  const dynamicChips = [
    ...profile.topChannels.slice(0, 2),
    ...profile.topTopics.slice(0, 2).map((w) => w.charAt(0).toUpperCase() + w.slice(1))
  ].filter((v, i, arr) => arr.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i);

  return {
    personalized: profile.hasVideoTaste,
    basis: reasonLabels.slice(0, 3),
    homeQueries: homeQueries.slice(0, 3),
    shortsQuery,
    liveQuery,
    dynamicChips,
    watchedIds: Array.from(profile.watchedIds)
  };
}

function buildMusicRecommendationsConfig(localData = {}) {
  const profile = buildTasteProfile(localData);
  const queries = [];
  if (profile.topMusicArtists[0]) queries.push(profile.topMusicArtists[0]);
  if (profile.topMusicArtists[1]) queries.push(profile.topMusicArtists[1]);
  if (profile.topMusicArtists[2]) queries.push(`${profile.topMusicArtists[2]} songs`);
  if (!queries.length && profile.topTopics[0]) queries.push(`${profile.topTopics[0]} music`);
  return {
    personalized: profile.hasMusicTaste,
    artists: profile.topMusicArtists.slice(0, 4),
    queries: queries.slice(0, 3)
  };
}

module.exports = {
  buildTasteProfile,
  buildVideoRecommendationsConfig,
  buildMusicRecommendationsConfig
};
