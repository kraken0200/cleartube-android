const THEME_PALETTES = {
  obsidian: {
    scheme: 'dark',
    base: '#0b0c0f',
    raised: '#111318',
    surface: '#161920',
    surface2: '#1d212b',
    text: '#f3f4f6',
    textMuted: '#9ca3af',
    border: 'rgba(255,255,255,0.09)'
  },
  amoled: {
    scheme: 'dark',
    base: '#000000',
    raised: '#050506',
    surface: '#0c0d10',
    surface2: '#15171c',
    text: '#ffffff',
    textMuted: '#a1a1aa',
    border: 'rgba(255,255,255,0.10)'
  },
  midnight: {
    scheme: 'dark',
    base: '#080d1a',
    raised: '#0d1426',
    surface: '#121c33',
    surface2: '#192642',
    text: '#e8eefc',
    textMuted: '#93a7c8',
    border: 'rgba(148,184,255,0.13)'
  },
  catppuccin: {
    scheme: 'dark',
    base: '#11111b',
    raised: '#181825',
    surface: '#1e1e2e',
    surface2: '#28283d',
    text: '#cdd6f4',
    textMuted: '#a6adc8',
    border: 'rgba(205,214,244,0.11)'
  },
  nord: {
    scheme: 'dark',
    base: '#1e222a',
    raised: '#242933',
    surface: '#2e3440',
    surface2: '#3b4252',
    text: '#eceff4',
    textMuted: '#b8c2d1',
    border: 'rgba(216,222,233,0.12)'
  },
  daylight: {
    scheme: 'light',
    base: '#f3f4f7',
    raised: '#ffffff',
    surface: '#ffffff',
    surface2: '#eceff4',
    text: '#111827',
    textMuted: '#4b5563',
    border: 'rgba(15,23,42,0.10)'
  }
};

function buildYouTubeCustomizationCss(settings = {}) {
  const palette = THEME_PALETTES[settings.theme] || THEME_PALETTES.obsidian;
  const accent = /^#[0-9a-fA-F]{6}$/.test(settings.accent || '') ? settings.accent : '#ff4558';
  const radius = Math.max(0, Math.min(24, Number(settings.radius ?? 12)));
  const parts = [];

  // Always keep sleek accent scrollbars
  parts.push(`
    ::-webkit-scrollbar { width: 8px; height: 8px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: ${accent}66; border-radius: 99px; }
    ::-webkit-scrollbar-thumb:hover { background: ${accent}bb; }
  `);

  // 1. Theme & Accent Sync into YouTube CSS variables
  if (settings.syncThemeToYouTube !== false) {
    parts.push(`
      html,
      html[dark],
      ytd-app,
      ytd-masthead,
      #content.ytd-app,
      #page-manager.ytd-app {
        --yt-spec-base-background: ${palette.base} !important;
        --yt-spec-raised-background: ${palette.raised} !important;
        --yt-spec-menu-background: ${palette.surface} !important;
        --yt-spec-inverted-background: ${palette.text} !important;
        --yt-spec-general-background-a: ${palette.base} !important;
        --yt-spec-general-background-b: ${palette.raised} !important;
        --yt-spec-general-background-c: ${palette.surface} !important;
        --yt-spec-text-primary: ${palette.text} !important;
        --yt-spec-text-secondary: ${palette.textMuted} !important;
        --yt-spec-text-disabled: ${palette.textMuted} !important;
        --yt-spec-outline: ${palette.border} !important;
        --yt-spec-10-percent-layer: ${palette.border} !important;
        --yt-spec-badge-chip-background: ${palette.surface2} !important;
        --yt-spec-additive-background: ${palette.surface2} !important;
        --yt-spec-brand-button-background: ${accent} !important;
        --yt-spec-call-to-action: ${accent} !important;
        --yt-spec-themed-blue: ${accent} !important;
        --ytd-searchbox-background: ${palette.surface} !important;
        --ytd-searchbox-legacy-button-color: ${palette.surface2} !important;
        --ytd-searchbox-text-color: ${palette.text} !important;
        --ytd-searchbox-legacy-border-color: ${palette.border} !important;
        color-scheme: ${palette.scheme} !important;
      }

      body,
      ytd-app,
      ytd-browse,
      ytd-watch-flexy,
      ytd-search,
      #guide-content.ytd-app,
      tp-yt-app-drawer #contentContainer {
        background-color: ${palette.base} !important;
        color: ${palette.text} !important;
      }

      #masthead-container.ytd-app,
      ytd-masthead#masthead,
      #chips-wrapper.ytd-feed-filter-chip-bar-renderer,
      ytd-mini-guide-renderer {
        background: ${palette.raised} !important;
        border-color: ${palette.border} !important;
      }

      ytd-rich-grid-renderer,
      ytd-two-column-watch-next-results-renderer,
      #secondary.ytd-watch-flexy {
        --yt-spec-base-background: ${palette.base} !important;
      }

      /* Accent player progress bar & scrub handle */
      .ytp-play-progress,
      .ytp-swatch-background-color,
      #progress.ytd-thumbnail-overlay-resume-playback-renderer {
        background: ${accent} !important;
      }

      .ytp-scrubber-button {
        background: ${accent} !important;
        box-shadow: 0 0 10px ${accent}88 !important;
      }

      /* Rounded thumbnails & player frame */
      ytd-thumbnail #thumbnail,
      ytd-thumbnail a#thumbnail,
      .yt-thumbnail-view-model,
      yt-image img,
      #player-container-inner.ytd-watch-flexy,
      .html5-video-player,
      yt-chip-cloud-chip-renderer,
      ytd-playlist-thumbnail #thumbnail {
        border-radius: ${radius}px !important;
      }

      yt-chip-cloud-chip-renderer[selected] #chip-container,
      yt-chip-cloud-chip-renderer[selected] {
        background-color: ${accent} !important;
        color: #ffffff !important;
      }
    `);
  }

  // 2. Interface Density
  if (settings.density === 'compact') {
    parts.push(`
      ytd-rich-grid-renderer {
        --ytd-rich-grid-items-per-row: 5 !important;
        --ytd-rich-grid-row-margin: 18px !important;
        --ytd-rich-grid-item-margin: 10px !important;
      }
    `);
  } else if (settings.density === 'spacious') {
    parts.push(`
      ytd-rich-grid-renderer {
        --ytd-rich-grid-items-per-row: 3 !important;
        --ytd-rich-grid-row-margin: 34px !important;
        --ytd-rich-grid-item-margin: 22px !important;
      }
    `);
  }

  // 3. Declutter Toggles (applied live with zero reload)
  if (settings.showShorts === false) {
    parts.push(`
      ytd-guide-entry-renderer:has(a[title="Shorts"]),
      ytd-guide-entry-renderer:has(a[href="/shorts/"]),
      ytd-mini-guide-entry-renderer[aria-label="Shorts"],
      ytd-mini-guide-entry-renderer:has(a[title="Shorts"]),
      ytd-mini-guide-entry-renderer:has(a[href="/shorts/"]),
      ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts]),
      ytd-reel-shelf-renderer,
      grid-shelf-view-model:has(ytm-shorts-lockup-view-model),
      ytd-video-renderer:has(a[href^="/shorts/"]),
      ytd-grid-video-renderer:has(a[href^="/shorts/"]),
      yt-tab-shape[tab-title="Shorts"] {
        display: none !important;
      }
    `);
  }

  if (settings.showComments === false) {
    parts.push(`
      #comments,
      ytd-comments,
      ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"] {
        display: none !important;
      }
    `);
  }

  if (settings.showRelated === false) {
    parts.push(`
      #secondary.ytd-watch-flexy,
      #related,
      ytd-watch-next-secondary-results-renderer {
        display: none !important;
      }
      ytd-watch-flexy[flexy]:not([theater]):not([fullscreen]) #columns.ytd-watch-flexy #primary.ytd-watch-flexy {
        max-width: 100% !important;
        margin: 0 auto !important;
      }
    `);
  }

  if (settings.hideLiveChat) {
    parts.push(`
      #chat-container,
      ytd-live-chat-frame {
        display: none !important;
      }
    `);
  }

  if (settings.hideEndScreens) {
    parts.push(`
      .ytp-ce-element,
      .ytp-endscreen-content,
      .ytp-cards-teaser,
      .ytp-cards-button,
      .ytp-pause-overlay-container {
        display: none !important;
      }
    `);
  }

  if (settings.hideClutterButtons) {
    parts.push(`
      ytd-merch-shelf-renderer,
      ytd-ticket-shelf-renderer,
      ytd-metadata-row-container-renderer,
      #sponsor-button,
      ytd-button-renderer:has(button[aria-label*="Thanks"]),
      ytd-button-renderer:has(button[aria-label*="Clip"]) {
        display: none !important;
      }
    `);
  }

  if (settings.hideYouTubeHeader) {
    parts.push(`
      #masthead-container.ytd-app,
      ytd-masthead#masthead {
        display: none !important;
      }
      #page-manager.ytd-app {
        margin-top: 0 !important;
      }
    `);
  }

  // 4. Hide YouTube's Sign-In buttons & promos (ClearTube runs cleanly in Local Mode)
  if (settings.hideSignInButtons !== false) {
    parts.push(`
      ytd-masthead a[href*="ServiceLogin"],
      ytd-masthead ytd-button-renderer:has(a[href*="ServiceLogin"]),
      ytd-guide-signin-promo-renderer,
      ytd-popup-container tp-yt-paper-dialog:has(a[href*="ServiceLogin"]),
      yt-lockup-metadata-view-model a[href*="ServiceLogin"],
      ytd-feed-nudge-renderer {
        display: none !important;
      }
    `);
  }

  // 5. User Custom CSS injected directly into YouTube
  if (settings.applyCssToYouTube !== false && typeof settings.ytCustomCss === 'string' && settings.ytCustomCss.trim()) {
    parts.push(`/* ClearTube User CSS */\n${settings.ytCustomCss}`);
  }

  return parts.join('\n');
}

module.exports = {
  THEME_PALETTES,
  buildYouTubeCustomizationCss
};
