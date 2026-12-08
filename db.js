// db.js
// Configures the PostgreSQL connection pool and ensures per-user tables,
// constraints, and indexes exist on startup.

import pg from 'pg';

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('Warning: DATABASE_URL is not set.');
}

// Enable SSL for hosted/remote Postgres connections while allowing local dev without SSL
const useSsl =
  process.env.NODE_ENV === 'production' ||
  (connectionString && !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1'));

export const pool = new Pool({
  connectionString,
  ssl: useSsl ? { rejectUnauthorized: false } : false
});

/**
 * Initializes schema and idempotent migrations for user-scoped podcasts and episodes.
 */
export async function initDb() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS podcasts (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        title TEXT NOT NULL,
        author TEXT,
        artwork TEXT,
        feed_url TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (user_id, feed_url)
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS episodes (
        id TEXT PRIMARY KEY,
        user_id TEXT,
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
    `);

    // Migrate pre-auth tables so different users can subscribe to the same feed/episode
    await client.query(`
      ALTER TABLE podcasts ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE episodes ADD COLUMN IF NOT EXISTS user_id TEXT;

      ALTER TABLE podcasts DROP CONSTRAINT IF EXISTS podcasts_feed_url_key;
      ALTER TABLE episodes DROP CONSTRAINT IF EXISTS episodes_audio_url_key;
    `);

    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'podcasts_user_id_feed_url_key'
        ) THEN
          ALTER TABLE podcasts ADD CONSTRAINT podcasts_user_id_feed_url_key UNIQUE (user_id, feed_url);
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'episodes_user_id_audio_url_key'
        ) THEN
          ALTER TABLE episodes ADD CONSTRAINT episodes_user_id_audio_url_key UNIQUE (user_id, audio_url);
        END IF;
      END $$;
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_podcasts_user_id ON podcasts(user_id);
      CREATE INDEX IF NOT EXISTS idx_episodes_user_id ON episodes(user_id);
    `);

    console.log('PostgreSQL tables ready (podcasts, episodes with user_id scoping)');
  } finally {
    client.release();
  }
}