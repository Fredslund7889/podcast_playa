export function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function formatDuration(mins) {
  if (mins === null || mins === undefined || isNaN(mins) || mins < 0) return '--:--';
  const totalMins = Math.round(Number(mins));
  const hours = Math.floor(totalMins / 60);
  const remainingMins = totalMins % 60;
  return `${hours}:${remainingMins < 10 ? '0' : ''}${remainingMins}`;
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
    const current = audioElement.currentTime || 0;
    audioElement.currentTime = Math.max(0, current - skipOffset);
  });

  navigator.mediaSession.setActionHandler('seekforward', (details) => {
    const skipOffset = details.seekOffset || 30;
    const current = audioElement.currentTime || 0;
    const duration = Number.isFinite(audioElement.duration) && audioElement.duration > 0
      ? audioElement.duration
      : Infinity;
    audioElement.currentTime = Math.min(duration, current + skipOffset);
  });

  navigator.mediaSession.setActionHandler('seekto', (details) => {
    if (details.seekTime !== undefined) {
      audioElement.currentTime = details.seekTime;
    }
  });

  if ('setPositionState' in navigator.mediaSession && Number.isFinite(audioElement.duration) && audioElement.duration > 0) {
  navigator.mediaSession.setPositionState({
    duration: audioElement.duration,
    playbackRate: audioElement.playbackRate || 1,
    position: Math.min(audioElement.currentTime || 0, audioElement.duration)
  });
}
}