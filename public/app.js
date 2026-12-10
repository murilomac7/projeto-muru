import { wireShareButtons } from './share.js';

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
const sharePanel = document.getElementById('share-panel');

const MESSAGES = {
  invalidEmail: 'Confira se o e-mail está escrito certinho.',
  invalidName: 'Sua ideia precisa ter até 80 caracteres.',
  invalidWish: 'Sua sugestão precisa ter até 1000 caracteres.',
  consentRequired: 'Para entrar na lista, é preciso autorizar o uso do e-mail para o convite.',
  nameConsent: 'Para enviar uma sugestão de nome, confirme que autoriza esse uso.',
  wishConsent: 'Para enviar uma sugestão sobre o produto, confirme que autoriza esse uso.',
  sending: 'Enviando...',
  failure: 'Não conseguimos concluir agora. Tente novamente em instantes.',
  rateLimited: 'Foram muitas tentativas em pouco tempo. Tente novamente daqui a pouco.',
  disabled: 'As inscrições estão temporariamente pausadas.',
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
      return;
    }

    if (res.status === 503 && payload?.error === 'waitlist_disabled') {
      setStatus('error', payload?.message || MESSAGES.disabled);
      return;
    }

    if (res.status === 400) {
      setStatus('error', payload?.message || MESSAGES.invalidEmail);
      return;
    }

    if (!res.ok) {
      setStatus('error', payload?.message || MESSAGES.failure);
      return;
    }

    setStatus('success', payload?.message || 'Quase lá! Confira seu e-mail para confirmar sua inscrição.');
    sharePanel.hidden = false;
  } catch {
    setStatus('error', MESSAGES.failure);
  } finally {
    submitBtn.disabled = false;
    if (labelSpan) labelSpan.textContent = previousLabel;
    else submitBtn.textContent = previousLabel;
  }
});

syncOptionalConsents();
