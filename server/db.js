import crypto from 'node:crypto';
import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;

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
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

export function addMonths(date, months) {
  const d = new Date(date);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

export function computePendingExpiry(from = new Date()) {
  return addDays(from, config.retention.pendingDays).toISOString();
}

export function computeConfirmedExpiry(confirmedAt = new Date()) {
  return addMonths(confirmedAt, config.retention.confirmedMaxMonths).toISOString();
}

function mapRow(row) {
  if (!row) return null;
  const status = row.status === 'unsubscribed' ? 'cancelled' : row.status;
  return {
    id: row.id,
    email: row.email,
    emailNormalized: row.email_normalized,
    status,
    nameSuggestion: row.name_suggestion,
    wishSuggestion: row.wish_suggestion ?? null,
    privacyNoticeVersion: row.privacy_notice_version,
    consentVersion: row.consent_version || null,
    consentedAt: row.consented_at || null,
    nameConsentVersion: row.name_consent_version || null,
    nameConsentedAt: row.name_consented_at || null,
    wishConsentVersion: row.wish_consent_version || null,
    wishConsentedAt: row.wish_consented_at || null,
    updatesOptIn: Boolean(row.updates_opt_in),
    updatesConsentVersion: row.updates_consent_version || null,
    updatesConsentedAt: row.updates_consented_at || null,
    updatesRevokedAt: row.updates_revoked_at || null,
    expiresAt: row.expires_at || null,
    createdAt: row.created_at,
    confirmedAt: row.confirmed_at,
    invitedAt: row.invited_at,
    cancelledAt: row.cancelled_at || row.unsubscribed_at || null,
    updatedAt: row.updated_at,
  };
}

function mapToken(row) {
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

function mapMailJob(row) {
  if (!row) return null;
  return {
    id: row.id,
    entryId: row.entry_id ?? row.entryId ?? null,
    kind: row.kind,
    toEmail: row.to_email ?? row.toEmail,
    subject: row.subject,
    textBody: row.text_body ?? row.textBody,
    htmlBody: row.html_body ?? row.htmlBody,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.max_attempts ?? row.maxAttempts,
    nextAttemptAt: row.next_attempt_at ?? row.nextAttemptAt,
    lastError: row.last_error ?? row.lastError ?? null,
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
    sentAt: row.sent_at ?? row.sentAt ?? null,
  };
}

class MemoryStore {
  constructor() {
    this.byId = new Map();
    this.idByEmail = new Map();
    this.tokens = new Map();
    this.mailJobs = new Map();
  }

  async migrate() {}

  async findByNormalizedEmail(emailNormalized) {
    const id = this.idByEmail.get(emailNormalized);
    return id ? this.byId.get(id) || null : null;
  }

  async findById(id) {
    return this.byId.get(id) || null;
  }

  async upsertPending(payload) {
    const {
      email,
      emailNormalized,
      nameSuggestion,
      wishSuggestion,
      privacyNoticeVersion,
      consentVersion,
      consentedAt,
      nameConsentVersion,
      nameConsentedAt,
      wishConsentVersion,
      wishConsentedAt,
      updatesOptIn,
      updatesConsentVersion,
      updatesConsentedAt,
    } = payload;

    const existing = await this.findByNormalizedEmail(emailNormalized);
    const stamp = nowIso();
    const expiresAt = computePendingExpiry(stamp);

    if (existing) {
      if (existing.status === 'cancelled') {
        Object.assign(existing, {
          status: 'pending',
          email,
          nameSuggestion: nameSuggestion || existing.nameSuggestion,
          wishSuggestion: wishSuggestion || existing.wishSuggestion,
          privacyNoticeVersion,
          consentVersion,
          consentedAt,
          nameConsentVersion: nameConsentVersion || null,
          nameConsentedAt: nameConsentedAt || null,
          wishConsentVersion: wishConsentVersion || null,
          wishConsentedAt: wishConsentedAt || null,
          updatesOptIn: Boolean(updatesOptIn),
          updatesConsentVersion: updatesOptIn ? updatesConsentVersion : null,
          updatesConsentedAt: updatesOptIn ? updatesConsentedAt : null,
          updatesRevokedAt: null,
          expiresAt,
          confirmedAt: null,
          cancelledAt: null,
          updatedAt: stamp,
        });
        return { entry: existing, created: true, reopened: true };
      }

      let changed = false;
      if (nameSuggestion && !existing.nameSuggestion) {
        existing.nameSuggestion = nameSuggestion;
        existing.nameConsentVersion = nameConsentVersion;
        existing.nameConsentedAt = nameConsentedAt;
        changed = true;
      }
      if (wishSuggestion && !existing.wishSuggestion) {
        existing.wishSuggestion = wishSuggestion;
        existing.wishConsentVersion = wishConsentVersion;
        existing.wishConsentedAt = wishConsentedAt;
        changed = true;
      }
      if (updatesOptIn && !existing.updatesOptIn) {
        existing.updatesOptIn = true;
        existing.updatesConsentVersion = updatesConsentVersion;
        existing.updatesConsentedAt = updatesConsentedAt;
        existing.updatesRevokedAt = null;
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
      consentVersion,
      consentedAt,
      nameConsentVersion: nameConsentVersion || null,
      nameConsentedAt: nameConsentedAt || null,
      wishConsentVersion: wishConsentVersion || null,
      wishConsentedAt: wishConsentedAt || null,
      updatesOptIn: Boolean(updatesOptIn),
      updatesConsentVersion: updatesOptIn ? updatesConsentVersion : null,
      updatesConsentedAt: updatesOptIn ? updatesConsentedAt : null,
      updatesRevokedAt: null,
      expiresAt,
      createdAt: stamp,
      confirmedAt: null,
      invitedAt: null,
      cancelledAt: null,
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
    if (!entry || entry.status === 'cancelled') return entry || null;
    entry.status = 'confirmed';
    entry.confirmedAt = entry.confirmedAt || nowIso();
    entry.expiresAt = computeConfirmedExpiry(entry.confirmedAt);
    entry.updatedAt = nowIso();
    return entry;
  }

  async cancelEntry(entryId) {
    const entry = this.byId.get(entryId);
    if (!entry) return null;
    entry.status = 'cancelled';
    entry.cancelledAt = nowIso();
    entry.updatesOptIn = false;
    entry.updatesRevokedAt = entry.updatesRevokedAt || nowIso();
    entry.updatedAt = nowIso();
    return entry;
  }

  async revokeUpdates(entryId) {
    const entry = this.byId.get(entryId);
    if (!entry) return null;
    entry.updatesOptIn = false;
    entry.updatesRevokedAt = nowIso();
    entry.updatedAt = nowIso();
    return entry;
  }

  async markInvited(entryId) {
    const entry = this.byId.get(entryId);
    if (!entry || entry.status === 'cancelled') return entry || null;
    const invitedAt = entry.invitedAt || nowIso();
    entry.status = 'invited';
    entry.invitedAt = invitedAt;
    const afterInvite = addDays(invitedAt, config.retention.afterInviteDays);
    const maxConfirmed = addMonths(entry.confirmedAt || invitedAt, config.retention.confirmedMaxMonths);
    entry.expiresAt = (afterInvite < maxConfirmed ? afterInvite : maxConfirmed).toISOString();
    entry.updatedAt = nowIso();
    return entry;
  }

  async invalidateTokens(entryId, purpose) {
    for (const token of this.tokens.values()) {
      if (token.entryId === entryId && (!purpose || token.purpose === purpose) && !token.consumedAt) {
        token.consumedAt = nowIso();
      }
    }
  }

  async enqueueMailJob(job) {
    this.mailJobs.set(job.id, { ...job });
    return job;
  }

  async updateMailJob(job) {
    this.mailJobs.set(job.id, { ...job });
    return job;
  }

  async getMailJob(id) {
    return this.mailJobs.get(id) || null;
  }

  async claimMailJobs(limit) {
    const now = Date.now();
    const pending = [...this.mailJobs.values()]
      .filter((job) => job.status === 'pending' && new Date(job.nextAttemptAt).getTime() <= now)
      .sort((a, b) => new Date(a.nextAttemptAt) - new Date(b.nextAttemptAt))
      .slice(0, limit);
    for (const job of pending) {
      job.status = 'processing';
      job.updatedAt = nowIso();
      this.mailJobs.set(job.id, job);
    }
    return pending;
  }

  async countRecentMailJobs(entryId, kind, windowMs) {
    const since = Date.now() - windowMs;
    let count = 0;
    for (const job of this.mailJobs.values()) {
      if (job.entryId !== entryId || job.kind !== kind) continue;
      if (new Date(job.createdAt).getTime() >= since) count += 1;
    }
    return count;
  }

  async latestMailJobAt(entryId, kind) {
    let latest = null;
    for (const job of this.mailJobs.values()) {
      if (job.entryId !== entryId || job.kind !== kind) continue;
      if (!latest || new Date(job.createdAt) > new Date(latest)) latest = job.createdAt;
    }
    return latest;
  }

  async countSentMailsToday() {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    const startMs = start.getTime();
    let count = 0;
    for (const job of this.mailJobs.values()) {
      if (job.status !== 'sent' || !job.sentAt) continue;
      if (new Date(job.sentAt).getTime() >= startMs) count += 1;
    }
    return count;
  }

  /** Inscrições confirmadas/ativas (não conta pending/cancelled/expiradas). */
  async countConfirmedActive() {
    const now = Date.now();
    let count = 0;
    for (const entry of this.byId.values()) {
      if (!['confirmed', 'invited'].includes(entry.status)) continue;
      if (entry.expiresAt && new Date(entry.expiresAt).getTime() < now) continue;
      count += 1;
    }
    return count;
  }

  async countEntriesByStatus() {
    const now = Date.now();
    const counts = { pending: 0, confirmed: 0, invited: 0, cancelled: 0 };
    for (const entry of this.byId.values()) {
      if (entry.expiresAt && new Date(entry.expiresAt).getTime() < now) continue;
      if (counts[entry.status] !== undefined) counts[entry.status] += 1;
    }
    return counts;
  }

  async countMailJobsByStatus() {
    const counts = { pending: 0, processing: 0, sent: 0, failed: 0 };
    for (const job of this.mailJobs.values()) {
      if (counts[job.status] !== undefined) counts[job.status] += 1;
    }
    return counts;
  }

  async deferPendingMailJobs(nextAttemptAt) {
    let deferred = 0;
    for (const job of this.mailJobs.values()) {
      if (job.status !== 'pending') continue;
      job.nextAttemptAt = nextAttemptAt;
      job.updatedAt = nowIso();
      this.mailJobs.set(job.id, job);
      deferred += 1;
    }
    return deferred;
  }

  async runRetentionCleanup({ dryRun = false } = {}) {
    const now = Date.now();
    let deletedPending = 0;
    let deletedCancelled = 0;
    let expiredTokens = 0;

    for (const [id, entry] of [...this.byId.entries()]) {
      const expired = entry.expiresAt && new Date(entry.expiresAt).getTime() < now;
      const cancelledOld =
        entry.status === 'cancelled' &&
        entry.cancelledAt &&
        now - new Date(entry.cancelledAt).getTime() > config.retention.cancelledGraceDays * 86400000;

      if ((entry.status === 'pending' && expired) || cancelledOld || (entry.status === 'confirmed' && expired) || (entry.status === 'invited' && expired)) {
        if (!dryRun) {
          this.byId.delete(id);
          this.idByEmail.delete(entry.emailNormalized);
          for (const [tid, token] of [...this.tokens.entries()]) {
            if (token.entryId === id) this.tokens.delete(tid);
          }
          for (const [jid, job] of [...this.mailJobs.entries()]) {
            if (job.entryId === id) this.mailJobs.delete(jid);
          }
        }
        if (entry.status === 'pending') deletedPending += 1;
        else deletedCancelled += 1;
      }
    }

    for (const [tid, token] of [...this.tokens.entries()]) {
      if (token.consumedAt || new Date(token.expiresAt).getTime() < now) {
        if (!dryRun) this.tokens.delete(tid);
        expiredTokens += 1;
      }
    }

    return { deletedPending, deletedCancelled, expiredTokens, dryRun };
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
        status TEXT NOT NULL,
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
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS wish_suggestion TEXT;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS consent_version TEXT;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS consented_at TIMESTAMPTZ;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS name_consent_version TEXT;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS name_consented_at TIMESTAMPTZ;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS wish_consent_version TEXT;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS wish_consented_at TIMESTAMPTZ;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS updates_opt_in BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS updates_consent_version TEXT;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS updates_consented_at TIMESTAMPTZ;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS updates_revoked_at TIMESTAMPTZ;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
      ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
    `);

    await this.pool.query(`
      UPDATE waitlist_entries
      SET status = 'cancelled',
          cancelled_at = COALESCE(cancelled_at, unsubscribed_at, updated_at)
      WHERE status = 'unsubscribed';
    `);

    await this.pool.query(`
      UPDATE waitlist_entries
      SET expires_at = created_at + INTERVAL '${config.retention.pendingDays} days'
      WHERE expires_at IS NULL AND status = 'pending';
    `);

    await this.pool.query(`
      UPDATE waitlist_entries
      SET expires_at = confirmed_at + INTERVAL '${config.retention.confirmedMaxMonths} months'
      WHERE expires_at IS NULL AND status IN ('confirmed', 'invited') AND confirmed_at IS NOT NULL;
    `);

    await this.pool.query(`
      ALTER TABLE waitlist_entries DROP CONSTRAINT IF EXISTS waitlist_entries_status_check;
      ALTER TABLE waitlist_entries
        ADD CONSTRAINT waitlist_entries_status_check
        CHECK (status IN ('pending', 'confirmed', 'invited', 'cancelled', 'unsubscribed'));
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS mail_outbox (
        id UUID PRIMARY KEY,
        entry_id UUID REFERENCES waitlist_entries(id) ON DELETE SET NULL,
        kind TEXT NOT NULL,
        to_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        text_body TEXT NOT NULL,
        html_body TEXT NOT NULL,
        status TEXT NOT NULL,
        attempts INT NOT NULL DEFAULT 0,
        max_attempts INT NOT NULL DEFAULT 5,
        next_attempt_at TIMESTAMPTZ NOT NULL,
        last_error TEXT,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        sent_at TIMESTAMPTZ
      );

      CREATE INDEX IF NOT EXISTS mail_outbox_pending_idx
        ON mail_outbox (status, next_attempt_at);
      CREATE INDEX IF NOT EXISTS mail_outbox_entry_kind_idx
        ON mail_outbox (entry_id, kind, created_at DESC);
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

  async upsertPending(payload) {
    const {
      email,
      emailNormalized,
      nameSuggestion,
      wishSuggestion,
      privacyNoticeVersion,
      consentVersion,
      consentedAt,
      nameConsentVersion,
      nameConsentedAt,
      wishConsentVersion,
      wishConsentedAt,
      updatesOptIn,
      updatesConsentVersion,
      updatesConsentedAt,
    } = payload;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const existingRes = await client.query(
        'SELECT * FROM waitlist_entries WHERE email_normalized = $1 FOR UPDATE',
        [emailNormalized],
      );
      const existing = mapRow(existingRes.rows[0]);
      const stamp = nowIso();
      const expiresAt = computePendingExpiry(stamp);

      if (existing) {
        if (existing.status === 'cancelled') {
          const { rows } = await client.query(
            `UPDATE waitlist_entries
             SET status = 'pending',
                 email = $2,
                 name_suggestion = COALESCE($3, name_suggestion),
                 wish_suggestion = COALESCE($4, wish_suggestion),
                 privacy_notice_version = $5,
                 consent_version = $6,
                 consented_at = $7,
                 name_consent_version = $8,
                 name_consented_at = $9,
                 wish_consent_version = $10,
                 wish_consented_at = $11,
                 updates_opt_in = $12,
                 updates_consent_version = $13,
                 updates_consented_at = $14,
                 updates_revoked_at = NULL,
                 expires_at = $15,
                 confirmed_at = NULL,
                 cancelled_at = NULL,
                 unsubscribed_at = NULL,
                 updated_at = $16
             WHERE id = $1
             RETURNING *`,
            [
              existing.id,
              email,
              nameSuggestion,
              wishSuggestion,
              privacyNoticeVersion,
              consentVersion,
              consentedAt,
              nameConsentVersion,
              nameConsentedAt,
              wishConsentVersion,
              wishConsentedAt,
              Boolean(updatesOptIn),
              updatesOptIn ? updatesConsentVersion : null,
              updatesOptIn ? updatesConsentedAt : null,
              expiresAt,
              stamp,
            ],
          );
          await client.query('COMMIT');
          return { entry: mapRow(rows[0]), created: true, reopened: true };
        }

        const { rows } = await client.query(
          `UPDATE waitlist_entries
           SET name_suggestion = CASE WHEN $2::text IS NOT NULL AND name_suggestion IS NULL THEN $2 ELSE name_suggestion END,
               wish_suggestion = CASE WHEN $3::text IS NOT NULL AND wish_suggestion IS NULL THEN $3 ELSE wish_suggestion END,
               name_consent_version = CASE WHEN $2::text IS NOT NULL AND name_suggestion IS NULL THEN $4 ELSE name_consent_version END,
               name_consented_at = CASE WHEN $2::text IS NOT NULL AND name_suggestion IS NULL THEN $5 ELSE name_consented_at END,
               wish_consent_version = CASE WHEN $3::text IS NOT NULL AND wish_suggestion IS NULL THEN $6 ELSE wish_consent_version END,
               wish_consented_at = CASE WHEN $3::text IS NOT NULL AND wish_suggestion IS NULL THEN $7 ELSE wish_consented_at END,
               updates_opt_in = CASE WHEN $8::boolean = TRUE AND updates_opt_in = FALSE THEN TRUE ELSE updates_opt_in END,
               updates_consent_version = CASE WHEN $8::boolean = TRUE AND updates_opt_in = FALSE THEN $9 ELSE updates_consent_version END,
               updates_consented_at = CASE WHEN $8::boolean = TRUE AND updates_opt_in = FALSE THEN $10 ELSE updates_consented_at END,
               updates_revoked_at = CASE WHEN $8::boolean = TRUE AND updates_opt_in = FALSE THEN NULL ELSE updates_revoked_at END,
               updated_at = $11
           WHERE id = $1
           RETURNING *`,
          [
            existing.id,
            nameSuggestion,
            wishSuggestion,
            nameConsentVersion,
            nameConsentedAt,
            wishConsentVersion,
            wishConsentedAt,
            Boolean(updatesOptIn),
            updatesConsentVersion,
            updatesConsentedAt,
            stamp,
          ],
        );
        await client.query('COMMIT');
        return { entry: mapRow(rows[0]), created: false, reopened: false };
      }

      const id = newId();
      const { rows } = await client.query(
        `INSERT INTO waitlist_entries (
           id, email, email_normalized, status, name_suggestion, wish_suggestion,
           privacy_notice_version, consent_version, consented_at,
           name_consent_version, name_consented_at, wish_consent_version, wish_consented_at,
           updates_opt_in, updates_consent_version, updates_consented_at,
           expires_at, created_at, confirmed_at, invited_at, cancelled_at, unsubscribed_at, updated_at
         ) VALUES (
           $1,$2,$3,'pending',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,
           NULL,NULL,NULL,NULL,$17
         )
         RETURNING *`,
        [
          id,
          email,
          emailNormalized,
          nameSuggestion,
          wishSuggestion,
          privacyNoticeVersion,
          consentVersion,
          consentedAt,
          nameConsentVersion,
          nameConsentedAt,
          wishConsentVersion,
          wishConsentedAt,
          Boolean(updatesOptIn),
          updatesOptIn ? updatesConsentVersion : null,
          updatesOptIn ? updatesConsentedAt : null,
          expiresAt,
          stamp,
        ],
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
       WHERE token_hash = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > NOW()
       LIMIT 1`,
      [tokenHash, purpose],
    );
    return mapToken(rows[0]);
  }

  async findTokenAny(tokenHash, purpose) {
    const { rows } = await this.pool.query(
      `SELECT * FROM waitlist_tokens
       WHERE token_hash = $1 AND purpose = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [tokenHash, purpose],
    );
    return mapToken(rows[0]);
  }

  async consumeToken(tokenId) {
    const { rows } = await this.pool.query(
      `UPDATE waitlist_tokens
       SET consumed_at = NOW()
       WHERE id = $1 AND consumed_at IS NULL
       RETURNING *`,
      [tokenId],
    );
    return mapToken(rows[0]);
  }

  async confirmEntry(entryId) {
    const expiresAt = computeConfirmedExpiry();
    const { rows } = await this.pool.query(
      `UPDATE waitlist_entries
       SET status = CASE WHEN status = 'cancelled' THEN status ELSE 'confirmed' END,
           confirmed_at = COALESCE(confirmed_at, NOW()),
           expires_at = CASE WHEN status = 'cancelled' THEN expires_at ELSE $2::timestamptz END,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [entryId, expiresAt],
    );
    return mapRow(rows[0]);
  }

  async cancelEntry(entryId) {
    const { rows } = await this.pool.query(
      `UPDATE waitlist_entries
       SET status = 'cancelled',
           cancelled_at = NOW(),
           unsubscribed_at = COALESCE(unsubscribed_at, NOW()),
           updates_opt_in = FALSE,
           updates_revoked_at = COALESCE(updates_revoked_at, NOW()),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [entryId],
    );
    return mapRow(rows[0]);
  }

  async revokeUpdates(entryId) {
    const { rows } = await this.pool.query(
      `UPDATE waitlist_entries
       SET updates_opt_in = FALSE,
           updates_revoked_at = NOW(),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [entryId],
    );
    return mapRow(rows[0]);
  }

  async markInvited(entryId) {
    const afterInviteDays = config.retention.afterInviteDays;
    const maxMonths = config.retention.confirmedMaxMonths;
    const { rows } = await this.pool.query(
      `UPDATE waitlist_entries
       SET status = CASE WHEN status = 'cancelled' THEN status ELSE 'invited' END,
           invited_at = CASE WHEN status = 'cancelled' THEN invited_at ELSE COALESCE(invited_at, NOW()) END,
           expires_at = CASE
             WHEN status = 'cancelled' THEN expires_at
             ELSE LEAST(
               NOW() + ($2::text || ' days')::interval,
               COALESCE(confirmed_at, NOW()) + ($3::text || ' months')::interval
             )
           END,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [entryId, String(afterInviteDays), String(maxMonths)],
    );
    return mapRow(rows[0]);
  }

  async enqueueMailJob(job) {
    await this.pool.query(
      `INSERT INTO mail_outbox (
         id, entry_id, kind, to_email, subject, text_body, html_body,
         status, attempts, max_attempts, next_attempt_at, last_error,
         created_at, updated_at, sent_at
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,
         $8,$9,$10,$11,$12,
         $13,$14,$15
       )`,
      [
        job.id,
        job.entryId,
        job.kind,
        job.toEmail,
        job.subject,
        job.textBody,
        job.htmlBody,
        job.status,
        job.attempts,
        job.maxAttempts,
        job.nextAttemptAt,
        job.lastError,
        job.createdAt,
        job.updatedAt,
        job.sentAt,
      ],
    );
    return job;
  }

  async updateMailJob(job) {
    await this.pool.query(
      `UPDATE mail_outbox
       SET status = $2,
           attempts = $3,
           max_attempts = $4,
           next_attempt_at = $5,
           last_error = $6,
           updated_at = $7,
           sent_at = $8
       WHERE id = $1`,
      [
        job.id,
        job.status,
        job.attempts,
        job.maxAttempts,
        job.nextAttemptAt,
        job.lastError,
        job.updatedAt,
        job.sentAt,
      ],
    );
    return job;
  }

  async getMailJob(id) {
    const { rows } = await this.pool.query('SELECT * FROM mail_outbox WHERE id = $1 LIMIT 1', [id]);
    return mapMailJob(rows[0]);
  }

  async claimMailJobs(limit) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT * FROM mail_outbox
         WHERE status = 'pending' AND next_attempt_at <= NOW()
         ORDER BY next_attempt_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT $1`,
        [limit],
      );

      const claimed = [];
      for (const row of rows) {
        const { rows: updated } = await client.query(
          `UPDATE mail_outbox
           SET status = 'processing', updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [row.id],
        );
        claimed.push(mapMailJob(updated[0]));
      }

      await client.query('COMMIT');
      return claimed;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async countRecentMailJobs(entryId, kind, windowMs) {
    const { rows } = await this.pool.query(
      `SELECT COUNT(*)::int AS count
       FROM mail_outbox
       WHERE entry_id = $1
         AND kind = $2
         AND created_at >= NOW() - ($3::text || ' milliseconds')::interval`,
      [entryId, kind, String(windowMs)],
    );
    return rows[0]?.count || 0;
  }

  async latestMailJobAt(entryId, kind) {
    const { rows } = await this.pool.query(
      `SELECT created_at
       FROM mail_outbox
       WHERE entry_id = $1 AND kind = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [entryId, kind],
    );
    return rows[0]?.created_at || null;
  }

  async countSentMailsToday() {
    const { rows } = await this.pool.query(
      `SELECT COUNT(*)::int AS count
       FROM mail_outbox
       WHERE status = 'sent'
         AND sent_at IS NOT NULL
         AND sent_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    );
    return rows[0]?.count || 0;
  }

  /** Inscrições confirmadas/ativas (não conta pending/cancelled/expiradas). */
  async countConfirmedActive() {
    const { rows } = await this.pool.query(
      `SELECT COUNT(*)::int AS count
       FROM waitlist_entries
       WHERE status IN ('confirmed', 'invited')
         AND (expires_at IS NULL OR expires_at > NOW())`,
    );
    return rows[0]?.count || 0;
  }

  async countEntriesByStatus() {
    const { rows } = await this.pool.query(
      `SELECT status, COUNT(*)::int AS count
       FROM waitlist_entries
       WHERE expires_at IS NULL OR expires_at > NOW()
       GROUP BY status`,
    );
    const counts = { pending: 0, confirmed: 0, invited: 0, cancelled: 0 };
    for (const row of rows) {
      if (counts[row.status] !== undefined) counts[row.status] = row.count;
    }
    return counts;
  }

  async countMailJobsByStatus() {
    const { rows } = await this.pool.query(
      `SELECT status, COUNT(*)::int AS count
       FROM mail_outbox
       GROUP BY status`,
    );
    const counts = { pending: 0, processing: 0, sent: 0, failed: 0 };
    for (const row of rows) {
      if (counts[row.status] !== undefined) counts[row.status] = row.count;
    }
    return counts;
  }

  async deferPendingMailJobs(nextAttemptAt) {
    const { rowCount } = await this.pool.query(
      `UPDATE mail_outbox
       SET next_attempt_at = $1,
           updated_at = NOW()
       WHERE status = 'pending'`,
      [nextAttemptAt],
    );
    return rowCount || 0;
  }

  async invalidateTokens(entryId, purpose) {
    if (purpose) {
      await this.pool.query(
        `UPDATE waitlist_tokens
         SET consumed_at = NOW()
         WHERE entry_id = $1 AND purpose = $2 AND consumed_at IS NULL`,
        [entryId, purpose],
      );
      return;
    }
    await this.pool.query(
      `UPDATE waitlist_tokens
       SET consumed_at = NOW()
       WHERE entry_id = $1 AND consumed_at IS NULL`,
      [entryId],
    );
  }

  async runRetentionCleanup({ dryRun = false } = {}) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const pending = await client.query(
        `SELECT id FROM waitlist_entries
         WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at < NOW()`,
      );
      const confirmed = await client.query(
        `SELECT id FROM waitlist_entries
         WHERE status IN ('confirmed', 'invited') AND expires_at IS NOT NULL AND expires_at < NOW()`,
      );
      const cancelled = await client.query(
        `SELECT id FROM waitlist_entries
         WHERE status IN ('cancelled', 'unsubscribed')
           AND COALESCE(cancelled_at, unsubscribed_at, updated_at) < NOW() - ($1::text || ' days')::interval`,
        [String(config.retention.cancelledGraceDays)],
      );

      const ids = [...pending.rows, ...confirmed.rows, ...cancelled.rows].map((r) => r.id);

      if (!dryRun && ids.length) {
        await client.query('DELETE FROM waitlist_entries WHERE id = ANY($1::uuid[])', [ids]);
      }

      const tokens = await client.query(
        `SELECT id FROM waitlist_tokens
         WHERE consumed_at IS NOT NULL OR expires_at < NOW()`,
      );
      if (!dryRun && tokens.rows.length) {
        await client.query(
          `DELETE FROM waitlist_tokens
           WHERE consumed_at IS NOT NULL OR expires_at < NOW()`,
        );
      }

      await client.query('COMMIT');
      return {
        deletedPending: pending.rowCount,
        deletedConfirmedExpired: confirmed.rowCount,
        deletedCancelled: cancelled.rowCount,
        expiredTokens: tokens.rowCount,
        dryRun,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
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
