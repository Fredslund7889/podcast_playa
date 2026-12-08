// js/audioPlayer.js
// Formats playback times/durations and integrates with the browser Media Session API.

/**
 * Formats seconds into M:SS (e.g., 125 -> "2:05").
 */
export function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Formats a minute value into H:MM (e.g., 75 -> "1:15").
 */
export function formatDuration(mins) {
  if (mins === null || mins === undefined || isNaN(mins) || mins < 0) return '--:--';
  const totalMins = Math.round(Number(mins));
  const hours = Math.floor(totalMins / 60);
  const remainingMins = totalMins % 60;
  return `${hours}:${remainingMins < 10 ? '0' : ''}${remainingMins}`;
}

/**
 * Updates lock-screen / OS media controls for the active episode.
 */
export function updateMediaSession(episode, audioElement) {
  if (!('mediaSession' in navigator) || !episode) return;

  navigator.mediaSession.metadata = new MediaMetadata({
    title: episode.title || 'PodFlow Episode',
    artist: episode.podcastTitle || 'PodFlow',
    album: 'PodFlow',
    artwork: episode.artwork
      ? [{ src: episode.artwork, sizes: '512x512', type: 'image/png' }]
      : []
  });

  navigator.mediaSession.setActionHandler('play', () => {
    audioElement.play();
  });

  navigator.mediaSession.setActionHandler('pause', () => {
    audioElement.pause();
  });

  navigator.mediaSession.setActionHandler('seekbackward', (details) => {
    const skipOffset = details.seekOffset || 10;
    audioElement.currentTime = Math.max(audioElement.currentTime - skipOffset, 0);
  });

  navigator.mediaSession.setActionHandler('seekforward', (details) => {
    const skipOffset = details.seekOffset || 30;
    audioElement.currentTime = Math.min(audioElement.currentTime + skipOffset, audioElement.duration || 0);
  });

  navigator.mediaSession.setActionHandler('seekto', (details) => {
    if (details.seekTime !== undefined) {
      audioElement.currentTime = details.seekTime;
    }
  });
}