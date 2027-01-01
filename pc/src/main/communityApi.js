const { net } = require('electron');

const sponsorCache = new Map();
const dislikeCache = new Map();

const SPONSOR_COLORS = {
  sponsor: '#22c55e',
  selfpromo: '#f59e0b',
  interaction: '#ec4899',
  intro: '#06b6d4',
  outro: '#a855f7',
  music_offtopic: '#f97316'
};

const SPONSOR_LABELS = {
  sponsor: 'Sponsor',
  selfpromo: 'Self-Promo',
  interaction: 'Interaction',
  intro: 'Intro',
  outro: 'Outro',
  music_offtopic: 'Non-Music'
};

async function fetchSponsorSegments(videoId, categories = ['sponsor', 'selfpromo', 'intro', 'outro', 'interaction']) {
  if (!videoId || !/^[\w-]{6,20}$/.test(videoId)) return [];
  const key = `${videoId}:${categories.join(',')}`;
  if (sponsorCache.has(key)) return sponsorCache.get(key);

  try {
    const params = new URLSearchParams({
      videoID: videoId,
      categories: JSON.stringify(categories)
    });
    const res = await net.fetch(`https://sponsor.ajay.app/api/skipSegments?${params.toString()}`);
    if (!res.ok) {
      sponsorCache.set(key, []);
      return [];
    }
    const raw = await res.json();
    const segments = Array.isArray(raw)
      ? raw.map((item) => ({
          uuid: item.UUID,
          category: item.category,
          label: SPONSOR_LABELS[item.category] || item.category,
          color: SPONSOR_COLORS[item.category] || '#22c55e',
          start: Number(item.segment?.[0] || 0),
          end: Number(item.segment?.[1] || 0)
        })).filter((s) => s.end > s.start)
      : [];
    sponsorCache.set(key, segments);
    return segments;
  } catch {
    return [];
  }
}

function formatCompact(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(num >= 10_000_000 ? 0 : 1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(num >= 10_000 ? 0 : 1)}K`;
  return String(num);
}

async function fetchDislikes(videoId) {
  if (!videoId || !/^[\w-]{6,20}$/.test(videoId)) return null;
  if (dislikeCache.has(videoId)) return dislikeCache.get(videoId);

  try {
    const res = await net.fetch(`https://returnyoutubedislikeapi.com/votes?videoId=${encodeURIComponent(videoId)}`);
    if (!res.ok) return null;
    const raw = await res.json();
    const result = {
      videoId,
      likes: Number(raw.likes || 0),
      dislikes: Number(raw.dislikes || 0),
      formattedDislikes: formatCompact(raw.dislikes || 0),
      rating: Number(raw.rating || 0)
    };
    dislikeCache.set(videoId, result);
    return result;
  } catch {
    return null;
  }
}

module.exports = {
  fetchSponsorSegments,
  fetchDislikes,
  SPONSOR_COLORS
};
