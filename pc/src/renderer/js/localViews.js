import { icon } from './icons.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatAge(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 60) return `${Math.max(1, min)}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  return `${Math.floor(day / 30)}mo ago`;
}

function renderLocalVideoCard(v, extraActionHtml = '', progressMap = null) {
  const thumb = v.thumbnail
    ? `<img src="${escapeHtml(v.thumbnail)}" alt="" class="thumb-art" loading="lazy">`
    : '';
  const p = progressMap?.[v.videoId];
  const progHtml = p && p.duration && p.time
    ? `<div class="thumb-resume-bar"><div class="thumb-resume-fill" style="width:${Math.max(2, Math.min(100, (p.time / p.duration) * 100)).toFixed(1)}%"></div></div>`
    : '';
  return `
    <article class="video-card local-card" data-open-url="${escapeHtml(v.url)}">
      <div class="thumb" style="background:var(--ct-surface-2)">
        ${thumb}
        <button type="button" class="thumb-queue-btn" title="Add to Queue" data-queue-add="1" data-q-id="${escapeHtml(v.videoId || '')}" data-q-title="${escapeHtml(v.title || '')}" data-q-channel="${escapeHtml(v.channel || '')}" data-q-dur="${escapeHtml(v.duration || '')}" data-q-url="${escapeHtml(v.url || '')}">${icon('queue')}</button>
        <div class="thumb-play-hover">
          <div class="thumb-play-circle">${icon('play')}</div>
        </div>
        ${v.group ? `<span class="thumb-badge">${escapeHtml(v.group)}</span>` : ''}
        ${progHtml}
      </div>
      <div class="video-info" style="justify-content:space-between;align-items:flex-start">
        <div class="video-text">
          <h3 class="video-title">${escapeHtml(v.title || 'YouTube Video')}</h3>
          <div class="video-meta">
            ${escapeHtml(v.channel || 'YouTube')}
            ${v.published ? ` · ${formatAge(v.published)}` : v.watchedAt ? ` · ${formatAge(v.watchedAt)}` : v.addedAt ? ` · ${formatAge(v.addedAt)}` : ''}
          </div>
        </div>
        ${extraActionHtml}
      </div>
    </article>
  `;
}

export function renderSubscriptionsView(localData, activeGroup, feedLoading, feedLimit = 24) {
  const subs = localData?.subscriptions || [];
  const groups = ['All', ...new Set(subs.map((s) => s.group || 'General'))];
  const allFeed = (localData?.feed || []).filter((item) => activeGroup === 'All' || item.group === activeGroup);
  const feed = allFeed.slice(0, feedLimit);
  const hasMore = allFeed.length > feed.length;

  const subPills = subs.length
    ? subs
        .map(
          (s) => `
            <span class="sub-chip">
              ${s.avatar ? `<img src="${escapeHtml(s.avatar)}" alt="" style="width:18px;height:18px;border-radius:99px;object-fit:cover">` : ''}
              <button type="button" class="sub-chip-open" data-open-channel="${escapeHtml(s.channelId || s.url)}" title="Open channel page">${escapeHtml(s.name)}</button>
              <button type="button" class="sub-chip-group editable" data-edit-group="${escapeHtml(s.channelId)}" data-cur-group="${escapeHtml(s.group || 'General')}" data-ch-name="${escapeHtml(s.name)}" title="Click to change folder">${escapeHtml(s.group || 'General')}</button>
              <button type="button" class="sub-chip-x" data-unsub="${escapeHtml(s.channelId)}" title="Unfollow">×</button>
            </span>
          `
        )
        .join('')
    : `<p class="video-meta" style="margin:0">No followed channels yet. Paste a <code>@handle</code> or channel URL above, import your Google Takeout <code>subscriptions.csv</code>, or click <strong>+</strong> in the top bar while watching any video.</p>`;

  return `
    <div class="view-wrap">
      <section class="hero-banner">
        <div>
          <div class="hero-eyebrow">Local Mode · Private RSS Feed</div>
          <h1 class="hero-title">${icon('layers')} Subscriptions</h1>
          <p class="hero-desc">Zero Google login required. Follow any YouTube channel locally and pull its latest uploads directly via public RSS feeds.</p>
        </div>
        <div class="hero-actions">
          <button type="button" class="btn btn-primary" id="btn-local-refresh" ${feedLoading ? 'disabled' : ''}>${icon('reload')}<span>${feedLoading ? 'Refreshing...' : 'Refresh Feed'}</span></button>
          <button type="button" class="btn" id="btn-open-account-import">${icon('upload')}<span>Import YouTube Account</span></button>
          ${subs.length ? `<button type="button" class="btn" id="btn-export-subs-csv" title="Export subscriptions as CSV">${icon('download')}<span>Export CSV</span></button>` : ''}
        </div>
      </section>

      <section class="watch-meta-card" style="display:flex;flex-direction:column;gap:12px">
        <form id="local-add-ch-form" style="display:flex;gap:8px;flex-wrap:wrap">
          <input type="text" id="local-ch-input" class="local-input" style="flex:1;min-width:220px" placeholder="Add channel (@handle, URL, or UC... ID)" required>
          <input type="text" id="local-ch-group" class="local-input" style="width:150px" placeholder="Folder (e.g. Tech)">
          <button type="submit" class="btn btn-primary">${icon('plus')}<span>Follow</span></button>
        </form>
        <div class="sub-chips-wrap">${subPills}</div>
      </section>

      <div class="chips-row">
        ${groups.map((g) => `<button type="button" class="chip ${activeGroup === g ? 'active' : ''}" data-sub-group="${escapeHtml(g)}">${escapeHtml(g)}</button>`).join('')}
      </div>

      <div class="section-head">
        <h2 class="section-title">${icon('sparkles')}<span>Latest Uploads</span></h2>
        <span class="section-meta">${feed.length} ${feed.length === 1 ? 'video' : 'videos'} · ${subs.length} followed ${subs.length === 1 ? 'channel' : 'channels'}</span>
      </div>

      ${
        feed.length
          ? `<div class="video-grid" id="subs-feed-grid">${feed.map((v) => renderLocalVideoCard(v, '', localData?.progress)).join('')}</div>`
          : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">${subs.length ? (feedLoading ? 'Fetching latest uploads from your channels...' : 'Click "Refresh Feed" to load the latest videos from your followed channels.') : 'Follow a channel above to populate your personal ad-free feed!'}</p></div>`
      }
      ${hasMore ? `<div class="load-more-bar" id="subs-load-more-bar"><button type="button" class="btn" id="btn-subs-more">Load More (${allFeed.length - feed.length} remaining)</button><div id="subs-scroll-sentinel" style="height:1px;width:1px"></div></div>` : ''}
    </div>
  `;
}

export function renderLibraryView(localData, wlLimit = 24, activeTabId = 'overview', managingTab = false, tabFilter = '', feedLoading = false) {
  const allWl = localData?.watchLater || [];
  const wl = allWl.slice(0, wlLimit);
  const hasMoreWl = allWl.length > wl.length;
  const playlists = localData?.playlists || [];
  const subs = localData?.subscriptions || [];
  const customTabs = localData?.channelTabs || [];
  const activeTab = customTabs.find((t) => t.id === activeTabId) || null;

  const tabsBarHtml = `
    <div class="lib-tabs-bar">
      <button type="button" class="chip ${!activeTab ? 'active' : ''}" data-lib-tab="overview">Overview</button>
      ${customTabs.map((t) => `<button type="button" class="chip ${activeTab?.id === t.id ? 'active' : ''}" data-lib-tab="${escapeHtml(t.id)}">${escapeHtml(t.name)} <span style="opacity:0.65;margin-left:3px">(${t.channelIds.length})</span></button>`).join('')}
      <form id="lib-create-ctab-form" class="lib-new-tab-form">
        <input type="text" id="lib-ctab-name" class="local-input" style="height:30px;width:168px;font-size:0.78em;border-radius:99px" placeholder="+ New custom tab..." required>
        <button type="submit" class="btn btn-primary" style="height:30px;padding:0 12px;font-size:0.78em;border-radius:99px">Create</button>
      </form>
    </div>
  `;

  if (activeTab) {
    const tabIdSet = new Set(activeTab.channelIds || []);
    const assignedSubs = subs.filter((s) => tabIdSet.has(s.channelId));
    const tabFeed = (localData?.feed || []).filter((item) => tabIdSet.has(item.channelId));
    const q = tabFilter.trim().toLowerCase();
    const filteredSubs = subs.filter((s) => !q || (s.name || '').toLowerCase().includes(q));

    return `
      <div class="view-wrap">
        <section class="hero-banner">
          <div>
            <div class="hero-eyebrow">Library · Custom Channel Tab</div>
            <h1 class="hero-title">${icon('layers')} ${escapeHtml(activeTab.name)}</h1>
            <p class="hero-desc">${assignedSubs.length} ${assignedSubs.length === 1 ? 'channel' : 'channels'} in this tab · ${tabFeed.length} latest ${tabFeed.length === 1 ? 'video' : 'videos'}.</p>
          </div>
          <div class="hero-actions">
            <button type="button" class="btn btn-primary" id="btn-ctab-manage">${icon('plus')}<span>${managingTab ? 'Done Picking' : 'Add / Edit Channels'}</span></button>
            <button type="button" class="btn" id="btn-ctab-refresh" ${feedLoading ? 'disabled' : ''}>${icon('reload')}<span>${feedLoading ? 'Refreshing...' : 'Refresh Feed'}</span></button>
            <button type="button" class="btn" id="btn-ctab-rename">Rename</button>
            <button type="button" class="btn" id="btn-ctab-delete" title="Delete custom tab">${icon('trash')}</button>
          </div>
        </section>

        ${tabsBarHtml}

        ${managingTab ? `
          <section class="watch-meta-card" style="display:flex;flex-direction:column;gap:12px">
            <div class="section-head">
              <h2 class="section-title">${icon('plus')}<span>Choose Channels for "${escapeHtml(activeTab.name)}"</span></h2>
              <span class="section-meta">${assignedSubs.length} selected</span>
            </div>
            <form id="lib-ctab-add-url-form" style="display:flex;gap:8px;flex-wrap:wrap">
              <input type="text" id="lib-ctab-ch-input" class="local-input" style="flex:1;min-width:220px" placeholder="Or paste any @handle / channel URL / UC... ID to add directly">
              <button type="submit" class="btn btn-primary">${icon('plus')}<span>Add Channel</span></button>
            </form>
            ${subs.length ? `
              <input type="text" id="lib-ctab-filter" class="local-input" placeholder="Search your ${subs.length} followed channels..." value="${escapeHtml(tabFilter)}">
              <div class="lib-ch-picker-grid">
                ${filteredSubs.map((s) => {
                  const checked = tabIdSet.has(s.channelId);
                  return `
                    <button type="button" class="lib-ch-pick-item ${checked ? 'selected' : ''}" data-ctab-toggle="${escapeHtml(s.channelId)}">
                      ${s.avatar ? `<img src="${escapeHtml(s.avatar)}" alt="" class="lib-ch-pick-av">` : `<span class="lib-ch-pick-av fallback">${escapeHtml((s.name || 'C')[0].toUpperCase())}</span>`}
                      <span class="lib-ch-pick-name">${escapeHtml(s.name)}</span>
                      <span class="lib-ch-pick-check">${checked ? '✓' : '+'}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            ` : `<p class="video-meta" style="margin:0">No followed channels yet — paste any <code>@handle</code> or URL above!</p>`}
          </section>
        ` : ''}

        <section class="watch-meta-card" style="display:flex;flex-direction:column;gap:10px">
          <div class="section-head">
            <h2 class="section-title">${icon('user')}<span>Channels (${assignedSubs.length})</span></h2>
          </div>
          <div class="sub-chips-wrap">
            ${assignedSubs.length
              ? assignedSubs.map((s) => `
                  <span class="sub-chip">
                    ${s.avatar ? `<img src="${escapeHtml(s.avatar)}" alt="" style="width:18px;height:18px;border-radius:99px;object-fit:cover">` : ''}
                    <button type="button" class="sub-chip-open" data-open-channel="${escapeHtml(s.channelId || s.url)}" title="Open channel page">${escapeHtml(s.name)}</button>
                    <button type="button" class="sub-chip-x" data-ctab-rm="${escapeHtml(s.channelId)}" title="Remove from this tab">×</button>
                  </span>
                `).join('')
              : `<p class="video-meta" style="margin:0">No channels in this tab yet — click <strong>Add / Edit Channels</strong> above to pick channels!</p>`}
          </div>
        </section>

        <div class="section-head">
          <h2 class="section-title">${icon('sparkles')}<span>Latest Uploads</span></h2>
          <span class="section-meta">${tabFeed.length} videos</span>
        </div>
        ${tabFeed.length
          ? `<div class="video-grid">${tabFeed.map((v) => renderLocalVideoCard(v, '', localData?.progress)).join('')}</div>`
          : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">${assignedSubs.length ? (feedLoading ? 'Fetching latest videos...' : 'Click "Refresh Feed" to load the latest uploads from the channels on this tab.') : 'Add one or more channels to populate this custom tab feed!'}</p></div>`}
      </div>
    `;
  }

  return `
    <div class="view-wrap">
      <section class="hero-banner">
        <div>
          <div class="hero-eyebrow">Local Mode · Stored on Your PC</div>
          <h1 class="hero-title">${icon('library')} Your Library</h1>
          <p class="hero-desc">Create custom channel tabs, save Watch Later videos, organize playlists, and back up everything locally.</p>
        </div>
        <div class="hero-actions">
          <button type="button" class="btn btn-primary" id="btn-lib-import-account">${icon('upload')}<span>Import Account</span></button>
          <button type="button" class="btn" id="btn-local-export">${icon('download')}<span>Export Backup</span></button>
          <button type="button" class="btn" id="btn-local-import">${icon('upload')}<span>Import Backup</span></button>
        </div>
      </section>

      ${tabsBarHtml}

      <div class="section-head">
        <h2 class="section-title">${icon('bookmark')}<span>Watch Later (${allWl.length})</span></h2>
        <span class="section-meta">Click Save on any video</span>
      </div>

      ${
        wl.length
          ? `<div class="video-grid">${wl.map((v) => renderLocalVideoCard(v, `<button type="button" class="icon-btn mini-rm" data-rm-wl="${escapeHtml(v.videoId)}" title="Remove">${icon('close')}</button>`, localData?.progress)).join('')}</div>`
          : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">No saved videos yet. Open any video and click Save.</p></div>`
      }
      ${hasMoreWl ? `<div class="load-more-bar" id="wl-load-more-bar"><button type="button" class="btn" id="btn-wl-more">Load More (${allWl.length - wl.length} remaining)</button><div id="wl-scroll-sentinel" style="height:1px;width:1px"></div></div>` : ''}

      <div class="section-head" style="margin-top:8px">
        <h2 class="section-title">${icon('list')}<span>Playlists (${playlists.length})</span></h2>
        <button type="button" class="btn" id="btn-goto-playlists">Manage Playlists</button>
      </div>
      <div class="roadmap-grid">
        ${playlists
          .map(
            (p) => `
              <article class="roadmap-card">
                <span class="roadmap-num">${p.items.length} videos</span>
                <h3>${escapeHtml(p.name)}</h3>
                <button type="button" class="btn" style="margin-top:auto;align-self:flex-start" data-open-pl="${escapeHtml(p.id)}">Open Playlist</button>
              </article>
            `
          )
          .join('')}
      </div>
    </div>
  `;
}

export function renderHistoryView(localData, filterQuery = '', limit = 48) {
  const q = filterQuery.trim().toLowerCase();
  const all = (localData?.history || []).filter(
    (h) => !q || (h.title || '').toLowerCase().includes(q) || (h.channel || '').toLowerCase().includes(q)
  );
  const items = all.slice(0, limit);
  const hasMore = all.length > items.length;

  return `
    <div class="view-wrap">
      <section class="hero-banner">
        <div>
          <div class="hero-eyebrow">Local Mode · Private History</div>
          <h1 class="hero-title">${icon('clock')} Watch History</h1>
          <p class="hero-desc">Videos you watch in ClearTube are saved locally here — or import your full YouTube history from Google Takeout (${all.length} total videos).</p>
        </div>
        <div class="hero-actions">
          <button type="button" class="btn btn-primary" id="btn-import-history">${icon('upload')}<span>Import History</span></button>
          <button type="button" class="btn" id="btn-clear-history">${icon('trash')}<span>Clear</span></button>
        </div>
      </section>

      <input type="text" id="local-history-filter" class="local-input" placeholder="Search ${all.length} watched videos..." value="${escapeHtml(filterQuery)}">

      ${
        items.length
          ? `<div class="video-grid">${items.map((v) => renderLocalVideoCard(v, '', localData?.progress)).join('')}</div>`
          : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">${q ? 'No matching history entries.' : 'No watch history yet. Play a video or click "Import History" to bring in your YouTube watch-history.json / .html.'}</p></div>`
      }

      ${hasMore ? `<div class="load-more-bar" id="history-load-more-bar"><button type="button" class="btn" id="btn-history-more">Show More (${all.length - items.length} remaining)</button><div id="history-scroll-sentinel" style="height:1px;width:1px"></div></div>` : ''}
    </div>
  `;
}

export function renderPlaylistsView(localData, plLimits = {}) {
  const playlists = localData?.playlists || [];
  return `
    <div class="view-wrap">
      <section class="hero-banner">
        <div>
          <div class="hero-eyebrow">Local Mode</div>
          <h1 class="hero-title">${icon('list')} Local Playlists</h1>
          <p class="hero-desc">Create custom collections and add the currently playing YouTube video with one click.</p>
        </div>
      </section>

      <form id="local-create-pl-form" class="watch-meta-card" style="display:flex;gap:8px">
        <input type="text" id="local-pl-name" class="local-input" style="flex:1" placeholder="New playlist name (e.g. Late Night Coding)" required>
        <button type="submit" class="btn btn-primary">${icon('plus')}<span>Create Playlist</span></button>
      </form>

      ${playlists
        .map((pl) => {
          const limit = plLimits[pl.id] || 24;
          const visible = pl.items.slice(0, limit);
          const hasMore = pl.items.length > visible.length;
          return `
            <section class="watch-meta-card" style="display:flex;flex-direction:column;gap:12px">
              <div class="section-head">
                <h2 class="section-title">${icon('list')}<span>${escapeHtml(pl.name)} (${pl.items.length})</span></h2>
                <div style="display:flex;gap:6px">
                  <button type="button" class="btn" data-add-cur-pl="${escapeHtml(pl.id)}">${icon('plus')}<span>Add Current Video</span></button>
                  ${pl.items.length ? `<button type="button" class="btn" data-queue-pl="${escapeHtml(pl.id)}" title="Queue all videos">${icon('queue')}<span>Queue All</span></button>` : ''}
                  ${pl.id !== 'favorites' ? `<button type="button" class="btn" data-del-pl="${escapeHtml(pl.id)}">${icon('trash')}</button>` : ''}
                </div>
              </div>
              ${
                visible.length
                  ? `<div class="video-grid">${visible.map((v) => renderLocalVideoCard(v, `<button type="button" class="icon-btn mini-rm" data-rm-pl="${escapeHtml(pl.id)}" data-rm-vid="${escapeHtml(v.videoId)}" title="Remove">${icon('close')}</button>`, localData?.progress)).join('')}</div>`
                  : `<p class="video-meta" style="margin:0">Empty playlist — open a YouTube video and click “Add Current Video”.</p>`
              }
              ${hasMore ? `<div class="load-more-bar"><button type="button" class="btn" data-more-pl="${escapeHtml(pl.id)}">Show More (${pl.items.length - visible.length} remaining)</button><div class="pl-sentinel" data-more-pl-sentinel="${escapeHtml(pl.id)}" style="height:1px;width:1px"></div></div>` : ''}
            </section>
          `;
        })
        .join('')}
    </div>
  `;
}

function formatBytes(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function renderDownloadsView(dlSnap, filter = 'all') {
  const all = dlSnap?.items || [];
  const active = dlSnap?.active || [];
  const totalBytes = dlSnap?.totalBytes || 0;
  const audioCount = all.filter((i) => i.kind === 'audio').length;
  const videoCount = all.filter((i) => i.kind === 'video').length;
  const items = all.filter((i) => filter === 'all' || i.kind === filter);

  const activeHtml = active.length
    ? `
      <section class="watch-meta-card" style="display:flex;flex-direction:column;gap:10px">
        <div class="section-head">
          <h2 class="section-title">${icon('download')}<span>Downloading (${active.length})</span></h2>
        </div>
        ${active.map((job) => `
          <div class="dl-active-row">
            <div style="min-width:0;flex:1">
              <div style="display:flex;align-items:center;gap:8px;justify-content:space-between">
                <strong style="font-size:0.86em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(job.title)}</strong>
                <span class="dl-kind-badge">${job.kind === 'audio' ? 'Audio' : 'Video'} · ${(job.pct || 0).toFixed(0)}%</span>
              </div>
              <div class="dl-progress-track"><div class="dl-progress-fill" style="width:${Math.max(3, job.pct || 0)}%"></div></div>
              <div class="video-meta" style="font-size:0.72em">${escapeHtml([job.speed, job.eta ? `ETA ${job.eta}` : ''].filter(Boolean).join(' · ') || 'Starting download...')}</div>
            </div>
            <button type="button" class="btn" data-dl-cancel="${escapeHtml(job.key)}">Cancel</button>
          </div>
        `).join('')}
      </section>
    `
    : '';

  return `
    <div class="view-wrap">
      <section class="hero-banner">
        <div>
          <div class="hero-eyebrow">Offline Library · ${formatBytes(totalBytes)} used · ${all.length} saved ${all.length === 1 ? 'file' : 'files'}</div>
          <h1 class="hero-title">${icon('download')} Downloads</h1>
          <p class="hero-desc">Play saved music and videos directly inside ClearTube — even with zero internet connection.</p>
        </div>
        <div class="hero-actions">
          ${audioCount ? `<button type="button" class="btn btn-primary" id="btn-dl-play-all-audio">${icon('music')}<span>Play Offline Music</span></button>` : ''}
          <button type="button" class="btn" id="btn-dl-open-folder">${icon('library')}<span>Open Folder</span></button>
        </div>
      </section>

      ${activeHtml}

      <div class="chips-row">
        <button type="button" class="chip ${filter === 'all' ? 'active' : ''}" data-dl-filter="all">All (${all.length})</button>
        <button type="button" class="chip ${filter === 'audio' ? 'active' : ''}" data-dl-filter="audio">Music / Audio (${audioCount})</button>
        <button type="button" class="chip ${filter === 'video' ? 'active' : ''}" data-dl-filter="video">Videos (${videoCount})</button>
      </div>

      ${items.length
        ? `<div class="video-grid">${items.map((item) => `
            <article class="video-card dl-card" data-dl-play="${escapeHtml(item.id)}">
              <div class="thumb" style="background:var(--ct-surface-2);${item.kind === 'audio' ? 'aspect-ratio:16/10' : ''}">
                ${item.thumbUrl ? `<img src="${escapeHtml(item.thumbUrl)}" alt="" class="thumb-art" loading="lazy">` : ''}
                <div class="thumb-play-hover"><div class="thumb-play-circle">${icon('play')}</div></div>
                <span class="dl-offline-pill">OFFLINE · ${item.kind === 'audio' ? 'AUDIO' : 'VIDEO'}</span>
                ${item.duration ? `<span class="thumb-badge">${escapeHtml(item.duration)}</span>` : ''}
              </div>
              <div class="video-info" style="justify-content:space-between;align-items:flex-start;gap:6px">
                <div class="video-text">
                  <h3 class="video-title">${escapeHtml(item.title)}</h3>
                  <div class="video-meta">${escapeHtml(item.artist || item.channel || 'Offline')} · ${formatBytes(item.sizeBytes)}</div>
                </div>
                <div style="display:flex;gap:2px;flex-shrink:0">
                  <button type="button" class="icon-btn mini-rm" data-dl-export="${escapeHtml(item.id)}" title="Export copy">${icon('upload')}</button>
                  <button type="button" class="icon-btn mini-rm" data-dl-del="${escapeHtml(item.id)}" title="Delete">${icon('trash')}</button>
                </div>
              </div>
            </article>
          `).join('')}</div>`
        : `<div class="watch-meta-card"><p class="video-meta" style="margin:0">No offline files yet. Click <strong>MP4</strong> / <strong>M4A</strong> on any video or the download icon on any Music track to save it for offline playback right inside ClearTube!</p></div>`}
    </div>
  `;
}
