import { wireShareButtons } from './share.js';

const form = document.getElementById('waitlist-form');
const emailInput = document.getElementById('email');
const nameInput = document.getElementById('name-suggestion');
const wishInput = document.getElementById('wish-suggestion');
const websiteInput = document.getElementById('website');
const submitBtn = document.getElementById('submit-btn');
const statusEl = document.getElementById('form-status');
const sharePanel = document.getElementById('share-panel');

const MESSAGES = {
  invalidEmail: 'Confira se o e-mail está escrito certinho.',
  invalidName: 'Sua ideia precisa ter até 80 caracteres.',
  invalidWish: 'Sua sugestão precisa ter até 1000 caracteres.',
  sending: 'Enviando...',
  accepted:
    'Dá uma olhada no seu e-mail. Se a inscrição precisar de confirmação, as instruções vão chegar por lá.',
  failure: 'Algo deu errado por aqui. Pode tentar de novo?',
  rateLimited: 'Foram muitas tentativas em pouco tempo. Tente novamente daqui a pouco.',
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

    if (res.status === 400) {
      const message = payload?.message || MESSAGES.invalidEmail;
      if (payload?.error === 'invalid_name') {
        nameInput.setAttribute('aria-invalid', 'true');
        nameInput.focus();
      } else if (payload?.error === 'invalid_wish') {
        wishInput.setAttribute('aria-invalid', 'true');
        wishInput.focus();
      } else {
        emailInput.setAttribute('aria-invalid', 'true');
        emailInput.focus();
      }
      setStatus('error', message);
      return;
    }

    if (!res.ok) {
      setStatus('error', payload?.message || MESSAGES.failure);
      return;
    }

    setStatus('success', payload?.message || MESSAGES.accepted);
    sharePanel.hidden = false;
  } catch {
    setStatus('error', MESSAGES.failure);
  } finally {
    submitBtn.disabled = false;
    if (labelSpan) labelSpan.textContent = previousLabel;
    else submitBtn.textContent = previousLabel;
  }
});
