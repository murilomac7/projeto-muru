import { wireShareButtons } from './share.js';
import { celebrateCounterJoin } from './counter.js';

const params = new URLSearchParams(window.location.search);
const token = params.get('token') || '';

const copyEl = document.getElementById('confirm-copy');
const statusEl = document.getElementById('confirm-status');
const confirmBtn = document.getElementById('confirm-btn');
const resendToggle = document.getElementById('resend-toggle');
const resendForm = document.getElementById('resend-form');
const sharePanel = document.getElementById('share-panel');

const MESSAGES = {
  invalidLink: 'Esse link não está mais disponível. Você pode pedir um novo.',
  ready: 'Encontramos sua inscrição. Confirme abaixo para entrar na lista.',
  checkingError: 'Não conseguimos concluir agora. Tente novamente em instantes.',
  confirmed: 'Pronto! Você está na lista. Quando chegar sua vez, a gente te avisa.',
  failure: 'Não conseguimos concluir agora. Tente novamente em instantes.',
};

function setStatus(type, message) {
  statusEl.hidden = false;
  statusEl.className = `status status-${type}`;
  statusEl.textContent = message;
}

wireShareButtons({
  shareBtn: document.getElementById('share-btn'),
  copyBtn: document.getElementById('copy-btn'),
  onMessage: (message) => setStatus('info', message),
});

async function peekToken() {
  if (!token) {
    copyEl.textContent = MESSAGES.invalidLink;
    resendToggle.hidden = false;
    return;
  }

  try {
    const res = await fetch(`/api/waitlist/confirm-peek?token=${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!data.valid) {
      copyEl.textContent = MESSAGES.invalidLink;
      resendToggle.hidden = false;
      return;
    }

    copyEl.textContent = MESSAGES.ready;
    confirmBtn.hidden = false;
  } catch {
    copyEl.textContent = MESSAGES.checkingError;
    resendToggle.hidden = false;
  }
}

confirmBtn?.addEventListener('click', async () => {
  confirmBtn.disabled = true;
  const labelSpan = confirmBtn.querySelector('span');
  const previous = labelSpan?.textContent || confirmBtn.textContent;
  if (labelSpan) labelSpan.textContent = 'Confirmando...';
  else confirmBtn.textContent = 'Confirmando...';

  try {
    const res = await fetch('/api/waitlist/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setStatus('error', data.message || MESSAGES.invalidLink);
      resendToggle.hidden = false;
      confirmBtn.hidden = true;
      return;
    }

    copyEl.textContent = data.message || MESSAGES.confirmed;
    setStatus('success', 'Inscrição confirmada.');
    confirmBtn.hidden = true;
    sharePanel.hidden = false;
    celebrateCounterJoin(document);
  } catch {
    setStatus('error', MESSAGES.failure);
  } finally {
    confirmBtn.disabled = false;
    if (labelSpan) labelSpan.textContent = previous;
    else confirmBtn.textContent = previous;
  }
});

resendToggle?.addEventListener('click', () => {
  resendForm.hidden = !resendForm.hidden;
});

resendForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = new FormData(resendForm).get('email');

  try {
    const res = await fetch('/api/waitlist/resend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus('error', data.message || MESSAGES.failure);
      return;
    }
    setStatus('success', data.message || 'Quase lá! Confira seu e-mail para confirmar sua inscrição.');
  } catch {
    setStatus('error', MESSAGES.failure);
  }
});

peekToken();
