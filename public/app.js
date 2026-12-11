import { wireShareButtons } from './share.js';
import { initMuruMp4 } from './player.js';
import { celebrateWaitlistSuccess, initLandingEggs } from './eggs.js';
import { initWaitlistCounter } from './counter.js';
import { initCloudflareAnalytics } from './analytics.js';

const form = document.getElementById('waitlist-form');
const emailInput = document.getElementById('email');
const nameInput = document.getElementById('name-suggestion');
const wishInput = document.getElementById('wish-suggestion');
const websiteInput = document.getElementById('website');
const consentWaitlist = document.getElementById('consent-waitlist');
const consentUpdates = document.getElementById('consent-updates');
const consentName = document.getElementById('consent-name');
const consentWish = document.getElementById('consent-wish');
const consentNameWrap = document.getElementById('consent-name-wrap');
const consentWishWrap = document.getElementById('consent-wish-wrap');
const submitBtn = document.getElementById('submit-btn');
const statusEl = document.getElementById('form-status');
const resendWrap = document.getElementById('resend-wrap');
const resendLinkBtn = document.getElementById('resend-link-btn');
const sharePanel = document.getElementById('share-panel');
const turnstileWrap = document.getElementById('turnstile-wrap');
const turnstileWidget = document.getElementById('turnstile-widget');

let lastSignupEmail = '';

const MESSAGES = {
  invalidEmail: 'Confira se o e-mail está escrito certinho.',
  invalidName: 'Sua ideia precisa ter até 80 caracteres.',
  invalidWish: 'Sua sugestão precisa ter até 1000 caracteres.',
  consentRequired: 'Para entrar na lista, é preciso autorizar o uso do e-mail para o convite.',
  nameConsent: 'Para enviar uma sugestão de nome, confirme que autoriza esse uso.',
  wishConsent: 'Para enviar uma sugestão sobre o produto, confirme que autoriza esse uso.',
  turnstileRequired: 'Confirme que você não é um robô e tente novamente.',
  sending: 'Enviando...',
  failure: 'Não conseguimos concluir agora. Tente novamente em instantes.',
  rateLimited: 'Foram muitas tentativas em pouco tempo. Tente novamente daqui a pouco.',
  disabled: 'As inscrições estão temporariamente pausadas.',
};

let turnstile = {
  required: false,
  siteKey: '',
  widgetId: null,
};

function setStatus(type, message) {
  statusEl.hidden = false;
  statusEl.className = `status status-${type}`;
  statusEl.textContent = message;
}

function clearStatus() {
  statusEl.hidden = true;
  statusEl.textContent = '';
  statusEl.className = 'status';
}

function showResendPrompt(email) {
  lastSignupEmail = String(email || '').trim();
  if (!resendWrap || !lastSignupEmail) return;
  resendWrap.hidden = false;
}

function hideResendPrompt() {
  if (resendWrap) resendWrap.hidden = true;
}

function isValidEmail(value) {
  const email = String(value || '').trim();
  if (email.length < 3 || email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function syncOptionalConsents() {
  const hasName = Boolean(nameInput.value.trim());
  const hasWish = Boolean(wishInput.value.trim());
  consentNameWrap.hidden = !hasName;
  consentWishWrap.hidden = !hasWish;
  if (!hasName) consentName.checked = false;
  if (!hasWish) consentWish.checked = false;
}

function getTurnstileToken() {
  if (!turnstile.required || !window.turnstile || turnstile.widgetId === null) return '';
  try {
    return window.turnstile.getResponse(turnstile.widgetId) || '';
  } catch {
    return '';
  }
}

function resetTurnstile() {
  if (!window.turnstile || turnstile.widgetId === null) return;
  try {
    window.turnstile.reset(turnstile.widgetId);
  } catch {
    // ignore
  }
}

function loadTurnstileScript() {
  return new Promise((resolve, reject) => {
    if (window.turnstile) {
      resolve();
      return;
    }
    const existing = document.querySelector('script[data-muru-turnstile]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('turnstile_script')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.muruTurnstile = '1';
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('turnstile_script')));
    document.head.appendChild(script);
  });
}

async function setupPrivacyIntegrations() {
  try {
    const res = await fetch('/api/privacy-meta');
    const data = await res.json();

    try {
      if (data?.analytics?.enabled && data?.analytics?.token) {
        initCloudflareAnalytics(data.analytics.token);
      }
    } catch {
      /* analytics nunca bloqueia o formulário */
    }

    turnstile.required = Boolean(data?.turnstile?.required && data?.turnstile?.siteKey);
    turnstile.siteKey = data?.turnstile?.siteKey || '';

    if (!turnstile.required) {
      turnstileWrap.hidden = true;
      return;
    }

    await loadTurnstileScript();
    turnstileWrap.hidden = false;
    turnstile.widgetId = window.turnstile.render(turnstileWidget, {
      sitekey: turnstile.siteKey,
      theme: 'light',
      appearance: 'always',
    });
  } catch {
    if (turnstile.required) {
      setStatus('error', MESSAGES.failure);
    }
  }
}

nameInput?.addEventListener('input', syncOptionalConsents);
wishInput?.addEventListener('input', syncOptionalConsents);

wireShareButtons({
  shareBtn: document.getElementById('share-btn'),
  copyBtn: document.getElementById('copy-btn'),
  onMessage: (message) => setStatus('info', message),
});

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearStatus();
  emailInput.setAttribute('aria-invalid', 'false');
  nameInput.setAttribute('aria-invalid', 'false');
  wishInput.setAttribute('aria-invalid', 'false');

  const email = emailInput.value.trim();
  const nameSuggestion = nameInput.value.trim();
  const wishSuggestion = wishInput.value.trim();
  const turnstileToken = getTurnstileToken();

  if (!isValidEmail(email)) {
    emailInput.setAttribute('aria-invalid', 'true');
    setStatus('error', MESSAGES.invalidEmail);
    emailInput.focus();
    return;
  }

  if (!consentWaitlist.checked) {
    setStatus('error', MESSAGES.consentRequired);
    consentWaitlist.focus();
    return;
  }

  if (nameSuggestion && !consentName.checked) {
    setStatus('error', MESSAGES.nameConsent);
    consentName.focus();
    return;
  }

  if (wishSuggestion && !consentWish.checked) {
    setStatus('error', MESSAGES.wishConsent);
    consentWish.focus();
    return;
  }

  if (nameSuggestion.length > 80) {
    nameInput.setAttribute('aria-invalid', 'true');
    setStatus('error', MESSAGES.invalidName);
    nameInput.focus();
    return;
  }

  if (wishSuggestion.length > 1000) {
    wishInput.setAttribute('aria-invalid', 'true');
    setStatus('error', MESSAGES.invalidWish);
    wishInput.focus();
    return;
  }

  if (turnstile.required && !turnstileToken) {
    setStatus('error', MESSAGES.turnstileRequired);
    return;
  }

  submitBtn.disabled = true;
  const labelSpan = submitBtn.querySelector('span');
  const previousLabel = labelSpan?.textContent || submitBtn.textContent;
  if (labelSpan) labelSpan.textContent = MESSAGES.sending;
  else submitBtn.textContent = MESSAGES.sending;

  try {
    const res = await fetch('/api/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        nameSuggestion: nameSuggestion || undefined,
        wishSuggestion: wishSuggestion || undefined,
        consentWaitlist: consentWaitlist.checked,
        consentUpdates: consentUpdates.checked,
        consentName: consentName.checked,
        consentWish: consentWish.checked,
        website: websiteInput?.value || '',
        turnstileToken: turnstileToken || undefined,
      }),
    });

    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (res.status === 429) {
      setStatus('error', payload?.message || MESSAGES.rateLimited);
      resetTurnstile();
      return;
    }

    if (res.status === 503 && payload?.error === 'waitlist_disabled') {
      setStatus('error', payload?.message || MESSAGES.disabled);
      return;
    }

    if (res.status === 400) {
      setStatus('error', payload?.message || MESSAGES.invalidEmail);
      resetTurnstile();
      return;
    }

    if (!res.ok) {
      setStatus('error', payload?.message || MESSAGES.failure);
      resetTurnstile();
      return;
    }

    const statusKind = payload?.status;
    const message =
      payload?.message || 'Quase lá! Confira seu e-mail para confirmar sua inscrição.';

    if (statusKind === 'already_confirmed') {
      setStatus('info', message);
      hideResendPrompt();
      sharePanel.hidden = false;
      resetTurnstile();
      return;
    }

    if (statusKind === 'pending_confirmation') {
      setStatus('info', message);
      showResendPrompt(email);
      sharePanel.hidden = false;
      resetTurnstile();
      return;
    }

    setStatus('success', message);
    showResendPrompt(email);
    const submitRect = submitBtn.getBoundingClientRect();
    celebrateWaitlistSuccess({
      clientX: submitRect.left + submitRect.width / 2,
      clientY: submitRect.top + submitRect.height / 2,
    });
    sharePanel.hidden = false;
    resetTurnstile();
  } catch {
    setStatus('error', MESSAGES.failure);
    resetTurnstile();
  } finally {
    submitBtn.disabled = false;
    if (labelSpan) labelSpan.textContent = previousLabel;
    else submitBtn.textContent = previousLabel;
  }
});

resendLinkBtn?.addEventListener('click', async () => {
  const email = lastSignupEmail || String(emailInput?.value || '').trim();
  if (!isValidEmail(email)) {
    setStatus('error', MESSAGES.invalidEmail);
    return;
  }

  resendLinkBtn.disabled = true;
  const previous = resendLinkBtn.textContent;
  resendLinkBtn.textContent = 'Enviando...';

  try {
    const res = await fetch('/api/waitlist/resend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const payload = await res.json().catch(() => ({}));

    if (res.status === 429) {
      setStatus('info', payload?.message || 'Espera um pouco antes de pedir outro link.');
      return;
    }

    if (!res.ok) {
      setStatus('error', payload?.message || MESSAGES.failure);
      return;
    }

    if (payload?.status === 'already_confirmed') {
      setStatus('info', payload.message);
      hideResendPrompt();
      return;
    }

    setStatus(payload?.status === 'resent' ? 'success' : 'info', payload?.message || 'Se esse e-mail estiver pendente, o link chega em breve.');
  } catch {
    setStatus('error', MESSAGES.failure);
  } finally {
    resendLinkBtn.disabled = false;
    resendLinkBtn.textContent = previous;
  }
});

syncOptionalConsents();
setupPrivacyIntegrations();
initMuruMp4(document);
initLandingEggs(document);
initWaitlistCounter(document);
