import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { assertProductionReady, config, smtpConfigured } from './config.js';
import { createStore } from './db.js';
import { startRetentionScheduler } from './retention.js';
import {
  createCancelPeekHandler,
  createConfirmPeekHandler,
  createWaitlistRouter,
} from './waitlist.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, '..', 'public');

assertProductionReady();

const store = await createStore();
await store.migrate?.();
const retention = startRetentionScheduler(store);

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

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'projeto-muru-waitlist',
    waitlistEnabled: config.waitlistEnabled,
    smtpConfigured: smtpConfigured(),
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

app.post('/api/internal/cleanup', async (req, res) => {
  if (!config.cleanupSecret || req.get('x-cleanup-secret') !== config.cleanupSecret) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const dryRun = req.body?.dryRun === true;
  const result = await retention.run({ dryRun });
  return res.json(result);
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
  console.info(`[muru] PUBLIC_BASE_URL=${config.publicBaseUrl}`);
});
