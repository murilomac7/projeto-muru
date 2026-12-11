/** Microinterações e easter eggs da landing — leves e opcionais. */

const MESSENGER_LINES = [
  'oi, sumido! :)',
  'saudades da internet de antigamente?',
  'me manda um depoimento? xD',
  'volto já, minha mãe quer usar o telefone',
  'a gente se vê em breve! :)',
  'sem algoritmo enchendo o saco',
  'comunidades > engajamento vazio',
  'te vejo na lista de espera!',
];

const TOAST_SUCCESS = [
  'depoimento recebido <3',
  'você entrou na lista :)',
  'conectado! bem-vindo à festa',
];

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function showMuruToast(message, { ms = 3200 } = {}) {
  const el = document.getElementById('muru-toast');
  if (!el) return;
  el.hidden = false;
  el.textContent = message;
  el.dataset.show = 'true';
  clearTimeout(showMuruToast._timer);
  showMuruToast._timer = setTimeout(() => {
    delete el.dataset.show;
    setTimeout(() => {
      el.hidden = true;
      el.textContent = '';
    }, 280);
  }, ms);
}

export function celebrateWaitlistSuccess() {
  const line = TOAST_SUCCESS[Math.floor(Math.random() * TOAST_SUCCESS.length)];
  showMuruToast(line);
  document.body.classList.add('egg-celebrate');
  setTimeout(() => document.body.classList.remove('egg-celebrate'), prefersReducedMotion() ? 200 : 1600);
}

export function initLandingEggs(root = document) {
  initMessengerRotation(root);
  initLogoEgg(root);
  initConstructionEgg(root);
  initSmileyHover(root);
  initMp4TaglineEgg(root);
  initFloppyEgg(root);
}

function initMessengerRotation(root) {
  const bubble = root.querySelector('[data-messenger-bubble]');
  if (!bubble) return;
  let i = 0;
  if (prefersReducedMotion()) return;

  setInterval(() => {
    i = (i + 1) % MESSENGER_LINES.length;
    bubble.classList.add('is-fading');
    setTimeout(() => {
      bubble.textContent = MESSENGER_LINES[i];
      bubble.classList.remove('is-fading');
    }, 280);
  }, 5200);
}

function initLogoEgg(root) {
  const targets = [
    root.querySelector('[data-egg-logo]'),
    root.querySelector('[data-egg-logo-img]'),
  ].filter(Boolean);
  if (!targets.length) return;
  let clicks = 0;
  let resetTimer = null;
  const onClick = (event) => {
    // logo img: prevent navigation only when egg triggers via brand link bubbling
    clicks += 1;
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      clicks = 0;
    }, 1600);
    if (clicks >= 5) {
      clicks = 0;
      event.preventDefault();
      showMuruToast('shh… a muru. ainda é um segredo entre a gente ;)');
    }
  };
  targets.forEach((el) => el.addEventListener('click', onClick));
}

function initConstructionEgg(root) {
  const btn = root.querySelector('[data-egg-construction]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    showMuruToast('ainda martelando pixels… mas a lista já tá aberta :P');
  });
}

function initSmileyHover(root) {
  const smiley = root.querySelector('.egg-smiley');
  if (!smiley) return;
  const base = smiley.dataset.smileySrc || smiley.getAttribute('src');
  const alt = smiley.dataset.smileyAlt;
  if (!alt) return;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  if (!fine.matches) return;
  smiley.style.pointerEvents = 'auto';
  smiley.style.cursor = 'pointer';
  smiley.addEventListener('mouseenter', () => {
    smiley.src = alt;
  });
  smiley.addEventListener('mouseleave', () => {
    smiley.src = base;
  });
  smiley.addEventListener('click', () => {
    showMuruToast(';)');
  });
}

function initMp4TaglineEgg(root) {
  const tag = root.querySelector('[data-mp4-egg]');
  if (!tag) return;
  tag.style.pointerEvents = 'auto';
  tag.style.cursor = 'help';
  let n = 0;
  tag.addEventListener('click', () => {
    n += 1;
    if (n % 3 === 0) showMuruToast('volume no máximo · anos 2000 mode on');
    else showMuruToast('♪ playlist muru. carregada');
  });
}

function initFloppyEgg(root) {
  const floppy = root.querySelector('[data-egg="floppy"]');
  if (!floppy) return;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  if (!fine.matches) return;
  floppy.style.pointerEvents = 'auto';
  floppy.style.cursor = 'pointer';
  floppy.addEventListener('click', () => {
    showMuruToast('disquete ejetado com sucesso (1.44 MB de saudade)');
  });
}
