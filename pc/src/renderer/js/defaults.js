export const THEMES = [
  { id: 'obsidian', name: 'Obsidian', bg: '#111318', accent: '#ff4558' },
  { id: 'amoled', name: 'AMOLED Ink', bg: '#000000', accent: '#ff3b52' },
  { id: 'midnight', name: 'Midnight', bg: '#0d1426', accent: '#5b8cff' },
  { id: 'catppuccin', name: 'Catppuccin', bg: '#1e1e2e', accent: '#cba6f7' },
  { id: 'nord', name: 'Nord', bg: '#2e3440', accent: '#88c0d0' },
  { id: 'daylight', name: 'Daylight', bg: '#f3f4f7', accent: '#e11d48' }
];

export const ACCENTS = [
  { name: 'Crimson', hex: '#ff4558' },
  { name: 'Coral', hex: '#fb7185' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Cyan', hex: '#06b6d4' },
  { name: 'Sapphire', hex: '#5b8cff' },
  { name: 'Lavender', hex: '#a855f7' },
  { name: 'Rose', hex: '#ec4899' }
];

export const PROFILES = [
  {
    id: 'obsidian-default',
    name: 'Obsidian Default',
    desc: 'Balanced glass surfaces, sidebar rail, subtle crimson accent.',
    patch: {
      theme: 'obsidian',
      accent: '#ff4558',
      radius: 12,
      fontScale: 100,
      density: 'comfortable',
      glassEffects: true,
      ambientGlow: true,
      sidebarMode: 'expanded',
      showStatusBar: true,
      syncThemeToYouTube: true,
      showShorts: true,
      showComments: true,
      showRelated: true,
      hideLiveChat: false,
      hideEndScreens: false,
      hideClutterButtons: false,
      hideYouTubeHeader: false,
      theaterMode: false
    }
  },
  {
    id: 'minimal-focus',
    name: 'Minimal Focus',
    desc: 'AMOLED black, no Shorts, no comments, collapsed rail, theater view.',
    patch: {
      theme: 'amoled',
      accent: '#10b981',
      radius: 10,
      fontScale: 100,
      density: 'compact',
      glassEffects: false,
      ambientGlow: false,
      sidebarMode: 'collapsed',
      showStatusBar: false,
      syncThemeToYouTube: true,
      showShorts: false,
      showComments: false,
      showRelated: false,
      hideLiveChat: true,
      hideEndScreens: true,
      hideClutterButtons: true,
      hideYouTubeHeader: false,
      theaterMode: true
    }
  },
  {
    id: 'couch-cinema',
    name: 'Couch Cinema',
    desc: 'Larger UI, soft corners, ambient cinema glow & Midnight Indigo.',
    patch: {
      theme: 'midnight',
      accent: '#5b8cff',
      radius: 18,
      fontScale: 112,
      density: 'spacious',
      glassEffects: true,
      ambientGlow: true,
      sidebarMode: 'hidden',
      showStatusBar: false,
      syncThemeToYouTube: true,
      showShorts: false,
      showComments: false,
      showRelated: true,
      hideLiveChat: true,
      hideEndScreens: true,
      hideClutterButtons: true,
      hideYouTubeHeader: false,
      theaterMode: true
    }
  },
  {
    id: 'cozy-mocha',
    name: 'Cozy Catppuccin',
    desc: 'Soft Mocha tones with lavender glow and rounded panels.',
    patch: {
      theme: 'catppuccin',
      accent: '#cba6f7',
      radius: 16,
      fontScale: 100,
      density: 'comfortable',
      glassEffects: true,
      ambientGlow: true,
      sidebarMode: 'expanded',
      showStatusBar: true,
      showShorts: true,
      showComments: true,
      showRelated: true,
      theaterMode: false
    }
  }
];

export const DEFAULT_SETTINGS = {
  version: 4,
  theme: 'obsidian',
  accent: '#ff4558',
  radius: 12,
  fontScale: 100,
  density: 'comfortable',
  glassEffects: true,
  ambientGlow: true,
  reducedMotion: false,
  sidebarMode: 'expanded',
  showStatusBar: true,
  showShorts: true,
  showComments: true,
  showRelated: true,
  theaterMode: false,
  zenMode: false,
  playbackSpeed: 1,
  volume: 0.85,
  muted: false,
  autoplayNext: true,
  audioOnlyMode: false,
  captionsEnabled: false,
  resumePlayback: true,
  syncThemeToYouTube: true,
  hideLiveChat: false,
  hideEndScreens: false,
  hideClutterButtons: false,
  hideYouTubeHeader: false,
  hideSignInButtons: true,
  sponsorBlockAutoSkip: true,
  scrollVolumeEnabled: true,
  recordHistory: true,
  applyCssToYouTube: true,
  ytCustomCss: '',
  startPage: 'home',
  adblockEnabled: true,
  sponsorBlockEnabled: true,
  sbCategories: ['sponsor', 'selfpromo', 'intro', 'outro', 'interaction'],
  sbTimeSavedSec: 0,
  dislikesEnabled: true,
  autoCheckUpdates: true,
  zoomFactor: 1,
  customCss: '',
  musicAccent: '',
  musicRowDensity: 'comfortable',
  musicDockStyle: 'standard',
  musicArtShape: 'rounded',
  musicSpinArt: false,
  musicAlbumGlow: true,
  musicShowEq: true,
  musicShowEditions: true,
  musicShowThumbs: true,
  musicShowShelves: true,
  musicDockGlobal: true,
  musicHoverActions: false,
  musicDefaultSide: 'lyrics',
  musicQuickPicksCount: 8,
  perfMode: 'balanced'
};

export const CATEGORIES = ['All', 'Live', 'Gaming', 'Tech', 'Design', 'Music', 'Ambient', 'Cinematography'];

export const CATEGORY_QUERIES = {
  All: 'popular videos today',
  Live: 'live stream music gaming news',
  Gaming: 'markiplier funny gaming',
  Tech: 'tech review desk setup',
  Design: 'ui ux design process',
  Music: 'lofi hip hop mix',
  Ambient: 'rain ambience 4k focus',
  Cinematography: 'cinematography color grading'
};

export const PREVIEW_VIDEOS = [
  {
    id: 'v1',
    title: 'Designing Calm Desktop Interfaces Without Visual Noise',
    channel: 'Studio Drift',
    initials: 'SD',
    avatarA: '#ff4558',
    avatarB: '#ff8a5b',
    views: '184K views',
    age: '2 days ago',
    duration: '14:28',
    durationSec: 868,
    category: 'Design',
    likes: '12K',
    dislikes: '184',
    palette: ['#181020', '#ff4558', '#382040'],
    description: 'Interactive Phase 1 Watch preview. Adjust themes, accents, radius, density, SponsorBlock bars, comments, and theater mode in the Customization Studio to see every piece respond in real time.'
  },
  {
    id: 'v2',
    title: 'Midnight Analog Synth Jam — Tape Loops & Warm Pads',
    channel: 'Lowlight Sound',
    initials: 'LS',
    avatarA: '#a855f7',
    avatarB: '#ec4899',
    views: '92K views',
    age: '5 days ago',
    duration: '42:10',
    durationSec: 2530,
    category: 'Music',
    likes: '8.4K',
    dislikes: '41',
    palette: ['#0f1024', '#a855f7', '#ec4899'],
    description: 'A long-form ambient session perfect for testing theater mode, ambient glow, and Zen focus mode.'
  },
  {
    id: 'v3',
    title: 'Inside a Zero-Clutter Desk Setup Built for Deep Work',
    channel: 'Minimal Build',
    initials: 'MB',
    avatarA: '#10b981',
    avatarB: '#2dd4bf',
    views: '310K views',
    age: '1 week ago',
    duration: '11:05',
    durationSec: 665,
    category: 'Tech',
    likes: '21K',
    dislikes: '310',
    palette: ['#081a18', '#10b981', '#0ea5e9'],
    description: 'Exploring lighting, acoustics, and clean monitor ergonomics for distraction-free video watching.'
  },
  {
    id: 'v4',
    title: 'How Color Grading Shapes Mood in Rainy Night Scenes',
    channel: 'Analog Lab',
    initials: 'AL',
    avatarA: '#5b8cff',
    avatarB: '#7ce8ff',
    views: '146K views',
    age: '3 days ago',
    duration: '18:52',
    durationSec: 1132,
    category: 'Cinematography',
    likes: '11K',
    dislikes: '98',
    palette: ['#081326', '#5b8cff', '#06b6d4'],
    description: 'Contrast ratios, halation, and subtle accent hues—notice how ClearTube adapts cleanly across all 6 built-in themes.'
  },
  {
    id: 'v5',
    title: 'Electron Architecture Notes: Fast Shells & Safe IPC',
    channel: 'Minimal Build',
    initials: 'MB',
    avatarA: '#10b981',
    avatarB: '#2dd4bf',
    views: '64K views',
    age: '9 days ago',
    duration: '22:16',
    durationSec: 1336,
    category: 'Dev Logs',
    likes: '4.9K',
    dislikes: '62',
    palette: ['#131722', '#f59e0b', '#ef4444'],
    description: 'How ClearTube isolates its renderer shell with contextIsolation and prepares the stage for Phase 2 WebContentsView integration.'
  },
  {
    id: 'v6',
    title: 'Soft Rain & Distant City Hum — 3 Hours Focus Ambience',
    channel: 'Lowlight Sound',
    initials: 'LS',
    avatarA: '#a855f7',
    avatarB: '#ec4899',
    views: '518K views',
    age: '3 weeks ago',
    duration: '3:00:00',
    durationSec: 10800,
    category: 'Ambient',
    likes: '29K',
    dislikes: '112',
    palette: ['#0d1822', '#38bdf8', '#1e3a5f'],
    description: 'Background soundscape preview for testing calm AMOLED and Nord themes.'
  },
  {
    id: 'v7',
    title: 'Building a Custom Theme Engine with CSS Variables',
    channel: 'Studio Drift',
    initials: 'SD',
    avatarA: '#ff4558',
    avatarB: '#ff8a5b',
    views: '48K views',
    age: '4 days ago',
    duration: '16:40',
    durationSec: 1000,
    category: 'Design',
    likes: '3.7K',
    dislikes: '29',
    palette: ['#1c1018', '#ec4899', '#8b5cf6'],
    description: 'Try opening the CSS tab inside Customization Studio to write live rules that restyle the entire app instantly.'
  },
  {
    id: 'v8',
    title: 'Mechanical Keyboard Sound Test: Silent Tactile Switches',
    channel: 'Analog Lab',
    initials: 'AL',
    avatarA: '#5b8cff',
    avatarB: '#7ce8ff',
    views: '205K views',
    age: '12 days ago',
    duration: '08:19',
    durationSec: 499,
    category: 'Tech',
    likes: '14K',
    dislikes: '145',
    palette: ['#141418', '#fb7185', '#f59e0b'],
    description: 'Quick showcase of compact density vs spacious layout spacing.'
  }
];

export const PREVIEW_SHORTS = [
  { id: 's1', title: '1-second AMOLED mode toggle', views: '120K views', a: '#ff4558', b: '#1f1024' },
  { id: 's2', title: 'Clean audio desk lighting trick', views: '88K views', a: '#06b6d4', b: '#0b1930' },
  { id: 's3', title: 'SponsorBlock color bars preview', views: '214K views', a: '#10b981', b: '#071d18' },
  { id: 's4', title: 'Keyboard-first Ctrl+K launcher', views: '64K views', a: '#a855f7', b: '#1c1028' },
  { id: 's5', title: 'Glass blur on vs off comparison', views: '153K views', a: '#f59e0b', b: '#211408' }
];

export const PREVIEW_COMMENTS = [
  {
    author: 'maya.design',
    initials: 'MD',
    color: '#ff4558',
    time: '3 hours ago',
    text: 'Toggle "Show Comments" in Layout settings to see this entire card hide immediately — super handy for distraction-free watching.'
  },
  {
    author: 'kieran_dev',
    initials: 'KD',
    color: '#5b8cff',
    time: '1 day ago',
    text: 'Obsidian + Cyan accent + 16px radius looks insanely crisp. Cannot wait for Phase 2 real YouTube + adblock!'
  },
  {
    author: 'nora.audio',
    initials: 'NA',
    color: '#10b981',
    time: '2 days ago',
    text: 'The SponsorBlock segments on the seek bar are such a clean preview touch.'
  }
];

export const ROADMAP_PHASES = [
  {
    phase: 'Phase 1',
    status: 'done',
    title: 'App Shell, Interface & UI Design',
    items: [
      'Custom frameless desktop window (.exe build ready)',
      '6 live themes, custom accent picker, density, radius & font scale',
      'Collapsible sidebar, Zen mode, Command Palette (Ctrl+K)',
      'Interactive Watch player canvas, Custom CSS editor & JSON profiles'
    ]
  },
  {
    phase: 'Phase 2',
    status: 'done',
    title: 'Real YouTube Engine & Adblock',
    items: [
      'Embedded YouTube WebContentsView with persistent login session',
      'Network-level blocking via @ghostery/adblocker-electron',
      'Conflict-free ad-slot CSS & pre-roll skip guard (login + feed fixed!)',
      'External link routing, zoom controls & offline error state'
    ]
  },
  {
    phase: 'Phase 3',
    status: 'done',
    title: 'Deep YouTube Customization',
    items: [
      'Sync ClearTube themes & accent directly into YouTube CSS variables',
      'Live toggles to hide Shorts, comments, sidebar, chat, merch & end-cards',
      'Live User CSS editor injected straight into YouTube pages',
      'Shareable theme & layout profile presets'
    ]
  },
  {
    phase: 'Phase 4',
    status: 'done',
    title: 'Local Mode & Playback Superpowers',
    items: [
      'Local Subscriptions (RSS + HTML fallback), Watch Later, Playlists & Watch History',
      'Google Takeout subscriptions.csv import & JSON library backup',
      'Live SponsorBlock auto-skip + colored seek-bar segments',
      'Return YouTube Dislike, speed presets (0.25x–4x), scroll volume, A-B loop & screenshot'
    ]
  },
  {
    phase: 'Phase 5',
    status: 'done',
    title: 'Native Phase 1 Player + Desktop Power',
    items: [
      'Exact Phase 1 frosted-glass player powered directly by bundled yt-dlp',
      'Real Subscribe/Follow, Likes/Dislikes, Quality (up to 1080p), and Up Next',
      'Floating always-on-top Mini-Player (Ctrl+Shift+M) & System Tray controls',
      'Windows global media keys, Sleep Timer & one-click yt-dlp updater'
    ]
  },
  {
    phase: 'Phase 6',
    status: 'done',
    title: 'Speed, Channel Pages, Avatars & Release',
    items: [
      'Zero-delay persistent tab panes (video keeps playing while browsing!)',
      'Hover stream prefetching & cached searches/channels',
      'Full native Channel Pages (banner, avatar, subs, Videos & Shorts tabs)',
      'Portable .exe + Windows NSIS Setup Installer (v1.0.0)'
    ]
  },
  {
    phase: 'Phase 7',
    status: 'done',
    title: 'Infinite Scroll Everywhere & QoL Power Pack',
    items: [
      'True infinite scroll on EVERY page (Home, Search, Shorts, Channels, Series, Subs, History, Library, Playlists, Comments & Up Next)',
      'Real YouTube comments, WebVTT captions (CC), Audio-Only mode, MP4/M4A downloads & Continue Watching bars',
      'Video chapters on seek bar, SponsorBlock category toggles + time-saved counter & live popover stats',
      'Drag-and-drop Queue reordering, Save Queue as Playlist, editable Channel Folders, CSV Export & Mini-Player hover controls'
    ]
  },
  {
    phase: 'Phase 8',
    status: 'done',
    title: 'Built-In Ad-Free YouTube Music',
    items: [
      'Full native YouTube Music powered by InnerTube WEB_REMIX + yt-dlp audio extraction (zero ads, zero login)',
      'Explore moods, Quick Picks & search across All Versions (Slowed+Reverb, Ultimate, Remixes), Songs, Videos, Albums, Playlists & Artists',
      'Real YouTube Music Lyrics, 50-track endless Song Radio, Import Playlist URL/CSV, Artist & Album pages',
      'Dedicated Music Customization Studio (presets, accent override, floating pill dock, spinning vinyl art)'
    ]
  },
  {
    phase: 'Phase 9',
    status: 'done',
    title: 'Offline Downloads Library',
    items: [
      'Save Music (audio) and Videos (MP4) offline directly inside ClearTube with live progress bars',
      'Plays saved files locally with zero internet required (auto-detects offline copies everywhere)',
      'Local thumbnail caching, storage meter, Open Folder, Export Copy & Delete'
    ]
  }
];
