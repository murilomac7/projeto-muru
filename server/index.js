import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { assertProductionReady, config, smtpConfigured } from './config.js';
import { createStore, isValidEmail, normalizeEmail } from './db.js';
import { getDailyMailQuota, processMailQueue, startMailWorker } from './mail.js';
import { startRetentionScheduler } from './retention.js';
import {
  createCancelPeekHandler,
  createConfirmPeekHandler,
  createWaitlistRouter,
  sendInviteToEntry,
} from './waitlist.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, '..', 'public');

assertProductionReady();

const store = await createStore();
await store.migrate?.();
const retention = startRetentionScheduler(store);
const mailWorker = startMailWorker(store);

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'"],
        'font-src': ["'self'", 'data:'],
        'img-src': ["'self'", 'data:'],
        'connect-src': ["'self'"],
        'frame-ancestors': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
      },
    },
    referrerPolicy: { policy: 'no-referrer' },
  }),
);

app.use(express.json({ limit: '32kb' }));

if (config.corsOrigin) {
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    return next();
  });
}

app.get('/api/health', async (_req, res) => {
  const mailQuota = await getDailyMailQuota(store).catch(() => null);
  res.json({
    ok: true,
    service: 'projeto-muru-waitlist',
    waitlistEnabled: config.waitlistEnabled,
    smtpConfigured: smtpConfigured(),
    mailQuota: mailQuota
      ? {
          sentToday: mailQuota.sentToday,
          dailySafeLimit: mailQuota.dailySafeLimit,
          dailyLimit: mailQuota.dailyLimit,
          paused: mailQuota.paused,
        }
      : null,
  });
});

app.get('/api/privacy-meta', (_req, res) => {
  res.json({
    brandName: config.privacy.brandName,
    controllerName: config.privacy.controllerName,
    controllerCnpj: config.privacy.controllerCnpj,
    contactEmail: config.privacy.contactEmail,
    noticeVersion: config.privacy.noticeVersion,
    lastUpdated: config.privacy.lastUpdated,
    waitlistEnabled: config.waitlistEnabled,
  });
});

function requireInternalSecret(req, res) {
  const secret = config.inviteSecret || config.cleanupSecret;
  const provided = req.get('x-internal-secret') || req.get('x-cleanup-secret') || req.get('x-invite-secret');
  if (!secret || provided !== secret) {
    res.status(401).json({ error: 'unauthorized' });
    return false;
  }
  return true;
}

app.post('/api/internal/cleanup', async (req, res) => {
  if (!requireInternalSecret(req, res)) return;
  const dryRun = req.body?.dryRun === true;
  const result = await retention.run({ dryRun });
  return res.json(result);
});

app.post('/api/internal/mail/process', async (req, res) => {
  if (!requireInternalSecret(req, res)) return;
  const result = await processMailQueue({
    limit: Number(req.body?.limit) || config.mail.batchSize,
  });
  return res.json(result);
});

app.post('/api/internal/invites', async (req, res) => {
  if (!requireInternalSecret(req, res)) return;

  const inviteUrl = req.body?.inviteUrl;
  if (!inviteUrl || typeof inviteUrl !== 'string') {
    return res.status(400).json({ error: 'invite_url_required' });
  }

  const entryIds = Array.isArray(req.body?.entryIds) ? req.body.entryIds : [];
  const emails = Array.isArray(req.body?.emails) ? req.body.emails : [];
  const results = [];

  for (const id of entryIds.slice(0, 50)) {
    const entry = await store.findById(id);
    const outcome = await sendInviteToEntry(store, entry, { inviteUrl });
    results.push({ entryId: id, ...outcome });
  }

  for (const email of emails.slice(0, 50)) {
    if (!isValidEmail(email)) {
      results.push({ email, sent: false, reason: 'invalid_email' });
      continue;
    }
    const entry = await store.findByNormalizedEmail(normalizeEmail(email));
    const outcome = await sendInviteToEntry(store, entry, { inviteUrl });
    results.push({ email, entryId: entry?.id || null, ...outcome });
  }

  return res.json({
    queued: results.filter((r) => r.sent).length,
    results,
  });
});

app.get('/api/waitlist/confirm-peek', createConfirmPeekHandler(store));
app.get('/api/waitlist/cancel-peek', createCancelPeekHandler(store));
app.use('/api/waitlist', createWaitlistRouter(store));

app.get('/privacidade.html', (_req, res) => {
  res.redirect(301, '/privacidade');
});

app.get('/confirmar.html', (req, res) => {
  const query = new URLSearchParams(req.query).toString();
  res.redirect(301, `/confirmar${query ? `?${query}` : ''}`);
});

app.use(
  express.static(publicDir, {
    extensions: ['html'],
    setHeaders(res, filePath) {
      if (filePath.endsWith('confirmar.html') || filePath.endsWith('sair.html')) {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      }
    },
  }),
);

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'not_found' });
  }
  return res.status(404).sendFile(path.join(publicDir, '404.html'));
});

app.listen(config.port, '0.0.0.0', () => {
  console.info(`[muru] ouvindo em 0.0.0.0:${config.port}`);
  console.info(`[muru] WAITLIST_ENABLED=${config.waitlistEnabled}`);
  console.info(`[muru] SMTP=${smtpConfigured()}`);
  console.info(`[muru] MAIL_FROM=${config.mail.from}`);
  console.info(`[muru] PUBLIC_BASE_URL=${config.publicBaseUrl}`);
  void mailWorker;
});
