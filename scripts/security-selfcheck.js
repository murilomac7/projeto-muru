import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.ALLOW_MEMORY_STORE = 'true';
process.env.PUBLIC_BASE_URL = 'https://muru.macode.tech';
process.env.NODE_ENV = 'test';
process.env.TURNSTILE_REQUIRED = 'false';

const { isValidEmail, normalizeEmail } = await import('../server/db.js');
const {
  createEmailRateLimiter,
  isSafeInviteUrl,
  timingSafeEqualString,
} = await import('../server/security.js');

assert.equal(isValidEmail('ok@example.com'), true);
assert.equal(isValidEmail('bad'), false);
assert.equal(normalizeEmail('  A@B.Com '), 'a@b.com');

const tokenA = crypto.randomBytes(32).toString('base64url');
const tokenB = crypto.randomBytes(32).toString('base64url');
assert.notEqual(tokenA, tokenB);
assert.ok(tokenA.length >= 40);

assert.equal(timingSafeEqualString('secret', 'secret'), true);
assert.equal(timingSafeEqualString('secret', 'Secret'), false);

const limiter = createEmailRateLimiter({ windowMs: 60_000, max: 2 });
assert.equal(limiter.check('user@example.com').allowed, true);
assert.equal(limiter.check('user@example.com').allowed, true);
assert.equal(limiter.check('user@example.com').allowed, false);

assert.equal(isSafeInviteUrl('https://muru.macode.tech/convite'), true);
assert.equal(isSafeInviteUrl('http://muru.macode.tech/convite'), false);
assert.equal(isSafeInviteUrl('https://evil.example/phish'), false);

console.log('security-selfcheck: ok');
