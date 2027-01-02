import { THEMES, ACCENTS, PROFILES } from './defaults.js';
import { icon } from './icons.js';

function escapeAttr(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function toggleMarkup(key, label, desc, checked) {
  return `
    <div class="toggle-row">
      <div class="toggle-text">
        <span class="toggle-label">${label}</span>
        ${desc ? `<span class="toggle-desc">${desc}</span>` : ''}
      </div>
      <button class="switch" type="button" role="switch" aria-checked="${Boolean(checked)}" data-toggle="${key}"></button>
    </div>
  `;
}

function renderAppearance(settings) {
  const themeCards = THEMES.map(
    (t) => `<button type="button" class="theme-card ${settings.theme === t.id ? 'active' : ''}" data-theme-pick="${t.id}"><span class="theme-swatch" style="background:${t.bg};--sw-accent:${t.accent}"></span><span>${t.name}</span></button>`
  ).join('');

  const accentDots = ACCENTS.map(
    (a) => `<button type="button" class="accent-dot ${settings.accent.toLowerCase() === a.hex.toLowerCase() ? 'active' : ''}" style="background:${a.hex}" title="${a.name}" data-accent-pick="${a.hex}"></button>`
  ).join('');

  return `
    <div class="ctrl-group">
      <span class="ctrl-group-label">Theme Preset</span>
      <div class="theme-grid">${themeCards}</div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Accent Color</span>
      <div class="swatch-row">
        ${accentDots}
        <label class="accent-picker-wrap">
          <input type="color" id="ctrl-accent-color" value="${escapeAttr(settings.accent)}">
          <span id="ctrl-accent-hex">${escapeAttr(settings.accent.toUpperCase())}</span>
        </label>
      </div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Shape &amp; Scale</span>
      <div class="slider-row">
        <div class="slider-head"><span>Corner Radius</span><span class="slider-val" id="val-radius">${settings.radius}px</span></div>
        <input type="range" id="ctrl-radius" min="0" max="24" step="1" value="${settings.radius}">
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>UI Font Scale</span><span class="slider-val" id="val-fontScale">${settings.fontScale}%</span></div>
        <input type="range" id="ctrl-fontScale" min="85" max="125" step="1" value="${settings.fontScale}">
      </div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Visual Effects</span>
      ${toggleMarkup('glassEffects', 'Frosted Glass Panels', 'Blur translucent bars & drawers', settings.glassEffects)}
      ${toggleMarkup('ambientGlow', 'Ambient Glow', 'Subtle accent wash behind stage', settings.ambientGlow)}
      ${toggleMarkup('reducedMotion', 'Reduce Motion', 'Instant state switches', settings.reducedMotion)}
    </div>
  `;
}

function renderLayout(settings) {
  const seg = (key, options, current) => `
    <div class="segmented">
      ${options.map((opt) => `<button type="button" class="seg-btn ${current === opt.value ? 'active' : ''}" data-seg-key="${key}" data-seg-val="${opt.value}">${opt.label}</button>`).join('')}
    </div>
  `;

  return `
    <div class="ctrl-group">
      <span class="ctrl-group-label">Sidebar Mode</span>
      ${seg('sidebarMode', [{ value: 'expanded', label: 'Expanded' }, { value: 'collapsed', label: 'Rail' }, { value: 'hidden', label: 'Hidden' }], settings.sidebarMode)}
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Interface Density</span>
      ${seg('density', [{ value: 'compact', label: 'Compact' }, { value: 'comfortable', label: 'Normal' }, { value: 'spacious', label: 'Spacious' }], settings.density)}
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Player &amp; Feed Controls</span>
      ${toggleMarkup('showShorts', 'Show Shorts', 'Sidebar Shorts link & Home shelf', settings.showShorts)}
      ${toggleMarkup('showComments', 'Show Comments', 'Show comments panel on Watch view', settings.showComments)}
      ${toggleMarkup('showRelated', 'Show Up Next Sidebar', 'Show related videos beside player', settings.showRelated)}
      ${toggleMarkup('theaterMode', 'Theater Mode', 'Wider cinema-aspect player canvas', settings.theaterMode)}
      ${toggleMarkup('showStatusBar', 'Show Status Bar', 'Bottom strip showing state & sleep timer', settings.showStatusBar)}
      ${toggleMarkup('zenMode', 'Zen Focus Mode', 'Hide chrome & keep only the video', settings.zenMode)}
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Startup View</span>
      ${seg('startPage', [{ value: 'home', label: 'Home' }, { value: 'subscriptions', label: 'Subs' }, { value: 'library', label: 'Library' }], settings.startPage)}
    </div>
  `;
}

function formatSavedDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function renderPlayback(settings, stateMeta) {
  const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
  const sleepOpts = [
    { label: 'Off', mins: 0 },
    { label: '15m', mins: 15 },
    { label: '30m', mins: 30 },
    { label: '60m', mins: 60 }
  ];
  const sbCats = [
    { id: 'sponsor', label: 'Sponsor', color: '#22c55e' },
    { id: 'selfpromo', label: 'Self-Promo', color: '#f59e0b' },
    { id: 'intro', label: 'Intro', color: '#06b6d4' },
    { id: 'outro', label: 'Outro', color: '#a855f7' },
    { id: 'interaction', label: 'Interaction', color: '#ec4899' }
  ];
  const activeSb = new Set(Array.isArray(settings.sbCategories) ? settings.sbCategories : sbCats.map((c) => c.id));

  return `
    <div class="info-note">
      <strong>Pure Native Player:</strong> Every video plays inside ClearTube's exact Phase 1 frosted-glass player powered by <code>yt-dlp</code> — zero ads, zero YouTube chrome, zero sign-in prompts.
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Community &amp; Smart Playback</span>
      ${toggleMarkup('sponsorBlockEnabled', 'SponsorBlock Bars', 'Highlight sponsor/intro/outro segments', settings.sponsorBlockEnabled)}
      ${toggleMarkup('sponsorBlockAutoSkip', 'Auto-Skip SponsorBlock', 'Jump past sponsored segments automatically', settings.sponsorBlockAutoSkip)}
      <div class="sb-cat-pills">
        ${sbCats.map((c) => `<button type="button" class="sb-cat-pill ${activeSb.has(c.id) ? 'active' : ''}" data-sb-cat="${c.id}"><i class="sb-dot" style="background:${c.color}"></i><span>${c.label}</span></button>`).join('')}
      </div>
      ${toggleMarkup('dislikesEnabled', 'Return YouTube Dislike', 'Show estimated dislike counts', settings.dislikesEnabled)}
      ${toggleMarkup('scrollVolumeEnabled', 'Mouse-Wheel Volume', 'Scroll over video to adjust volume', settings.scrollVolumeEnabled)}
      ${toggleMarkup('autoplayNext', 'Autoplay Next Video', 'Auto-start Queue / Up Next with countdown', settings.autoplayNext)}
      ${toggleMarkup('resumePlayback', 'Resume Where You Left Off', 'Save timestamp & show progress bar', settings.resumePlayback)}
      ${toggleMarkup('audioOnlyMode', 'Audio-Only / Podcast Mode', 'Stream audio only to save data & CPU', settings.audioOnlyMode)}
      ${toggleMarkup('captionsEnabled', 'Show Captions (CC)', 'Auto-enable English subtitles when available', settings.captionsEnabled)}
      ${toggleMarkup('recordHistory', 'Local Watch History', 'Save watched videos locally on this PC', settings.recordHistory)}
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Playback Speed</span>
      <div class="speed-grid">
        ${speeds.map((r) => `<button type="button" class="speed-btn ${stateMeta.speed === r ? 'active' : ''}" data-live-speed="${r}">${r}x</button>`).join('')}
      </div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">A-B Loop Repeat</span>
      <div class="segmented">
        <button type="button" class="seg-btn ${stateMeta.loopA !== null ? 'active' : ''}" data-loop-act="a">${stateMeta.loopA !== null ? `A: ${Math.floor(stateMeta.loopA)}s` : 'Set A'}</button>
        <button type="button" class="seg-btn ${stateMeta.loopB !== null ? 'active' : ''}" data-loop-act="b">${stateMeta.loopB !== null ? `B: ${Math.floor(stateMeta.loopB)}s` : 'Set B'}</button>
        <button type="button" class="seg-btn" data-loop-act="clear">Clear</button>
      </div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Sleep Timer</span>
      <div class="speed-grid">
        ${sleepOpts.map((o) => `<button type="button" class="speed-btn ${stateMeta.sleepMins === o.mins ? 'active' : ''}" data-sleep-mins="${o.mins}">${o.label}</button>`).join('')}
      </div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Tools</span>
      <div class="btn-row">
        <button type="button" class="btn" id="btn-live-screenshot">${icon('camera')}<span>Screenshot</span></button>
        <button type="button" class="btn" id="btn-open-mini">${icon('pip')}<span>Mini-Player</span></button>
      </div>
    </div>
  `;
}

function renderEngine(engineInfo, settings) {
  return `
    <div class="info-note">
      <strong>100% Ad-Free by Design:</strong> ClearTube plays raw streams extracted by bundled <code>yt-dlp</code> — YouTube's ad scripts, trackers, and sign-in popups never even load.
    </div>
    <div class="popover-stats" style="margin-bottom:0">
      <div class="popover-stat">
        <span class="stat-val">${formatSavedDuration(settings?.sbTimeSavedSec || 0)}</span>
        <span class="stat-key">SB Time Saved</span>
      </div>
      <div class="popover-stat">
        <span class="stat-val">${escapeAttr(engineInfo?.version || 'Checking...')}</span>
        <span class="stat-key">yt-dlp Version</span>
      </div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Network &amp; Resource Mode</span>
      <div class="segmented">
        ${[{ value: 'eco', label: 'Eco / Saver' }, { value: 'balanced', label: 'Balanced' }, { value: 'max', label: 'Max DVR' }].map((o) => `<button type="button" class="seg-btn ${(settings.perfMode || 'balanced') === o.value ? 'active' : ''}" data-seg-key="perfMode" data-seg-val="${o.value}">${o.label}</button>`).join('')}
      </div>
      <div class="info-note" style="margin-top:6px;font-size:0.75em">
        <strong>Eco:</strong> 25 MB HLS buffer, 3m live DVR, no hover prefetch, lower GPU blur.<br>
        <strong>Balanced (default):</strong> 60 MB buffer, 10m live DVR, auto resolution cap.<br>
        <strong>Max DVR:</strong> 180 MB buffer, 30m live DVR rewind.
      </div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Engine Maintenance</span>
      <div class="btn-row">
        <button type="button" class="btn btn-primary" id="btn-update-ytdlp" ${engineInfo?.updating ? 'disabled' : ''}>
          ${icon('reload')}<span>${engineInfo?.updating ? 'Updating...' : 'Update yt-dlp'}</span>
        </button>
        <button type="button" class="btn" id="btn-clear-stream-cache">${icon('reset')}<span>Clear Cache</span></button>
      </div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Keyboard Shortcuts</span>
      <div class="toggle-row"><span class="toggle-label">Play / Pause</span><kbd class="omnibox-kbd">Space</kbd></div>
      <div class="toggle-row"><span class="toggle-label">Seek ±5s / ±10s</span><kbd class="omnibox-kbd">←/→ · J/L</kbd></div>
      <div class="toggle-row"><span class="toggle-label">Mute / Fullscreen</span><kbd class="omnibox-kbd">M / F</kbd></div>
      <div class="toggle-row"><span class="toggle-label">Floating Mini-Player</span><kbd class="omnibox-kbd">Ctrl+Shift+M</kbd></div>
      <div class="toggle-row"><span class="toggle-label">Zen Focus Mode</span><kbd class="omnibox-kbd">Ctrl+Shift+Z</kbd></div>
      <div class="toggle-row"><span class="toggle-label">Command Palette</span><kbd class="omnibox-kbd">Ctrl+K</kbd></div>
    </div>
  `;
}

function renderProfiles() {
  return `
    <div class="ctrl-group">
      <span class="ctrl-group-label">One-Click Presets</span>
      ${PROFILES.map((p) => `<button type="button" class="profile-card" data-profile="${p.id}"><span class="profile-name">${p.name}</span><span class="profile-desc">${p.desc}</span></button>`).join('')}
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Backup &amp; Sharing</span>
      <div class="btn-row">
        <button type="button" class="btn" id="btn-export-profile">${icon('download')}<span>Export JSON</span></button>
        <button type="button" class="btn" id="btn-import-profile">${icon('upload')}<span>Import JSON</span></button>
      </div>
      <button type="button" class="btn" id="btn-reset-settings">${icon('reset')}<span>Reset to Defaults</span></button>
    </div>
  `;
}

const MUSIC_PRESETS = [
  {
    id: 'match',
    name: 'ClearTube Match',
    desc: 'Uses your main accent color and balanced rows.',
    patch: { musicAccent: '', musicRowDensity: 'comfortable', musicDockStyle: 'standard', musicArtShape: 'rounded', musicSpinArt: false, musicAlbumGlow: true, musicShowEq: true, musicShowEditions: true, musicShowThumbs: true, musicShowShelves: true, musicHoverActions: false, musicQuickPicksCount: 8 }
  },
  {
    id: 'vinyl-lounge',
    name: 'Vinyl Lounge',
    desc: 'Spinning circular record art, floating pill dock & soft glow.',
    patch: { musicAccent: '#f59e0b', musicRowDensity: 'spacious', musicDockStyle: 'floating', musicArtShape: 'circle', musicSpinArt: true, musicAlbumGlow: true, musicShowEq: true, musicShowEditions: true, musicShowThumbs: true, musicShowShelves: true, musicHoverActions: false, musicQuickPicksCount: 8 }
  },
  {
    id: 'club-emerald',
    name: 'Club Emerald',
    desc: 'Classic emerald green accent & floating frosted dock.',
    patch: { musicAccent: '#1db954', musicRowDensity: 'comfortable', musicDockStyle: 'floating', musicArtShape: 'rounded', musicSpinArt: false, musicAlbumGlow: true, musicShowEq: true, musicShowEditions: true, musicShowThumbs: true, musicShowShelves: true, musicHoverActions: false, musicQuickPicksCount: 10 }
  },
  {
    id: 'minimal-studio',
    name: 'Minimal Studio',
    desc: 'Compact rows, hover-only buttons, sharp art, zero glow.',
    patch: { musicAccent: '', musicRowDensity: 'compact', musicDockStyle: 'compact', musicArtShape: 'sharp', musicSpinArt: false, musicAlbumGlow: false, musicShowEq: false, musicShowEditions: true, musicShowThumbs: false, musicShowShelves: false, musicHoverActions: true, musicQuickPicksCount: 12 }
  }
];

function renderMusicTab(settings) {
  const seg = (key, options, current) => `
    <div class="segmented">
      ${options.map((opt) => `<button type="button" class="seg-btn ${current === opt.value ? 'active' : ''}" data-seg-key="${key}" data-seg-val="${opt.value}">${opt.label}</button>`).join('')}
    </div>
  `;
  const musicSwatches = [
    { name: 'Match Theme', hex: '' },
    { name: 'Emerald', hex: '#1db954' },
    { name: 'YT Red', hex: '#ff0033' },
    { name: 'Amber', hex: '#f59e0b' },
    { name: 'Cyan', hex: '#06b6d4' },
    { name: 'Lavender', hex: '#a855f7' },
    { name: 'Rose', hex: '#ec4899' }
  ];
  const curAccent = settings.musicAccent || '';

  return `
    <div class="info-note">
      Customize <strong>ClearTube Music</strong> independently — accent color, floating pill dock, spinning vinyl art, track density, shelves, and more!
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">One-Click Music Presets</span>
      ${MUSIC_PRESETS.map((p) => `<button type="button" class="profile-card" data-music-preset="${p.id}"><span class="profile-name">${p.name}</span><span class="profile-desc">${p.desc}</span></button>`).join('')}
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Music Accent Color</span>
      <div class="swatch-row">
        ${musicSwatches.map((a) => a.hex
          ? `<button type="button" class="accent-dot ${curAccent.toLowerCase() === a.hex.toLowerCase() ? 'active' : ''}" style="background:${a.hex}" title="${a.name}" data-m-accent-pick="${a.hex}"></button>`
          : `<button type="button" class="seg-btn ${!curAccent ? 'active' : ''}" style="height:26px;padding:0 10px;border-radius:99px" data-m-accent-pick="">Match</button>`).join('')}
        <label class="accent-picker-wrap">
          <input type="color" id="ctrl-m-accent-color" value="${escapeAttr(curAccent || settings.accent)}">
          <span id="ctrl-m-accent-hex">${escapeAttr(curAccent ? curAccent.toUpperCase() : 'AUTO')}</span>
        </label>
      </div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Music Layout &amp; Dock</span>
      <span style="font-size:0.76em;color:var(--ct-text-muted)">Track Row Density</span>
      ${seg('musicRowDensity', [{ value: 'compact', label: 'Compact' }, { value: 'comfortable', label: 'Normal' }, { value: 'spacious', label: 'Spacious' }], settings.musicRowDensity)}
      <span style="font-size:0.76em;color:var(--ct-text-muted);margin-top:4px">Player Dock Style</span>
      ${seg('musicDockStyle', [{ value: 'standard', label: 'Bar' }, { value: 'floating', label: 'Floating Pill' }, { value: 'compact', label: 'Compact' }], settings.musicDockStyle)}
      <span style="font-size:0.76em;color:var(--ct-text-muted);margin-top:4px">Album Art Shape</span>
      ${seg('musicArtShape', [{ value: 'rounded', label: 'Rounded' }, { value: 'sharp', label: 'Sharp' }, { value: 'circle', label: 'Vinyl' }], settings.musicArtShape)}
      <span style="font-size:0.76em;color:var(--ct-text-muted);margin-top:4px">Now Playing Default Panel</span>
      ${seg('musicDefaultSide', [{ value: 'lyrics', label: 'Lyrics' }, { value: 'queue', label: 'Up Next' }], settings.musicDefaultSide)}
      <div class="slider-row" style="margin-top:4px">
        <div class="slider-head"><span>Quick Picks Preview Count</span><span class="slider-val" id="val-musicQuickPicksCount">${settings.musicQuickPicksCount || 8}</span></div>
        <input type="range" id="ctrl-musicQuickPicksCount" min="4" max="20" step="1" value="${settings.musicQuickPicksCount || 8}">
      </div>
    </div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Visuals &amp; Display</span>
      ${toggleMarkup('musicSpinArt', 'Spinning Cover Art', 'Rotate Now Playing artwork while playing', settings.musicSpinArt)}
      ${toggleMarkup('musicAlbumGlow', 'Ambient Album Glow', 'Soft accent glow behind Now Playing art', settings.musicAlbumGlow)}
      ${toggleMarkup('musicShowEq', 'Animated Equalizer Bars', 'Show moving bars on playing track thumbnail', settings.musicShowEq)}
      ${toggleMarkup('musicShowEditions', 'Edition Badges', 'Show Slowed + Reverb, Ultimate Ed., etc.', settings.musicShowEditions)}
      ${toggleMarkup('musicShowThumbs', 'Track Thumbnails', 'Turn off for ultra-clean text-only rows', settings.musicShowThumbs)}
      ${toggleMarkup('musicShowShelves', 'Recommendation Shelves', 'Show mood & New Year collections below Quick Picks', settings.musicShowShelves)}
      ${toggleMarkup('musicDockGlobal', 'Keep Dock on Video Tabs', 'Show Music player bar while browsing Home/Subs', settings.musicDockGlobal)}
      ${toggleMarkup('musicHoverActions', 'Hover-Only Row Icons', 'Show ♥ / Queue / + / Download only on hover', settings.musicHoverActions)}
    </div>
  `;
}

function renderAdvanced(settings) {
  return `
    <div class="info-note">Because ClearTube is 100% native HTML/CSS, your Custom CSS styles the <strong>entire app including the video player, controls, feed, and sidebar</strong> instantly!</div>
    <div class="ctrl-group">
      <span class="ctrl-group-label">Live User CSS</span>
      <textarea id="ctrl-custom-css" class="css-editor" spellcheck="false" placeholder="/* Example:\n.player-shell {\n  box-shadow: 0 0 40px var(--ct-accent-glow);\n}\n*/">${escapeAttr(settings.customCss)}</textarea>
      <div class="btn-row">
        <button type="button" class="btn" id="btn-css-sample">Insert Sample</button>
        <button type="button" class="btn" id="btn-css-clear">Clear CSS</button>
      </div>
    </div>
  `;
}

function renderAccount(cloudMeta = {}) {
  const sess = cloudMeta.session;
  const cfg = cloudMeta.config || { autoSync: true };
  if (sess) {
    return `
      <div class="ctrl-group">
        <span class="ctrl-group-label">ClearTube Account</span>
        <div style="background:var(--ct-surface);border:1px solid var(--ct-border);border-radius:10px;padding:12px;margin-bottom:10px">
          <div style="font-weight:700;font-size:0.9rem">${escapeAttr(sess.user?.email || 'Signed in')}</div>
          <div style="font-size:0.78rem;color:var(--ct-text-dim);margin-top:3px">Connected across PC, Android, iOS &amp; TV${cloudMeta.lastSync ? ` · Synced ${escapeAttr(cloudMeta.lastSync)}` : ''}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary" id="pc-cta-sync" ${cloudMeta.busy ? 'disabled' : ''}>${cloudMeta.busy ? 'Syncing...' : 'Sync Now'}</button>
          <button type="button" class="btn" id="pc-cta-autosync">Auto-Sync: ${cfg.autoSync !== false ? 'ON' : 'OFF'}</button>
          <button type="button" class="btn" id="pc-cta-signout">Sign Out</button>
        </div>
      </div>`;
  }
  return `
    <div class="ctrl-group">
      <span class="ctrl-group-label">ClearTube Account (Cross-Device Sync)</span>
      <p style="margin:0 0 10px;font-size:0.8rem;line-height:1.45;color:var(--ct-text-muted)">Sign in with your ClearTube Account to sync subscriptions, Twitch follows, watch history, resume timestamps &amp; music playlists across PC, Phone, Tablet, iPhone &amp; TV.</p>
      <form id="pc-cta-form" style="display:flex;flex-direction:column;gap:8px">
        <input type="email" id="pc-cta-email" class="local-input" placeholder="Email address" value="${escapeAttr(cloudMeta.draftEmail || '')}" autocomplete="email" style="width:100%;height:34px;padding:0 10px">
        <input type="password" id="pc-cta-pass" class="local-input" placeholder="Password (6+ characters)" autocomplete="current-password" style="width:100%;height:34px;padding:0 10px">
        ${cloudMeta.error ? `<div style="color:#fb7185;font-size:0.78rem">${escapeAttr(cloudMeta.error)}</div>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:2px">
          <button type="submit" class="btn btn-primary" id="pc-cta-signin" style="flex:1;justify-content:center" ${cloudMeta.busy ? 'disabled' : ''}>${cloudMeta.busy ? 'Working...' : 'Sign In'}</button>
          <button type="button" class="btn" id="pc-cta-signup" style="flex:1;justify-content:center" ${cloudMeta.busy ? 'disabled' : ''}>Create Account</button>
        </div>
      </form>
    </div>`;
}

export function renderDrawerTab(container, tab, settings, engineInfo, stateMeta, handlers) {
  if (tab === 'account') container.innerHTML = renderAccount(stateMeta?.cloud);
  else if (tab === 'appearance') container.innerHTML = renderAppearance(settings);
  else if (tab === 'layout') container.innerHTML = renderLayout(settings);
  else if (tab === 'playback') container.innerHTML = renderPlayback(settings, stateMeta);
  else if (tab === 'shield') container.innerHTML = renderEngine(engineInfo, settings);
  else if (tab === 'music') container.innerHTML = renderMusicTab(settings);
  else if (tab === 'profiles') container.innerHTML = renderProfiles();
  else container.innerHTML = renderAdvanced(settings);

  if (tab === 'account') {
    const emailEl = container.querySelector('#pc-cta-email');
    const passEl = container.querySelector('#pc-cta-pass');
    container.querySelector('#pc-cta-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      handlers.cloudSignIn?.(emailEl?.value?.trim() || '', passEl?.value || '');
    });
    container.querySelector('#pc-cta-signup')?.addEventListener('click', () => {
      handlers.cloudSignUp?.(emailEl?.value?.trim() || '', passEl?.value || '');
    });
    container.querySelector('#pc-cta-sync')?.addEventListener('click', () => handlers.cloudSync?.());
    container.querySelector('#pc-cta-autosync')?.addEventListener('click', () => handlers.cloudToggleAuto?.());
    container.querySelector('#pc-cta-signout')?.addEventListener('click', () => handlers.cloudSignOut?.());
    return;
  }

  container.querySelectorAll('[data-theme-pick]').forEach((el) => el.addEventListener('click', () => handlers.update({ theme: el.dataset.themePick }, true)));
  container.querySelectorAll('[data-accent-pick]').forEach((el) => el.addEventListener('click', () => handlers.update({ accent: el.dataset.accentPick }, true)));
  container.querySelectorAll('[data-m-accent-pick]').forEach((el) => el.addEventListener('click', () => handlers.update({ musicAccent: el.dataset.mAccentPick }, true)));
  container.querySelectorAll('[data-music-preset]').forEach((el) => {
    el.addEventListener('click', () => {
      const p = MUSIC_PRESETS.find((x) => x.id === el.dataset.musicPreset);
      if (p) { handlers.update(p.patch, true); handlers.toast(`Applied Music preset: ${p.name}`); }
    });
  });

  const mColorPicker = container.querySelector('#ctrl-m-accent-color');
  const mHexLabel = container.querySelector('#ctrl-m-accent-hex');
  if (mColorPicker) {
    mColorPicker.addEventListener('input', () => {
      if (mHexLabel) mHexLabel.textContent = mColorPicker.value.toUpperCase();
      handlers.update({ musicAccent: mColorPicker.value }, false);
    });
    mColorPicker.addEventListener('change', () => handlers.update({ musicAccent: mColorPicker.value }, true));
  }

  const qpSlider = container.querySelector('#ctrl-musicQuickPicksCount');
  const qpVal = container.querySelector('#val-musicQuickPicksCount');
  if (qpSlider) {
    qpSlider.addEventListener('input', () => {
      if (qpVal) qpVal.textContent = String(qpSlider.value);
      handlers.update({ musicQuickPicksCount: Number(qpSlider.value) }, false);
    });
  }

  const colorPicker = container.querySelector('#ctrl-accent-color');
  const hexLabel = container.querySelector('#ctrl-accent-hex');
  if (colorPicker) {
    colorPicker.addEventListener('input', () => {
      if (hexLabel) hexLabel.textContent = colorPicker.value.toUpperCase();
      handlers.update({ accent: colorPicker.value }, false);
    });
    colorPicker.addEventListener('change', () => handlers.update({ accent: colorPicker.value }, true));
  }

  const radiusSlider = container.querySelector('#ctrl-radius');
  const radiusVal = container.querySelector('#val-radius');
  if (radiusSlider) {
    radiusSlider.addEventListener('input', () => {
      if (radiusVal) radiusVal.textContent = `${radiusSlider.value}px`;
      handlers.update({ radius: Number(radiusSlider.value) }, false);
    });
  }

  const fontSlider = container.querySelector('#ctrl-fontScale');
  const fontVal = container.querySelector('#val-fontScale');
  if (fontSlider) {
    fontSlider.addEventListener('input', () => {
      if (fontVal) fontVal.textContent = `${fontSlider.value}%`;
      handlers.update({ fontScale: Number(fontSlider.value) }, false);
    });
  }

  container.querySelectorAll('[data-toggle]').forEach((el) => {
    el.addEventListener('click', () => {
      const key = el.dataset.toggle;
      const next = el.getAttribute('aria-checked') !== 'true';
      el.setAttribute('aria-checked', String(next));
      handlers.update({ [key]: next }, false);
    });
  });

  container.querySelectorAll('[data-seg-key]').forEach((el) => {
    el.addEventListener('click', () => handlers.update({ [el.dataset.segKey]: el.dataset.segVal }, true));
  });

  container.querySelectorAll('[data-sb-cat]').forEach((el) => {
    el.addEventListener('click', () => {
      const cat = el.dataset.sbCat;
      const cur = new Set(Array.isArray(settings.sbCategories) ? settings.sbCategories : ['sponsor', 'selfpromo', 'intro', 'outro', 'interaction']);
      if (cur.has(cat)) cur.delete(cat);
      else cur.add(cat);
      const next = Array.from(cur);
      el.classList.toggle('active', cur.has(cat));
      handlers.update({ sbCategories: next }, false);
      handlers.onSbCategoriesChange?.(next);
    });
  });

  container.querySelectorAll('[data-live-speed]').forEach((el) => el.addEventListener('click', () => handlers.setSpeed(Number(el.dataset.liveSpeed))));
  container.querySelectorAll('[data-loop-act]').forEach((el) => el.addEventListener('click', () => handlers.loopAction(el.dataset.loopAct)));
  container.querySelectorAll('[data-sleep-mins]').forEach((el) => el.addEventListener('click', () => handlers.setSleepTimer(Number(el.dataset.sleepMins))));
  container.querySelector('#btn-live-screenshot')?.addEventListener('click', handlers.screenshot);
  container.querySelector('#btn-open-mini')?.addEventListener('click', handlers.toggleMini);
  container.querySelector('#btn-update-ytdlp')?.addEventListener('click', handlers.updateYtDlp);
  container.querySelector('#btn-clear-stream-cache')?.addEventListener('click', handlers.clearStreamCache);

  container.querySelectorAll('[data-profile]').forEach((el) => {
    el.addEventListener('click', () => {
      const p = PROFILES.find((x) => x.id === el.dataset.profile);
      if (p) {
        handlers.update(p.patch, true);
        handlers.toast(`Applied "${p.name}" profile`);
      }
    });
  });

  container.querySelector('#btn-export-profile')?.addEventListener('click', handlers.exportProfile);
  container.querySelector('#btn-import-profile')?.addEventListener('click', handlers.importProfile);
  container.querySelector('#btn-reset-settings')?.addEventListener('click', handlers.resetSettings);

  const cssEditor = container.querySelector('#ctrl-custom-css');
  cssEditor?.addEventListener('input', () => handlers.update({ customCss: cssEditor.value }, false));
  container.querySelector('#btn-css-sample')?.addEventListener('click', () => {
    const sample = `.player-shell {\n  box-shadow: 0 0 38px var(--ct-accent-glow);\n}`;
    if (cssEditor) {
      cssEditor.value = sample;
      handlers.update({ customCss: sample }, false);
      handlers.toast('Sample CSS applied');
    }
  });
  container.querySelector('#btn-css-clear')?.addEventListener('click', () => {
    if (cssEditor) {
      cssEditor.value = '';
      handlers.update({ customCss: '' }, false);
      handlers.toast('Custom CSS cleared');
    }
  });
}

export function renderPopoverToggles(container, settings, onUpdate) {
  container.innerHTML = [
    toggleMarkup('sponsorBlockEnabled', 'SponsorBlock Bars', '', settings.sponsorBlockEnabled),
    toggleMarkup('sponsorBlockAutoSkip', 'Auto-Skip Sponsors', '', settings.sponsorBlockAutoSkip),
    toggleMarkup('dislikesEnabled', 'Return Dislikes', '', settings.dislikesEnabled)
  ].join('');
  container.querySelectorAll('[data-toggle]').forEach((el) => {
    el.addEventListener('click', () => {
      const key = el.dataset.toggle;
      const next = el.getAttribute('aria-checked') !== 'true';
      el.setAttribute('aria-checked', String(next));
      onUpdate({ [key]: next }, false);
    });
  });
}
