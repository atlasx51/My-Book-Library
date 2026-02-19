// server/db/migrate.js
// Run with: npm run db:migrate
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false });

const schema = `
  CREATE EXTENSION IF NOT EXISTS "pgcrypto";

  CREATE TABLE IF NOT EXISTS users (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username    VARCHAR(50)  UNIQUE NOT NULL,
    email       VARCHAR(255) UNIQUE NOT NULL,
    password    VARCHAR(255) NOT NULL,
    created_at  TIMESTAMPTZ  DEFAULT NOW(),
    updated_at  TIMESTAMPTZ  DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS books (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       VARCHAR(500) NOT NULL,
    author      VARCHAR(300) NOT NULL,
    genre       VARCHAR(100) NOT NULL DEFAULT 'Other',
    pages       INTEGER CHECK (pages > 0),
    summary     TEXT,
    rating      SMALLINT CHECK (rating BETWEEN 0 AND 5) DEFAULT 0,
    status      VARCHAR(20)  CHECK (status IN ('unread','reading','read')) DEFAULT 'unread',
    emoji       VARCHAR(10)  DEFAULT '📚',
    isbn        VARCHAR(20),
    cover_url   VARCHAR(500),
    added_at    TIMESTAMPTZ  DEFAULT NOW(),
    updated_at  TIMESTAMPTZ  DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_books_user_id   ON books(user_id);
  CREATE INDEX IF NOT EXISTS idx_books_genre      ON books(user_id, genre);
  CREATE INDEX IF NOT EXISTS idx_books_status     ON books(user_id, status);

  -- Auto-update updated_at timestamps
  CREATE OR REPLACE FUNCTION update_timestamp()
  RETURNS TRIGGER AS $$
  BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
  $$ LANGUAGE plpgsql;

  DROP TRIGGER IF EXISTS trg_users_updated ON users;
  CREATE TRIGGER trg_users_updated
    BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_timestamp();

  DROP TRIGGER IF EXISTS trg_books_updated ON books;
  CREATE TRIGGER trg_books_updated
    BEFORE UPDATE ON books FOR EACH ROW EXECUTE FUNCTION update_timestamp();
`;

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('🔧 Running migrations…');
    await client.query(schema);
    console.log('✅ Database schema ready.');
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
