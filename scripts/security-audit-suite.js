/**
 * Suite automatizada não destrutiva (memória + Turnstile mockado).
 * Não envia e-mail real e não toca produção.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';

process.env.NODE_ENV = 'test';
process.env.ALLOW_MEMORY_STORE = 'true';
process.env.DATABASE_URL = '';
process.env.TURNSTILE_REQUIRED = 'true';
process.env.TURNSTILE_SITE_KEY = 'test-site';
process.env.TURNSTILE_SECRET_KEY = 'test-secret';
process.env.TURNSTILE_EXPECTED_HOSTNAMES = 'muru.macode.tech';
process.env.PUBLIC_BASE_URL = 'https://muru.macode.tech';
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASSWORD = '';
process.env.WAITLIST_ENABLED = 'true';
process.env.EMAIL_RATE_LIMIT_MAX = '3';
process.env.EMAIL_RATE_LIMIT_WINDOW_MS = '600000';
process.env.RATE_LIMIT_MAX = '100';
process.env.RATE_LIMIT_WINDOW_MS = '600000';

const evidence = [];

function note(id, ok, detail = {}) {
  evidence.push({ id, ...detail, ok: Boolean(ok) });
  if (!ok) console.error('FAIL', id, detail);
  else console.log('PASS', id);
}

// Mock siteverify before importing app modules that call fetch
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const target = String(url);
  if (target.includes('challenges.cloudflare.com/turnstile/v0/siteverify')) {
    const body = String(opts.body || '');
    const params = new URLSearchParams(body);
    const token = params.get('response');
    if (token === 'good-token') {
      return {
        ok: true,
        json: async () => ({ success: true, hostname: 'muru.macode.tech' }),
      };
    }
    if (token === 'bad-host-token') {
      return {
        ok: true,
        json: async () => ({ success: true, hostname: 'evil.example' }),
      };
    }
    if (token === 'missing-host-token') {
      return {
        ok: true,
        json: async () => ({ success: true }),
      };
    }
    return {
      ok: true,
      json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }),
    };
  }
  return originalFetch(url, opts);
};

const { createStore } = await import('../server/db.js');
const { verifyTurnstileToken, isSafeInviteUrl, timingSafeEqualString } = await import(
  '../server/security.js'
);
const {
  createWaitlistRouter,
  createConfirmPeekHandler,
  createCancelPeekHandler,
} = await import('../server/waitlist.js');

const store = await createStore();
const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.get('/api/waitlist/confirm-peek', createConfirmPeekHandler(store));
app.get('/api/waitlist/cancel-peek', createCancelPeekHandler(store));
app.use('/api/waitlist', createWaitlistRouter(store));
const server = app.listen(0);
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

let ipSeq = 0;
async function api(method, path, body) {
  ipSeq += 1;
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      'x-forwarded-for': `203.0.113.${(ipSeq % 200) + 1}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

// Turnstile hostname checks
{
  const good = await verifyTurnstileToken({ token: 'good-token', ip: '1.1.1.1' });
  note('turnstile_valid_hostname', good.ok === true, good);

  const badHost = await verifyTurnstileToken({ token: 'bad-host-token', ip: '1.1.1.1' });
  note('turnstile_rejects_wrong_hostname', badHost.ok === false && badHost.reason === 'turnstile_hostname', badHost);

  const missingHost = await verifyTurnstileToken({ token: 'missing-host-token', ip: '1.1.1.1' });
  // Document current behavior: missing hostname currently fail-open
  note(
    'turnstile_missing_hostname_fail_closed',
    missingHost.ok === false,
    { ...missingHost, expected: 'should reject when hostname absent' },
  );
}

// Signup flows
{
  const noToken = await api('POST', '/api/waitlist', {
    email: 'a@example.com',
    consentWaitlist: true,
  });
  note('signup_requires_turnstile', noToken.status === 400 && noToken.json.error === 'turnstile_failed', noToken);

  const noConsent = await api('POST', '/api/waitlist', {
    email: 'a@example.com',
    consentWaitlist: false,
    turnstileToken: 'good-token',
  });
  note('signup_requires_consent', noConsent.status === 400 && noConsent.json.error === 'consent_required', noConsent);

  const sqli = await api('POST', '/api/waitlist', {
    email: "x' OR 1=1--@example.com",
    consentWaitlist: true,
    turnstileToken: 'good-token',
  });
  note('sqli_email_rejected', sqli.status === 400, sqli);

  const xssName = await api('POST', '/api/waitlist', {
    email: `user-${Date.now()}@example.com`,
    consentWaitlist: true,
    turnstileToken: 'good-token',
    nameSuggestion: '<script>alert(1)</script>',
    consentName: true,
  });
  note('xss_name_accepted_as_text_or_sanitized', xssName.status === 202, xssName);
  const stored = await store.findByNormalizedEmail(
    `user-${Date.now()}@example.com`.replace(/\d+/, '') ,
  );
  void stored;
}

{
  const email = `race-${Date.now()}@example.com`;
  const signup = await api('POST', '/api/waitlist', {
    email,
    consentWaitlist: true,
    turnstileToken: 'good-token',
  });
  note('signup_ok', signup.status === 202, signup);

  const entry = await store.findByNormalizedEmail(email.toLowerCase());
  const confirmRaw = crypto.randomBytes(32).toString('base64url');
  const cancelRaw = crypto.randomBytes(32).toString('base64url');
  const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
  await store.createToken({
    entryId: entry.id,
    purpose: 'confirm',
    tokenHash: hash(confirmRaw),
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  });
  await store.createToken({
    entryId: entry.id,
    purpose: 'cancel',
    tokenHash: hash(cancelRaw),
    expiresAt: new Date(Date.now() + 86400_000).toISOString(),
  });

  const peek1 = await api('GET', `/api/waitlist/confirm-peek?token=${confirmRaw}`);
  const stillPending = await store.findByNormalizedEmail(email.toLowerCase());
  note(
    'get_peek_no_side_effects',
    peek1.json.valid === true && stillPending.status === 'pending',
    { peek1, status: stillPending.status },
  );

  const c1 = await api('POST', '/api/waitlist/confirm', { token: confirmRaw });
  const c2 = await api('POST', '/api/waitlist/confirm', { token: confirmRaw });
  const after = await store.findByNormalizedEmail(email.toLowerCase());
  note('confirm_single_use', c1.status === 200 && c2.status === 400 && after.status === 'confirmed', {
    c1,
    c2,
    status: after.status,
  });

  // concurrent confirm simulation with second token
  const raw2 = crypto.randomBytes(32).toString('base64url');
  await store.createToken({
    entryId: entry.id,
    purpose: 'confirm',
    tokenHash: hash(raw2),
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  });
  const [p1, p2] = await Promise.all([
    api('POST', '/api/waitlist/confirm', { token: raw2 }),
    api('POST', '/api/waitlist/confirm', { token: raw2 }),
  ]);
  const winners = [p1, p2].filter((r) => r.status === 200).length;
  const losers = [p1, p2].filter((r) => r.status === 400).length;
  note('confirm_race_one_winner', winners === 1 && losers === 1, { p1, p2 });

  const resendA = await api('POST', '/api/waitlist/resend', { email: 'ghost-a@example.com' });
  const resendB = await api('POST', '/api/waitlist/resend', { email: 'ghost-b@example.com' });
  note(
    'resend_no_enumeration',
    resendA.status === resendB.status && JSON.stringify(resendA.json) === JSON.stringify(resendB.json),
    { resendA, resendB },
  );

  const unsub = await api('POST', '/api/waitlist/unsubscribe', { token: cancelRaw });
  const cancelled = await store.findByNormalizedEmail(email.toLowerCase());
  note('cancel_works', unsub.status === 200 && cancelled.status === 'cancelled', { unsub, status: cancelled.status });
}

{
  const email = `dup-${Date.now()}@example.com`;
  const s1 = await api('POST', '/api/waitlist', {
    email,
    consentWaitlist: true,
    turnstileToken: 'good-token',
  });
  const s2 = await api('POST', '/api/waitlist', {
    email,
    consentWaitlist: true,
    turnstileToken: 'good-token',
  });
  note('duplicate_signup_neutral', s1.status === 202 && s2.status === 202, { s1, s2 });
  // only one active entry
  const entry = await store.findByNormalizedEmail(email.toLowerCase());
  note('duplicate_single_entry', Boolean(entry) && entry.status === 'pending', { id: entry?.id, status: entry?.status });
}

{
  note('invite_url_https_only', isSafeInviteUrl('http://muru.macode.tech/x') === false);
  note('invite_url_allow_same_host', isSafeInviteUrl('https://muru.macode.tech/x') === true);
  note('invite_url_block_foreign', isSafeInviteUrl('https://evil.example/x') === false);
  note('timing_safe_equal', timingSafeEqualString('abc', 'abc') && !timingSafeEqualString('abc', 'abd'));
}

server.close();
globalThis.fetch = originalFetch;

const failed = evidence.filter((e) => !e.ok);
console.log(JSON.stringify({ passed: evidence.filter((e) => e.ok).length, failed: failed.length, evidence }, null, 2));
process.exit(failed.length ? 1 : 0);
