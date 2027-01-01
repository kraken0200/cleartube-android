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

  root.style.setProperty('--ct-accent', settings.accent);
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
