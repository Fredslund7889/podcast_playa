// js/ui.js
// Renders the subscribed podcasts sidebar and filtered episode table.

import { formatDuration } from './audioPlayer.js';

const DEFAULT_ARTWORK =
  'https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=300&auto=format&fit=crop&q=80';

/**
 * Renders podcast cards or sorted list rows in the sidebar.
 */
export function renderPodcasts(podcasts, activeFilterId, isPodcastListView, onSelectPodcast, onDeletePodcast) {
  const podcastGrid = document.getElementById('podcast-grid');
  const podcastCount = document.getElementById('podcast-count');
  const toggleViewBtn = document.getElementById('toggle-view-btn');

  podcastGrid.innerHTML = '';
  podcastCount.textContent = podcasts.length;

  const displayPodcasts = [...podcasts];

  if (isPodcastListView) {
    displayPodcasts.sort((a, b) => a.title.localeCompare(b.title));
    podcastGrid.classList.add('list-view');
    if (toggleViewBtn) toggleViewBtn.textContent = '🖼️';
  } else {
    podcastGrid.classList.remove('list-view');
    if (toggleViewBtn) toggleViewBtn.textContent = '📋';
  }

  displayPodcasts.forEach((pod) => {
    const card = document.createElement('div');
    card.className = `podcast-card ${activeFilterId === pod.id ? 'active' : ''}`;
    card.innerHTML = `
      <div class="card-img-wrapper">
        <img src="${pod.artwork || DEFAULT_ARTWORK}" alt="${pod.title}">
        <button class="card-delete-btn" data-id="${pod.id}" title="Remove Podcast">&times;</button>
      </div>
      <div class="card-title">${pod.title}</div>
      <div class="card-author">${pod.author || 'Podcast'}</div>
      ${isPodcastListView ? `<button class="card-delete-btn list-delete-btn" data-id="${pod.id}" title="Remove Podcast">&times;</button>` : ''}
    `;

    card.addEventListener('click', (e) => {
      if (e.target.classList.contains('card-delete-btn')) {
        e.stopPropagation();
        onDeletePodcast(pod.id);
      } else {
        onSelectPodcast(pod.id);
      }
    });

    podcastGrid.appendChild(card);
  });
}

/**
 * Filters and renders episodes according to active view mode (favorites, finished,
 * selected podcast, or default 'new' inbox).
 */
export function renderEpisodes(
  episodes,
  activeFilterId,
  viewingFinishedOnly,
  viewingFavoritesOnly,
  currentPlayingEpId,
  audioElement,
  callbacks
) {
  const episodesBody = document.getElementById('episodes-body');
  const episodeCount = document.getElementById('episode-count');

  episodesBody.innerHTML = '';

  let filtered = [];

  if (viewingFavoritesOnly) {
    filtered = episodes.filter((e) => e.isFavorite);
  } else if (viewingFinishedOnly) {
    filtered = episodes.filter((e) => e.status === 'finished');
  } else if (activeFilterId) {
    filtered = episodes.filter((e) => e.podcastId === activeFilterId);
  } else {
    filtered = episodes.filter((e) => e.status === 'new');
  }

  filtered.sort((a, b) => new Date(b.date) - new Date(a.date));
  episodeCount.textContent = `${filtered.length} episodes`;

  filtered.forEach((ep) => {
    const isCurrent = ep.id === currentPlayingEpId;
    const isPlaying = isCurrent && !audioElement.paused;
    const isFinished = ep.status === 'finished';
    const isFavorite = ep.isFavorite;

    const tr = document.createElement('tr');
    tr.className = `${isCurrent ? 'playing' : ''} ${isFinished ? 'finished-row' : ''}`;

    // Strip HTML tags for safe plain-text description snippets
    const cleanDesc = ep.description ? ep.description.replace(/<[^>]*>/g, '') : 'No description available.';

    let progressPercent = 0;
    if (isFinished) {
      progressPercent = 100;
    } else if (ep.lastPosition && ep.lengthMinutes > 0) {
      const totalSeconds = ep.lengthMinutes * 60;
      progressPercent = Math.min(100, Math.round((ep.lastPosition / totalSeconds) * 100));
    }

    const progressBarHtml =
      progressPercent > 0 && !isFinished
        ? `
      <div class="ep-progress-container" title="${progressPercent}% listened">
        <div class="ep-progress-bar" style="width: ${progressPercent}%;"></div>
      </div>
    `
        : '';

    tr.innerHTML = `
      <td><img src="${ep.artwork}" class="ep-art clickable-art" alt="art" title="Click to play"></td>
      <td>
        <div class="ep-info">
          <span class="ep-title">${ep.title} ${isFinished ? '<span class="finished-badge">Finished</span>' : ''}</span>
          <span class="ep-show clickable-show" title="Filter by ${ep.podcastTitle}">${ep.podcastTitle}</span>
          ${progressBarHtml}
        </div>
      </td>
      <td>
        <div class="ep-desc-snippet" title="${cleanDesc}">${cleanDesc}</div>
      </td>
      <td class="col-date">${ep.date}</td>
      <td class="col-length">${formatDuration(ep.lengthMinutes)}</td>
      <td class="col-action">
        <div class="ep-action-group">
          <div class="ep-action-buttons">
            <button class="btn-favorite-toggle ${isFavorite ? 'active-fav' : ''}" data-id="${ep.id}" title="${isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}">
              ${isFavorite ? '★' : '☆'}
            </button>
            <button class="btn-play-sm" data-id="${ep.id}" title="${isPlaying ? 'Pause' : 'Play'}">
              ${isPlaying ? '⏸' : '▶'}
            </button>
            <button class="btn-status-toggle ${isFinished ? 'btn-undo' : 'btn-done'}" data-id="${ep.id}" title="${isFinished ? 'Mark as New' : 'Mark as Finished'}">
              ${isFinished ? '↩' : '✔'}
            </button>
          </div>
          <span class="mobile-ep-length">${formatDuration(ep.lengthMinutes)}</span>
        </div>
      </td>
    `;

    tr.querySelector('.clickable-art').addEventListener('click', () => callbacks.onPlay(ep));
    tr.querySelector('.btn-play-sm').addEventListener('click', () => callbacks.onPlay(ep));
    tr.querySelector('.btn-status-toggle').addEventListener('click', () => callbacks.onToggleStatus(ep.id));
    tr.querySelector('.btn-favorite-toggle').addEventListener('click', () => callbacks.onToggleFavorite(ep.id));
    tr.querySelector('.clickable-show').addEventListener('click', () => callbacks.onFilterShow(ep.podcastId));

    episodesBody.appendChild(tr);
  });
}