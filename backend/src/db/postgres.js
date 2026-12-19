import pg from 'pg';
import { readFileSync } from 'node:fs';

const { Pool } = pg;
let pool;

function getPool() {
  if (!pool) {
    const ca = readFileSync(new URL('../../supabase-prod-ca.crt', import.meta.url), 'utf8');
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { ca, rejectUnauthorized: true },
      connectionTimeoutMillis: 5000,
      max: 5,
    });
    pool.on('error', (error) => console.error('PostgreSQL pool error:', error.message));
  }
  return pool;
}

export async function checkPostgres() {
  if (!process.env.DATABASE_URL || process.env.DATABASE_URL === 'YOUR_SUPABASE_POSTGRESQL_URL') return { status: 'NOT_CONFIGURED' };

  try {
    const result = await getPool().query('SELECT 1 AS connected');
    return { status: result.rows[0]?.connected === 1 ? 'CONNECTED' : 'UNAVAILABLE' };
  } catch (error) {
    console.error('PostgreSQL health check failed:', error.message);
    return { status: 'UNAVAILABLE' };
  }
}

export async function queryPostgres(text, params = []) {
  return getPool().query(text, params);
}

export async function closePostgres() {
  if (pool) await pool.end();
  pool = undefined;
}

// TODO (STUDENT IMPLEMENTATION):
// Add schema, authentication, parameterized queries, transactions,
// reservation concurrency protection, idempotency, and outbox operations.