// js/storage.js
// Namespaces localStorage cache entries by active user ID to prevent cross-user data leaks.
export const STORAGE_KEY_PODCASTS = 'podflow_podcasts_v1';
export const STORAGE_KEY_EPISODES = 'podflow_episodes_v1';

let activeUserId = 'guest';

/**
 * Sets the active user scope used for localStorage keys (defaults to 'guest').
 */
export function setStorageUser(userId) {
  activeUserId = userId || 'guest';
}

function getScopedKey(baseKey) {
  return `${baseKey}_${activeUserId}`;
}

/**
 * Loads cached items for the current user, normalizing episode defaults.
 */
export function loadFromStorage(key, fallback) {
  const data = localStorage.getItem(getScopedKey(key));
  if (!data) return fallback;
  const parsed = JSON.parse(data);
  return parsed.map(ep => ({
    ...ep,
    status: ep.status || 'new',
    description: ep.description || '',
    lastPosition: ep.lastPosition || 0,
    isFavorite: !!ep.isFavorite // Sikrer at den er booleansikret
  }));
}

/**
 * Persists podcasts and episodes to the active user's localStorage cache.
 */
export function saveToStorage(podcasts, episodes) {
  localStorage.setItem(getScopedKey(STORAGE_KEY_PODCASTS), JSON.stringify(podcasts));
  localStorage.setItem(getScopedKey(STORAGE_KEY_EPISODES), JSON.stringify(episodes));
}

/**
 * Removes cached podcasts and episodes for the active user.
 */
export function clearUserStorage() {
  localStorage.removeItem(getScopedKey(STORAGE_KEY_PODCASTS));
  localStorage.removeItem(getScopedKey(STORAGE_KEY_EPISODES));
}