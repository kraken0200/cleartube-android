import { THEMES } from './defaults.js';

export function applyThemeSettings(settings, engineInfo = null) {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.density = settings.density;
  root.dataset.sidebar = settings.sidebarMode;
  root.dataset.glass = String(Boolean(settings.glassEffects));
  root.dataset.glow = String(Boolean(settings.ambientGlow));
  root.dataset.reducedMotion = String(Boolean(settings.reducedMotion));
  root.dataset.statusbar = String(Boolean(settings.showStatusBar));
  root.dataset.shorts = String(Boolean(settings.showShorts));
  root.dataset.comments = String(Boolean(settings.showComments));
  root.dataset.related = String(Boolean(settings.showRelated));
  root.dataset.theater = String(Boolean(settings.theaterMode));
  root.dataset.zen = String(Boolean(settings.zenMode));
  root.dataset.sponsorblock = String(Boolean(settings.sponsorBlockEnabled));
  root.dataset.dislikes = String(Boolean(settings.dislikesEnabled));
  root.dataset.perf = settings.perfMode || 'balanced';

  const themeObj = THEMES.find((t) => t.id === settings.theme);
  const effAccent = (settings.accent && /^#[0-9a-f]{6}$/i.test(settings.accent))
    ? settings.accent
    : (themeObj?.accent || '#ff4558');
  root.style.setProperty('--ct-accent', effAccent);
  const hexMatch = effAccent.match(/^#([0-9a-f]{6})$/i);
  if (hexMatch) {
    const n = parseInt(hexMatch[1], 16);
    const cr = (n >> 16) & 255, cg = (n >> 8) & 255, cb = n & 255;
    root.style.setProperty('--ct-accent-soft', `rgba(${cr}, ${cg}, ${cb}, 0.18)`);
    root.style.setProperty('--ct-accent-glow', `rgba(${cr}, ${cg}, ${cb}, 0.36)`);
    root.style.setProperty('--ct-accent-hover', `rgb(${Math.min(255, cr + 22)}, ${Math.min(255, cg + 22)}, ${Math.min(255, cb + 22)})`);
  }
  root.style.setProperty('--ct-radius', `${settings.radius}px`);
  root.style.setProperty('--ct-font-scale', String((settings.fontScale || 100) / 100));

  // YouTube Music section customization attributes & optional accent override
  root.dataset.musicDensity = settings.musicRowDensity || 'comfortable';
  root.dataset.musicDock = settings.musicDockStyle || 'standard';
  root.dataset.musicArt = settings.musicArtShape || 'rounded';
  root.dataset.musicSpin = String(Boolean(settings.musicSpinArt));
  root.dataset.musicGlow = String(settings.musicAlbumGlow !== false);
  root.dataset.musicEq = String(settings.musicShowEq !== false);
  root.dataset.musicEditions = String(settings.musicShowEditions !== false);
  root.dataset.musicThumbs = String(settings.musicShowThumbs !== false);
  root.dataset.musicShelves = String(settings.musicShowShelves !== false);
  root.dataset.musicDockGlobal = String(settings.musicDockGlobal !== false);
  root.dataset.musicHoverActions = String(Boolean(settings.musicHoverActions));
  if (settings.musicAccent && /^#[0-9a-fA-F]{6}$/.test(settings.musicAccent)) {
    root.dataset.musicAccentCustom = 'true';
    root.style.setProperty('--ct-music-accent', settings.musicAccent);
  } else {
    root.dataset.musicAccentCustom = 'false';
    root.style.removeProperty('--ct-music-accent');
  }

  const userStyle = document.getElementById('ct-user-css');
  if (userStyle) userStyle.textContent = settings.customCss || '';

  const themeMeta = THEMES.find((t) => t.id === settings.theme);
  const statusTheme = document.getElementById('status-theme');
  if (statusTheme) statusTheme.textContent = `Theme: ${themeMeta ? themeMeta.name : settings.theme}`;

  const zenBtn = document.getElementById('btn-zen-toggle');
  if (zenBtn) zenBtn.classList.toggle('active', Boolean(settings.zenMode));

  const savedEl = document.getElementById('stat-saved');
  if (savedEl) {
    const s = Math.max(0, Math.floor(Number(settings.sbTimeSavedSec) || 0));
    savedEl.textContent = s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  }

  if (engineInfo) {
    const vEl = document.getElementById('stat-ytdlp');
    if (vEl) vEl.textContent = engineInfo.version || 'Ready';
  }
}
