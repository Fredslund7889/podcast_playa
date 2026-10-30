// STATE MANAGEMENT & LOCALSTORAGE
const STORAGE_KEY_PODCASTS = 'podflow_podcasts_v1';
const STORAGE_KEY_EPISODES = 'podflow_episodes_v1';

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
    status: "new"
  }
];

let podcasts = loadFromStorage(STORAGE_KEY_PODCASTS, DEFAULT_PODCASTS);
let episodes = loadFromStorage(STORAGE_KEY_EPISODES, DEFAULT_EPISODES);

let activeFilterId = null;
let viewingFinishedOnly = false; // Toggle to view all finished episodes
let currentPlayingEpId = null;
let isPodcastListView = false; // false = Grid, true = Compact List

// Set default playback speed index to 1.25x (index 1 in speedOptions array)
const speedOptions = [1.0, 1.25, 1.5, 2.0];
let currentSpeedIndex = 1; 

// DOM ELEMENTS
const podcastGrid = document.getElementById('podcast-grid');
const episodesBody = document.getElementById('episodes-body');
const podcastCount = document.getElementById('podcast-count');
const episodeCount = document.getElementById('episode-count');
const filterTag = document.getElementById('filter-tag');
const filterName = document.getElementById('filter-name');
const clearFilterBtn = document.getElementById('clear-filter-btn');
const showFinishedBtn = document.getElementById('show-finished-btn');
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

// INITIALIZATION
document.addEventListener('DOMContentLoaded', () => {
  // Set initial speed button label to match default 1.25x
  speedBtn.textContent = `${speedOptions[currentSpeedIndex]}x`;
  audioElement.playbackRate = speedOptions[currentSpeedIndex];

  renderPodcasts();
  renderEpisodes();
  setupEventListeners();
  setupAudioListeners();
  // Automatically check for new episodes on startup
  refreshAllFeeds(true);
});

// STORAGE HELPERS
function loadFromStorage(key, fallback) {
  const data = localStorage.getItem(key);
  if (!data) return fallback;
  const parsed = JSON.parse(data);
  return parsed.map(ep => ({ ...ep, status: ep.status || 'new', description: ep.description || '' }));
}

function saveToStorage() {
  localStorage.setItem(STORAGE_KEY_PODCASTS, JSON.stringify(podcasts));
  localStorage.setItem(STORAGE_KEY_EPISODES, JSON.stringify(episodes));
}

// RENDERING FUNCTIONS
function renderPodcasts() {
  podcastGrid.innerHTML = '';
  podcastCount.textContent = podcasts.length;

  // Create a copy of podcasts array for rendering
  let displayPodcasts = [...podcasts];

  if (isPodcastListView) {
    // Sort A-Z by title if in list view
    displayPodcasts.sort((a, b) => a.title.localeCompare(b.title));
    podcastGrid.classList.add('list-view');
    if (toggleViewBtn) toggleViewBtn.textContent = '🖼️'; // Switch icon to indicate grid option
  } else {
    podcastGrid.classList.remove('list-view');
    if (toggleViewBtn) toggleViewBtn.textContent = '📋'; // Switch icon to indicate list option
  }

  displayPodcasts.forEach(pod => {
    const card = document.createElement('div');
    card.className = `podcast-card ${activeFilterId === pod.id ? 'active' : ''}`;
    card.innerHTML = `
      <div class="card-img-wrapper">
        <img src="${pod.artwork || 'https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=300&auto=format&fit=crop&q=80'}" alt="${pod.title}">
        <button class="card-delete-btn" data-id="${pod.id}" title="Remove Podcast">&times;</button>
      </div>
      <div class="card-title">${pod.title}</div>
      <div class="card-author">${pod.author || 'Podcast'}</div>
      ${isPodcastListView ? `<button class="card-delete-btn list-delete-btn" data-id="${pod.id}" title="Remove Podcast">&times;</button>` : ''}
    `;

    card.addEventListener('click', (e) => {
      if (e.target.classList.contains('card-delete-btn')) {
        e.stopPropagation();
        deletePodcast(pod.id);
      } else {
        setFilter(pod.id);
      }
    });

    podcastGrid.appendChild(card);
  });
}

function renderEpisodes() {
  episodesBody.innerHTML = '';
  
  let filtered = [];
  
  if (viewingFinishedOnly) {
    filtered = episodes.filter(e => e.status === 'finished');
  } else if (activeFilterId) {
    filtered = episodes.filter(e => e.podcastId === activeFilterId);
  } else {
    filtered = episodes.filter(e => e.status === 'new');
  }

  filtered.sort((a, b) => new Date(b.date) - new Date(a.date));
  episodeCount.textContent = `${filtered.length} episodes`;

  filtered.forEach(ep => {
    const isCurrent = ep.id === currentPlayingEpId;
    const isPlaying = isCurrent && !audioElement.paused;
    const isFinished = ep.status === 'finished';

    const tr = document.createElement('tr');
    tr.className = `${isCurrent ? 'playing' : ''} ${isFinished ? 'finished-row' : ''}`;

    const cleanDesc = ep.description ? ep.description.replace(/<[^>]*>/g, '') : 'No description available.';

    tr.innerHTML = `
      <td><img src="${ep.artwork}" class="ep-art clickable-art" alt="art" title="Click to play"></td>
      <td>
        <div class="ep-info">
          <span class="ep-title">${ep.title} ${isFinished ? '<span class="finished-badge">Finished</span>' : ''}</span>
          <span class="ep-show clickable-show" title="Filter by ${ep.podcastTitle}">${ep.podcastTitle}</span>
        </div>
      </td>
      <td>
        <div class="ep-desc-snippet" title="${cleanDesc}">${cleanDesc}</div>
      </td>
      <td>${ep.date}</td>
      <td>${formatDuration(ep.lengthMinutes)}</td>
      <td style="text-align: right; white-space: nowrap;">
        <button class="btn-play-sm" data-id="${ep.id}" title="${isPlaying ? 'Pause' : 'Play'}">
          ${isPlaying ? '⏸' : '▶'}
        </button>
        <button class="btn-status-toggle ${isFinished ? 'btn-undo' : 'btn-done'}" data-id="${ep.id}" title="${isFinished ? 'Mark as New' : 'Mark as Finished'}">
          ${isFinished ? '↩' : '✔'}
        </button>
      </td>
    `;

    tr.querySelector('.clickable-art').addEventListener('click', () => togglePlayEpisode(ep));
    tr.querySelector('.btn-play-sm').addEventListener('click', () => togglePlayEpisode(ep));
    tr.querySelector('.btn-status-toggle').addEventListener('click', () => toggleEpisodeStatus(ep.id));
    tr.querySelector('.clickable-show').addEventListener('click', () => setFilter(ep.podcastId));

    episodesBody.appendChild(tr);
  });
}

function formatDuration(mins) {
  if (!mins || isNaN(mins) || mins <= 0) return '--';
  if (mins < 60) return `${mins} mins`;
  const hours = Math.floor(mins / 60);
  const remainingMins = mins % 60;
  return remainingMins > 0 ? `${hours}h ${remainingMins}m` : `${hours}h`;
}

function toggleEpisodeStatus(epId) {
  const ep = episodes.find(e => e.id === epId);
  if (ep) {
    ep.status = ep.status === 'finished' ? 'new' : 'finished';
    saveToStorage();
    renderEpisodes();
  }
}

// BACKEND PROXY PARSER
async function addPodcastFromFeedUrl(feedUrl) {
  const serverUrl = `http://localhost:3000/api/parse-feed?url=${encodeURIComponent(feedUrl)}`;
  
  try {
    addRssBtn.textContent = "Fetching...";
    addRssBtn.disabled = true;

    const response = await fetch(serverUrl);
    const data = await response.json();

    if (!data.success || !data.xml) {
      alert("Could not fetch the RSS feed via backend.");
      return;
    }

    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(data.xml, "text/xml");

    if (xmlDoc.querySelector("parsererror")) {
      alert("Failed to parse the RSS XML structure.");
      return;
    }

    const channel = xmlDoc.querySelector("channel");
    if (!channel) {
      alert("Invalid podcast feed format.");
      return;
    }

    const podcastId = `pod-${Date.now()}`;
    const title = channel.querySelector("title")?.textContent || "Untitled Podcast";
    const description = channel.querySelector("description")?.textContent || "Unknown Author";
    
    let artwork = "";
    const imageTag = channel.querySelector("image > url");
    const itunesImage = channel.getElementsByTagNameNS("http://www.itunes.com/dtds/podcast-1.0.dtd", "image")[0];
    
    if (imageTag) {
      artwork = imageTag.textContent;
    } else if (itunesImage) {
      artwork = itunesImage.getAttribute("href");
    }

    const newPodcast = {
      id: podcastId,
      title: title,
      author: description.substring(0, 40),
      artwork: artwork || "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=300&auto=format&fit=crop&q=80",
      feedUrl: feedUrl
    };

    const items = xmlDoc.querySelectorAll("item");
    const newEpisodes = [];

    items.forEach((item, index) => {
      if (index > 50) return;

      const epTitle = item.querySelector("title")?.textContent || "Untitled Episode";
      
      const getTagText = (tagName) => {
        let el = item.querySelector(tagName);
        if (!el) {
          const allEls = item.getElementsByTagName('*');
          for (let e of allEls) {
            if (e.localName.toLowerCase() === tagName.toLowerCase()) {
              el = e;
              break;
            }
          }
        }
        if (!el) return "";
        
        if (el.childNodes && el.childNodes.length > 0) {
          for (let child of el.childNodes) {
            if (child.nodeType === Node.CDATA_SECTION_NODE || child.nodeType === Node.TEXT_NODE) {
              if (child.nodeValue && child.nodeValue.trim()) {
                return child.nodeValue.trim();
              }
            }
          }
        }
        return el.textContent ? el.textContent.trim() : "";
      };

      const epDesc = getTagText("description") || getTagText("summary") || getTagText("encoded") || getTagText("subtitle") || "";

      const pubDateText = item.querySelector("pubDate")?.textContent;
      const pubDate = pubDateText ? new Date(pubDateText).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : "Recent";
      
      const enclosure = item.querySelector("enclosure");
      let audioUrl = enclosure ? enclosure.getAttribute("url") : "";
      
      const itunesDuration = item.getElementsByTagNameNS("http://www.itunes.com/dtds/podcast-1.0.dtd", "duration")[0];
      let durationMins = 30;
      
      if (itunesDuration && itunesDuration.textContent) {
        const durText = itunesDuration.textContent.trim();
        if (!isNaN(durText)) {
          durationMins = Math.round(parseInt(durText) / 60);
        } else if (durText.includes(":")) {
          const parts = durText.split(":").map(p => parseInt(p) || 0);
          if (parts.length === 3) {
            durationMins = parts[0] * 60 + parts[1] + Math.round(parts[2] / 60);
          } else if (parts.length === 2) {
            durationMins = parts[0] + Math.round(parts[1] / 60);
          }
        }
      } else if (enclosure && enclosure.getAttribute("length")) {
        durationMins = 0; 
      }

      let epArtwork = newPodcast.artwork;
      const epItunesImage = item.getElementsByTagNameNS("http://www.itunes.com/dtds/podcast-1.0.dtd", "image")[0];
      if (epItunesImage) {
        epArtwork = epItunesImage.getAttribute("href");
      }

      if (audioUrl) {
        newEpisodes.push({
          id: `ep-${podcastId}-${index}`,
          podcastId: podcastId,
          podcastTitle: newPodcast.title,
          title: epTitle,
          description: epDesc,
          artwork: epArtwork,
          date: pubDate,
          lengthMinutes: durationMins,
          audioUrl: audioUrl,
          status: 'new'
        });
      }
    });

    podcasts.unshift(newPodcast);
    episodes.push(...newEpisodes);
    saveToStorage();

    renderPodcasts();
    renderEpisodes();
    
    rssInput.value = '';
    if (addModal) addModal.classList.add('hidden');
  } catch (err) {
    console.error("Backend fetch error:", err);
    alert("Could not connect to local backend server. Make sure it's running!");
  } finally {
    addRssBtn.textContent = "Add Feed";
    addRssBtn.disabled = false;
  }
}

// LOGIC & CONTROLS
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
  renderPodcasts();
  renderEpisodes();
}

function toggleFinishedView() {
  viewingFinishedOnly = !viewingFinishedOnly;
  activeFilterId = null;
  filterTag.classList.add('hidden');

  if (viewingFinishedOnly) {
    filterName.textContent = 'Finished Episodes';
    filterTag.classList.remove('hidden');
    showFinishedBtn.classList.add('active-filter-btn');
  } else {
    showFinishedBtn.classList.remove('active-filter-btn');
  }

  renderPodcasts();
  renderEpisodes();
}

function deletePodcast(id) {
  podcasts = podcasts.filter(p => p.id !== id);
  episodes = episodes.filter(e => e.podcastId !== id);
  if (activeFilterId === id) setFilter(null);
  saveToStorage();
  renderPodcasts();
  renderEpisodes();
}

function togglePlayEpisode(ep) {
  if (currentPlayingEpId === ep.id) {
    if (audioElement.paused) {
      audioElement.play();
    } else {
      audioElement.pause();
    }
  } else {
    currentPlayingEpId = ep.id;
    audioElement.src = ep.audioUrl;
    audioElement.playbackRate = speedOptions[currentSpeedIndex];
    audioElement.play().catch(e => console.error("Playback error:", e));

    playerTitle.textContent = ep.title;
    playerShow.textContent = ep.podcastTitle;
    playerArt.src = ep.artwork;
  }
  renderEpisodes();
}

// AUDIO EVENT LISTENERS
function setupAudioListeners() {
  audioElement.addEventListener('play', () => {
    playIcon.innerHTML = '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>';
    renderEpisodes();
  });

  audioElement.addEventListener('pause', () => {
    playIcon.innerHTML = '<polygon points="5,3 19,12 5,21"/>';
    renderEpisodes();
  });

  audioElement.addEventListener('ended', () => {
    if (currentPlayingEpId) {
      const ep = episodes.find(e => e.id === currentPlayingEpId);
      if (ep && ep.status === 'new') {
        ep.status = 'finished';
        saveToStorage();
        renderEpisodes();
      }
    }
  });

  audioElement.addEventListener('loadedmetadata', () => {
    if (!isNaN(audioElement.duration) && currentPlayingEpId) {
      const exactMins = Math.round(audioElement.duration / 60);
      const ep = episodes.find(e => e.id === currentPlayingEpId);
      if (ep && ep.lengthMinutes !== exactMins) {
        ep.lengthMinutes = exactMins;
        saveToStorage();
        renderEpisodes();
      }
    }
  });

  audioElement.addEventListener('timeupdate', () => {
    if (!isNaN(audioElement.duration)) {
      const progressPercent = (audioElement.currentTime / audioElement.duration) * 100;
      progressBar.value = progressPercent;
      currentTimeEl.textContent = formatTime(audioElement.currentTime);
      totalTimeEl.textContent = formatTime(audioElement.duration);
    }
  });

  progressBar.addEventListener('input', (e) => {
    if (!isNaN(audioElement.duration)) {
      const targetTime = (e.target.value / 100) * audioElement.duration;
      audioElement.currentTime = targetTime;
    }
  });

  volumeBar.addEventListener('input', (e) => {
    audioElement.volume = e.target.value / 100;
  });
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}


// EVENT LISTENERS SETUP
function setupEventListeners() {
  if (showFinishedBtn) {
    showFinishedBtn.addEventListener('click', toggleFinishedView);
  }

  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => refreshAllFeeds(false));
  }

  clearFilterBtn.addEventListener('click', () => {
    activeFilterId = null;
    viewingFinishedOnly = false;
    filterTag.classList.add('hidden');
    if (showFinishedBtn) showFinishedBtn.classList.remove('active-filter-btn');
    renderPodcasts();
    renderEpisodes();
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
      renderPodcasts();
    });
  }

  if (importBtn && importFileInput) {
    importBtn.addEventListener('click', () => importFileInput.click());
    importFileInput.addEventListener('change', importData);
  }
}

// EXPORT & IMPORT DATA LOGIC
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
        saveToStorage();
        renderPodcasts();
        renderEpisodes();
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

// EXPORT & IMPORT DATA LOGIC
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
        saveToStorage();
        renderPodcasts();
        renderEpisodes();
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

// EXPORT & IMPORT DATA LOGIC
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
        saveToStorage();
        renderPodcasts();
        renderEpisodes();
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

// REFRESH ALL FEEDS LOGIC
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
      const serverUrl = `http://localhost:3000/api/parse-feed?url=${encodeURIComponent(pod.feedUrl)}`;
      const response = await fetch(serverUrl);
      const data = await response.json();

      if (!data.success || !data.xml) continue;

      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(data.xml, "text/xml");
      if (xmlDoc.querySelector("parsererror")) continue;

      const items = xmlDoc.querySelectorAll("item");
      
      items.forEach((item, index) => {
        if (index > 50) return;

        const epTitle = item.querySelector("title")?.textContent || "Untitled Episode";
        
        const getTagText = (tagName) => {
          let el = item.querySelector(tagName);
          if (!el) {
            const allEls = item.getElementsByTagName('*');
            for (let e of allEls) {
              if (e.localName.toLowerCase() === tagName.toLowerCase()) {
                el = e;
                break;
              }
            }
          }
          if (!el) return "";
          if (el.childNodes && el.childNodes.length > 0) {
            for (let child of el.childNodes) {
              if (child.nodeType === Node.CDATA_SECTION_NODE || child.nodeType === Node.TEXT_NODE) {
                if (child.nodeValue && child.nodeValue.trim()) {
                  return child.nodeValue.trim();
                }
              }
            }
          }
          return el.textContent ? el.textContent.trim() : "";
        };

        const epDesc = getTagText("description") || getTagText("summary") || getTagText("encoded") || getTagText("subtitle") || "";
        const pubDateText = item.querySelector("pubDate")?.textContent;
        const pubDate = pubDateText ? new Date(pubDateText).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : "Recent";
        
        const enclosure = item.querySelector("enclosure");
        let audioUrl = enclosure ? enclosure.getAttribute("url") : "";
        
        const itunesDuration = item.getElementsByTagNameNS("http://www.itunes.com/dtds/podcast-1.0.dtd", "duration")[0];
        let durationMins = 30;
        
        if (itunesDuration && itunesDuration.textContent) {
          const durText = itunesDuration.textContent.trim();
          if (!isNaN(durText)) {
            durationMins = Math.round(parseInt(durText) / 60);
          } else if (durText.includes(":")) {
            const parts = durText.split(":").map(p => parseInt(p) || 0);
            if (parts.length === 3) {
              durationMins = parts[0] * 60 + parts[1] + Math.round(parts[2] / 60);
            } else if (parts.length === 2) {
              durationMins = parts[0] + Math.round(parts[1] / 60);
            }
          }
        }

        let epArtwork = pod.artwork;
        const epItunesImage = item.getElementsByTagNameNS("http://www.itunes.com/dtds/podcast-1.0.dtd", "image")[0];
        if (epItunesImage) {
          epArtwork = epItunesImage.getAttribute("href");
        }

        if (audioUrl) {
          // Check if this episode URL already exists in storage
          const existingEp = episodes.find(e => e.audioUrl === audioUrl);
          if (!existingEp) {
            episodes.push({
              id: `ep-${pod.id}-${Date.now()}-${index}`,
              podcastId: pod.id,
              podcastTitle: pod.title,
              title: epTitle,
              description: epDesc,
              artwork: epArtwork,
              date: pubDate,
              lengthMinutes: durationMins,
              audioUrl: audioUrl,
              status: 'new'
            });
            newEpisodesAdded++;
          }
        }
      });
    } catch (err) {
      console.error(`Background fetch error for feed ${pod.title}:`, err);
    }
  }

  saveToStorage();
  renderPodcasts();
  renderEpisodes();

  if (!isAutomatic && refreshBtn) {
    refreshBtn.textContent = "Refresh Feeds";
    refreshBtn.disabled = false;
    alert(`Refresh complete! Found ${newEpisodesAdded} new episodes.`);
  }
}