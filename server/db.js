import crypto from 'node:crypto';
import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;

/** @typedef {'pending' | 'confirmed' | 'invited' | 'unsubscribed'} WaitlistStatus */

/**
 * @typedef {object} WaitlistEntry
 * @property {string} id
 * @property {string} email
 * @property {string} emailNormalized
 * @property {WaitlistStatus} status
 * @property {string|null} nameSuggestion
 * @property {string|null} wishSuggestion
 * @property {string} privacyNoticeVersion
 * @property {string} createdAt
 * @property {string|null} confirmedAt
 * @property {string|null} invitedAt
 * @property {string|null} unsubscribedAt
 * @property {string} updatedAt
 */

/**
 * @typedef {object} TokenRecord
 * @property {string} id
 * @property {string} entryId
 * @property {string} purpose
 * @property {string} tokenHash
 * @property {string} expiresAt
 * @property {string|null} consumedAt
 * @property {string} createdAt
 */

function nowIso() {
  return new Date().toISOString();
}

function newId() {
  return crypto.randomUUID();
}

export function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

export function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const value = email.trim();
  if (value.length < 3 || value.length > 254) return false;
  // Validação pragmática; o servidor ainda limita tamanho e o provedor reforça.
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function mapRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    emailNormalized: row.email_normalized,
    status: row.status,
    nameSuggestion: row.name_suggestion,
    wishSuggestion: row.wish_suggestion ?? null,
    privacyNoticeVersion: row.privacy_notice_version,
    createdAt: row.created_at,
    confirmedAt: row.confirmed_at,
    invitedAt: row.invited_at,
    unsubscribedAt: row.unsubscribed_at,
    updatedAt: row.updated_at,
  };
}

class MemoryStore {
  constructor() {
    /** @type {Map<string, WaitlistEntry>} */
    this.byId = new Map();
    /** @type {Map<string, string>} */
    this.idByEmail = new Map();
    /** @type {Map<string, TokenRecord>} */
    this.tokens = new Map();
  }

  async migrate() {
    return;
  }

  async findByNormalizedEmail(emailNormalized) {
    const id = this.idByEmail.get(emailNormalized);
    return id ? this.byId.get(id) || null : null;
  }

  async findById(id) {
    return this.byId.get(id) || null;
  }

  async upsertPending({ email, emailNormalized, nameSuggestion, wishSuggestion, privacyNoticeVersion }) {
    const existing = await this.findByNormalizedEmail(emailNormalized);
    const stamp = nowIso();

    if (existing) {
      if (existing.status === 'unsubscribed') {
        existing.status = 'pending';
        existing.email = email;
        existing.nameSuggestion = nameSuggestion || existing.nameSuggestion;
        existing.wishSuggestion = wishSuggestion || existing.wishSuggestion;
        existing.privacyNoticeVersion = privacyNoticeVersion;
        existing.confirmedAt = null;
        existing.unsubscribedAt = null;
        existing.updatedAt = stamp;
        return { entry: existing, created: true, reopened: true };
      }

      let changed = false;
      if (nameSuggestion && !existing.nameSuggestion) {
        existing.nameSuggestion = nameSuggestion;
        changed = true;
      }
      if (wishSuggestion && !existing.wishSuggestion) {
        existing.wishSuggestion = wishSuggestion;
        changed = true;
      }
      if (changed) existing.updatedAt = stamp;

      return { entry: existing, created: false, reopened: false };
    }

    const entry = {
      id: newId(),
      email,
      emailNormalized,
      status: 'pending',
      nameSuggestion: nameSuggestion || null,
      wishSuggestion: wishSuggestion || null,
      privacyNoticeVersion,
      createdAt: stamp,
      confirmedAt: null,
      invitedAt: null,
      unsubscribedAt: null,
      updatedAt: stamp,
    };

    this.byId.set(entry.id, entry);
    this.idByEmail.set(emailNormalized, entry.id);
    return { entry, created: true, reopened: false };
  }

  async createToken({ entryId, purpose, tokenHash, expiresAt }) {
    const record = {
      id: newId(),
      entryId,
      purpose,
      tokenHash,
      expiresAt,
      consumedAt: null,
      createdAt: nowIso(),
    };
    this.tokens.set(record.id, record);
    return record;
  }

  async findActiveToken(tokenHash, purpose) {
    for (const token of this.tokens.values()) {
      if (token.tokenHash !== tokenHash || token.purpose !== purpose) continue;
      if (token.consumedAt) continue;
      if (new Date(token.expiresAt).getTime() < Date.now()) continue;
      return token;
    }
    return null;
  }

  async findTokenAny(tokenHash, purpose) {
    for (const token of this.tokens.values()) {
      if (token.tokenHash === tokenHash && token.purpose === purpose) return token;
    }
    return null;
  }

  async consumeToken(tokenId) {
    const token = this.tokens.get(tokenId);
    if (!token || token.consumedAt) return null;
    token.consumedAt = nowIso();
    return token;
  }

  async confirmEntry(entryId) {
    const entry = this.byId.get(entryId);
    if (!entry) return null;
    if (entry.status === 'unsubscribed') return entry;
    entry.status = 'confirmed';
    entry.confirmedAt = entry.confirmedAt || nowIso();
    entry.updatedAt = nowIso();
    return entry;
  }

  async unsubscribeEntry(entryId) {
    const entry = this.byId.get(entryId);
    if (!entry) return null;
    entry.status = 'unsubscribed';
    entry.unsubscribedAt = nowIso();
    entry.updatedAt = nowIso();
    return entry;
  }

  async invalidateTokens(entryId, purpose) {
    for (const token of this.tokens.values()) {
      if (token.entryId === entryId && token.purpose === purpose && !token.consumedAt) {
        token.consumedAt = nowIso();
      }
    }
  }
}

class PostgresStore {
  constructor(databaseUrl) {
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes('localhost') ? false : { rejectUnauthorized: false },
    });
  }

  async migrate() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS waitlist_entries (
        id UUID PRIMARY KEY,
        email TEXT NOT NULL,
        email_normalized TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'invited', 'unsubscribed')),
        name_suggestion TEXT,
        wish_suggestion TEXT,
        privacy_notice_version TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        confirmed_at TIMESTAMPTZ,
        invited_at TIMESTAMPTZ,
        unsubscribed_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS waitlist_tokens (
        id UUID PRIMARY KEY,
        entry_id UUID NOT NULL REFERENCES waitlist_entries(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL,
        token_hash TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        consumed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL
      );

      CREATE INDEX IF NOT EXISTS waitlist_tokens_hash_idx ON waitlist_tokens (token_hash, purpose);
      CREATE INDEX IF NOT EXISTS waitlist_tokens_entry_idx ON waitlist_tokens (entry_id, purpose);
    `);

    await this.pool.query(`
      ALTER TABLE waitlist_entries
      ADD COLUMN IF NOT EXISTS wish_suggestion TEXT;
    `);
  }

  async findByNormalizedEmail(emailNormalized) {
    const { rows } = await this.pool.query(
      'SELECT * FROM waitlist_entries WHERE email_normalized = $1 LIMIT 1',
      [emailNormalized],
    );
    return mapRow(rows[0]);
  }

  async findById(id) {
    const { rows } = await this.pool.query('SELECT * FROM waitlist_entries WHERE id = $1 LIMIT 1', [id]);
    return mapRow(rows[0]);
  }

  async upsertPending({ email, emailNormalized, nameSuggestion, wishSuggestion, privacyNoticeVersion }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const existingRes = await client.query(
        'SELECT * FROM waitlist_entries WHERE email_normalized = $1 FOR UPDATE',
        [emailNormalized],
      );
      const existing = mapRow(existingRes.rows[0]);
      const stamp = nowIso();

      if (existing) {
        if (existing.status === 'unsubscribed') {
          const { rows } = await client.query(
            `UPDATE waitlist_entries
             SET status = 'pending',
                 email = $2,
                 name_suggestion = COALESCE($3, name_suggestion),
                 wish_suggestion = COALESCE($4, wish_suggestion),
                 privacy_notice_version = $5,
                 confirmed_at = NULL,
                 unsubscribed_at = NULL,
                 updated_at = $6
             WHERE id = $1
             RETURNING *`,
            [existing.id, email, nameSuggestion, wishSuggestion, privacyNoticeVersion, stamp],
          );
          await client.query('COMMIT');
          return { entry: mapRow(rows[0]), created: true, reopened: true };
        }

        const shouldSetName = Boolean(nameSuggestion && !existing.nameSuggestion);
        const shouldSetWish = Boolean(wishSuggestion && !existing.wishSuggestion);
        if (shouldSetName || shouldSetWish) {
          const { rows } = await client.query(
            `UPDATE waitlist_entries
             SET name_suggestion = CASE WHEN $2::text IS NOT NULL AND name_suggestion IS NULL THEN $2 ELSE name_suggestion END,
                 wish_suggestion = CASE WHEN $3::text IS NOT NULL AND wish_suggestion IS NULL THEN $3 ELSE wish_suggestion END,
                 updated_at = $4
             WHERE id = $1
             RETURNING *`,
            [
              existing.id,
              shouldSetName ? nameSuggestion : null,
              shouldSetWish ? wishSuggestion : null,
              stamp,
            ],
          );
          await client.query('COMMIT');
          return { entry: mapRow(rows[0]), created: false, reopened: false };
        }

        await client.query('COMMIT');
        return { entry: existing, created: false, reopened: false };
      }

      const id = newId();
      const { rows } = await client.query(
        `INSERT INTO waitlist_entries (
           id, email, email_normalized, status, name_suggestion, wish_suggestion,
           privacy_notice_version, created_at, confirmed_at, invited_at, unsubscribed_at, updated_at
         ) VALUES ($1,$2,$3,'pending',$4,$5,$6,$7,NULL,NULL,NULL,$7)
         RETURNING *`,
        [id, email, emailNormalized, nameSuggestion, wishSuggestion, privacyNoticeVersion, stamp],
      );
      await client.query('COMMIT');
      return { entry: mapRow(rows[0]), created: true, reopened: false };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createToken({ entryId, purpose, tokenHash, expiresAt }) {
    const id = newId();
    const createdAt = nowIso();
    await this.pool.query(
      `INSERT INTO waitlist_tokens (id, entry_id, purpose, token_hash, expires_at, consumed_at, created_at)
       VALUES ($1,$2,$3,$4,$5,NULL,$6)`,
      [id, entryId, purpose, tokenHash, expiresAt, createdAt],
    );
    return { id, entryId, purpose, tokenHash, expiresAt, consumedAt: null, createdAt };
  }

  async findActiveToken(tokenHash, purpose) {
    const { rows } = await this.pool.query(
      `SELECT * FROM waitlist_tokens
       WHERE token_hash = $1
         AND purpose = $2
         AND consumed_at IS NULL
         AND expires_at > NOW()
       LIMIT 1`,
      [tokenHash, purpose],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      entryId: row.entry_id,
      purpose: row.purpose,
      tokenHash: row.token_hash,
      expiresAt: row.expires_at,
      consumedAt: row.consumed_at,
      createdAt: row.created_at,
    };
  }

  async findTokenAny(tokenHash, purpose) {
    const { rows } = await this.pool.query(
      `SELECT * FROM waitlist_tokens
       WHERE token_hash = $1 AND purpose = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [tokenHash, purpose],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      entryId: row.entry_id,
      purpose: row.purpose,
      tokenHash: row.token_hash,
      expiresAt: row.expires_at,
      consumedAt: row.consumed_at,
      createdAt: row.created_at,
    };
  }

  async consumeToken(tokenId) {
    const { rows } = await this.pool.query(
      `UPDATE waitlist_tokens
       SET consumed_at = NOW()
       WHERE id = $1 AND consumed_at IS NULL
       RETURNING *`,
      [tokenId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      entryId: row.entry_id,
      purpose: row.purpose,
      tokenHash: row.token_hash,
      expiresAt: row.expires_at,
      consumedAt: row.consumed_at,
      createdAt: row.created_at,
    };
  }

  async confirmEntry(entryId) {
    const { rows } = await this.pool.query(
      `UPDATE waitlist_entries
       SET status = CASE WHEN status = 'unsubscribed' THEN status ELSE 'confirmed' END,
           confirmed_at = COALESCE(confirmed_at, NOW()),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [entryId],
    );
    return mapRow(rows[0]);
  }

  async unsubscribeEntry(entryId) {
    const { rows } = await this.pool.query(
      `UPDATE waitlist_entries
       SET status = 'unsubscribed',
           unsubscribed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [entryId],
    );
    return mapRow(rows[0]);
  }

  async invalidateTokens(entryId, purpose) {
    await this.pool.query(
      `UPDATE waitlist_tokens
       SET consumed_at = NOW()
       WHERE entry_id = $1 AND purpose = $2 AND consumed_at IS NULL`,
      [entryId, purpose],
    );
  }
}

export async function createStore() {
  if (config.databaseUrl) {
    const store = new PostgresStore(config.databaseUrl);
    await store.migrate();
    console.info('[muru] Persistência: PostgreSQL');
    return store;
  }

  if (config.allowMemory) {
    console.warn('[muru] ALLOW_MEMORY_STORE: dados apenas em memória (não use em produção).');
    return new MemoryStore();
  }

  throw new Error('DATABASE_URL ausente.');
}
