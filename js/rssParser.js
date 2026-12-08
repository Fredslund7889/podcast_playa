// js/rssParser.js
// Fetches podcast RSS XML via the backend proxy and normalizes podcast + episode objects.

const DEFAULT_PODCAST_ARTWORK =
  'https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=300&auto=format&fit=crop&q=80';

/**
 * Parses an RSS feed URL into normalized podcast and episode records (up to 51 items).
 */
export async function parseFeedUrl(feedUrl) {
  const serverUrl = `/api/parse-feed?url=${encodeURIComponent(feedUrl)}`;
  const response = await fetch(serverUrl);
  const data = await response.json();

  if (!data.success || !data.xml) {
    throw new Error('Could not fetch the RSS feed via backend.');
  }

  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(data.xml, 'text/xml');

  if (xmlDoc.querySelector('parsererror')) {
    throw new Error('Failed to parse the RSS XML structure.');
  }

  const channel = xmlDoc.querySelector('channel');
  if (!channel) {
    throw new Error('Invalid podcast feed format.');
  }

  const podcastId = `pod-${Date.now()}`;
  const title = channel.querySelector('title')?.textContent || 'Untitled Podcast';
  const description = channel.querySelector('description')?.textContent || 'Unknown Author';

  let artwork = '';
  const imageTag = channel.querySelector('image > url');
  const itunesImage = channel.getElementsByTagNameNS('http://www.itunes.com/dtds/podcast-1.0.dtd', 'image')[0];

  if (imageTag) {
    artwork = imageTag.textContent;
  } else if (itunesImage) {
    artwork = itunesImage.getAttribute('href');
  }

  const newPodcast = {
    id: podcastId,
    title,
    author: description.substring(0, 40),
    artwork: artwork || DEFAULT_PODCAST_ARTWORK,
    feedUrl
  };

  const items = xmlDoc.querySelectorAll('item');
  const newEpisodes = [];

  items.forEach((item, index) => {
    if (index > 50) return;

    const epTitle = item.querySelector('title')?.textContent || 'Untitled Episode';

    // Resolves standard, CDATA, and namespaced tags (such as content:encoded) case-insensitively
    const getTagText = (tagName) => {
      let el = item.querySelector(tagName);
      if (!el) {
        const allEls = item.getElementsByTagName('*');
        for (const e of allEls) {
          if (e.localName.toLowerCase() === tagName.toLowerCase()) {
            el = e;
            break;
          }
        }
      }
      if (!el) return '';

      if (el.childNodes && el.childNodes.length > 0) {
        for (const child of el.childNodes) {
          if (child.nodeType === Node.CDATA_SECTION_NODE || child.nodeType === Node.TEXT_NODE) {
            if (child.nodeValue && child.nodeValue.trim()) {
              return child.nodeValue.trim();
            }
          }
        }
      }
      return el.textContent ? el.textContent.trim() : '';
    };

    const epDesc =
      getTagText('description') ||
      getTagText('summary') ||
      getTagText('encoded') ||
      getTagText('subtitle') ||
      '';

    const pubDateText = item.querySelector('pubDate')?.textContent;
    const pubDate = pubDateText
      ? new Date(pubDateText).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : 'Recent';

    const enclosure = item.querySelector('enclosure');
    const audioUrl = enclosure ? enclosure.getAttribute('url') : '';

    // Supports duration in seconds ("3600") or colon format ("HH:MM:SS" / "MM:SS")
    const itunesDuration = item.getElementsByTagNameNS('http://www.itunes.com/dtds/podcast-1.0.dtd', 'duration')[0];
    let durationMins = 30;

    if (itunesDuration && itunesDuration.textContent) {
      const durText = itunesDuration.textContent.trim();
      if (!isNaN(durText)) {
        durationMins = Math.round(parseInt(durText, 10) / 60);
      } else if (durText.includes(':')) {
        const parts = durText.split(':').map((p) => parseInt(p, 10) || 0);
        if (parts.length === 3) {
          durationMins = parts[0] * 60 + parts[1] + Math.round(parts[2] / 60);
        } else if (parts.length === 2) {
          durationMins = parts[0] + Math.round(parts[1] / 60);
        }
      }
    }

    let epArtwork = newPodcast.artwork;
    const epItunesImage = item.getElementsByTagNameNS('http://www.itunes.com/dtds/podcast-1.0.dtd', 'image')[0];
    if (epItunesImage) {
      epArtwork = epItunesImage.getAttribute('href');
    }

    if (audioUrl) {
      newEpisodes.push({
        id: `ep-${podcastId}-${index}`,
        podcastId,
        podcastTitle: newPodcast.title,
        title: epTitle,
        description: epDesc,
        artwork: epArtwork,
        date: pubDate,
        lengthMinutes: durationMins,
        audioUrl,
        status: 'new',
        lastPosition: 0
      });
    }
  });

  return { newPodcast, newEpisodes };
}