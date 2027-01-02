const { contextBridge, ipcRenderer } = require('electron');

function onChannel(channel, callback) {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('clearTube', {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximizeToggle: () => ipcRenderer.invoke('window:maximize-toggle'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    toggleMini: () => ipcRenderer.invoke('window:mini-toggle'),
    isMini: () => ipcRenderer.invoke('window:is-mini'),
    toggleFullscreen: () => ipcRenderer.invoke('window:fullscreen-toggle'),
    setFullscreen: (flag) => ipcRenderer.invoke('window:fullscreen-set', flag),
    isFullscreen: () => ipcRenderer.invoke('window:is-fullscreen'),
    savePng: (dataUrl) => ipcRenderer.invoke('window:save-png', dataUrl),
    onMaximizedChange: (cb) => onChannel('window:maximized-changed', cb),
    onMiniChange: (cb) => onChannel('window:mini-changed', cb),
    onFullscreenChange: (cb) => onChannel('window:fullscreen-changed', cb),
    onMediaKey: (cb) => onChannel('media:key', cb)
  },
  settings: {
    load: () => ipcRenderer.invoke('settings:load'),
    save: (partial) => ipcRenderer.invoke('settings:save', partial),
    reset: () => ipcRenderer.invoke('settings:reset'),
    exportProfile: (payload) => ipcRenderer.invoke('settings:export', payload),
    importProfile: () => ipcRenderer.invoke('settings:import'),
    getPath: () => ipcRenderer.invoke('settings:path')
  },
  engine: {
    search: (query, limit) => ipcRenderer.invoke('engine:search', query, limit),
    searchPaged: (query, options) => ipcRenderer.invoke('engine:search-paged', query, options),
    searchMore: (continuation) => ipcRenderer.invoke('engine:search-more', continuation),
    getStream: (videoIdOrUrl, forceRefresh) => ipcRenderer.invoke('engine:stream', videoIdOrUrl, forceRefresh),
    prefetch: (videoIdOrUrl) => ipcRenderer.invoke('engine:prefetch', videoIdOrUrl),
    getChannel: (channelIdOrUrl, tab) => ipcRenderer.invoke('engine:channel', channelIdOrUrl, tab),
    getChannelMore: (payload) => ipcRenderer.invoke('engine:channel-more', payload),
    getPlaylist: (playlistId) => ipcRenderer.invoke('engine:playlist', playlistId),
    getPlaylistMore: (payload) => ipcRenderer.invoke('engine:playlist-more', payload),
    getComments: (videoId) => ipcRenderer.invoke('engine:comments', videoId),
    getCommentsMore: (payload) => ipcRenderer.invoke('engine:comments-more', payload),
    getSubtitleText: (url) => ipcRenderer.invoke('engine:subtitle', url),
    downloadMedia: (payload) => ipcRenderer.invoke('engine:download', payload),
    getAvatar: (channelId) => ipcRenderer.invoke('engine:avatar', channelId),
    getSuggestions: (query) => ipcRenderer.invoke('engine:suggest', query),
    initLiveChat: (videoId) => ipcRenderer.invoke('engine:live-chat-init', videoId),
    pollLiveChat: (session) => ipcRenderer.invoke('engine:live-chat-poll', session),
    getForYou: (kind, options) => ipcRenderer.invoke('engine:for-you', kind, options),
    getVersion: () => ipcRenderer.invoke('engine:version'),
    update: () => ipcRenderer.invoke('engine:update'),
    clearCache: () => ipcRenderer.invoke('engine:clear-cache'),
    getSponsorSegments: (videoId, categories) => ipcRenderer.invoke('community:sponsor', videoId, categories),
    getDislikes: (videoId) => ipcRenderer.invoke('community:dislikes', videoId)
  },
  music: {
    getHome: (mood) => ipcRenderer.invoke('music:home', mood),
    search: (query, filter) => ipcRenderer.invoke('music:search', query, filter),
    searchMore: (continuation) => ipcRenderer.invoke('music:search-more', continuation),
    getCollection: (browseId) => ipcRenderer.invoke('music:collection', browseId),
    getCollectionMore: (continuation) => ipcRenderer.invoke('music:collection-more', continuation),
    getArtist: (channelId) => ipcRenderer.invoke('music:artist', channelId),
    getRadio: (videoId) => ipcRenderer.invoke('music:radio', videoId),
    getLyrics: (videoId) => ipcRenderer.invoke('music:lyrics', videoId),
    importPlaylist: (urlOrId) => ipcRenderer.invoke('music:import-playlist', urlOrId),
    importPlaylistCsv: () => ipcRenderer.invoke('music:import-playlist-csv'),
    checkPlaylistRemoved: (plId) => ipcRenderer.invoke('music:check-playlist-removed', plId)
  },
  twitch: {
    getBrowse: (opts) => ipcRenderer.invoke('twitch:browse', opts),
    search: (query) => ipcRenderer.invoke('twitch:search', query),
    getChannel: (login) => ipcRenderer.invoke('twitch:channel', login),
    getStream: (input, filterAds) => ipcRenderer.invoke('twitch:stream', input, filterAds),
    checkFollowed: (logins) => ipcRenderer.invoke('twitch:check-followed', logins),
    getAdsBlocked: () => ipcRenderer.invoke('twitch:ads-blocked')
  },
  local: {
    get: () => ipcRenderer.invoke('local:get'),
    fetchFeed: (force) => ipcRenderer.invoke('local:fetch-feed', force),
    addChannelByInput: (input, group) => ipcRenderer.invoke('local:add-channel', input, group),
    subscribe: (channel) => ipcRenderer.invoke('local:subscribe', channel),
    unsubscribe: (channelId) => ipcRenderer.invoke('local:unsubscribe', channelId),
    setChannelGroup: (channelId, group) => ipcRenderer.invoke('local:set-channel-group', channelId, group),
    importCsv: () => ipcRenderer.invoke('local:import-csv'),
    exportSubsCsv: () => ipcRenderer.invoke('local:export-subs-csv'),
    importHistory: () => ipcRenderer.invoke('local:import-history'),
    toggleWatchLater: (entry) => ipcRenderer.invoke('local:toggle-wl', entry),
    addHistory: (entry) => ipcRenderer.invoke('local:add-history', entry),
    clearHistory: () => ipcRenderer.invoke('local:clear-history'),
    createPlaylist: (name) => ipcRenderer.invoke('local:create-playlist', name),
    deletePlaylist: (id) => ipcRenderer.invoke('local:delete-playlist', id),
    addToPlaylist: (playlistId, entry) => ipcRenderer.invoke('local:add-to-pl', playlistId, entry),
    removeFromPlaylist: (playlistId, videoId) => ipcRenderer.invoke('local:remove-from-pl', playlistId, videoId),
    saveProgress: (videoId, time, duration) => ipcRenderer.invoke('local:save-progress', videoId, time, duration),
    setQueue: (items) => ipcRenderer.invoke('local:queue-set', items),
    addToQueue: (entry, front) => ipcRenderer.invoke('local:queue-add', entry, front),
    removeFromQueue: (videoId) => ipcRenderer.invoke('local:queue-remove', videoId),
    clearQueue: () => ipcRenderer.invoke('local:queue-clear'),
    exportBackup: () => ipcRenderer.invoke('local:export'),
    importBackup: () => ipcRenderer.invoke('local:import'),
    mergeCloud: (data) => ipcRenderer.invoke('local:merge-cloud', data),
    toggleLikedSong: (track) => ipcRenderer.invoke('local:music-like', track),
    addMusicHistory: (track) => ipcRenderer.invoke('local:music-history-add', track),
    clearMusicHistory: () => ipcRenderer.invoke('local:music-history-clear'),
    createMusicPlaylist: (name, items) => ipcRenderer.invoke('local:music-pl-create', name, items),
    deleteMusicPlaylist: (id) => ipcRenderer.invoke('local:music-pl-delete', id),
    addToMusicPlaylist: (plId, track) => ipcRenderer.invoke('local:music-pl-add', plId, track),
    removeFromMusicPlaylist: (plId, videoId) => ipcRenderer.invoke('local:music-pl-remove', plId, videoId),
    markTrackUnavailable: (videoId, reason) => ipcRenderer.invoke('local:music-mark-unavailable', videoId, reason),
    createChannelTab: (name, channelIds) => ipcRenderer.invoke('local:ctab-create', name, channelIds),
    renameChannelTab: (tabId, name) => ipcRenderer.invoke('local:ctab-rename', tabId, name),
    deleteChannelTab: (tabId) => ipcRenderer.invoke('local:ctab-delete', tabId),
    toggleChannelInTab: (tabId, channelId) => ipcRenderer.invoke('local:ctab-toggle', tabId, channelId),
    setTabChannels: (tabId, channelIds) => ipcRenderer.invoke('local:ctab-set', tabId, channelIds),
    addSearchHistory: (q) => ipcRenderer.invoke('local:search-add', q),
    removeSearchHistory: (q) => ipcRenderer.invoke('local:search-remove', q),
    clearSearchHistory: () => ipcRenderer.invoke('local:search-clear'),
    toggleTwitchFollow: (channel) => ipcRenderer.invoke('local:twitch-follow', channel),
    removeTwitchFollow: (login) => ipcRenderer.invoke('local:twitch-unfollow', login)
  },
  downloads: {
    get: () => ipcRenderer.invoke('downloads:get'),
    start: (meta) => ipcRenderer.invoke('downloads:start', meta),
    find: (videoId, preferredKind) => ipcRenderer.invoke('downloads:find', videoId, preferredKind),
    cancel: (key) => ipcRenderer.invoke('downloads:cancel', key),
    remove: (id) => ipcRenderer.invoke('downloads:remove', id),
    openFolder: () => ipcRenderer.invoke('downloads:open-folder'),
    exportCopy: (id) => ipcRenderer.invoke('downloads:export-copy', id),
    onProgress: (cb) => onChannel('downloads:progress', cb)
  },
  app: {
    getInfo: () => ipcRenderer.invoke('app:info'),
    openExternal: (url) => ipcRenderer.invoke('app:open-external', url)
  }
});
