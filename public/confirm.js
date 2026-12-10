import { wireShareButtons } from './share.js';

const params = new URLSearchParams(window.location.search);
const token = params.get('token') || '';

const copyEl = document.getElementById('confirm-copy');
const statusEl = document.getElementById('confirm-status');
const confirmBtn = document.getElementById('confirm-btn');
const resendToggle = document.getElementById('resend-toggle');
const resendForm = document.getElementById('resend-form');
const sharePanel = document.getElementById('share-panel');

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
    copyEl.textContent = 'Este link não está mais disponível. Solicite uma nova confirmação.';
    resendToggle.hidden = false;
    return;
  }

  try {
    const res = await fetch(`/api/waitlist/confirm-peek?token=${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!data.valid) {
      copyEl.textContent = 'Este link não está mais disponível. Solicite uma nova confirmação.';
      resendToggle.hidden = false;
      return;
    }

    copyEl.textContent = 'Encontramos seu pré-cadastro. Confirme abaixo para entrar na lista.';
    confirmBtn.hidden = false;
  } catch {
    copyEl.textContent = 'Não foi possível verificar agora. Tente novamente em instantes.';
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
      setStatus('error', data.message || 'Este link não está mais disponível. Solicite uma nova confirmação.');
      resendToggle.hidden = false;
      confirmBtn.hidden = true;
      return;
    }

    copyEl.textContent = data.message || 'Você está na lista! Quando chegar a sua vez, enviaremos seu convite.';
    setStatus('success', 'Pré-cadastro confirmado.');
    confirmBtn.hidden = true;
    sharePanel.hidden = false;
  } catch {
    setStatus('error', 'Não foi possível concluir agora. Tente novamente em instantes.');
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
      setStatus('error', data.message || 'Não foi possível concluir agora. Tente novamente em instantes.');
      return;
    }
    setStatus(
      'success',
      data.message ||
        'Confira sua caixa de entrada! Se necessário, enviaremos um e-mail para confirmar seu pré-cadastro.',
    );
  } catch {
    setStatus('error', 'Não foi possível concluir agora. Tente novamente em instantes.');
  }
});

peekToken();
