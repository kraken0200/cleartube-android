const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULT_SETTINGS = {
  version: 1,
  theme: 'obsidian',
  accent: '#ff4558',
  radius: 12,
  fontScale: 100,
  density: 'comfortable', // compact | comfortable | spacious
  glassEffects: true,
  ambientGlow: true,
  reducedMotion: false,
  sidebarMode: 'expanded', // expanded | collapsed | hidden
  showStatusBar: true,
  showShorts: true,
  showComments: true,
  showRelated: true,
  theaterMode: false,
  zenMode: false,
  syncThemeToYouTube: true,
  hideLiveChat: false,
  hideEndScreens: false,
  hideClutterButtons: false,
  hideYouTubeHeader: false,
  playbackSpeed: 1,
  volume: 0.85,
  muted: false,
  autoplayNext: true,
  audioOnlyMode: false,
  captionsEnabled: false,
  resumePlayback: true,
  hideSignInButtons: true,
  sponsorBlockAutoSkip: true,
  scrollVolumeEnabled: true,
  recordHistory: true,
  applyCssToYouTube: true,
  ytCustomCss: '',
  startPage: 'home', // home | subscriptions | preview | library
  adblockEnabled: true,
  sponsorBlockEnabled: true,
  sbCategories: ['sponsor', 'selfpromo', 'intro', 'outro', 'interaction'],
  sbTimeSavedSec: 0,
  dislikesEnabled: true,
  zoomFactor: 1,
  customCss: '',
  musicAccent: '',
  musicRowDensity: 'comfortable', // compact | comfortable | spacious
  musicDockStyle: 'standard', // standard | floating | compact
  musicArtShape: 'rounded', // rounded | sharp | circle
  musicSpinArt: false,
  musicAlbumGlow: true,
  musicShowEq: true,
  musicShowEditions: true,
  musicShowThumbs: true,
  musicShowShelves: true,
  musicDockGlobal: true,
  musicHoverActions: false,
  musicDefaultSide: 'lyrics', // lyrics | queue
  musicQuickPicksCount: 8,
  perfMode: 'balanced', // eco | balanced | max
  autoCheckUpdates: true,
  miniBounds: null,
  windowBounds: {
    width: 1360,
    height: 860
  },
  isMaximized: false
};

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function sanitizeSettings(input = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...(typeof input === 'object' && input ? input : {}) };

  const validThemes = new Set(['obsidian', 'amoled', 'midnight', 'catppuccin', 'nord', 'daylight']);
  if (!validThemes.has(merged.theme)) merged.theme = DEFAULT_SETTINGS.theme;

  const validDensity = new Set(['compact', 'comfortable', 'spacious']);
  if (!validDensity.has(merged.density)) merged.density = DEFAULT_SETTINGS.density;

  const validSidebar = new Set(['expanded', 'collapsed', 'hidden']);
  if (!validSidebar.has(merged.sidebarMode)) merged.sidebarMode = DEFAULT_SETTINGS.sidebarMode;

  const validStart = new Set(['home', 'subscriptions', 'preview', 'library', 'shorts']);
  if (!validStart.has(merged.startPage)) merged.startPage = DEFAULT_SETTINGS.startPage;

  if (typeof merged.accent !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(merged.accent)) {
    merged.accent = DEFAULT_SETTINGS.accent;
  }

  merged.radius = Math.max(0, Math.min(24, Number(merged.radius) || 0));
  merged.fontScale = Math.max(85, Math.min(125, Number(merged.fontScale) || 100));
  merged.zoomFactor = Math.max(0.5, Math.min(2, Number(merged.zoomFactor) || 1));
  merged.playbackSpeed = Math.max(0.25, Math.min(4, Number(merged.playbackSpeed) || 1));
  merged.volume = Math.max(0, Math.min(1, Number.isFinite(Number(input?.volume)) ? Number(input.volume) : DEFAULT_SETTINGS.volume));
  merged.customCss = typeof merged.customCss === 'string' ? merged.customCss.slice(0, 50000) : '';
  merged.ytCustomCss = typeof merged.ytCustomCss === 'string' ? merged.ytCustomCss.slice(0, 50000) : '';
  const validSb = new Set(['sponsor', 'selfpromo', 'intro', 'outro', 'interaction']);
  merged.sbCategories = Array.isArray(merged.sbCategories)
    ? merged.sbCategories.filter((c) => validSb.has(c))
    : [...DEFAULT_SETTINGS.sbCategories];
  merged.sbTimeSavedSec = Math.max(0, Math.floor(Number(merged.sbTimeSavedSec) || 0));
  merged.musicAccent = typeof merged.musicAccent === 'string' && /^#[0-9a-fA-F]{6}$/.test(merged.musicAccent) ? merged.musicAccent : '';
  if (!new Set(['compact', 'comfortable', 'spacious']).has(merged.musicRowDensity)) merged.musicRowDensity = 'comfortable';
  if (!new Set(['standard', 'floating', 'compact']).has(merged.musicDockStyle)) merged.musicDockStyle = 'standard';
  if (!new Set(['rounded', 'sharp', 'circle']).has(merged.musicArtShape)) merged.musicArtShape = 'rounded';
  if (!new Set(['lyrics', 'queue']).has(merged.musicDefaultSide)) merged.musicDefaultSide = 'lyrics';
  if (!new Set(['eco', 'balanced', 'max']).has(merged.perfMode)) merged.perfMode = 'balanced';
  merged.musicQuickPicksCount = Math.max(4, Math.min(24, Math.floor(Number(merged.musicQuickPicksCount) || 8)));
  if (merged.miniBounds && typeof merged.miniBounds === 'object') {
    merged.miniBounds = {
      width: Math.max(320, Number(merged.miniBounds.width) || 440),
      height: Math.max(180, Number(merged.miniBounds.height) || 250),
      ...(typeof merged.miniBounds.x === 'number' ? { x: merged.miniBounds.x } : {}),
      ...(typeof merged.miniBounds.y === 'number' ? { y: merged.miniBounds.y } : {})
    };
  } else {
    merged.miniBounds = null;
  }

  const boolKeys = [
    'glassEffects',
    'ambientGlow',
    'reducedMotion',
    'showStatusBar',
    'showShorts',
    'showComments',
    'showRelated',
    'theaterMode',
    'zenMode',
    'syncThemeToYouTube',
    'hideLiveChat',
    'hideEndScreens',
    'hideClutterButtons',
    'hideYouTubeHeader',
    'hideSignInButtons',
    'sponsorBlockAutoSkip',
    'scrollVolumeEnabled',
    'recordHistory',
    'muted',
    'autoplayNext',
    'audioOnlyMode',
    'captionsEnabled',
    'resumePlayback',
    'musicSpinArt',
    'musicAlbumGlow',
    'musicShowEq',
    'musicShowEditions',
    'musicShowThumbs',
    'musicShowShelves',
    'musicDockGlobal',
    'musicHoverActions',
    'applyCssToYouTube',
    'adblockEnabled',
    'sponsorBlockEnabled',
    'dislikesEnabled',
    'isMaximized'
  ];
  for (const key of boolKeys) {
    merged[key] = Boolean(merged[key]);
  }

  merged.windowBounds = {
    width: Math.max(860, Number(input?.windowBounds?.width) || DEFAULT_SETTINGS.windowBounds.width),
    height: Math.max(580, Number(input?.windowBounds?.height) || DEFAULT_SETTINGS.windowBounds.height)
  };
  if (typeof input?.windowBounds?.x === 'number' && typeof input?.windowBounds?.y === 'number') {
    merged.windowBounds.x = input.windowBounds.x;
    merged.windowBounds.y = input.windowBounds.y;
  }

  return merged;
}

function loadSettings() {
  try {
    const filePath = getSettingsPath();
    if (!fs.existsSync(filePath)) {
      return sanitizeSettings(DEFAULT_SETTINGS);
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return sanitizeSettings(DEFAULT_SETTINGS);
  }
}

function saveSettings(partial) {
  const current = loadSettings();
  const next = sanitizeSettings({ ...current, ...partial });
  const filePath = getSettingsPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function resetSettings() {
  const current = loadSettings();
  const next = sanitizeSettings({
    ...DEFAULT_SETTINGS,
    windowBounds: current.windowBounds,
    isMaximized: current.isMaximized
  });
  const filePath = getSettingsPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

module.exports = {
  DEFAULT_SETTINGS,
  getSettingsPath,
  loadSettings,
  saveSettings,
  resetSettings,
  sanitizeSettings
};
