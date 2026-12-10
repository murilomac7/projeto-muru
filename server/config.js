import dotenv from 'dotenv';

dotenv.config();

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

const nodeEnv = process.env.NODE_ENV || 'development';
const databaseUrl = process.env.DATABASE_URL || process.env.DATABASE_PRIVATE_URL || '';
// Persistência em memória só se explicitamente liberada E sem banco.
const allowMemory = bool(process.env.ALLOW_MEMORY_STORE, false);
const devMode = bool(process.env.DEV_MODE, nodeEnv !== 'production' && !databaseUrl);

export const config = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv,
  devMode,
  allowMemory,
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, ''),
  databaseUrl,
  mail: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: bool(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Projeto Muru <noreply@localhost>',
  },
  privacy: {
    controllerName: process.env.PRIVACY_CONTROLLER_NAME || '[Nome do controlador — a definir]',
    contactEmail: process.env.PRIVACY_CONTACT_EMAIL || '[e-mail de contato — a definir]',
    retentionNote: process.env.PRIVACY_RETENTION_NOTE || '[prazo de retenção — a definir]',
    noticeVersion: process.env.PRIVACY_NOTICE_VERSION || '1',
  },
  corsOrigin: process.env.CORS_ORIGIN || '',
  tokenTtlHours: Number(process.env.TOKEN_TTL_HOURS) || 48,
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX) || 20,
};

export function assertProductionReady() {
  if (config.databaseUrl) return;
  if (config.allowMemory) return;
  throw new Error(
    'DATABASE_URL é obrigatório para persistência. Para testes locais sem banco, defina ALLOW_MEMORY_STORE=true.',
  );
}
