import pg from 'pg';

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('Warning: DATABASE_URL is not set.');
}

const useSsl =
  process.env.NODE_ENV === 'production' ||
  (connectionString && !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1'));

export const pool = new Pool({
  connectionString,
  ssl: useSsl ? { rejectUnauthorized: false } : false
});

export async function initDb() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS podcasts (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        author TEXT,
        artwork TEXT,
        feed_url TEXT UNIQUE NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS episodes (
        id TEXT PRIMARY KEY,
        podcast_id TEXT NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
        podcast_title TEXT,
        title TEXT NOT NULL,
        description TEXT,
        artwork TEXT,
        pub_date TEXT,
        length_minutes INTEGER DEFAULT 0,
        audio_url TEXT UNIQUE NOT NULL,
        status TEXT DEFAULT 'new',
        last_position INTEGER DEFAULT 0,
        is_favorite BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    console.log('PostgreSQL tables ready (podcasts, episodes)');
  } finally {
    client.release();
  }
}