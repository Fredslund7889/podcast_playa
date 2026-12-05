import { STORAGE_KEY_PODCASTS, STORAGE_KEY_EPISODES, loadFromStorage, saveToStorage } from './storage.js';
import { parseFeedUrl } from './rssParser.js';
import { formatTime, updateMediaSession } from './audioPlayer.js';
import { renderPodcasts, renderEpisodes } from './ui.js';

// DEFAULT FALLBACK MOCK DATA (used only if backend is unreachable and local cache is empty)
const DEFAULT_PODCASTS = [
  {
    id: "pod-1",
    title: "Syntax - Tasty Web Development",
    author: "Wes Bos & Scott Tolinski",
    artwork: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=300&auto=format&fit=crop&q=80",
    feedUrl: "https://syntax.fm/feed.xml"
  }
];

const DEFAULT_EPISODES = [
  {
    id: "ep-1",
    podcastId: "pod-1",
    podcastTitle: "Syntax - Tasty Web Development",
    title: "712: Masterclass on Modern CSS Layouts & Container Queries",
    description: "In this episode, Wes and Scott dive deep into modern CSS layout techniques, container queries, subgrid, and styling tricks.",
    artwork: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=300&auto=format&fit=crop&q=80",
    date: "Oct 28, 2026",
    lengthMinutes: 48,
    audioUrl: "https://traffic.libsyn.com/syntax/Syntax_0712.mp3",
    status: "new",
    lastPosition: 0,
    isFavorite: false
  }
];

let podcasts = [];
let episodes = [];

let activeFilterId = null;
let viewingFinishedOnly = false;
let viewingFavoritesOnly = false;
let currentPlayingEpId = null;
let currentPlayingEpisode = null;
let isPodcastListView = false;

const speedOptions = [1.0, 1.25, 1.5, 2.0];
let currentSpeedIndex = 1;

// Track last time position was saved to PostgreSQL (in ms)
let lastPositionSyncTime = 0;
const POSITION_SYNC_INTERVAL_MS = 12000;

// DOM ELEMENTS
const filterTag = document.getElementById('filter-tag');
const filterName = document.getElementById('filter-name');
const clearFilterBtn = document.getElementById('clear-filter-btn');
const showFinishedBtn = document.getElementById('show-finished-btn');
const showFavoritesBtn = document.getElementById('show-favorites-btn');
const toggleViewBtn = document.getElementById('toggle-view-btn');

// Audio & Player DOM
const audioElement = document.getElementById('audio-element');
const playerArt = document.getElementById('player-art');
const playerTitle = document.getElementById('player-title');
const playerShow = document.getElementById('player-show');
const playBtn = document.getElementById('play-btn');
const playIcon = document.getElementById('play-icon');
const speedBtn = document.getElementById('speed-btn');
const progressBar = document.getElementById('progress-bar');
const currentTimeEl = document.getElementById('current-time');
const totalTimeEl = document.getElementById('total-time');
const volumeBar = document.getElementById('volume-bar');
const skipBackBtn = document.getElementById('skip-back-btn');
const skipFwdBtn = document.getElementById('skip-fwd-btn');

// Modal DOM
const addModal = document.getElementById('add-modal');
const openModalBtn = document.getElementById('open-modal-btn');
const closeModalBtn = document.getElementById('close-modal-btn');
const addRssBtn = document.getElementById('add-rss-btn');
const rssInput = document.getElementById('rss-input');
const presetButtons = document.querySelectorAll('.preset-btn');

document.addEventListener('DOMContentLoaded', async () => {
  speedBtn.textContent = `${speedOptions[currentSpeedIndex]}x`;
  audioElement.playbackRate = speedOptions[currentSpeedIndex];

  setupEventListeners();
  setupAudioListeners();

  await loadLibraryFromBackend();
  updateUI();
  refreshAllFeeds(true);
});

async function loadLibraryFromBackend() {
  try {
    const res = await fetch('/api/library');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    podcasts = Array.isArray(data.podcasts) ? data.podcasts : [];
    episodes = Array.isArray(data.episodes)
      ? data.episodes.map(ep => ({
          ...ep,
          status: ep.status || 'new',
          description: ep.description || '',
          lastPosition: ep.lastPosition || 0,
          isFavorite: !!ep.isFavorite
        }))
      : [];

    saveToStorage(podcasts, episodes);
  } catch (err) {
    console.warn('Could not load library from backend, falling back to local cache:', err);
    podcasts = loadFromStorage(STORAGE_KEY_PODCASTS, DEFAULT_PODCASTS);
    episodes = loadFromStorage(STORAGE_KEY_EPISODES, DEFAULT_EPISODES);
  }
}

async function patchEpisode(epId, payload) {
  try {
    const res = await fetch(`/api/episodes/${encodeURIComponent(epId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      console.error('Failed to update episode in backend:', await res.text());
    }
  } catch (err) {
    console.error('Network error updating episode:', err);
  }
}

function updateUI() {
  renderPodcasts(podcasts, activeFilterId, isPodcastListView, setFilter, deletePodcast);
  renderEpisodes(episodes, activeFilterId, viewingFinishedOnly, viewingFavoritesOnly, currentPlayingEpId, audioElement, {
    onPlay: togglePlayEpisode,
    onToggleStatus: toggleEpisodeStatus,
    onToggleFavorite: toggleFavoriteEpisode,
    onFilterShow: setFilter
  });
}

function syncLocalCache() {
  saveToStorage(podcasts, episodes);
}

function setFilter(podcastId) {
  viewingFinishedOnly = false;
  viewingFavoritesOnly = false;
  if (showFinishedBtn) showFinishedBtn.classList.remove('active-filter-btn');
  if (showFavoritesBtn) showFavoritesBtn.classList.remove('active-filter-btn');

  if (!podcastId || activeFilterId === podcastId) {
    activeFilterId = null;
    filterTag.classList.add('hidden');
  } else {
    activeFilterId = podcastId;
    const pod = podcasts.find(p => p.id === podcastId);
    filterName.textContent = pod ? pod.title : 'Filtered';
    filterTag.classList.remove('hidden');
  }
  updateUI();
}

function toggleFinishedView() {
  viewingFinishedOnly = !viewingFinishedOnly;
  viewingFavoritesOnly = false;
  activeFilterId = null;
  filterTag.classList.add('hidden');
  if (showFavoritesBtn) showFavoritesBtn.classList.remove('active-filter-btn');

  if (viewingFinishedOnly) {
    filterName.textContent = 'Finished Episodes';
    filterTag.classList.remove('hidden');
    showFinishedBtn.classList.add('active-filter-btn');
  } else {
    showFinishedBtn.classList.remove('active-filter-btn');
  }

  updateUI();
}

async function deletePodcast(id) {
  podcasts = podcasts.filter(p => p.id !== id);
  episodes = episodes.filter(e => e.podcastId !== id);
  if (activeFilterId === id) setFilter(null);
  syncLocalCache();
  updateUI();

  try {
    const res = await fetch(`/api/podcasts/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      console.error('Failed to delete podcast in backend:', await res.text());
    }
  } catch (err) {
    console.error('Network error deleting podcast:', err);
  }
}

async function toggleEpisodeStatus(epId) {
  const ep = episodes.find(e => e.id === epId);
  if (ep) {
    ep.status = ep.status === 'finished' ? 'new' : 'finished';
    syncLocalCache();
    updateUI();
    await patchEpisode(epId, { status: ep.status });
  }
}

function togglePlayEpisode(ep) {
  if (currentPlayingEpId === ep.id) {
    if (audioElement.paused) {
      audioElement.play();
      updateMediaSession(ep, audioElement);
    } else {
      audioElement.pause();
    }
    syncPlaybackButtons();
    return;
  }

  currentPlayingEpId = ep.id;
  currentPlayingEpisode = ep;
  lastPositionSyncTime = Date.now();

  audioElement.src = ep.audioUrl;
  audioElement.playbackRate = speedOptions[currentSpeedIndex];

  if (ep.lastPosition && ep.lastPosition > 0) {
    audioElement.currentTime = ep.lastPosition;
  } else {
    audioElement.currentTime = 0;
  }

  audioElement.play().catch(e => console.error("Playback error:", e));
  updateMediaSession(ep, audioElement);

  playerTitle.textContent = ep.title;
  playerShow.textContent = ep.podcastTitle;
  playerArt.src = ep.artwork;

  updateUI();
}

async function addPodcastFromFeedUrl(feedUrl) {
  try {
    addRssBtn.textContent = "Fetching...";
    addRssBtn.disabled = true;

    const { newPodcast, newEpisodes } = await parseFeedUrl(feedUrl);

    const res = await fetch('/api/podcasts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        podcast: newPodcast,
        episodes: newEpisodes
      })
    });

    if (!res.ok) {
      throw new Error('Failed to save podcast to database.');
    }

    const updatedLibrary = await res.json();
    podcasts = updatedLibrary.podcasts;
    episodes = updatedLibrary.episodes;
    syncLocalCache();

    updateUI();
    rssInput.value = '';
    if (addModal) addModal.classList.add('hidden');
  } catch (err) {
    console.error("Backend fetch error:", err);
    alert(err.message || "Could not add podcast feed.");
  } finally {
    addRssBtn.textContent = "Add Feed";
    addRssBtn.disabled = false;
  }
}

async function refreshAllFeeds(isAutomatic = false) {
  if (podcasts.length === 0) return;

  const refreshBtn = document.getElementById('refresh-btn');
  if (!isAutomatic && refreshBtn) {
    refreshBtn.textContent = "Refreshing...";
    refreshBtn.disabled = true;
  }

  const candidateNewEpisodes = [];

  for (let pod of podcasts) {
    try {
      const { newEpisodes } = await parseFeedUrl(pod.feedUrl);
      newEpisodes.forEach(newEp => {
        const existingEp = episodes.find(e => e.audioUrl === newEp.audioUrl);
        if (!existingEp) {
          candidateNewEpisodes.push({
            ...newEp,
            podcastId: pod.id,
            podcastTitle: pod.title
          });
        }
      });
    } catch (err) {
      console.error(`Background fetch error for feed ${pod.title}:`, err);
    }
  }

  let newEpisodesAdded = 0;

  if (candidateNewEpisodes.length > 0) {
    try {
      const res = await fetch('/api/feeds/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodes: candidateNewEpisodes })
      });

  if (res.ok) {
        const data = await res.json();
        newEpisodesAdded = data.insertedCount || 0;
        podcasts = data.podcasts;
        episodes = data.episodes;
        if (currentPlayingEpId) {
          currentPlayingEpisode = episodes.find(e => e.id === currentPlayingEpId) || currentPlayingEpisode;
        }
        syncLocalCache();
      }
    } catch (err) {
      console.error('Failed to sync refreshed episodes to database:', err);
    }
  }

  updateUI();

  if (!isAutomatic && refreshBtn) {
    refreshBtn.textContent = "Refresh Feeds";
    refreshBtn.disabled = false;
    alert(`Refresh complete! Found ${newEpisodesAdded} new episodes.`);
  }
}

function syncPlaybackButtons() {
  const isAudioPlaying = Boolean(currentPlayingEpId && !audioElement.paused);

  playIcon.innerHTML = isAudioPlaying
    ? '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'
    : '<polygon points="5,3 19,12 5,21"/>';

  const episodesBody = document.getElementById('episodes-body');
  if (!episodesBody) return;

  episodesBody.querySelectorAll('tr').forEach((row) => {
    const playBtnInRow = row.querySelector('.btn-play-sm');
    if (!playBtnInRow) return;

    const epId = playBtnInRow.getAttribute('data-id');
    const isThisRowPlaying = epId === currentPlayingEpId && isAudioPlaying;

    row.classList.toggle('playing', epId === currentPlayingEpId);
    playBtnInRow.textContent = isThisRowPlaying ? '⏸' : '▶';
    playBtnInRow.setAttribute('title', isThisRowPlaying ? 'Pause' : 'Play');
  });
}

function setupAudioListeners() {
audioElement.addEventListener('play', () => {
    syncPlaybackButtons();
  });

  audioElement.addEventListener('pause', () => {
    if (currentPlayingEpisode && !isNaN(audioElement.currentTime)) {
      const pos = Math.floor(audioElement.currentTime);
      currentPlayingEpisode.lastPosition = pos;
      syncLocalCache();
      patchEpisode(currentPlayingEpisode.id, { lastPosition: pos });
      lastPositionSyncTime = Date.now();
    }
    syncPlaybackButtons();
  });

audioElement.addEventListener('timeupdate', () => {
    if (!isNaN(audioElement.duration) && currentPlayingEpisode) {
      const progressPercent = (audioElement.currentTime / audioElement.duration) * 100;
      progressBar.value = progressPercent;
      currentTimeEl.textContent = formatTime(audioElement.currentTime);
      totalTimeEl.textContent = formatTime(audioElement.duration);

      const pos = Math.floor(audioElement.currentTime);
      currentPlayingEpisode.lastPosition = pos;
      syncLocalCache();

      const now = Date.now();
      if (now - lastPositionSyncTime >= POSITION_SYNC_INTERVAL_MS) {
        lastPositionSyncTime = now;
        patchEpisode(currentPlayingEpisode.id, { lastPosition: pos });
      }
    }

    if (
      'mediaSession' in navigator &&
      'setPositionState' in navigator.mediaSession &&
      Number.isFinite(audioElement.duration) &&
      audioElement.duration > 0
    ) {
      try {
        navigator.mediaSession.setPositionState({
          duration: audioElement.duration,
          playbackRate: audioElement.playbackRate || 1,
          position: Math.min(Math.max(0, audioElement.currentTime || 0), audioElement.duration)
        });
      } catch (err) {
        // Ignore transient position state errors while stream metadata is still settling
      }
    }
  });

  audioElement.addEventListener('ended', () => {
    if (currentPlayingEpId) {
      const ep = episodes.find(e => e.id === currentPlayingEpId);
      if (ep) {
        ep.status = 'finished';
        ep.lastPosition = 0;
        syncLocalCache();
        updateUI();
        patchEpisode(ep.id, { status: 'finished', lastPosition: 0 });
      }
    }
  });

  audioElement.addEventListener('loadedmetadata', () => {
    if (!isNaN(audioElement.duration) && currentPlayingEpId) {
      const exactMins = Math.round(audioElement.duration / 60);
      const ep = episodes.find(e => e.id === currentPlayingEpId);
      if (ep && ep.lengthMinutes !== exactMins) {
        ep.lengthMinutes = exactMins;
        syncLocalCache();
        updateUI();
        patchEpisode(ep.id, { lengthMinutes: exactMins });
      }
    }
  });

  progressBar.addEventListener('input', (e) => {
    if (!isNaN(audioElement.duration)) {
      const targetTime = (e.target.value / 100) * audioElement.duration;
      audioElement.currentTime = targetTime;
      if (currentPlayingEpisode) {
        const pos = Math.floor(targetTime);
        currentPlayingEpisode.lastPosition = pos;
        syncLocalCache();
        lastPositionSyncTime = Date.now();
        patchEpisode(currentPlayingEpisode.id, { lastPosition: pos });
      }
    }
  });

  volumeBar.addEventListener('input', (e) => {
    audioElement.volume = e.target.value / 100;
  });
}

function setupEventListeners() {
  if (showFinishedBtn) {
    showFinishedBtn.addEventListener('click', toggleFinishedView);
  }

  if (showFavoritesBtn) {
    showFavoritesBtn.addEventListener('click', toggleFavoritesView);
  }

  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => refreshAllFeeds(false));
  }

  clearFilterBtn.addEventListener('click', () => {
    activeFilterId = null;
    viewingFinishedOnly = false;
    viewingFavoritesOnly = false;
    filterTag.classList.add('hidden');
    if (showFinishedBtn) showFinishedBtn.classList.remove('active-filter-btn');
    if (showFavoritesBtn) showFavoritesBtn.classList.remove('active-filter-btn');
    updateUI();
  });

  playBtn.addEventListener('click', () => {
    if (!currentPlayingEpId && episodes.length > 0) {
      togglePlayEpisode(episodes[0]);
    } else if (currentPlayingEpId) {
      if (audioElement.paused) {
        audioElement.play();
      } else {
        audioElement.pause();
      }
    }
  });

skipBackBtn.addEventListener('click', () => {
  if (!audioElement.src) return;
  const target = Math.max(0, (audioElement.currentTime || 0) - 10);
  try {
    audioElement.currentTime = target;
    currentTimeEl.textContent = formatTime(target);
  } catch (err) {
    console.warn('Seek backward failed:', err);
  }
});

skipFwdBtn.addEventListener('click', () => {
  if (!audioElement.src) return;
  const current = audioElement.currentTime || 0;
  const duration = Number.isFinite(audioElement.duration) && audioElement.duration > 0
    ? audioElement.duration
    : Infinity;
  const target = Math.min(duration, current + 30);
  try {
    audioElement.currentTime = target;
    currentTimeEl.textContent = formatTime(target);
  } catch (err) {
    console.warn('Seek forward failed:', err);
  }
});

function syncPlaybackButtons() {
  const isAudioPlaying = Boolean(currentPlayingEpId && !audioElement.paused);

  // Update main player icon
  playIcon.innerHTML = isAudioPlaying
    ? '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'
    : '<polygon points="5,3 19,12 5,21"/>';

  // Update episode row play/pause icons & active row highlight without rebuilding rows
  const episodesBody = document.getElementById('episodes-body');
  if (!episodesBody) return;

  episodesBody.querySelectorAll('tr').forEach((row) => {
    const playBtnInRow = row.querySelector('.btn-play-sm');
    if (!playBtnInRow) return;

    const epId = playBtnInRow.getAttribute('data-id');
    const isThisRowPlaying = epId === currentPlayingEpId && isAudioPlaying;

    row.classList.toggle('playing', epId === currentPlayingEpId);
    playBtnInRow.textContent = isThisRowPlaying ? '⏸' : '▶';
    playBtnInRow.setAttribute('title', isThisRowPlaying ? 'Pause' : 'Play');
  });
}

  speedBtn.addEventListener('click', () => {
    currentSpeedIndex = (currentSpeedIndex + 1) % speedOptions.length;
    const newSpeed = speedOptions[currentSpeedIndex];
    audioElement.playbackRate = newSpeed;
    speedBtn.textContent = `${newSpeed}x`;
  });

  if (openModalBtn && addModal) openModalBtn.addEventListener('click', () => addModal.classList.remove('hidden'));
  if (closeModalBtn && addModal) closeModalBtn.addEventListener('click', () => addModal.classList.add('hidden'));

  if (addRssBtn) {
    addRssBtn.addEventListener('click', () => {
      const url = rssInput.value.trim();
      if (url) {
        addPodcastFromFeedUrl(url);
      }
    });
  }

  presetButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-preset');
      let feedUrl = "";
      if (preset === 'syntax') feedUrl = "https://syntax.fm/feed.xml";
      if (feedUrl) {
        rssInput.value = feedUrl;
        addPodcastFromFeedUrl(feedUrl);
      }
    });
  });

  const exportBtn = document.getElementById('export-btn');
  const importBtn = document.getElementById('import-btn');
  const importFileInput = document.getElementById('import-file-input');

  if (exportBtn) exportBtn.addEventListener('click', exportData);

  if (toggleViewBtn) {
    toggleViewBtn.addEventListener('click', () => {
      isPodcastListView = !isPodcastListView;
      updateUI();
    });
  }

  if (importBtn && importFileInput) {
    importBtn.addEventListener('click', () => importFileInput.click());
    importFileInput.addEventListener('change', importData);
  }

  document.addEventListener('keydown', (e) => {
    const activeEl = document.activeElement;
    if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
      return;
    }

    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();

      if (currentPlayingEpId) {
        if (audioElement.paused) {
          audioElement.play();
        } else {
          audioElement.pause();
        }
      } else if (episodes.length > 0) {
        togglePlayEpisode(episodes[0]);
      }
    }
  });

  // Burger menu toggle on mobile
  const burgerMenuBtn = document.getElementById('burger-menu-btn');
  const headerMenu = document.getElementById('header-menu');

  if (burgerMenuBtn && headerMenu) {
    const closeMenu = () => {
      headerMenu.classList.remove('open');
      burgerMenuBtn.setAttribute('aria-expanded', 'false');
      burgerMenuBtn.textContent = '☰';
    };

    burgerMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = headerMenu.classList.toggle('open');
      burgerMenuBtn.setAttribute('aria-expanded', String(isOpen));
      burgerMenuBtn.textContent = isOpen ? '✕' : '☰';
    });

    headerMenu.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', closeMenu);
    });

    document.addEventListener('click', (e) => {
      if (!headerMenu.contains(e.target) && e.target !== burgerMenuBtn) {
        closeMenu();
      }
    });
  }

  // Pull down at top of screen to refresh feeds
  const pullIndicator = document.getElementById('pull-refresh-indicator');
  let touchStartY = 0;
  let isPulling = false;
  let isRefreshingGesture = false;
  const PULL_THRESHOLD = 85;

  const getScrollTop = () =>
    window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;

  window.addEventListener('touchstart', (e) => {
    if (getScrollTop() <= 0 && !isRefreshingGesture && e.touches.length === 1) {
      touchStartY = e.touches[0].clientY;
      isPulling = true;
    }
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (!isPulling || isRefreshingGesture) return;
    if (getScrollTop() > 0) {
      isPulling = false;
      if (pullIndicator) pullIndicator.classList.add('hidden');
      return;
    }

    const deltaY = e.touches[0].clientY - touchStartY;
    if (deltaY > 15 && pullIndicator) {
      pullIndicator.classList.remove('hidden');
      pullIndicator.textContent =
        deltaY >= PULL_THRESHOLD ? 'Release to refresh feeds...' : 'Pull down to refresh feeds...';
    }
  }, { passive: true });

  window.addEventListener('touchend', async (e) => {
    if (!isPulling) return;
    isPulling = false;

    const deltaY = e.changedTouches[0].clientY - touchStartY;
    if (getScrollTop() <= 0 && deltaY >= PULL_THRESHOLD && !isRefreshingGesture) {
      isRefreshingGesture = true;
      if (pullIndicator) {
        pullIndicator.classList.remove('hidden');
        pullIndicator.textContent = 'Refreshing feeds...';
      }
      await refreshAllFeeds(true);
      isRefreshingGesture = false;
    }

    if (pullIndicator) {
      pullIndicator.classList.add('hidden');
    }
  });
}

function exportData() {
  const backupData = {
    version: "1.0",
    exportedAt: new Date().toISOString(),
    podcasts: podcasts,
    episodes: episodes
  };

  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `podflow_backup_${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const imported = JSON.parse(e.target.result);
      if (imported.podcasts && imported.episodes) {
        for (const pod of imported.podcasts) {
          const podEpisodes = imported.episodes.filter(ep => ep.podcastId === pod.id);
          await fetch('/api/podcasts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ podcast: pod, episodes: podEpisodes })
          });
        }
        await loadLibraryFromBackend();
        updateUI();
        alert("Backup imported into PostgreSQL successfully!");
      } else {
        alert("Invalid backup file format.");
      }
    } catch (err) {
      console.error("Import error:", err);
      alert("Failed to parse or import the backup file.");
    }
  };
  reader.readAsText(file);
}

async function toggleFavoriteEpisode(epId) {
  const ep = episodes.find(e => e.id === epId);
  if (ep) {
    ep.isFavorite = !ep.isFavorite;
    syncLocalCache();
    updateUI();
    await patchEpisode(epId, { isFavorite: ep.isFavorite });
  }
}

function toggleFavoritesView() {
  viewingFavoritesOnly = !viewingFavoritesOnly;
  viewingFinishedOnly = false;
  activeFilterId = null;
  filterTag.classList.add('hidden');

  if (showFinishedBtn) showFinishedBtn.classList.remove('active-filter-btn');

  if (viewingFavoritesOnly) {
    filterName.textContent = 'Favorite Episodes';
    filterTag.classList.remove('hidden');
    showFavoritesBtn.classList.add('active-filter-btn');
  } else {
    showFavoritesBtn.classList.remove('active-filter-btn');
  }

  updateUI();
}