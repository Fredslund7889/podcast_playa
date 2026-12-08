// db.js
// Configures the PostgreSQL connection pool and ensures user-scoped
// podcasts and episodes tables exist on startup.

import pg from 'pg';

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('Warning: DATABASE_URL is not set.');
}

// Enable SSL for Railway / remote Postgres while allowing local dev without SSL
const useSsl =
  process.env.NODE_ENV === 'production' ||
  (connectionString && !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1'));

export const pool = new Pool({
  connectionString,
  ssl: useSsl ? { rejectUnauthorized: false } : false
});

/**
 * Ensures the podcasts and episodes tables and user_id indexes exist.
 */
export async function initDb() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS podcasts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        author TEXT,
        artwork TEXT,
        feed_url TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (user_id, feed_url)
      );

      CREATE TABLE IF NOT EXISTS episodes (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        podcast_id TEXT NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
        podcast_title TEXT,
        title TEXT NOT NULL,
        description TEXT,
        artwork TEXT,
        pub_date TEXT,
        length_minutes INTEGER DEFAULT 0,
        audio_url TEXT NOT NULL,
        status TEXT DEFAULT 'new',
        last_position INTEGER DEFAULT 0,
        is_favorite BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (user_id, audio_url)
      );

      CREATE INDEX IF NOT EXISTS idx_podcasts_user_id ON podcasts(user_id);
      CREATE INDEX IF NOT EXISTS idx_episodes_user_id ON episodes(user_id);
    `);

    console.log('PostgreSQL tables ready');
  } finally {
    client.release();
  }
}