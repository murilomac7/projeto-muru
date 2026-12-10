import dotenv from 'dotenv';

dotenv.config();

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

const nodeEnv = process.env.NODE_ENV || 'development';
const databaseUrl = process.env.DATABASE_URL || process.env.DATABASE_PRIVATE_URL || '';
const allowMemory = bool(process.env.ALLOW_MEMORY_STORE, false);
const devMode = bool(process.env.DEV_MODE, nodeEnv !== 'production' && !databaseUrl);

export const CONSENT_VERSION = process.env.CONSENT_VERSION || '2026-12-10-v1';
export const UPDATES_CONSENT_VERSION = process.env.UPDATES_CONSENT_VERSION || '2026-12-10-updates-v1';
export const NAME_CONSENT_VERSION = process.env.NAME_CONSENT_VERSION || '2026-12-10-name-v1';

export const config = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv,
  devMode,
  allowMemory,
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, ''),
  databaseUrl,
  waitlistEnabled: bool(process.env.WAITLIST_ENABLED, true),
  mail: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 465,
    secure: bool(process.env.SMTP_SECURE, true),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Projeto Muru <privacidade@macode.tech>',
    replyTo: process.env.MAIL_REPLY_TO || process.env.PRIVACY_CONTACT_EMAIL || 'privacidade@macode.tech',
  },
  privacy: {
    brandName: process.env.PRIVACY_BRAND_NAME || 'MACODE',
    controllerName:
      process.env.PRIVACY_CONTROLLER_NAME ||
      'MURILO MOURA MACEDO DESENVOLVIMENTO DE SOFTWARE LTDA',
    controllerCnpj: process.env.PRIVACY_CONTROLLER_CNPJ || '60.305.641/0001-86',
    contactEmail: process.env.PRIVACY_CONTACT_EMAIL || 'privacidade@macode.tech',
    noticeVersion: process.env.PRIVACY_NOTICE_VERSION || CONSENT_VERSION,
    lastUpdated: process.env.PRIVACY_LAST_UPDATED || '10/12/2026',
    mailProviderNote: process.env.PRIVACY_MAIL_PROVIDER_NOTE || '',
  },
  retention: {
    pendingDays: Number(process.env.RETENTION_PENDING_DAYS) || 30,
    confirmedMaxMonths: Number(process.env.RETENTION_CONFIRMED_MAX_MONTHS) || 24,
    afterInviteDays: Number(process.env.RETENTION_AFTER_INVITE_DAYS) || 90,
    cancelledGraceDays: Number(process.env.RETENTION_CANCELLED_GRACE_DAYS) || 30,
  },
  corsOrigin: process.env.CORS_ORIGIN || '',
  tokenTtlHours: Number(process.env.TOKEN_TTL_HOURS) || 48,
  cancelTokenDays: Number(process.env.CANCEL_TOKEN_DAYS) || 400,
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX) || 20,
  cleanupIntervalMs: Number(process.env.CLEANUP_INTERVAL_MS) || 24 * 60 * 60 * 1000,
  cleanupSecret: process.env.CLEANUP_SECRET || '',
};

export function assertProductionReady() {
  if (config.databaseUrl) return;
  if (config.allowMemory) return;
  throw new Error(
    'DATABASE_URL é obrigatório para persistência. Para testes locais sem banco, defina ALLOW_MEMORY_STORE=true.',
  );
}

export function smtpConfigured() {
  return Boolean(config.mail.host && config.mail.user && config.mail.pass);
}
