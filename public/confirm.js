import { wireShareButtons } from './share.js';
import { celebrateCounterJoin } from './counter.js';

const params = new URLSearchParams(window.location.search);
const token = params.get('token') || '';

const titleEl = document.getElementById('confirm-title');
const leadEl = document.getElementById('confirm-lead');
const copyEl = document.getElementById('confirm-copy');
const statusEl = document.getElementById('confirm-status');
const confirmBtn = document.getElementById('confirm-btn');
const resendToggle = document.getElementById('resend-toggle');
const resendForm = document.getElementById('resend-form');
const confirmActions = document.getElementById('confirm-actions');
const sharePanel = document.getElementById('share-panel');

const MESSAGES = {
  invalidLink: 'Esse link não está mais disponível. Você pode pedir um novo.',
  ready: 'Encontramos sua inscrição. Confirme abaixo para entrar na lista.',
  checkingError: 'Não conseguimos concluir agora. Tente novamente em instantes.',
  confirmed: 'Pronto! Você está na lista. Quando chegar sua vez, a gente te avisa.',
  alreadyConfirmed: 'Você já confirmou. Seu lugar na lista está garantido.',
  failure: 'Não conseguimos concluir agora. Tente novamente em instantes.',
};

function setStatus(type, message) {
  statusEl.hidden = false;
  statusEl.className = `status status-${type}`;
  statusEl.textContent = message;
}

function hideConfirmActions() {
  if (confirmBtn) confirmBtn.hidden = true;
  if (resendToggle) resendToggle.hidden = true;
  if (resendForm) resendForm.hidden = true;
  if (confirmActions) confirmActions.hidden = true;
}

function showConfirmedState(message, { celebrate = false, statusText = 'Inscrição confirmada.' } = {}) {
  if (titleEl) titleEl.textContent = 'Você já está na lista';
  if (leadEl) {
    leadEl.textContent = 'Selo de pioneiro guardado. Agora é só esperar — e chamar quem você gosta.';
  }
  copyEl.textContent = message || MESSAGES.confirmed;
  hideConfirmActions();
  sharePanel.hidden = false;
  setStatus('success', statusText);
  if (celebrate) celebrateCounterJoin(document);
}

wireShareButtons({
  shareBtn: document.getElementById('share-btn'),
  copyBtn: document.getElementById('copy-btn'),
  onMessage: (message) => setStatus('info', message),
});

async function peekToken() {
  if (!token) {
    copyEl.textContent = MESSAGES.invalidLink;
    if (confirmActions) confirmActions.hidden = false;
    resendToggle.hidden = false;
    return;
  }

  try {
    const res = await fetch(`/api/waitlist/confirm-peek?token=${encodeURIComponent(token)}`);
    const data = await res.json();

    if (data.alreadyConfirmed) {
      showConfirmedState(MESSAGES.alreadyConfirmed, {
        celebrate: false,
        statusText: 'Inscrição já confirmada.',
      });
      return;
    }

    if (!data.valid) {
      copyEl.textContent = MESSAGES.invalidLink;
      if (confirmActions) confirmActions.hidden = false;
      resendToggle.hidden = false;
      return;
    }

    copyEl.textContent = MESSAGES.ready;
    if (confirmActions) confirmActions.hidden = false;
    confirmBtn.hidden = false;
  } catch {
    copyEl.textContent = MESSAGES.checkingError;
    if (confirmActions) confirmActions.hidden = false;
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
      hideConfirmActions();
      if (confirmActions) confirmActions.hidden = false;
      resendToggle.hidden = false;
      return;
    }

    showConfirmedState(data.message || MESSAGES.confirmed, {
      celebrate: !data.alreadyConfirmed,
      statusText: data.alreadyConfirmed ? 'Inscrição já confirmada.' : 'Inscrição confirmada.',
    });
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
