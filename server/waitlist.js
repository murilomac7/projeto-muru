import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  CONSENT_VERSION,
  NAME_CONSENT_VERSION,
  UPDATES_CONSENT_VERSION,
  config,
  turnstileConfigured,
} from './config.js';
import { isValidEmail, normalizeEmail } from './db.js';
import {
  canSendMail,
  enqueueCancellationMail,
  enqueueConfirmationMail,
  enqueueInviteMail,
  mailReady,
} from './mail.js';
import { createEmailRateLimiter, verifyTurnstileToken } from './security.js';

const emailLimiter = createEmailRateLimiter({
  windowMs: config.emailRateLimitWindowMs,
  max: config.emailRateLimitMax,
});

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

function asBool(value) {
  return value === true || value === 'true' || value === 'on' || value === '1';
}

function genericAccepted(mailSent) {
  return {
    status: 'accepted',
    message: mailSent
      ? 'Quase lá! Confira seu e-mail para confirmar sua inscrição.'
      : 'Recebemos sua solicitação. Assim que a confirmação puder ser enviada, avisamos por e-mail.',
  };
}

function tokenExpiryIso(hours = config.tokenTtlHours) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

function cancelTokenExpiryIso() {
  return new Date(Date.now() + config.cancelTokenDays * 24 * 60 * 60 * 1000).toISOString();
}

async function issueConfirmationMail(store, entry) {
  if (!mailReady()) {
    return { sent: false, reason: 'smtp_unavailable' };
  }

  const gate = await canSendMail(store, { entryId: entry.id, kind: 'confirm' });
  if (!gate.allowed) {
    return { sent: false, reason: gate.reason };
  }

  await store.invalidateTokens(entry.id, 'confirm');
  await store.invalidateTokens(entry.id, 'cancel');

  const confirmRaw = createRawToken();
  const cancelRaw = createRawToken();

  await store.createToken({
    entryId: entry.id,
    purpose: 'confirm',
    tokenHash: hashToken(confirmRaw),
    expiresAt: tokenExpiryIso(),
  });
  await store.createToken({
    entryId: entry.id,
    purpose: 'cancel',
    tokenHash: hashToken(cancelRaw),
    expiresAt: cancelTokenExpiryIso(),
  });

  const confirmUrl = `${config.publicBaseUrl}/confirmar?token=${encodeURIComponent(confirmRaw)}`;
  const cancelUrl = `${config.publicBaseUrl}/sair?token=${encodeURIComponent(cancelRaw)}`;
  return enqueueConfirmationMail(store, entry, { confirmUrl, cancelUrl });
}

async function ensureCancelToken(store, entry) {
  const cancelRaw = createRawToken();
  await store.createToken({
    entryId: entry.id,
    purpose: 'cancel',
    tokenHash: hashToken(cancelRaw),
    expiresAt: cancelTokenExpiryIso(),
  });
  return `${config.publicBaseUrl}/sair?token=${encodeURIComponent(cancelRaw)}`;
}

export async function sendInviteToEntry(store, entry, { inviteUrl } = {}) {
  if (!mailReady()) return { sent: false, reason: 'smtp_unavailable' };
  if (!inviteUrl || typeof inviteUrl !== 'string') {
    return { sent: false, reason: 'invite_url_required' };
  }
  if (!entry || entry.status === 'cancelled') return { sent: false, reason: 'not_eligible' };
  if (!['confirmed', 'invited'].includes(entry.status)) {
    return { sent: false, reason: 'not_confirmed' };
  }

  const gate = await canSendMail(store, { entryId: entry.id, kind: 'invite' });
  if (!gate.allowed) {
    return { sent: false, reason: gate.reason };
  }

  const cancelUrl = await ensureCancelToken(store, entry);
  const result = await enqueueInviteMail(store, entry, {
    inviteUrl,
    cancelUrl,
  });

  if (result.sent) {
    await store.markInvited(entry.id);
  }
  return result;
}

/** Cache em memória do contador público (TTL configurável, padrão 60s). */
let counterCache = { at: 0, count: null };

export function invalidateWaitlistCounterCache() {
  counterCache = { at: 0, count: null };
}

export function createWaitlistRouter(store) {
  const router = Router();

  const limiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: Math.min(config.rateLimitMax, 10),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'rate_limited',
      message: 'Foram muitas tentativas em pouco tempo. Tente novamente daqui a pouco.',
    },
  });

  const counterLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'rate_limited',
      message: 'Muitas consultas. Tente novamente em instantes.',
    },
  });

  /** Total agregado de confirmados ativos — sem e-mails ou IDs. */
  router.get('/count', counterLimiter, async (_req, res) => {
    try {
      if (!config.waitlistCounter.enabled) {
        return res.json({ visible: false });
      }

      const now = Date.now();
      let count = counterCache.count;
      if (count === null || now - counterCache.at >= config.waitlistCounter.cacheTtlMs) {
        count = await store.countConfirmedActive();
        counterCache = { at: now, count };
      }

      const visible = count >= config.waitlistCounter.minCount;
      if (!visible) {
        return res.json({ visible: false });
      }

      return res.json({ visible: true, count });
    } catch (error) {
      console.error('[muru] waitlist counter error', error.message);
      return res.status(503).json({
        error: 'unavailable',
        visible: false,
      });
    }
  });

  router.post('/', limiter, async (req, res) => {
    try {
      if (!config.waitlistEnabled) {
        return res.status(503).json({
          error: 'waitlist_disabled',
          message: 'As inscrições estão temporariamente pausadas.',
        });
      }

      if (config.turnstile.required && !turnstileConfigured()) {
        return res.status(503).json({
          error: 'waitlist_disabled',
          message: 'As inscrições estão temporariamente pausadas.',
        });
      }

      const emailRaw = req.body?.email;
      const honeypot = req.body?.website;
      const nameSuggestion = sanitizeNameSuggestion(req.body?.nameSuggestion);
      const wishSuggestion = sanitizeWishSuggestion(req.body?.wishSuggestion);
      const consentWaitlist = asBool(req.body?.consentWaitlist);
      const consentUpdates = asBool(req.body?.consentUpdates);
      const consentName = asBool(req.body?.consentName);
      const consentWish = asBool(req.body?.consentWish);
      const turnstileToken = req.body?.turnstileToken || req.body?.['cf-turnstile-response'];
      const now = new Date().toISOString();

      if (honeypot) {
        return res.status(202).json(genericAccepted(false));
      }

      if (config.turnstile.required || turnstileConfigured()) {
        const verified = await verifyTurnstileToken({
          token: turnstileToken,
          ip: req.ip,
        });
        if (!verified.ok) {
          return res.status(400).json({
            error: 'turnstile_failed',
            message: 'Confirme que você não é um robô e tente novamente.',
          });
        }
      }

      if (!consentWaitlist) {
        return res.status(400).json({
          error: 'consent_required',
          message: 'Para entrar na lista, é preciso autorizar o uso do e-mail para o convite.',
        });
      }

      if (nameSuggestion && !consentName) {
        return res.status(400).json({
          error: 'name_consent_required',
          message: 'Para enviar uma sugestão de nome, confirme que autoriza esse uso.',
        });
      }

      if (wishSuggestion && !consentWish) {
        return res.status(400).json({
          error: 'wish_consent_required',
          message: 'Para enviar uma sugestão sobre o produto, confirme que autoriza esse uso.',
        });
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

      const emailGate = emailLimiter.check(`signup:${emailNormalized}`);
      if (!emailGate.allowed) {
        return res.status(429).json({
          error: 'rate_limited',
          message: 'Foram muitas tentativas em pouco tempo. Tente novamente daqui a pouco.',
        });
      }

      const { entry, created, reopened } = await store.upsertPending({
        email,
        emailNormalized,
        nameSuggestion: consentName ? nameSuggestion : null,
        wishSuggestion: consentWish ? wishSuggestion : null,
        privacyNoticeVersion: config.privacy.noticeVersion,
        consentVersion: CONSENT_VERSION,
        consentedAt: now,
        nameConsentVersion: nameSuggestion && consentName ? NAME_CONSENT_VERSION : null,
        nameConsentedAt: nameSuggestion && consentName ? now : null,
        wishConsentVersion: wishSuggestion && consentWish ? NAME_CONSENT_VERSION : null,
        wishConsentedAt: wishSuggestion && consentWish ? now : null,
        updatesOptIn: consentUpdates,
        updatesConsentVersion: consentUpdates ? UPDATES_CONSENT_VERSION : null,
        updatesConsentedAt: consentUpdates ? now : null,
      });

      if (['confirmed', 'invited'].includes(entry.status)) {
        return res.status(200).json({
          status: 'already_confirmed',
          message: 'Esse e-mail já está inscrito na lista. Quando chegar sua vez, a gente te avisa.',
        });
      }

      if (!created && !reopened && entry.status === 'pending') {
        return res.status(202).json({
          status: 'pending_confirmation',
          message:
            'Esse e-mail já está na lista, mas ainda falta confirmar. Confira a caixa de entrada e o spam — ou peça um novo link abaixo.',
        });
      }

      let mailSent = false;
      if ((created || reopened) && entry.status === 'pending') {
        try {
          const mail = await issueConfirmationMail(store, entry);
          mailSent = Boolean(mail.sent);
        } catch (mailError) {
          console.error('[muru] falha ao enviar e-mail de confirmação', mailError.message);
        }
      }

      return res.status(202).json(genericAccepted(mailSent));
    } catch (error) {
      console.error('[muru] waitlist error', error);
      return res.status(503).json({
        error: 'unavailable',
        message: 'Não conseguimos concluir agora. Tente novamente em instantes.',
      });
    }
  });

  router.post('/confirm', limiter, async (req, res) => {
    try {
      const token = req.body?.token;
      if (!token || typeof token !== 'string' || token.length < 20 || token.length > 200) {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Esse link não está mais disponível. Você pode pedir um novo.',
        });
      }

      const tokenHash = hashToken(token);
      const active = await store.findActiveToken(tokenHash, 'confirm');
      if (!active) {
        const prior = await store.findTokenAny(tokenHash, 'confirm');
        if (prior?.entryId) {
          const priorEntry = await store.findById(prior.entryId);
          if (priorEntry && ['confirmed', 'invited'].includes(priorEntry.status)) {
            return res.json({
              status: 'confirmed',
              alreadyConfirmed: true,
              message: 'Pronto! Você já está na lista. Quando chegar sua vez, a gente te avisa.',
            });
          }
        }
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Esse link não está mais disponível. Você pode pedir um novo.',
        });
      }

      const consumed = await store.consumeToken(active.id);
      if (!consumed) {
        const raced = await store.findById(active.entryId);
        if (raced && ['confirmed', 'invited'].includes(raced.status)) {
          return res.json({
            status: 'confirmed',
            alreadyConfirmed: true,
            message: 'Pronto! Você já está na lista. Quando chegar sua vez, a gente te avisa.',
          });
        }
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Esse link não está mais disponível. Você pode pedir um novo.',
        });
      }

      const entry = await store.confirmEntry(consumed.entryId);
      if (!entry || entry.status === 'cancelled') {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Esse link não está mais disponível. Você pode pedir um novo.',
        });
      }

      invalidateWaitlistCounterCache();

      return res.json({
        status: 'confirmed',
        message: 'Pronto! Você está na lista. Quando chegar sua vez, a gente te avisa.',
      });
    } catch (error) {
      console.error('[muru] confirm error', error);
      return res.status(503).json({
        error: 'unavailable',
        message: 'Não conseguimos concluir agora. Tente novamente em instantes.',
      });
    }
  });

  router.post('/resend', limiter, async (req, res) => {
    try {
      const emailRaw = req.body?.email;
      if (!isValidEmail(emailRaw)) {
        return res.status(400).json({
          error: 'invalid_email',
          message: 'Confira se o e-mail está escrito certinho.',
        });
      }

      const emailNormalized = normalizeEmail(emailRaw);
      const emailGate = emailLimiter.check(`resend:${emailNormalized}`);
      if (!emailGate.allowed) {
        return res.status(429).json({
          error: 'rate_limited',
          message: 'Espera um pouco antes de pedir outro link.',
        });
      }

      const entry = await store.findByNormalizedEmail(emailNormalized);

      if (entry && ['confirmed', 'invited'].includes(entry.status)) {
        return res.status(200).json({
          status: 'already_confirmed',
          message: 'Esse e-mail já está inscrito na lista. Quando chegar sua vez, a gente te avisa.',
        });
      }

      if (!entry || entry.status !== 'pending') {
        return res.status(202).json({
          status: 'accepted',
          message: 'Se esse e-mail estiver pendente de confirmação, você recebe um novo link em breve.',
        });
      }

      let mailSent = false;
      try {
        const mail = await issueConfirmationMail(store, entry);
        mailSent = Boolean(mail.sent);
      } catch (mailError) {
        console.error('[muru] resend mail error', mailError.message);
      }

      return res.status(202).json({
        status: mailSent ? 'resent' : 'resend_wait',
        message: mailSent
          ? 'Pronto — enviamos outro link. Confira a caixa de entrada e o spam.'
          : 'Ainda não dá pra reenviar. Espera um pouco e tenta de novo.',
      });
    } catch (error) {
      console.error('[muru] resend error', error);
      return res.status(503).json({
        error: 'unavailable',
        message: 'Não conseguimos concluir agora. Tente novamente em instantes.',
      });
    }
  });

  router.post('/unsubscribe', limiter, async (req, res) => {
    try {
      const token = req.body?.token;
      if (!token || typeof token !== 'string') {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Esse link não está mais disponível. Você pode pedir um novo.',
        });
      }

      const tokenHash = hashToken(token);
      const record =
        (await store.findActiveToken(tokenHash, 'cancel')) ||
        (await store.findActiveToken(tokenHash, 'confirm')) ||
        (await store.findTokenAny(tokenHash, 'cancel')) ||
        (await store.findTokenAny(tokenHash, 'confirm'));

      if (!record) {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Esse link não está mais disponível. Você pode pedir um novo.',
        });
      }

      const entry = await store.findById(record.entryId);
      await store.cancelEntry(record.entryId);
      await store.invalidateTokens(record.entryId);

      if (entry && mailReady()) {
        try {
          await enqueueCancellationMail(store, entry);
        } catch (mailError) {
          console.error('[muru] cancel mail error', mailError.message);
        }
      }

      return res.json({
        status: 'cancelled',
        message: 'Tudo certo. Você saiu da lista de espera.',
      });
    } catch (error) {
      console.error('[muru] unsubscribe error', error);
      return res.status(503).json({
        error: 'unavailable',
        message: 'Não conseguimos concluir agora. Tente novamente em instantes.',
      });
    }
  });

  router.post('/updates/opt-out', limiter, async (req, res) => {
    try {
      const token = req.body?.token;
      if (!token || typeof token !== 'string') {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Esse link não está mais disponível. Você pode pedir um novo.',
        });
      }

      const tokenHash = hashToken(token);
      const record =
        (await store.findActiveToken(tokenHash, 'cancel')) ||
        (await store.findTokenAny(tokenHash, 'cancel')) ||
        (await store.findActiveToken(tokenHash, 'confirm')) ||
        (await store.findTokenAny(tokenHash, 'confirm'));

      if (!record) {
        return res.status(400).json({
          error: 'invalid_token',
          message: 'Esse link não está mais disponível. Você pode pedir um novo.',
        });
      }

      await store.revokeUpdates(record.entryId);
      return res.json({
        status: 'updates_revoked',
        message: 'Pronto. Você deixou de receber novidades e continua na lista de espera.',
      });
    } catch (error) {
      console.error('[muru] updates opt-out error', error);
      return res.status(503).json({
        error: 'unavailable',
        message: 'Não conseguimos concluir agora. Tente novamente em instantes.',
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
    const tokenHash = hashToken(token);
    const active = await store.findActiveToken(tokenHash, 'confirm');
    if (active) {
      return res.json({ valid: true, status: 'pending' });
    }

    const prior = await store.findTokenAny(tokenHash, 'confirm');
    if (prior?.entryId) {
      const entry = await store.findById(prior.entryId);
      if (entry && ['confirmed', 'invited'].includes(entry.status)) {
        return res.json({
          valid: false,
          alreadyConfirmed: true,
          status: entry.status,
        });
      }
    }

    return res.json({ valid: false });
  };
}

export function createCancelPeekHandler(store) {
  return async function cancelPeek(req, res) {
    const token = req.query.token;
    if (!token || typeof token !== 'string') {
      return res.json({ valid: false });
    }
    const tokenHash = hashToken(token);
    const active =
      (await store.findActiveToken(tokenHash, 'cancel')) ||
      (await store.findActiveToken(tokenHash, 'confirm'));
    return res.json({ valid: Boolean(active) });
  };
}
