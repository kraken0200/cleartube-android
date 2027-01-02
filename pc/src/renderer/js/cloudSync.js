/* ==========================================================================
   ClearTube Account & Cross-Platform Cloud Sync (Supabase REST + Auth + RLS)
   Same live account backend shared across Windows PC, Android, iOS & TV.
   Never stores passwords — only short-lived session + refresh tokens locally.
   ========================================================================== */

const DEFAULT_CLOUD_URL = 'https://qjaaqrxcgxjkspiwqgha.supabase.co';
const DEFAULT_ANON_KEY = 'sb_publishable_Ibvd7Oj2GoXurUOI-V55zQ_xqgMiVcQ';

const AUTH_KEY = 'ct_cloud_auth_v1';
const CFG_KEY = 'ct_cloud_cfg_v1';

export function getCloudConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
    return {
      url: String(saved.url || DEFAULT_CLOUD_URL || '').trim().replace(/\/+$/, ''),
      anonKey: String(saved.anonKey || DEFAULT_ANON_KEY || '').trim(),
      autoSync: saved.autoSync !== false
    };
  } catch {
    return { url: DEFAULT_CLOUD_URL, anonKey: DEFAULT_ANON_KEY, autoSync: true };
  }
}

export function setCloudConfig(next = {}) {
  const cur = getCloudConfig();
  const merged = {
    url: String(next.url != null ? next.url : cur.url).trim().replace(/\/+$/, ''),
    anonKey: String(next.anonKey != null ? next.anonKey : cur.anonKey).trim(),
    autoSync: next.autoSync != null ? Boolean(next.autoSync) : cur.autoSync
  };
  localStorage.setItem(CFG_KEY, JSON.stringify(merged));
  return merged;
}

export function isCloudConfigured() {
  const c = getCloudConfig();
  return Boolean(c.url.startsWith('https://') && c.anonKey.length > 20);
}

export function getCloudSession() {
  try {
    const s = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
    if (s?.access_token && s?.user?.id) return s;
    return null;
  } catch {
    return null;
  }
}

function saveSession(s) {
  if (!s) localStorage.removeItem(AUTH_KEY);
  else localStorage.setItem(AUTH_KEY, JSON.stringify(s));
}

async function sbFetch(path, opts = {}) {
  const cfg = getCloudConfig();
  if (!cfg.url.startsWith('https://') || !cfg.anonKey) {
    throw new Error('Set your Supabase Project URL and public anon key first.');
  }
  const headers = {
    apikey: cfg.anonKey,
    'Content-Type': 'application/json',
    ...(opts.headers || {})
  };
  const res = await fetch(`${cfg.url}${path}`, { ...opts, headers });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    const msg = json?.error_description || json?.msg || json?.message || json?.error || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return json;
}

export async function cloudSignUp(email, password) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) throw new Error('Enter a valid email address.');
  if (!password || String(password).length < 6) throw new Error('Password must be at least 6 characters.');
  const data = await sbFetch('/auth/v1/signup', {
    method: 'POST',
    body: JSON.stringify({ email: cleanEmail, password: String(password) })
  });
  if (data?.access_token && data?.user?.id) {
    const sess = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      user: { id: data.user.id, email: data.user.email || cleanEmail }
    };
    saveSession(sess);
    return { ok: true, needsConfirm: false, session: sess };
  }
  return { ok: true, needsConfirm: true, message: 'Account created! Check your email to confirm, then Sign In.' };
}

export async function cloudSignIn(email, password) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !password) throw new Error('Enter both email and password.');
  const data = await sbFetch('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email: cleanEmail, password: String(password) })
  });
  if (!data?.access_token || !data?.user?.id) throw new Error('Sign in failed.');
  const sess = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    user: { id: data.user.id, email: data.user.email || cleanEmail }
  };
  saveSession(sess);
  return sess;
}

export async function cloudSignOut() {
  const sess = getCloudSession();
  if (sess?.access_token) {
    try {
      await sbFetch('/auth/v1/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sess.access_token}` }
      });
    } catch {}
  }
  saveSession(null);
}

async function getValidSession() {
  let sess = getCloudSession();
  if (!sess) return null;
  if (Date.now() < (sess.expires_at || 0) - 60000) return sess;
  if (!sess.refresh_token) { saveSession(null); return null; }
  try {
    const data = await sbFetch('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: sess.refresh_token })
    });
    if (!data?.access_token) throw new Error('Refresh failed');
    sess = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || sess.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      user: { id: data.user?.id || sess.user.id, email: data.user?.email || sess.user.email }
    };
    saveSession(sess);
    return sess;
  } catch {
    return null;
  }
}

function dedupeBy(list = [], keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== 'object') continue;
    const k = String(keyFn(item) || '').toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

function mergePlaylists(localList = [], remoteList = []) {
  const byKey = new Map();
  const out = [];
  for (const pl of [...(Array.isArray(localList) ? localList : []), ...(Array.isArray(remoteList) ? remoteList : [])]) {
    if (!pl || typeof pl !== 'object') continue;
    const key = String(pl.id || pl.name || '').trim().toLowerCase();
    if (!key) continue;
    const nameKey = String(pl.name || '').trim().toLowerCase();
    const existing = byKey.get(key) || (nameKey ? byKey.get(`n:${nameKey}`) : null);
    if (!existing) {
      const items = dedupeBy(pl.items || [], (t) => t.videoId || t.title);
      const copy = { ...pl, items };
      byKey.set(key, copy);
      if (nameKey) byKey.set(`n:${nameKey}`, copy);
      out.push(copy);
    } else {
      existing.items = dedupeBy([...(existing.items || []), ...(pl.items || [])], (t) => t.videoId || t.title);
      if (!existing.name && pl.name) existing.name = pl.name;
    }
  }
  return out;
}

// Smart merge bridging PC (progress) and Mobile/iOS/TV (watchProgress)
export function mergeSyncData(local = {}, remote = {}) {
  const merged = { ...local };
  merged.subscriptions = dedupeBy([...(local.subscriptions || []), ...(remote.subscriptions || [])], (s) => s.channelId || s.name);
  merged.twitchFollows = dedupeBy([...(local.twitchFollows || []), ...(remote.twitchFollows || [])], (f) => f.login);
  merged.watchLater = dedupeBy([...(local.watchLater || []), ...(remote.watchLater || [])], (w) => w.videoId);
  merged.history = dedupeBy([...(local.history || []), ...(remote.history || [])], (h) => h.videoId).slice(0, 120);
  merged.likedSongs = dedupeBy([...(local.likedSongs || []), ...(remote.likedSongs || [])], (t) => t.videoId);
  merged.musicHistory = dedupeBy([...(local.musicHistory || []), ...(remote.musicHistory || [])], (t) => t.videoId).slice(0, 80);
  merged.musicPlaylists = mergePlaylists(local.musicPlaylists, remote.musicPlaylists);
  merged.playlists = mergePlaylists(local.playlists, remote.playlists);
  merged.interests = [...new Set([...(local.interests || []), ...(remote.interests || [])])];
  merged.searchHistory = [...new Set([...(local.searchHistory || []), ...(remote.searchHistory || [])])].slice(0, 20);
  const wp = { ...(remote.watchProgress || remote.progress || {}) };
  for (const [vid, lp] of Object.entries(local.progress || local.watchProgress || {})) {
    if (!wp[vid] || (lp?.updatedAt || 0) >= (wp[vid]?.updatedAt || 0)) wp[vid] = lp;
  }
  merged.watchProgress = wp;
  merged.progress = wp;
  return merged;
}

export async function cloudPull() {
  const sess = await getValidSession();
  if (!sess) return { ok: false, reason: 'signed_out' };
  const rows = await sbFetch(`/rest/v1/cleartube_sync?user_id=eq.${encodeURIComponent(sess.user.id)}&select=payload,updated_at`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${sess.access_token}` }
  });
  const row = Array.isArray(rows) ? rows[0] : null;
  return { ok: true, payload: row?.payload || null, updatedAt: row?.updated_at || '' };
}

export async function cloudPush(storeSnapshot) {
  const sess = await getValidSession();
  if (!sess) return { ok: false, reason: 'signed_out' };
  const body = {
    user_id: sess.user.id,
    payload: storeSnapshot,
    updated_at: new Date().toISOString()
  };
  await sbFetch('/rest/v1/cleartube_sync?on_conflict=user_id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sess.access_token}`,
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    body: JSON.stringify(body)
  });
  return { ok: true, updatedAt: body.updated_at };
}

export async function cloudSyncNow(localData) {
  const sess = await getValidSession();
  if (!sess) throw new Error('Not signed in to a ClearTube Account.');
  const pulled = await cloudPull();
  const payloadLocal = { ...localData, watchProgress: localData?.progress || localData?.watchProgress || {} };
  const merged = pulled.payload ? mergeSyncData(payloadLocal, pulled.payload) : { ...payloadLocal };
  // Push clean shared schema without duplicating massive unused fields
  const pushBody = {
    subscriptions: merged.subscriptions,
    twitchFollows: merged.twitchFollows,
    watchLater: merged.watchLater,
    history: merged.history,
    likedSongs: merged.likedSongs,
    musicHistory: merged.musicHistory,
    musicPlaylists: merged.musicPlaylists,
    interests: merged.interests,
    searchHistory: merged.searchHistory,
    watchProgress: merged.watchProgress
  };
  await cloudPush(pushBody);
  return { ok: true, merged, hadRemote: Boolean(pulled.payload), syncedAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) };
}
