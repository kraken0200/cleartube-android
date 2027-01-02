/* ==========================================================================
   Spatial D-Pad Navigation Engine for Google TV & Amazon Firestick Remotes
   Moves focus smoothly in Up/Down/Left/Right directions across any layout.
   ========================================================================== */

let currentEl = null;

function isVisible(el) {
  if (!el || el.disabled || el.offsetParent === null) return false;
  return el.offsetWidth > 0 && el.offsetHeight > 0;
}

function isTextInput(el) {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag !== 'INPUT') return false;
  const type = (el.type || 'text').toLowerCase();
  return !['button', 'submit', 'checkbox', 'radio', 'file', 'range', 'color'].includes(type);
}

function getScopeRoot() {
  const kbd = document.getElementById('tv-kbd-modal');
  if (kbd && kbd.classList.contains('open')) return kbd;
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
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' }); } catch {}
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
    // Distance from active center to nearest point on candidate's perpendicular edge
    // so full-width sliders/bars directly above buttons always win over distant buttons!
    const perpX = cx < cr.left ? cr.left - cx : (cx > cr.right ? cx - cr.right : 0);
    const perpY = cy < cr.top ? cr.top - cy : (cy > cr.bottom ? cy - cr.bottom : 0);

    let ok = false;
    let primary = 0;
    let secondary = 0;
    if (dir === 'right') { ok = dx > 12 && cr.right > r.right; primary = Math.max(0, cr.left - cx); secondary = perpY; }
    else if (dir === 'left') { ok = dx < -12 && cr.left < r.left; primary = Math.max(0, cx - cr.right); secondary = perpY; }
    else if (dir === 'down') { ok = dy > 12 && cr.bottom > r.bottom; primary = Math.max(0, cr.top - cy); secondary = perpX; }
    else if (dir === 'up') { ok = dy < -12 && cr.top < r.top; primary = Math.max(0, cy - cr.bottom); secondary = perpX; }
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
  const showNativeKbd = () => {
    try { window.Capacitor?.Plugins?.ClearTubeUpdater?.showKeyboard?.(); } catch {}
  };
  const hideNativeKbd = () => {
    try { window.Capacitor?.Plugins?.ClearTubeUpdater?.hideKeyboard?.(); } catch {}
  };

  document.addEventListener('keydown', (e) => {
    const active = document.activeElement;
    const typing = isTextInput(active) && active.dataset.kbdActive === '1';

    // Media keys on Firestick / Google TV remotes
    if (['MediaPlayPause', 'MediaPause', 'MediaPlay', 'MediaRewind', 'MediaFastForward', 'MediaTrackNext', 'MediaTrackPrevious'].includes(e.key)) {
      e.preventDefault();
      onMediaKey?.(e.key);
      return;
    }

    if (
      e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack' ||
      e.key === 'Back' || e.key === 'XF86Back' || e.keyCode === 4 || e.keyCode === 27 ||
      (e.key === 'Backspace' && !typing && !isTextInput(active))
    ) {
      e.preventDefault();
      if (typing && active) {
        active.dataset.kbdActive = '0';
        active.blur();
        hideNativeKbd();
        return;
      }
      onBack?.();
      return;
    }

    // While actively typing in Firestick/Google TV IME keyboard, let D-pad & keys go straight to the keyboard!
    if (typing) {
      if (e.key === 'Enter') {
        active.dataset.kbdActive = '0';
        hideNativeKbd();
        if (active.form) {
          e.preventDefault();
          if (active.form.requestSubmit) active.form.requestSubmit();
          else active.form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
        }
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
        if (isTextInput(f)) {
          e.preventDefault();
          f.dataset.kbdActive = '1';
          f.focus();
          f.click();
          showNativeKbd();
          return;
        }
        e.preventDefault();
        f.click();
      }
    }
  });
}
