// Lightweight, conflict-free in-page enhancement script for YouTube /watch pages.
// Handles: SponsorBlock segment bars & auto-skip, Return YouTube Dislike count,
// mouse-wheel volume, custom speed, and A-B loop repeat.
const PLAYER_ENHANCEMENTS_JS = `
(() => {
  if (window.__clearTubePlayerEnhanced) return;
  window.__clearTubePlayerEnhanced = true;

  window.__ctConfig = window.__ctConfig || {
    sponsorBlockEnabled: true,
    sponsorBlockAutoSkip: true,
    dislikesEnabled: true,
    scrollVolumeEnabled: true,
    playbackSpeed: 1,
    loopA: null,
    loopB: null,
    accent: '#ff4558'
  };

  window.__ctSponsorSegments = [];
  window.__ctLastSkippedUuid = null;
  window.__ctDislikeData = null;

  function showOverlayToast(text) {
    const player = document.querySelector('#movie_player');
    if (!player) return;
    let el = document.getElementById('ct-player-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ct-player-toast';
      Object.assign(el.style, {
        position: 'absolute',
        top: '18px',
        left: '50%',
        transform: 'translateX(-50%)',
        padding: '7px 14px',
        borderRadius: '99px',
        background: 'rgba(12, 13, 16, 0.86)',
        border: '1px solid rgba(255,255,255,0.16)',
        backdropFilter: 'blur(12px)',
        color: '#ffffff',
        fontSize: '13px',
        fontWeight: '600',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        zIndex: '9999',
        pointerEvents: 'none',
        transition: 'opacity 180ms ease'
      });
      player.appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = '1';
    clearTimeout(el.__hideTimer);
    el.__hideTimer = setTimeout(() => { el.style.opacity = '0'; }, 1900);
  }

  function renderSponsorBars() {
    const bar = document.querySelector('.ytp-progress-bar');
    const video = document.querySelector('video');
    if (!bar) return;

    let layer = document.getElementById('ct-sb-layer');
    if (!window.__ctConfig.sponsorBlockEnabled || !window.__ctSponsorSegments.length || !video || !video.duration) {
      if (layer) layer.remove();
      return;
    }

    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'ct-sb-layer';
      Object.assign(layer.style, {
        position: 'absolute',
        inset: '0',
        pointerEvents: 'none',
        zIndex: '40'
      });
      bar.appendChild(layer);
    }

    layer.innerHTML = '';
    for (const seg of window.__ctSponsorSegments) {
      const left = Math.max(0, Math.min(100, (seg.start / video.duration) * 100));
      const width = Math.max(0.4, Math.min(100 - left, ((seg.end - seg.start) / video.duration) * 100));
      const div = document.createElement('div');
      div.title = seg.label;
      Object.assign(div.style, {
        position: 'absolute',
        top: '0',
        bottom: '0',
        left: left + '%',
        width: width + '%',
        background: seg.color || '#22c55e',
        opacity: '0.92',
        borderRadius: '2px'
      });
      layer.appendChild(div);
    }
  }

  function applyDislikeCount() {
    if (!window.__ctConfig.dislikesEnabled || !window.__ctDislikeData) {
      const existing = document.getElementById('ct-dislike-count');
      if (existing) existing.remove();
      return;
    }
    const dislikeBtn = document.querySelector(
      'dislike-button-view-model button, ytd-segmented-like-dislike-button-renderer #segmented-dislike-button button, button[aria-label*="dislike" i]'
    );
    if (!dislikeBtn) return;

    let span = document.getElementById('ct-dislike-count');
    if (!span) {
      span = document.createElement('span');
      span.id = 'ct-dislike-count';
      Object.assign(span.style, {
        marginLeft: '6px',
        fontSize: '13px',
        fontWeight: '600',
        lineHeight: '1',
        whiteSpace: 'nowrap'
      });
      dislikeBtn.style.width = 'auto';
      dislikeBtn.style.paddingRight = '12px';
      dislikeBtn.style.display = 'inline-flex';
      dislikeBtn.style.alignItems = 'center';
      dislikeBtn.appendChild(span);
    }
    if (span.textContent !== window.__ctDislikeData.formattedDislikes) {
      span.textContent = window.__ctDislikeData.formattedDislikes;
    }
  }

  function tick() {
    const video = document.querySelector('video');
    if (video && Number.isFinite(video.duration) && video.duration > 0) {
      // SponsorBlock auto-skip
      if (window.__ctConfig.sponsorBlockEnabled && window.__ctConfig.sponsorBlockAutoSkip && !video.paused) {
        for (const seg of window.__ctSponsorSegments) {
          if (video.currentTime >= seg.start && video.currentTime < seg.end - 0.35 && window.__ctLastSkippedUuid !== seg.uuid) {
            window.__ctLastSkippedUuid = seg.uuid;
            const saved = Math.round(seg.end - seg.start);
            video.currentTime = seg.end;
            showOverlayToast('Skipped ' + seg.label + ' (' + saved + 's)');
            break;
          }
        }
      }

      // A-B Loop
      const { loopA, loopB } = window.__ctConfig;
      if (loopA !== null && loopB !== null && loopB > loopA + 0.5) {
        if (video.currentTime >= loopB || video.currentTime < loopA - 0.5) {
          video.currentTime = loopA;
        }
      }
    }

    renderSponsorBars();
    applyDislikeCount();
  }

  // Mouse-wheel volume control over the video player
  document.addEventListener('wheel', (e) => {
    if (!window.__ctConfig.scrollVolumeEnabled) return;
    if (!e.target.closest?.('#movie_player')) return;
    if (e.target.closest?.('.ytp-settings-menu, .ytp-popup')) return;
    const video = document.querySelector('video');
    if (!video) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    video.muted = false;
    video.volume = Math.max(0, Math.min(1, video.volume + delta));
    showOverlayToast('Volume: ' + Math.round(video.volume * 100) + '%');
  }, { passive: false });

  window.__ctSetSpeed = (rate) => {
    const video = document.querySelector('video');
    if (video) {
      video.playbackRate = rate;
      showOverlayToast('Speed: ' + rate + 'x');
    }
  };

  window.__ctShowToast = showOverlayToast;

  window.__ctTick = tick;
  setInterval(tick, 400);
  tick();
})();
`;

module.exports = {
  PLAYER_ENHANCEMENTS_JS
};
