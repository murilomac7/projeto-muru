import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { config, smtpConfigured } from './config.js';
import {
  buildCancellationEmail,
  buildConfirmationEmail,
  buildInviteEmail,
} from './mail-templates.js';

export { buildCancellationEmail, buildConfirmationEmail, buildInviteEmail };

let transport = null;
let workerTimer = null;
let processing = false;
let storeRef = null;

const memoryJobs = new Map();

function newId() {
  return crypto.randomUUID();
}

function nowIso() {
  return new Date().toISOString();
}

function createTransport() {
  if (!smtpConfigured()) return null;
  return nodemailer.createTransport({
    host: config.mail.host,
    port: config.mail.port,
    secure: config.mail.secure,
    auth: {
      user: config.mail.user,
      pass: config.mail.pass,
    },
    pool: true,
    maxConnections: 1,
    maxMessages: 20,
    rateDelta: Math.max(1000, Math.floor(60000 / Math.max(1, config.mail.maxPerMinute))),
    rateLimit: 1,
  });
}

function getTransport() {
  if (!smtpConfigured()) return null;
  if (!transport) transport = createTransport();
  return transport;
}

function backoffMs(attempt) {
  const base = config.mail.retryBaseMs;
  const capped = Math.min(config.mail.retryMaxMs, base * 2 ** Math.max(0, attempt - 1));
  const jitter = Math.floor(Math.random() * 500);
  return capped + jitter;
}

function nextUtcMidnightIso() {
  const next = new Date();
  next.setUTCDate(next.getUTCDate() + 1);
  next.setUTCHours(0, 0, 0, 0);
  return next.toISOString();
}

export async function getDailyMailQuota(store = storeRef) {
  const sentToday = store?.countSentMailsToday ? await store.countSentMailsToday() : 0;
  const dailyLimit = config.mail.dailyLimit;
  const dailySafeLimit = Math.min(config.mail.dailySafeLimit, dailyLimit);
  const remainingSafe = Math.max(0, dailySafeLimit - sentToday);
  const remainingHard = Math.max(0, dailyLimit - sentToday);
  return {
    sentToday,
    dailyLimit,
    dailySafeLimit,
    remainingSafe,
    remainingHard,
    paused: remainingSafe <= 0,
    hardStopped: remainingHard <= 0,
    resumesAt: remainingSafe <= 0 ? nextUtcMidnightIso() : null,
  };
}

function logMailEvent(event, details = {}) {
  const safe = { ...details };
  delete safe.to;
  delete safe.html;
  delete safe.text;
  delete safe.subject;
  console.info(`[muru][mail] ${event}`, safe);
}

export function mailReady() {
  return smtpConfigured();
}

export async function deliverMail({ to, subject, text, html }) {
  const tx = getTransport();
  if (!tx) {
    logMailEvent('skipped_no_smtp', { kind: 'direct' });
    return { delivered: false, simulated: true };
  }

  await tx.sendMail({
    from: {
      name: config.mail.fromName,
      address: config.mail.fromAddress,
    },
    replyTo: config.mail.replyTo,
    to,
    subject,
    text,
    html,
  });

  return { delivered: true, simulated: false };
}

async function persistJob(job) {
  if (storeRef?.enqueueMailJob) {
    await storeRef.enqueueMailJob(job);
    return;
  }
  memoryJobs.set(job.id, job);
}

async function updateJob(job) {
  if (storeRef?.updateMailJob) {
    await storeRef.updateMailJob(job);
    return;
  }
  memoryJobs.set(job.id, job);
}

async function claimPendingJobs(limit) {
  if (storeRef?.claimMailJobs) {
    return storeRef.claimMailJobs(limit);
  }

  const now = Date.now();
  const pending = [...memoryJobs.values()]
    .filter((job) => job.status === 'pending' && new Date(job.nextAttemptAt).getTime() <= now)
    .sort((a, b) => new Date(a.nextAttemptAt) - new Date(b.nextAttemptAt))
    .slice(0, limit);

  for (const job of pending) {
    job.status = 'processing';
    job.updatedAt = nowIso();
    memoryJobs.set(job.id, job);
  }
  return pending;
}

export async function enqueueMail({
  entryId = null,
  kind,
  to,
  subject,
  text,
  html,
  processImmediately = true,
}) {
  if (!to || !subject) {
    throw new Error('Mail incompleto.');
  }

  const job = {
    id: newId(),
    entryId,
    kind,
    toEmail: to,
    subject,
    textBody: text,
    htmlBody: html,
    status: 'pending',
    attempts: 0,
    maxAttempts: config.mail.maxAttempts,
    nextAttemptAt: nowIso(),
    lastError: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    sentAt: null,
  };

  await persistJob(job);
  logMailEvent('enqueued', { id: job.id, kind, entryId: entryId || undefined });

  if (processImmediately) {
    await processMailQueue({ limit: 1, preferId: job.id });
  }

  return job;
}

async function processOneJob(job) {
  try {
    const result = await deliverMail({
      to: job.toEmail,
      subject: job.subject,
      text: job.textBody,
      html: job.htmlBody,
    });

    if (result.simulated) {
      job.status = 'sent';
      job.sentAt = nowIso();
      job.updatedAt = nowIso();
      job.attempts += 1;
      await updateJob(job);
      return { ok: true, simulated: true };
    }

    job.status = 'sent';
    job.sentAt = nowIso();
    job.updatedAt = nowIso();
    job.attempts += 1;
    job.lastError = null;
    await updateJob(job);
    logMailEvent('sent', { id: job.id, kind: job.kind, attempts: job.attempts });
    return { ok: true, simulated: false };
  } catch (error) {
    job.attempts += 1;
    job.lastError = String(error.message || error).slice(0, 500);
    job.updatedAt = nowIso();

    if (job.attempts >= job.maxAttempts) {
      job.status = 'failed';
      await updateJob(job);
      console.error('[muru][mail] failed permanently', {
        id: job.id,
        kind: job.kind,
        attempts: job.attempts,
        error: job.lastError,
      });
      return { ok: false, permanent: true };
    }

    job.status = 'pending';
    job.nextAttemptAt = new Date(Date.now() + backoffMs(job.attempts)).toISOString();
    await updateJob(job);
    console.error('[muru][mail] retry scheduled', {
      id: job.id,
      kind: job.kind,
      attempts: job.attempts,
      nextAttemptAt: job.nextAttemptAt,
      error: job.lastError,
    });
    return { ok: false, permanent: false };
  }
}

export async function processMailQueue({ limit = config.mail.batchSize, preferId } = {}) {
  if (processing) return { processed: 0, busy: true };
  processing = true;
  let processed = 0;

  try {
    const quota = await getDailyMailQuota(storeRef);
    if (quota.paused) {
      const deferred = storeRef?.deferPendingMailJobs
        ? await storeRef.deferPendingMailJobs(quota.resumesAt)
        : 0;
      logMailEvent('daily_limit_pause', {
        sentToday: quota.sentToday,
        dailySafeLimit: quota.dailySafeLimit,
        dailyLimit: quota.dailyLimit,
        resumesAt: quota.resumesAt,
        deferred,
      });
      return { processed: 0, deferred: true, quota };
    }

    let budget = Math.min(limit, quota.remainingSafe);

    if (preferId && budget > 0) {
      const preferred = storeRef?.getMailJob
        ? await storeRef.getMailJob(preferId)
        : memoryJobs.get(preferId);
      if (preferred && preferred.status === 'pending') {
        preferred.status = 'processing';
        preferred.updatedAt = nowIso();
        await updateJob(preferred);
        await processOneJob(preferred);
        processed += 1;
        budget -= 1;
      }
    }

    if (budget <= 0) return { processed, quota };

    const jobs = await claimPendingJobs(budget);
    for (const job of jobs) {
      const liveQuota = await getDailyMailQuota(storeRef);
      if (liveQuota.paused || liveQuota.hardStopped) {
        job.status = 'pending';
        job.nextAttemptAt = liveQuota.resumesAt || nextUtcMidnightIso();
        job.updatedAt = nowIso();
        await updateJob(job);
        break;
      }
      await processOneJob(job);
      processed += 1;
    }

    return { processed, quota: await getDailyMailQuota(storeRef) };
  } finally {
    processing = false;
  }
}

export function bindMailStore(store) {
  storeRef = store;
}

export function startMailWorker(store) {
  bindMailStore(store);
  if (workerTimer) clearInterval(workerTimer);
  workerTimer = setInterval(() => {
    processMailQueue().catch((error) => {
      console.error('[muru][mail] worker error', error.message);
    });
  }, config.mail.workerIntervalMs);
  if (typeof workerTimer.unref === 'function') workerTimer.unref();
  logMailEvent('worker_started', {
    intervalMs: config.mail.workerIntervalMs,
    smtp: smtpConfigured(),
    dailySafeLimit: config.mail.dailySafeLimit,
    dailyLimit: config.mail.dailyLimit,
  });
  return {
    stop() {
      if (workerTimer) clearInterval(workerTimer);
      workerTimer = null;
    },
    run: processMailQueue,
  };
}

export async function canSendMail(store, { entryId, kind }) {
  if (!entryId || !store.countRecentMailJobs) {
    return { allowed: true };
  }

  const windowMs = config.mail.perRecipientWindowMs;
  const max =
    kind === 'confirm'
      ? config.mail.maxConfirmPerWindow
      : kind === 'invite'
        ? config.mail.maxInvitePerWindow
        : config.mail.maxGenericPerWindow;

  const recent = await store.countRecentMailJobs(entryId, kind, windowMs);
  if (recent >= max) {
    return { allowed: false, reason: 'recipient_rate_limited', recent, max };
  }

  if (kind === 'confirm' && store.latestMailJobAt) {
    const latest = await store.latestMailJobAt(entryId, 'confirm');
    if (latest) {
      const elapsed = Date.now() - new Date(latest).getTime();
      if (elapsed < config.mail.minResendIntervalMs) {
        return { allowed: false, reason: 'resend_cooldown', retryAfterMs: config.mail.minResendIntervalMs - elapsed };
      }
    }
  }

  return { allowed: true };
}

export async function enqueueConfirmationMail(store, entry, { confirmUrl, cancelUrl }) {
  bindMailStore(store);
  const content = buildConfirmationEmail({ confirmUrl, cancelUrl });
  const job = await enqueueMail({
    entryId: entry.id,
    kind: 'confirm',
    to: entry.email,
    ...content,
  });
  return { sent: true, queued: true, jobId: job.id };
}

export async function enqueueCancellationMail(store, entry) {
  bindMailStore(store);
  if (!entry?.email) return { sent: false, reason: 'missing_entry' };
  const content = buildCancellationEmail();
  const job = await enqueueMail({
    entryId: entry.id,
    kind: 'cancel',
    to: entry.email,
    ...content,
  });
  return { sent: true, queued: true, jobId: job.id };
}

export async function enqueueInviteMail(store, entry, { inviteUrl, cancelUrl }) {
  bindMailStore(store);
  if (!entry || entry.status === 'cancelled') {
    return { sent: false, reason: 'not_eligible' };
  }
  if (!['confirmed', 'invited'].includes(entry.status)) {
    return { sent: false, reason: 'not_confirmed' };
  }

  const content = buildInviteEmail({ inviteUrl, cancelUrl });
  const job = await enqueueMail({
    entryId: entry.id,
    kind: 'invite',
    to: entry.email,
    ...content,
  });
  return { sent: true, queued: true, jobId: job.id };
}

/** Compatível com chamadas antigas: envia via fila. */
export async function sendMail({ to, subject, text, html, entryId = null, kind = 'generic' }) {
  const job = await enqueueMail({ entryId, kind, to, subject, text, html });
  return { delivered: true, queued: true, jobId: job.id };
}
