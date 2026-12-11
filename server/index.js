import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import {
  assertProductionReady,
  cloudflareAnalyticsEnabled,
  config,
  smtpConfigured,
  turnstileConfigured,
} from './config.js';
import { createStore, isValidEmail, normalizeEmail } from './db.js';
import { getDailyMailQuota, processMailQueue, startMailWorker } from './mail.js';
import { startRetentionScheduler } from './retention.js';
import {
  enforceHttps,
  isSafeInviteUrl,
  publicError,
  timingSafeEqualString,
} from './security.js';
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

app.use(enforceHttps);

const turnstileOrigins = turnstileConfigured()
  ? ['https://challenges.cloudflare.com']
  : [];

const youtubeOrigins = [
  'https://www.youtube.com',
  'https://www.youtube-nocookie.com',
];

/** Scripts da IFrame API (widgetapi carrega de s.ytimg.com). */
const youtubeScriptOrigins = [
  'https://www.youtube.com',
  'https://www.youtube-nocookie.com',
  'https://s.ytimg.com',
];

/** Cloudflare Web Analytics (manual): hosts exatos, sem wildcard. */
const analyticsScriptOrigins = cloudflareAnalyticsEnabled()
  ? ['https://static.cloudflareinsights.com']
  : [];
const analyticsConnectOrigins = cloudflareAnalyticsEnabled()
  ? ['https://cloudflareinsights.com']
  : [];

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': [
          "'self'",
          ...turnstileOrigins,
          ...youtubeScriptOrigins,
          ...analyticsScriptOrigins,
        ],
        'style-src': ["'self'"],
        'font-src': ["'self'", 'data:'],
        'img-src': ["'self'", 'data:', 'https://i.ytimg.com'],
        'media-src': ["'self'"],
        'connect-src': ["'self'", ...turnstileOrigins, ...analyticsConnectOrigins],
        'frame-src': [...turnstileOrigins, ...youtubeOrigins],
        'frame-ancestors': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'object-src': ["'none'"],
        'upgrade-insecure-requests': [],
      },
    },
    hsts: {
      maxAge: 15_552_000,
      includeSubDomains: true,
      preload: false,
    },
    // no-referrer impede embeds do YouTube (erro 153). Origin no cross-origin basta.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false,
  }),
);

app.use(express.json({ limit: '32kb' }));

const globalApiLimiter = rateLimit({
  windowMs: config.rateLimitWindowMs,
  max: Math.max(config.rateLimitMax * 3, 60),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'rate_limited',
    message: 'Foram muitas tentativas em pouco tempo. Tente novamente daqui a pouco.',
  },
});

app.use('/api/', globalApiLimiter);

if (config.corsOrigin) {
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    return next();
  });
}

const startedAt = Date.now();

app.get('/api/health', async (_req, res) => {
  res.json({
    ok: true,
    service: 'projeto-muru-waitlist',
    waitlistEnabled: config.waitlistEnabled,
    smtpConfigured: smtpConfigured(),
    turnstileConfigured: turnstileConfigured(),
    analyticsConfigured: cloudflareAnalyticsEnabled(),
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    ts: new Date().toISOString(),
  });
});

app.get('/api/internal/status', async (req, res) => {
  if (!requireInternalSecret(req, res)) return;
  try {
    const [entries, mail, quota] = await Promise.all([
      store.countEntriesByStatus(),
      store.countMailJobsByStatus(),
      getDailyMailQuota(store),
    ]);
    return res.json({
      ok: true,
      ts: new Date().toISOString(),
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      waitlistEnabled: config.waitlistEnabled,
      smtpConfigured: smtpConfigured(),
      turnstileConfigured: turnstileConfigured(),
      entries,
      mail,
      quota,
    });
  } catch (error) {
    console.error('[muru] internal status error', error.message);
    return publicError(req, res);
  }
});

app.get('/api/privacy-meta', (_req, res) => {
  const analyticsOn = cloudflareAnalyticsEnabled();
  res.json({
    brandName: config.privacy.brandName,
    controllerName: config.privacy.controllerName,
    controllerCnpj: config.privacy.controllerCnpj,
    contactEmail: config.privacy.contactEmail,
    noticeVersion: config.privacy.noticeVersion,
    lastUpdated: config.privacy.lastUpdated,
    waitlistEnabled: config.waitlistEnabled,
    turnstile: {
      required: Boolean(config.turnstile.required && turnstileConfigured()),
      siteKey: turnstileConfigured() ? config.turnstile.siteKey : '',
    },
    analytics: {
      enabled: analyticsOn,
      /** Token público do beacon; só exposto quando analytics está ativo. */
      token: analyticsOn ? config.cloudflareAnalytics.token : '',
    },
  });
});

function requireInternalSecret(req, res) {
  const secret = config.inviteSecret || config.cleanupSecret;
  const provided =
    req.get('x-internal-secret') || req.get('x-cleanup-secret') || req.get('x-invite-secret') || '';
  if (!secret || !timingSafeEqualString(secret, provided)) {
    res.status(401).json({ error: 'unauthorized' });
    return false;
  }
  return true;
}

app.post('/api/internal/cleanup', async (req, res) => {
  if (!requireInternalSecret(req, res)) return;
  try {
    const dryRun = req.body?.dryRun === true;
    const result = await retention.run({ dryRun });
    return res.json(result);
  } catch (error) {
    console.error('[muru] cleanup error', error.message);
    return publicError(req, res);
  }
});

app.post('/api/internal/mail/process', async (req, res) => {
  if (!requireInternalSecret(req, res)) return;
  try {
    const result = await processMailQueue({
      limit: Number(req.body?.limit) || config.mail.batchSize,
    });
    return res.json(result);
  } catch (error) {
    console.error('[muru] mail process error', error.message);
    return publicError(req, res);
  }
});

app.post('/api/internal/mail/quota', async (req, res) => {
  if (!requireInternalSecret(req, res)) return;
  try {
    return res.json(await getDailyMailQuota(store));
  } catch (error) {
    console.error('[muru] quota error', error.message);
    return publicError(req, res);
  }
});

app.post('/api/internal/invites', async (req, res) => {
  if (!requireInternalSecret(req, res)) return;

  try {
    const inviteUrl = req.body?.inviteUrl;
    if (!isSafeInviteUrl(inviteUrl)) {
      return res.status(400).json({ error: 'invite_url_invalid' });
    }

    const entryIds = Array.isArray(req.body?.entryIds) ? req.body.entryIds.slice(0, 50) : [];
    const emails = Array.isArray(req.body?.emails) ? req.body.emails.slice(0, 50) : [];
    const results = [];

    for (const id of entryIds) {
      if (typeof id !== 'string' || id.length > 80) {
        results.push({ entryId: id, sent: false, reason: 'invalid_id' });
        continue;
      }
      const entry = await store.findById(id);
      const outcome = await sendInviteToEntry(store, entry, { inviteUrl });
      results.push({ entryId: id, ...outcome });
    }

    for (const email of emails) {
      if (!isValidEmail(email)) {
        results.push({ email: '[redacted]', sent: false, reason: 'invalid_email' });
        continue;
      }
      const entry = await store.findByNormalizedEmail(normalizeEmail(email));
      const outcome = await sendInviteToEntry(store, entry, { inviteUrl });
      results.push({ entryId: entry?.id || null, ...outcome });
    }

    return res.json({
      queued: results.filter((r) => r.sent).length,
      results,
    });
  } catch (error) {
    console.error('[muru] invites error', error.message);
    return publicError(req, res);
  }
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

/* Atribuições fora do ar — não servir o HTML estático */
app.get(['/atribuicoes', '/atribuicoes.html'], (_req, res) => {
  res.status(404).sendFile(path.join(publicDir, '404.html'));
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

app.use((error, req, res, _next) => {
  console.error('[muru] unhandled', error?.message || error);
  return publicError(req, res);
});

app.listen(config.port, '0.0.0.0', () => {
  console.info(`[muru] ouvindo em 0.0.0.0:${config.port}`);
  console.info(`[muru] WAITLIST_ENABLED=${config.waitlistEnabled}`);
  console.info(
    `[muru] WAITLIST_COUNTER enabled=${config.waitlistCounter.enabled} min=${config.waitlistCounter.minCount}`,
  );
  console.info(`[muru] SMTP=${smtpConfigured()}`);
  console.info(`[muru] TURNSTILE=${turnstileConfigured()} required=${config.turnstile.required}`);
  console.info(`[muru] PUBLIC_BASE_URL=${config.publicBaseUrl}`);
  void mailWorker;
});
