import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, initDb } from './db.js';
import { clerkMiddleware, getAuth } from '@clerk/express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '100mb' }));
app.use(express.static(__dirname));
app.use(clerkMiddleware());

/**
 * Enforces an authenticated Clerk session and attaches req.userId.
 */
function requireUser(req, res, next) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Sign in required' });
  }
  req.userId = userId;
  next();
}

/**
 * Prefixes record IDs with `${userId}_` so primary/foreign keys remain unique per user.
 */
function scopeId(userId, id) {
  if (!id) return id;
  const prefix = `${userId}_`;
  return String(id).startsWith(prefix) ? String(id) : `${prefix}${id}`;
}

// Public config for frontend Clerk initialization
app.get('/api/config', (req, res) => {
  res.json({
    publishableKey: process.env.CLERK_PUBLISHABLE_KEY || ''
  });
});

// Fetches both podcasts and episodes formatted for the frontend, scoped to userId
async function getLibraryData(userId) {
  const [podsRes, epsRes] = await Promise.all([
    pool.query(
      `
      SELECT
        id,
        title,
        author,
        artwork,
        feed_url AS "feedUrl"
      FROM podcasts
      WHERE user_id = $1
      ORDER BY created_at DESC
      `,
      [userId]
    ),
    pool.query(
      `
      SELECT
        id,
        podcast_id AS "podcastId",
        podcast_title AS "podcastTitle",
        title,
        description,
        artwork,
        pub_date AS "date",
        length_minutes AS "lengthMinutes",
        audio_url AS "audioUrl",
        status,
        last_position AS "lastPosition",
        is_favorite AS "isFavorite"
      FROM episodes
      WHERE user_id = $1
      ORDER BY created_at DESC
      `,
      [userId]
    )
  ]);

  return {
    podcasts: podsRes.rows,
    episodes: epsRes.rows
  };
}

// Proxies RSS XML fetches to avoid browser CORS restrictions
app.get('/api/parse-feed', requireUser, async (req, res) => {
  const feedUrl = req.query.url;
  if (!feedUrl) {
    return res.status(400).json({ error: 'Missing feed URL' });
  }

  try {
    const response = await fetch(feedUrl, {
      headers: {
        'User-Agent': 'PodFlow/1.0 (+https://podcastplaya-production.up.railway.app)'
      }
    });

    if (!response.ok) {
      return res.status(502).json({ error: `Feed responded with status ${response.status}` });
    }

    const xmlText = await response.text();
    res.json({ success: true, xml: xmlText });
  } catch (err) {
    console.error('Server fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch feed from server' });
  }
});

// Loads all podcasts and episodes for the signed-in user
app.get('/api/library', requireUser, async (req, res) => {
  try {
    const library = await getLibraryData(req.userId);
    res.json(library);
  } catch (err) {
    console.error('GET /api/library error:', err);
    res.status(500).json({ error: 'Failed to load library from database' });
  }
});

// Saves a newly parsed podcast and its episodes atomically for the signed-in user
app.post('/api/podcasts', requireUser, async (req, res) => {
  const { podcast, episodes = [] } = req.body;

  if (!podcast || !podcast.id || !podcast.title || !podcast.feedUrl) {
    return res.status(400).json({ error: 'Invalid podcast payload' });
  }

  const scopedPodcastId = scopeId(req.userId, podcast.id);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `
      INSERT INTO podcasts (id, user_id, title, author, artwork, feed_url)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (user_id, feed_url) DO UPDATE SET
        title = EXCLUDED.title,
        author = EXCLUDED.author,
        artwork = EXCLUDED.artwork
      `,
      [scopedPodcastId, req.userId, podcast.title, podcast.author || '', podcast.artwork || '', podcast.feedUrl]
    );

    for (const ep of episodes) {
      if (!ep || !ep.audioUrl || !ep.title) continue;

      const scopedEpId = scopeId(req.userId, ep.id);
      const scopedEpPodId = scopeId(req.userId, ep.podcastId || podcast.id);

      await client.query(
        `
        INSERT INTO episodes (
          id, user_id, podcast_id, podcast_title, title, description,
          artwork, pub_date, length_minutes, audio_url,
          status, last_position, is_favorite
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        ON CONFLICT (user_id, audio_url) DO NOTHING
        `,
        [
          scopedEpId,
          req.userId,
          scopedEpPodId,
          ep.podcastTitle || podcast.title,
          ep.title,
          ep.description || '',
          ep.artwork || podcast.artwork || '',
          ep.date || '',
          Number.isFinite(Number(ep.lengthMinutes)) ? Number(ep.lengthMinutes) : 0,
          ep.audioUrl,
          ep.status || 'new',
          Number.isFinite(Number(ep.lastPosition)) ? Number(ep.lastPosition) : 0,
          Boolean(ep.isFavorite)
        ]
      );
    }

    await client.query('COMMIT');
    const library = await getLibraryData(req.userId);
    res.status(201).json(library);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/podcasts error:', err);
    res.status(500).json({ error: 'Failed to save podcast to database' });
  } finally {
    client.release();
  }
});

// Inserts newly fetched episodes from a feed refresh without overwriting user state
app.post('/api/feeds/refresh', requireUser, async (req, res) => {
  const { episodes = [] } = req.body;

  if (!Array.isArray(episodes)) {
    return res.status(400).json({ error: 'Episodes must be an array' });
  }

  const client = await pool.connect();
  let insertedCount = 0;

  try {
    await client.query('BEGIN');

    for (const ep of episodes) {
      if (!ep || !ep.podcastId || !ep.audioUrl || !ep.title) continue;

      const scopedEpId = scopeId(req.userId, ep.id);
      const scopedEpPodId = scopeId(req.userId, ep.podcastId);

      const result = await client.query(
        `
        INSERT INTO episodes (
          id, user_id, podcast_id, podcast_title, title, description,
          artwork, pub_date, length_minutes, audio_url,
          status, last_position, is_favorite
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'new', 0, FALSE)
        ON CONFLICT (user_id, audio_url) DO NOTHING
        `,
        [
          scopedEpId,
          req.userId,
          scopedEpPodId,
          ep.podcastTitle || '',
          ep.title,
          ep.description || '',
          ep.artwork || '',
          ep.date || '',
          Number.isFinite(Number(ep.lengthMinutes)) ? Number(ep.lengthMinutes) : 0,
          ep.audioUrl
        ]
      );

      insertedCount += result.rowCount || 0;
    }

    await client.query('COMMIT');
    const library = await getLibraryData(req.userId);
    res.json({ insertedCount, ...library });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/feeds/refresh error:', err);
    res.status(500).json({ error: 'Failed to refresh episodes in database' });
  } finally {
    client.release();
  }
});

// Updates episode status, favorite flag, playback position, or duration for the signed-in user
app.patch('/api/episodes/:id', requireUser, async (req, res) => {
  const { id } = req.params;
  const scopedId = scopeId(req.userId, id);
  const { status, isFavorite, lastPosition, lengthMinutes } = req.body;

  const updates = [];
  const values = [];
  let idx = 1;

  if (status !== undefined) {
    updates.push(`status = $${idx++}`);
    values.push(status);
  }
  if (isFavorite !== undefined) {
    updates.push(`is_favorite = $${idx++}`);
    values.push(Boolean(isFavorite));
  }
  if (lastPosition !== undefined) {
    updates.push(`last_position = $${idx++}`);
    values.push(Math.max(0, Math.floor(Number(lastPosition) || 0)));
  }
  if (lengthMinutes !== undefined) {
    updates.push(`length_minutes = $${idx++}`);
    values.push(Math.max(0, Math.round(Number(lengthMinutes) || 0)));
  }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'No valid fields provided to update' });
  }

  values.push(scopedId, req.userId);

  try {
    const result = await pool.query(
      `UPDATE episodes SET ${updates.join(', ')} WHERE id = $${idx} AND user_id = $${idx + 1} RETURNING id`,
      values
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Episode not found' });
    }

    res.json({ success: true, id: scopedId });
  } catch (err) {
    console.error('PATCH /api/episodes/:id error:', err);
    res.status(500).json({ error: 'Failed to update episode' });
  }
});

// Deletes a podcast owned by the signed-in user (cascades to its episodes)
app.delete('/api/podcasts/:id', requireUser, async (req, res) => {
  const { id } = req.params;
  const scopedId = scopeId(req.userId, id);

  try {
    const result = await pool.query(
      'DELETE FROM podcasts WHERE id = $1 AND user_id = $2',
      [scopedId, req.userId]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Podcast not found' });
    }
    res.json({ success: true, id: scopedId });
  } catch (err) {
    console.error('DELETE /api/podcasts/:id error:', err);
    res.status(500).json({ error: 'Failed to delete podcast' });
  }
});

initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`PodFlow running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });