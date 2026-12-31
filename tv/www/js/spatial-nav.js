/* ==========================================================================
   Spatial D-Pad Navigation Engine for Google TV & Amazon Firestick Remotes
   Moves focus smoothly in Up/Down/Left/Right directions across any layout.
   ========================================================================== */

let currentEl = null;

function isVisible(el) {
  if (!el || el.disabled) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getScopeRoot() {
  const watch = document.getElementById('tv-watch-overlay');
  if (watch && watch.classList.contains('open')) return watch;
  return document;
}

export function getFocusables(root = getScopeRoot()) {
  return [...root.querySelectorAll('.tv-focusable')].filter(isVisible);
}

export function setFocus(el, scroll = true) {
  if (!el || !isVisible(el)) return false;
  if (currentEl && currentEl !== el) currentEl.classList.remove('tv-focused');
  currentEl = el;
  el.classList.add('tv-focused');
  try { el.focus({ preventScroll: true }); } catch {}
  if (scroll) {
    try { el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); } catch {}
  }
  return true;
}

export function focusFirst(container) {
  const list = getFocusables(container || getScopeRoot());
  if (list[0]) setFocus(list[0], false);
  return list[0] || null;
}

export function getFocused() {
  return currentEl && isVisible(currentEl) ? currentEl : document.activeElement;
}

export function moveFocus(dir) {
  const list = getFocusables();
  if (!list.length) return false;
  const active = getFocused();
  if (!active || !list.includes(active)) {
    return setFocus(list[0], true);
  }
  const r = active.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;

  let best = null;
  let bestScore = Infinity;

  for (const cand of list) {
    if (cand === active) continue;
    const cr = cand.getBoundingClientRect();
    const tx = cr.left + cr.width / 2;
    const ty = cr.top + cr.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let ok = false;
    let primary = 0;
    let secondary = 0;
    if (dir === 'right') { ok = dx > 12; primary = dx; secondary = Math.abs(dy); }
    else if (dir === 'left') { ok = dx < -12; primary = -dx; secondary = Math.abs(dy); }
    else if (dir === 'down') { ok = dy > 12; primary = dy; secondary = Math.abs(dx); }
    else if (dir === 'up') { ok = dy < -12; primary = -dy; secondary = Math.abs(dx); }
    if (!ok) continue;

    // Heavily favor aligned items along the pressed direction (feels like native Android TV!)
    const score = primary + secondary * 2.4;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  if (best) return setFocus(best, true);
  return false;
}

export function installSpatialNav({ onBack, onMediaKey, isWatchOpen, onWatchArrow }) {
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA';

    // Media keys on Firestick / Google TV remotes
    if (['MediaPlayPause', 'MediaPause', 'MediaPlay', 'MediaRewind', 'MediaFastForward', 'MediaTrackNext', 'MediaTrackPrevious'].includes(e.key)) {
      e.preventDefault();
      onMediaKey?.(e.key);
      return;
    }

    if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack' || (e.key === 'Backspace' && !typing)) {
      e.preventDefault();
      onBack?.();
      return;
    }

    if (typing) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        document.activeElement.blur();
        moveFocus(e.key === 'ArrowDown' ? 'down' : 'up');
      }
      return;
    }

    if (isWatchOpen?.() && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ')) {
      if (onWatchArrow?.(e.key)) {
        e.preventDefault();
        return;
      }
    }

    if (e.key === 'ArrowRight') { e.preventDefault(); moveFocus('right'); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); moveFocus('left'); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); moveFocus('down'); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveFocus('up'); }
    else if (e.key === 'Enter' || e.key === ' ') {
      const f = getFocused();
      if (f && f.classList.contains('tv-focusable')) {
        e.preventDefault();
        f.click();
      }
    }
  });
}
