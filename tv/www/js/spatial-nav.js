/* ==========================================================================
   Spatial D-Pad Navigation Engine for Google TV & Amazon Firestick Remotes
   Moves focus smoothly in Up/Down/Left/Right directions across any layout.
   ========================================================================== */

let currentEl = null;
let lastMeta = null;
let recoverScheduled = false;
let skipNextEnterKeyup = false;

const MATCH_DATA_ATTRS = [
  'data-feat-sub', 'data-feat-ch', 'data-sub-ch', 'data-open-pl', 'data-mt',
  'data-theme', 'data-accent', 'data-layout', 'data-cat', 'data-ch-tab',
  'data-tw-play', 'data-tw-ch', 'data-yt-play', 'data-sq', 'data-tab', 'data-rm-pl'
];

function captureMeta(el) {
  if (!el || !isVisible(el)) return;
  let rect = null;
  try {
    const r = el.getBoundingClientRect();
    rect = { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  } catch {}
  let dataAttr = '';
  let dataVal = '';
  for (const attr of MATCH_DATA_ATTRS) {
    const v = el.getAttribute?.(attr);
    if (v != null && v !== '') { dataAttr = attr; dataVal = v; break; }
  }
  const paneEl = el.closest?.('.view-pane');
  lastMeta = {
    id: el.id || '',
    dataAttr,
    dataVal,
    cx: rect?.cx ?? 0,
    cy: rect?.cy ?? 0,
    hasRect: Boolean(rect),
    paneId: paneEl?.id || '',
    inSidebar: Boolean(el.closest?.('.sidebar'))
  };
}

function findBestRecovery(list) {
  if (!list || !list.length) return null;
  const scope = getScopeRoot();
  const inModal = scope !== document;
  const activePane = !inModal ? document.querySelector('.view-pane.active') : null;
  const paneList = activePane ? list.filter((el) => activePane.contains(el)) : [];
  const pool = paneList.length && lastMeta && !lastMeta.inSidebar ? paneList : list;

  if (lastMeta) {
    if (lastMeta.id) {
      const byId = list.find((el) => el.id === lastMeta.id);
      if (byId) return byId;
    }
    if (lastMeta.dataAttr && lastMeta.dataVal) {
      const byData = pool.find((el) => el.getAttribute?.(lastMeta.dataAttr) === lastMeta.dataVal)
        || list.find((el) => el.getAttribute?.(lastMeta.dataAttr) === lastMeta.dataVal);
      if (byData) return byData;
    }
    if (lastMeta.hasRect) {
      let best = null;
      let bestDist = Infinity;
      for (const el of pool) {
        const r = el.getBoundingClientRect();
        const dx = (r.left + r.width / 2) - lastMeta.cx;
        const dy = (r.top + r.height / 2) - lastMeta.cy;
        const d = dx * dx + dy * dy;
        if (d < bestDist) { bestDist = d; best = el; }
      }
      if (best) return best;
    }
  }
  if (paneList.length) return paneList[0];
  return list[0];
}

export function restoreFocus() {
  const list = getFocusables();
  const target = findBestRecovery(list);
  return target ? setFocus(target, false) : false;
}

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
  const wn = document.getElementById('tv-whatsnew-modal');
  if (wn && wn.classList.contains('open')) return wn;
  const watch = document.getElementById('tv-watch-overlay');
  if (watch && watch.classList.contains('open')) return watch;
  return document;
}

export function getFocusables(root = getScopeRoot()) {
  return [...root.querySelectorAll('.tv-focusable')].filter(isVisible);
}

function hideNativeKbdGlobal() {
  try { window.Capacitor?.Plugins?.ClearTubeUpdater?.hideKeyboard?.(); } catch {}
}

export function setFocus(el, scroll = true) {
  if (!el || !isVisible(el)) return false;
  const prev = currentEl;
  if (prev && prev !== el) {
    prev.classList.remove('tv-focused');
    if (isTextInput(prev) && prev.dataset.kbdActive === '1') {
      prev.dataset.kbdActive = '0';
      try { prev.blur(); } catch {}
      hideNativeKbdGlobal();
    }
  }
  currentEl = el;
  el.classList.add('tv-focused');
  captureMeta(el);
  // Never call native .focus() on text inputs during D-pad hover/navigation —
  // Android TV & Firestick WebView auto-open the IME keyboard on input focus.
  if (isTextInput(el)) {
    const ae = document.activeElement;
    if (ae && ae !== document.body && ae !== el) {
      if (isTextInput(ae)) ae.dataset.kbdActive = '0';
      try { ae.blur(); } catch {}
      hideNativeKbdGlobal();
    }
  } else {
    try { el.focus({ preventScroll: true }); } catch {}
  }
  if (scroll) {
    try {
      const stageScroll = document.getElementById('tv-stage-scroll');
      if (stageScroll && stageScroll.contains(el)) {
        const sr = stageScroll.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        const distFromTop = er.top - sr.top + stageScroll.scrollTop;
        if (distFromTop < 180) stageScroll.scrollTop = 0;
        else el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
      } else {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
      }
    } catch {}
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
    const recovered = findBestRecovery(list);
    return recovered ? setFocus(recovered, true) : false;
  }
  const r = active.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const inSidebar = Boolean(active.closest?.('.sidebar'));
  const inStage = Boolean(active.closest?.('#tv-stage'));
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;

  const pickBest = (strictOverlap, preferMainFromSidebar, stayInStage = false) => {
    let best = null;
    let bestScore = Infinity;

    for (const cand of list) {
      if (cand === active) continue;
      if (preferMainFromSidebar && !cand.closest?.('#tv-stage')) continue;
      if (stayInStage && !cand.closest?.('#tv-stage')) continue;
      const cr = cand.getBoundingClientRect();
      // When jumping horizontally out of sidebar, skip items scrolled completely off-screen
      if (preferMainFromSidebar && (cr.bottom < 0 || cr.top > vh)) continue;

      const tx = cr.left + cr.width / 2;
      const ty = cr.top + cr.height / 2;
      const dx = tx - cx;
      const dy = ty - cy;
      // Distance from active center to nearest point on candidate's perpendicular edge
      // so full-width sliders/bars directly above buttons always win over distant buttons!
      const perpX = cx < cr.left ? cr.left - cx : (cx > cr.right ? cx - cr.right : 0);
      const perpY = cy < cr.top ? cr.top - cy : (cy > cr.bottom ? cy - cr.bottom : 0);
      const overlapX = Math.min(r.right, cr.right) - Math.max(r.left, cr.left);
      const overlapY = Math.min(r.bottom, cr.bottom) - Math.max(r.top, cr.top);

      let ok = false;
      let primary = 0;
      let secondary = 0;
      if (dir === 'right') {
        ok = dx > 10 && cr.right > r.right - 2;
        if (strictOverlap) ok = ok && overlapY > Math.min(10, Math.min(r.height, cr.height) * 0.25);
        primary = Math.max(0, cr.left - r.right + 12);
        secondary = perpY;
      } else if (dir === 'left') {
        ok = dx < -10 && cr.left < r.left + 2;
        if (strictOverlap) ok = ok && overlapY > Math.min(10, Math.min(r.height, cr.height) * 0.25);
        primary = Math.max(0, r.left - cr.right + 12);
        secondary = perpY;
      } else if (dir === 'down') {
        ok = dy > 10 && cr.bottom > r.bottom - 2;
        if (strictOverlap) ok = ok && overlapX > Math.min(10, Math.min(r.width, cr.width) * 0.2);
        primary = Math.max(0, cr.top - r.bottom + 12);
        secondary = perpX;
      } else if (dir === 'up') {
        ok = dy < -10 && cr.top < r.top + 2;
        if (strictOverlap) ok = ok && overlapX > Math.min(10, Math.min(r.width, cr.width) * 0.2);
        primary = Math.max(0, r.top - cr.bottom + 12);
        secondary = perpX;
      }
      if (!ok) continue;

      // Ignore far off-screen horizontally when navigating vertically in grids
      if ((dir === 'up' || dir === 'down') && (cr.right < 0 || cr.left > vw)) continue;

      const score = primary + secondary * 1.8;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    return best;
  };

  let best = null;
  // 1. Exiting the left sidebar with Right: always land cleanly on visible content in the active pane!
  if (inSidebar && dir === 'right') {
    best = pickBest(true, true) || pickBest(false, true);
  }
  // 2. When moving Up/Down inside a scrollable page, stay inside the page first so
  //    pressing Up never skips over scrolled-off tabs/Follow/Following buttons to the fixed titlebar!
  if (!best && inStage && (dir === 'up' || dir === 'down')) {
    best = pickBest(true, false, true) || pickBest(false, false, true);
  }
  // 3. Prefer strictly row/column-aligned neighbor first (silky smooth across uneven button rows & grids)
  if (!best) best = pickBest(true, false);
  // 4. Otherwise fall back to the nearest candidate in that direction (no dead-ends!)
  if (!best) best = pickBest(false, false);

  if (best) return setFocus(best, true);
  return false;
}

function isImeSubmitKey(e) {
  return (
    e.key === 'Enter' || e.key === 'NumpadEnter' ||
    e.key === 'Search' || e.key === 'Go' || e.key === 'Send' || e.key === 'Done' ||
    e.keyCode === 13 || e.keyCode === 66 || e.keyCode === 84
  );
}

function triggerImeSubmit(input, hideNativeKbd) {
  if (!input) return;
  const form = input.form;
  input.dataset.kbdActive = '0';
  try { input.blur(); } catch {}
  hideNativeKbd?.();
  if (!form) return;
  const now = Date.now();
  if (form._ctLastSubmit && now - form._ctLastSubmit < 350) return;
  form._ctLastSubmit = now;
  if (form.requestSubmit) form.requestSubmit();
  else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
}

export function installSpatialNav({ onBack, onMediaKey, isWatchOpen, onWatchArrow, onShortsArrow }) {
  const showNativeKbd = () => {
    try { window.Capacitor?.Plugins?.ClearTubeUpdater?.showKeyboard?.(); } catch {}
  };
  const hideNativeKbd = hideNativeKbdGlobal;

  // Keep D-pad highlight where you were if a button click or background refresh re-renders a pane
  const scheduleRecover = () => {
    if (recoverScheduled) return;
    recoverScheduled = true;
    requestAnimationFrame(() => {
      recoverScheduled = false;
      const ae = document.activeElement;
      if (isTextInput(ae) && ae.dataset.kbdActive === '1') return;
      if (currentEl && currentEl.isConnected && isVisible(currentEl)) return;
      if (getScopeRoot() !== document) return;
      restoreFocus();
    });
  };
  const stage = document.getElementById('tv-stage');
  if (stage && typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver(() => {
      if (currentEl && !currentEl.isConnected) scheduleRecover();
    });
    mo.observe(stage, { childList: true, subtree: true });
  }

  // Only allow text inputs to open the keyboard on explicit user tap/click or OK/Enter
  document.addEventListener('pointerdown', (e) => {
    const t = e.target;
    if (isTextInput(t) && t.dataset.tvKbd !== '1') t.dataset.kbdActive = '1';
    const f = t.closest?.('.tv-focusable');
    if (f) captureMeta(f);
  }, true);
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (isTextInput(t) && t.dataset.kbdActive !== '1') {
      try { t.blur(); } catch {}
      hideNativeKbd();
    }
  }, true);
  document.addEventListener('focusout', (e) => {
    const t = e.target;
    if (isTextInput(t)) t.dataset.kbdActive = '0';
  }, true);
  // Catch Firestick / Google TV soft-keyboard "Search" / "Go" / "Done" button even if keydown is swallowed
  document.addEventListener('keyup', (e) => {
    const t = e.target;
    if (!isImeSubmitKey(e)) return;
    if (skipNextEnterKeyup) { skipNextEnterKeyup = false; return; }
    if (isTextInput(t) && t.dataset.kbdActive === '1' && t.form && String(t.value || '').trim()) {
      triggerImeSubmit(t, hideNativeKbd);
    }
  }, true);
  document.addEventListener('search', (e) => {
    const t = e.target;
    if (t && t.tagName === 'INPUT' && t.form && String(t.value || '').trim()) {
      triggerImeSubmit(t, hideNativeKbd);
    }
  }, true);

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
      if (isImeSubmitKey(e)) {
        e.preventDefault();
        triggerImeSubmit(active, hideNativeKbd);
      }
      return;
    }

    if (isWatchOpen?.() && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ')) {
      if (onWatchArrow?.(e.key)) {
        e.preventDefault();
        return;
      }
    }

    if (!isWatchOpen?.() && getScopeRoot() === document && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      if (onShortsArrow?.(e.key, currentEl)) {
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
          if (f.dataset.tvKbd === '1') {
            f.click();
            return;
          }
          skipNextEnterKeyup = true;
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
