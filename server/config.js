import dotenv from 'dotenv';

dotenv.config();

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== '') return value;
  }
  return '';
}

const nodeEnv = process.env.NODE_ENV || 'development';
const databaseUrl = process.env.DATABASE_PRIVATE_URL || process.env.DATABASE_URL || '';
const allowMemory = bool(process.env.ALLOW_MEMORY_STORE, false);
const devMode = bool(process.env.DEV_MODE, nodeEnv !== 'production' && !databaseUrl);

export const CONSENT_VERSION = process.env.CONSENT_VERSION || '2026-12-10-v1';
export const UPDATES_CONSENT_VERSION = process.env.UPDATES_CONSENT_VERSION || '2026-12-10-updates-v1';
export const NAME_CONSENT_VERSION = process.env.NAME_CONSENT_VERSION || '2026-12-10-name-v1';

const smtpFromAddress = firstDefined(
  process.env.SMTP_FROM,
  process.env.SMTP_USER,
  'convites@macode.tech',
);
const smtpFromName = firstDefined(process.env.SMTP_FROM_NAME, 'Projeto Muru');
const privacyEmail = firstDefined(
  process.env.PRIVACY_EMAIL,
  process.env.PRIVACY_CONTACT_EMAIL,
  'privacidade@macode.tech',
);

export const config = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv,
  devMode,
  allowMemory,
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(
    /\/$/,
    '',
  ),
  databaseUrl,
  waitlistEnabled: bool(process.env.WAITLIST_ENABLED, true),
  waitlistCounter: {
    enabled: bool(process.env.WAITLIST_COUNTER_ENABLED, true),
    minCount: Math.max(0, Number(process.env.WAITLIST_COUNTER_MIN_COUNT) || 50),
    cacheTtlMs: Math.max(5_000, Number(process.env.WAITLIST_COUNTER_CACHE_TTL_MS) || 60_000),
  },
  mail: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 465,
    secure: bool(process.env.SMTP_SECURE, true),
    user: process.env.SMTP_USER || '',
    pass: firstDefined(process.env.SMTP_PASSWORD, process.env.SMTP_PASS),
    fromAddress: smtpFromAddress,
    fromName: smtpFromName,
    from: `${smtpFromName} <${smtpFromAddress}>`,
    replyTo: firstDefined(process.env.MAIL_REPLY_TO, privacyEmail),
    maxAttempts: Number(process.env.MAIL_MAX_ATTEMPTS) || 5,
    retryBaseMs: Number(process.env.MAIL_RETRY_BASE_MS) || 30_000,
    retryMaxMs: Number(process.env.MAIL_RETRY_MAX_MS) || 30 * 60 * 1000,
    workerIntervalMs: Number(process.env.MAIL_WORKER_INTERVAL_MS) || 10_000,
    batchSize: Number(process.env.MAIL_BATCH_SIZE) || 10,
    maxPerMinute: Number(process.env.MAIL_MAX_PER_MINUTE) || 20,
    perRecipientWindowMs: Number(process.env.MAIL_RECIPIENT_WINDOW_MS) || 24 * 60 * 60 * 1000,
    maxConfirmPerWindow: Number(process.env.MAIL_MAX_CONFIRM_PER_WINDOW) || 3,
    maxInvitePerWindow: Number(process.env.MAIL_MAX_INVITE_PER_WINDOW) || 1,
    maxGenericPerWindow: Number(process.env.MAIL_MAX_GENERIC_PER_WINDOW) || 5,
    minResendIntervalMs: Number(process.env.MAIL_MIN_RESEND_INTERVAL_MS) || 2 * 60 * 1000,
    dailyLimit: Number(process.env.SMTP_DAILY_LIMIT) || 1000,
    dailySafeLimit: Number(process.env.SMTP_DAILY_SAFE_LIMIT) || 900,
  },
  privacy: {
    brandName: process.env.PRIVACY_BRAND_NAME || 'MACODE',
    controllerName:
      process.env.PRIVACY_CONTROLLER_NAME ||
      'MURILO MOURA MACEDO DESENVOLVIMENTO DE SOFTWARE LTDA',
    controllerCnpj: process.env.PRIVACY_CONTROLLER_CNPJ || '60.305.641/0001-86',
    contactEmail: privacyEmail,
    noticeVersion: process.env.PRIVACY_NOTICE_VERSION || '2026-12-11-v2',
    lastUpdated: process.env.PRIVACY_LAST_UPDATED || '11/12/2026',
    mailProvider: 'Hostinger',
    mailProviderNote:
      process.env.PRIVACY_MAIL_PROVIDER_NOTE ||
      'Envio de e-mails via SMTP autenticado Hostinger (SSL/TLS, porta 465), remetente convites@macode.tech.',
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
  inviteSecret: firstDefined(process.env.INVITE_SECRET, process.env.CLEANUP_SECRET),
  turnstile: {
    siteKey: process.env.TURNSTILE_SITE_KEY || '',
    secretKey: process.env.TURNSTILE_SECRET_KEY || '',
    required: bool(
      process.env.TURNSTILE_REQUIRED,
      nodeEnv === 'production',
    ),
    expectedHostnames: String(process.env.TURNSTILE_EXPECTED_HOSTNAMES || 'muru.macode.tech')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  },
  /** Token público do Cloudflare Web Analytics (só ativa em production). */
  cloudflareAnalytics: {
    token: String(process.env.CLOUDFLARE_ANALYTICS_TOKEN || '').trim(),
  },
  emailRateLimitMax: Number(process.env.EMAIL_RATE_LIMIT_MAX) || 5,
  emailRateLimitWindowMs: Number(process.env.EMAIL_RATE_LIMIT_WINDOW_MS) || 60 * 60 * 1000,
  inviteUrlAllowlist: String(process.env.INVITE_URL_ALLOWLIST || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
};

export function turnstileConfigured() {
  return Boolean(config.turnstile.siteKey && config.turnstile.secretKey);
}

/** Web Analytics: production + token configurado. Token é público por design da Cloudflare. */
export function cloudflareAnalyticsEnabled() {
  return config.nodeEnv === 'production' && Boolean(config.cloudflareAnalytics.token);
}

export function assertProductionReady() {
  if (config.nodeEnv === 'production' && config.allowMemory && !config.databaseUrl) {
    throw new Error('ALLOW_MEMORY_STORE não é permitido em produção.');
  }
  if (config.databaseUrl) return;
  if (config.allowMemory) return;
  throw new Error(
    'DATABASE_URL é obrigatório para persistência. Para testes locais sem banco, defina ALLOW_MEMORY_STORE=true.',
  );
}

export function smtpConfigured() {
  return Boolean(config.mail.host && config.mail.user && config.mail.pass);
}
