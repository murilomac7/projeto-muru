import { wireShareButtons } from './share.js';

const form = document.getElementById('waitlist-form');
const emailInput = document.getElementById('email');
const nameInput = document.getElementById('name-suggestion');
const websiteInput = document.getElementById('website');
const submitBtn = document.getElementById('submit-btn');
const statusEl = document.getElementById('form-status');
const sharePanel = document.getElementById('share-panel');

const MESSAGES = {
  invalidEmail: 'Confira se o endereço de e-mail está correto.',
  invalidName: 'A sugestão de nome deve ter no máximo 80 caracteres.',
  sending: 'Enviando...',
  accepted:
    'Confira sua caixa de entrada! Se necessário, enviaremos um e-mail para confirmar seu pré-cadastro.',
  failure: 'Não foi possível concluir agora. Tente novamente em instantes.',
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

  const email = emailInput.value.trim();
  const nameSuggestion = nameInput.value.trim();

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

  submitBtn.disabled = true;
  const previousLabel = submitBtn.querySelector('span')?.textContent || submitBtn.textContent;
  const labelSpan = submitBtn.querySelector('span');
  if (labelSpan) labelSpan.textContent = MESSAGES.sending;
  else submitBtn.textContent = MESSAGES.sending;

  try {
    const res = await fetch('/api/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        nameSuggestion: nameSuggestion || undefined,
        website: websiteInput?.value || '',
      }),
    });

    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (res.status === 400) {
      const message = payload?.message || MESSAGES.invalidEmail;
      if (payload?.error === 'invalid_name') {
        nameInput.setAttribute('aria-invalid', 'true');
        nameInput.focus();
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
