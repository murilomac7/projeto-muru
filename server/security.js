import crypto from 'node:crypto';
import { config } from './config.js';

export function timingSafeEqualString(a, b) {
  const left = Buffer.from(String(a ?? ''), 'utf8');
  const right = Buffer.from(String(b ?? ''), 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function isHttpsRequest(req) {
  if (req.secure) return true;
  const proto = String(req.get('x-forwarded-proto') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https';
}

export function enforceHttps(req, res, next) {
  if (config.nodeEnv !== 'production') return next();
  if (isHttpsRequest(req)) return next();
  const host = req.get('host') || 'localhost';
  return res.redirect(301, `https://${host}${req.originalUrl}`);
}

export function createEmailRateLimiter({
  windowMs = 60 * 60 * 1000,
  max = 5,
  name = 'email',
} = {}) {
  const hits = new Map();

  function prune(now) {
    for (const [key, stamps] of hits.entries()) {
      const fresh = stamps.filter((ts) => now - ts < windowMs);
      if (fresh.length) hits.set(key, fresh);
      else hits.delete(key);
    }
  }

  return {
    name,
    check(key) {
      const now = Date.now();
      if (hits.size > 5000) prune(now);
      const normalized = String(key || '').toLowerCase();
      if (!normalized) return { allowed: true, remaining: max };
      const stamps = (hits.get(normalized) || []).filter((ts) => now - ts < windowMs);
      if (stamps.length >= max) {
        hits.set(normalized, stamps);
        return {
          allowed: false,
          remaining: 0,
          retryAfterMs: windowMs - (now - stamps[0]),
        };
      }
      stamps.push(now);
      hits.set(normalized, stamps);
      return { allowed: true, remaining: Math.max(0, max - stamps.length) };
    },
  };
}

export async function verifyTurnstileToken({ token, ip }) {
  if (!config.turnstile.secretKey) {
    return { ok: false, reason: 'turnstile_not_configured' };
  }
  if (!token || typeof token !== 'string' || token.length > 2048) {
    return { ok: false, reason: 'turnstile_missing' };
  }

  const body = new URLSearchParams();
  body.set('secret', config.turnstile.secretKey);
  body.set('response', token);
  if (ip) body.set('remoteip', ip);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    if (!data?.success) {
      return { ok: false, reason: 'turnstile_failed', codes: data?.['error-codes'] || [] };
    }

    const expectedHostnames = config.turnstile.expectedHostnames;
    if (expectedHostnames.length) {
      if (!data.hostname || !expectedHostnames.includes(data.hostname)) {
        return { ok: false, reason: 'turnstile_hostname' };
      }
    }

    return { ok: true, hostname: data.hostname || null };
  } catch {
    return { ok: false, reason: 'turnstile_unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export function isSafeInviteUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const allowed = new Set(
    [config.publicBaseUrl, ...config.inviteUrlAllowlist]
      .filter(Boolean)
      .map((item) => {
        try {
          return new URL(item).hostname;
        } catch {
          return null;
        }
      })
      .filter(Boolean),
  );
  return allowed.has(url.hostname);
}

export function publicError(_req, res) {
  if (res.headersSent) return;
  res.status(500).json({
    error: 'unavailable',
    message: 'Não conseguimos concluir agora. Tente novamente em instantes.',
  });
}
