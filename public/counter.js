/** Contador público estilo visitor counter anos 2000. */

const POLL_MS = 60_000;
const MIN_DIGITS = 3;

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function formatDigits(count) {
  const raw = String(Math.max(0, Math.floor(Number(count) || 0)));
  return raw.padStart(Math.max(MIN_DIGITS, raw.length), '0').split('');
}

function renderDigits(container, count, { animate = true } = {}) {
  const next = formatDigits(count);
  const prevNodes = [...container.querySelectorAll('.waitlist-counter__digit')];
  const prev = prevNodes.map((el) => el.textContent);

  container.replaceChildren();
  next.forEach((digit, i) => {
    const cell = document.createElement('span');
    cell.className = 'waitlist-counter__digit';
    cell.textContent = digit;
    if (
      animate &&
      !prefersReducedMotion() &&
      prev.length === next.length &&
      prev[i] !== digit
    ) {
      cell.classList.add('is-flip');
    }
    container.appendChild(cell);
  });
}

export async function fetchWaitlistCount() {
  const res = await fetch('/api/waitlist/count', {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) {
    const err = new Error('counter_unavailable');
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export function initWaitlistCounter(root = document) {
  const section = root.querySelector('#waitlist-counter');
  const digitsEl = root.querySelector('[data-counter-digits]');
  if (!section || !digitsEl) return;

  let lastVisible = false;
  let lastCount = null;
  let timer = null;

  async function refresh() {
    try {
      const data = await fetchWaitlistCount();
      if (!data?.visible || typeof data.count !== 'number') {
        section.hidden = true;
        lastVisible = false;
        lastCount = null;
        return;
      }

      const animate = lastVisible && lastCount !== null && lastCount !== data.count;
      renderDigits(digitsEl, data.count, { animate });
      section.hidden = false;
      lastVisible = true;
      lastCount = data.count;
    } catch {
      section.hidden = true;
      lastVisible = false;
    }
  }

  refresh();
  timer = window.setInterval(refresh, POLL_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });

  return () => {
    if (timer) window.clearInterval(timer);
  };
}

/** Celebração retrô após confirmação efetiva (página /confirmar). */
export function celebrateCounterJoin(root = document) {
  const host = root.querySelector('#confirm-celebrate') || root.body;
  const banner = document.createElement('div');
  banner.className = 'confirm-celebrate';
  banner.setAttribute('role', 'status');
  banner.innerHTML = `
    <div class="confirm-celebrate__seal">
      <img src="/assets/decorations/pixel/stickers/star.png" width="40" height="40" alt="" decoding="async" />
      <div>
        <p class="confirm-celebrate__seal-title">Pioneiro da Muru</p>
        <p class="confirm-celebrate__seal-sub">Desde antes de existir.</p>
      </div>
    </div>
    <p class="confirm-celebrate__msg">Agora você faz parte disso! xD</p>
    <div class="confirm-celebrate__stars" aria-hidden="true">
      <span>★</span><span>★</span><span>★</span><span>★</span><span>★</span>
    </div>
  `;
  host.appendChild(banner);

  if (!prefersReducedMotion()) {
    document.body.classList.add('egg-celebrate');
    window.setTimeout(() => document.body.classList.remove('egg-celebrate'), 1600);
  }

  window.setTimeout(() => {
    banner.classList.add('is-out');
    window.setTimeout(() => banner.remove(), 400);
  }, 4200);
}
