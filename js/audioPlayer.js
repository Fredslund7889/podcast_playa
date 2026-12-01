export function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function formatDuration(mins) {
  if (!mins || isNaN(mins) || mins <= 0) return '--';
  if (mins < 60) return `${mins} mins`;
  const hours = Math.floor(mins / 60);
  const remainingMins = mins % 60;
  return remainingMins > 0 ? `${hours}h ${remainingMins}m` : `${hours}h`;
}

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