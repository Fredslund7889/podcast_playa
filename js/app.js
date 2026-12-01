import { STORAGE_KEY_PODCASTS, STORAGE_KEY_EPISODES, loadFromStorage, saveToStorage } from './storage.js';
import { parseFeedUrl } from './rssParser.js';
import { formatTime, updateMediaSession} from './audioPlayer.js';
import { renderPodcasts, renderEpisodes } from './ui.js';

// DEFAULT FALLBACK MOCK DATA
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
    lastPosition: 0
  }
];

let podcasts = loadFromStorage(STORAGE_KEY_PODCASTS, DEFAULT_PODCASTS);
let episodes = loadFromStorage(STORAGE_KEY_EPISODES, DEFAULT_EPISODES);

let activeFilterId = null;
let viewingFinishedOnly = false; 
let viewingFavoritesOnly = false; // NY
let currentPlayingEpId = null;
let currentPlayingEpisode = null;
let isPodcastListView = false; 

const speedOptions = [1.0, 1.25, 1.5, 2.0];
let currentSpeedIndex = 1; 

// DOM ELEMENTS
const filterTag = document.getElementById('filter-tag');
const filterName = document.getElementById('filter-name');
const clearFilterBtn = document.getElementById('clear-filter-btn');
const showFinishedBtn = document.getElementById('show-finished-btn');
const showFavoritesBtn = document.getElementById('show-favorites-btn'); // NY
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

document.addEventListener('DOMContentLoaded', () => {
  speedBtn.textContent = `${speedOptions[currentSpeedIndex]}x`;
  audioElement.playbackRate = speedOptions[currentSpeedIndex];

  updateUI();
  setupEventListeners();
  setupAudioListeners();
  refreshAllFeeds(true);
});

function updateUI() {
  renderPodcasts(podcasts, activeFilterId, isPodcastListView, setFilter, deletePodcast);
  renderEpisodes(episodes, activeFilterId, viewingFinishedOnly, viewingFavoritesOnly, currentPlayingEpId, audioElement, {
    onPlay: togglePlayEpisode,
    onToggleStatus: toggleEpisodeStatus,
    onToggleFavorite: toggleFavoriteEpisode, // NY
    onFilterShow: setFilter
  });
}

function persistData() {
  saveToStorage(podcasts, episodes);
}

function setFilter(podcastId) {
  viewingFinishedOnly = false;
  if (activeFilterId === podcastId) {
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
  viewingFavoritesOnly = false; // NY
  activeFilterId = null;
  filterTag.classList.add('hidden');
  if (showFavoritesBtn) showFavoritesBtn.classList.remove('active-filter-btn'); // NY

  if (viewingFinishedOnly) {
    filterName.textContent = 'Finished Episodes';
    filterTag.classList.remove('hidden');
    showFinishedBtn.classList.add('active-filter-btn');
  } else {
    showFinishedBtn.classList.remove('active-filter-btn');
  }

  updateUI();
}

function deletePodcast(id) {
  podcasts = podcasts.filter(p => p.id !== id);
  episodes = episodes.filter(e => e.podcastId !== id);
  if (activeFilterId === id) setFilter(null);
  persistData();
  updateUI();
}

function toggleEpisodeStatus(epId) {
  const ep = episodes.find(e => e.id === epId);
  if (ep) {
    ep.status = ep.status === 'finished' ? 'new' : 'finished';
    persistData();
    updateUI();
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
  } else {
    currentPlayingEpId = ep.id;
    currentPlayingEpisode = ep;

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
  }
  updateUI();
}

async function addPodcastFromFeedUrl(feedUrl) {
  try {
    addRssBtn.textContent = "Fetching...";
    addRssBtn.disabled = true;

    const { newPodcast, newEpisodes } = await parseFeedUrl(feedUrl);

    podcasts.unshift(newPodcast);
    episodes.push(...newEpisodes);
    persistData();

    updateUI();
    rssInput.value = '';
    if (addModal) addModal.classList.add('hidden');
  } catch (err) {
    console.error("Backend fetch error:", err);
    alert(err.message || "Could not connect to local backend server.");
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

  let newEpisodesAdded = 0;

  for (let pod of podcasts) {
    try {
      const { newEpisodes } = await parseFeedUrl(pod.feedUrl);
      newEpisodes.forEach(newEp => {
        const existingEp = episodes.find(e => e.audioUrl === newEp.audioUrl);
        if (!existingEp) {
          episodes.push(newEp);
          newEpisodesAdded++;
        }
      });
    } catch (err) {
      console.error(`Background fetch error for feed ${pod.title}:`, err);
    }
  }

  persistData();
  updateUI();

  if (!isAutomatic && refreshBtn) {
    refreshBtn.textContent = "Refresh Feeds";
    refreshBtn.disabled = false;
    alert(`Refresh complete! Found ${newEpisodesAdded} new episodes.`);
  }
}

function setupAudioListeners() {
  audioElement.addEventListener('play', () => {
    playIcon.innerHTML = '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>';
    updateUI();
  });

  audioElement.addEventListener('pause', () => {
    playIcon.innerHTML = '<polygon points="5,3 19,12 5,21"/>';
    updateUI();
  });

  audioElement.addEventListener('timeupdate', () => {
    if (!isNaN(audioElement.duration) && currentPlayingEpisode) {
      const progressPercent = (audioElement.currentTime / audioElement.duration) * 100;
      progressBar.value = progressPercent;
      currentTimeEl.textContent = formatTime(audioElement.currentTime);
      totalTimeEl.textContent = formatTime(audioElement.duration);

      currentPlayingEpisode.lastPosition = Math.floor(audioElement.currentTime);
      persistData();
    }
  });

  audioElement.addEventListener('ended', () => {
    if (currentPlayingEpId) {
      const ep = episodes.find(e => e.id === currentPlayingEpId);
      if (ep) {
        ep.status = 'finished';
        ep.lastPosition = 0;
        persistData();
        updateUI();
      }
    }
  });

  audioElement.addEventListener('loadedmetadata', () => {
    if (!isNaN(audioElement.duration) && currentPlayingEpId) {
      const exactMins = Math.round(audioElement.duration / 60);
      const ep = episodes.find(e => e.id === currentPlayingEpId);
      if (ep && ep.lengthMinutes !== exactMins) {
        ep.lengthMinutes = exactMins;
        persistData();
        updateUI();
      }
    }
  });

  progressBar.addEventListener('input', (e) => {
    if (!isNaN(audioElement.duration)) {
      const targetTime = (e.target.value / 100) * audioElement.duration;
      audioElement.currentTime = targetTime;
      if (currentPlayingEpisode) {
        currentPlayingEpisode.lastPosition = Math.floor(targetTime);
        persistData();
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
    viewingFavoritesOnly = false; // NY
    filterTag.classList.add('hidden');
    if (showFinishedBtn) showFinishedBtn.classList.remove('active-filter-btn');
    if (showFavoritesBtn) showFavoritesBtn.classList.remove('active-filter-btn'); // NY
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
    audioElement.currentTime = Math.max(0, audioElement.currentTime - 10);
  });

  skipFwdBtn.addEventListener('click', () => {
    audioElement.currentTime = Math.min(audioElement.duration || 0, audioElement.currentTime + 30);
  });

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
  reader.onload = function(e) {
    try {
      const imported = JSON.parse(e.target.result);
      if (imported.podcasts && imported.episodes) {
        podcasts = imported.podcasts;
        episodes = imported.episodes;
        persistData();
        updateUI();
        alert("Backup imported successfully!");
      } else {
        alert("Invalid backup file format.");
      }
    } catch (err) {
      console.error("Import error:", err);
      alert("Failed to parse the backup file.");
    }
  };
  reader.readAsText(file);
}

function toggleFavoriteEpisode(epId) {
  const ep = episodes.find(e => e.id === epId);
  if (ep) {
    ep.isFavorite = !ep.isFavorite;
    persistData();
    updateUI();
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