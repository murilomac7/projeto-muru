import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { isValidEmail, normalizeEmail } from './db.js';
import { buildConfirmationEmail, mailReady, sendMail } from './mail.js';

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createRawToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function sanitizeNameSuggestion(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  if (cleaned.length > 80) return null;
  return cleaned;
}

function sanitizeWishSuggestion(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return null;
  if (cleaned.length > 1000) return null;
  return cleaned;
}

function genericAccepted() {
  return {
    status: 'accepted',
    message:
      'Dá uma olhada no seu e-mail. Se a inscrição precisar de confirmação, as instruções vão chegar por lá.',
  };
}

function tokenExpiryIso() {
  return new Date(Date.now() + config.tokenTtlHours * 60 * 60 * 1000).toISOString();
}

async function issueConfirmationMail(store, entry, { force = false } = {}) {
  if (!mailReady()) {
    throw new Error('Serviço de e-mail indisponível.');
  }

  // Evita spam: só reemite se force (resend) ou se o cadastro acabou de ser criado/reaberto.
  if (!force && entry.status === 'confirmed') {
    return { skipped: true };
  }

  await store.invalidateTokens(entry.id, 'confirm');
  const rawToken = createRawToken();
  await store.createToken({
    entryId: entry.id,
    purpose: 'confirm',
    tokenHash: hashToken(rawToken),
    expiresAt: tokenExpiryIso(),
  });

  const confirmUrl = `${config.publicBaseUrl}/confirmar.html?token=${encodeURIComponent(rawToken)}`;
  const content = buildConfirmationEmail({ confirmUrl });
  await sendMail({ to: entry.email, ...content });
  return { skipped: false };
}

export function createWaitlistRouter(store) {
  const router = Router();

  const limiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'rate_limited',
      message: 'Foram muitas tentativas em pouco tempo. Tente novamente daqui a pouco.',
    },
  });

  router.post('/', limiter, async (req, res) => {
    try {
      const emailRaw = req.body?.email;
      const honeypot = req.body?.website;
      const nameSuggestion = sanitizeNameSuggestion(req.body?.nameSuggestion);
      const wishSuggestion = sanitizeWishSuggestion(req.body?.wishSuggestion);

      // Honeypot: bots preenchem; humanos não veem.
      if (honeypot) {
        return res.status(202).json(genericAccepted());
      }

      if (nameSuggestion === null && req.body?.nameSuggestion) {
        return res.status(400).json({
          error: 'invalid_name',
          message: 'Sua ideia precisa ter até 80 caracteres.',
        });
      }

      if (wishSuggestion === null && req.body?.wishSuggestion) {
        return res.status(400).json({
          error: 'invalid_wish',
          message: 'Sua sugestão precisa ter até 1000 caracteres.',
        });
      }

      if (!isValidEmail(emailRaw)) {
        return res.status(400).json({
          error: 'invalid_email',
          message: 'Confira se o e-mail está escrito certinho.',
        });
      }

      const email = String(emailRaw).trim();
      const emailNormalized = normalizeEmail(email);

      const { entry, created, reopened } = await store.upsertPending({
        email,
        emailNormalized,
        nameSuggestion,
        wishSuggestion,
        privacyNoticeVersion: config.privacy.noticeVersion,
      });

      // Resposta sempre genérica. Só envia e-mail em inscrição nova ou reabertura pós-cancelamento.
      if ((created || reopened) && entry.status === 'pending') {
        try {
          await issueConfirmationMail(store, entry, { force: true });
        } catch (mailError) {
          console.error('[muru] falha ao enfileirar e-mail de confirmação', mailError.message);
          // Cadastro persistido; cliente ainda recebe accepted. Em produção, monitore retries.
        }
      }

      return res.status(202).json(genericAccepted());
    } catch (error) {
      console.error('[muru] waitlist error', error);
      return res.status(503).json({
        error: 'unavailable',
        message: 'Algo deu errado por aqui. Pode tentar de novo?',
      });
    }
  });

  router.post('/confirm', limiter, async (req, res) => {
    try {
      const token = req.body?.token;
      if (!token || typeof token !== 'string' || token.length > 200) {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Este link não está mais disponível. Você pode pedir uma nova confirmação.',
        });
      }

      const tokenHash = hashToken(token);
      const active = await store.findActiveToken(tokenHash, 'confirm');
      if (!active) {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Este link não está mais disponível. Você pode pedir uma nova confirmação.',
        });
      }

      const consumed = await store.consumeToken(active.id);
      if (!consumed) {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Este link não está mais disponível. Você pode pedir uma nova confirmação.',
        });
      }

      const entry = await store.confirmEntry(consumed.entryId);
      if (!entry || entry.status === 'unsubscribed') {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Este link não está mais disponível. Você pode pedir uma nova confirmação.',
        });
      }

      return res.json({
        status: 'confirmed',
        message:
          'Você está na lista! Quando chegar a sua vez, o convite vai aparecer na sua caixa de entrada.',
      });
    } catch (error) {
      console.error('[muru] confirm error', error);
      return res.status(503).json({
        error: 'unavailable',
        message: 'Algo deu errado por aqui. Pode tentar de novo?',
      });
    }
  });

  router.post('/resend', limiter, async (req, res) => {
    try {
      const emailRaw = req.body?.email;
      if (!isValidEmail(emailRaw)) {
        return res.status(202).json(genericAccepted());
      }

      const entry = await store.findByNormalizedEmail(normalizeEmail(emailRaw));
      if (entry && entry.status === 'pending') {
        try {
          await issueConfirmationMail(store, entry, { force: true });
        } catch (mailError) {
          console.error('[muru] resend mail error', mailError.message);
        }
      }

      return res.status(202).json(genericAccepted());
    } catch (error) {
      console.error('[muru] resend error', error);
      return res.status(503).json({
        error: 'unavailable',
        message: 'Algo deu errado por aqui. Pode tentar de novo?',
      });
    }
  });

  router.post('/unsubscribe', limiter, async (req, res) => {
    try {
      const token = req.body?.token;
      if (!token || typeof token !== 'string') {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Não foi possível cancelar com este link.',
        });
      }

      const tokenHash = hashToken(token);
      // Aceita token de confirmação ainda válido ou já usado (até expirar) para cancelamento simples.
      const record = (await store.findActiveToken(tokenHash, 'confirm'))
        || (await store.findTokenAny(tokenHash, 'confirm'));

      if (!record) {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Não foi possível cancelar com este link.',
        });
      }

      await store.unsubscribeEntry(record.entryId);
      await store.invalidateTokens(record.entryId, 'confirm');

      return res.json({
        status: 'unsubscribed',
        message:
          'Pronto, sua inscrição foi cancelada. Você não receberá o convite por esta inscrição.',
      });
    } catch (error) {
      console.error('[muru] unsubscribe error', error);
      return res.status(503).json({
        error: 'unavailable',
        message: 'Algo deu errado por aqui. Pode tentar de novo?',
      });
    }
  });

  return router;
}

export function createConfirmPeekHandler(store) {
  return async function confirmPeek(req, res) {
    const token = req.query.token;
    if (!token || typeof token !== 'string') {
      return res.json({ valid: false });
    }

    const active = await store.findActiveToken(hashToken(token), 'confirm');
    return res.json({
      valid: Boolean(active),
      // Nunca consumir o token no GET (scanners de e-mail).
    });
  };
}
