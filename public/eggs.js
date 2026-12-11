/** Microinterações e easter eggs da landing — divertidos, não só toast. */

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

const STICKER_FILES = [
  'eyeball',
  'cauldron',
  'bone',
  'potion',
  'ghost',
  'skull',
  'eyes',
  'cloud',
  'mushroom',
  'hearts-float',
  'speech',
  'icecream',
  'lightning',
  'cat',
  'cat-face',
  'heart',
  'star',
  'fire',
  'frog',
].map((name) => `/assets/decorations/pixel/stickers/${name}.png`);

const SMILEY_CYCLE = [
  '/assets/decorations/pixel/smiley.png',
  '/assets/decorations/pixel/smiley-wink.png',
  '/assets/decorations/pixel/smiley-laugh.png',
  '/assets/decorations/pixel/smiley-blush.png',
  '/assets/decorations/pixel/smiley-cool.png',
  '/assets/decorations/pixel/smiley-hearts.png',
  '/assets/decorations/pixel/smiley-kiss.png',
  '/assets/decorations/pixel/smiley-cry.png',
  '/assets/decorations/pixel/smiley-sweat.png',
];

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function ensureFxLayer() {
  let layer = document.getElementById('egg-fx');
  if (layer) return layer;
  layer = document.createElement('div');
  layer.id = 'egg-fx';
  layer.className = 'egg-fx';
  layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  return layer;
}

/** Chuva / explosão de stickers pela tela. */
export function spawnStickerBurst({
  count = 14,
  sources = STICKER_FILES,
  mode = 'rain',
  origin = null,
  durationMs = 2200,
} = {}) {
  if (prefersReducedMotion()) return;
  const layer = ensureFxLayer();
  const ox = origin?.x ?? window.innerWidth / 2;
  const oy = origin?.y ?? window.innerHeight * 0.35;

  for (let i = 0; i < count; i += 1) {
    const img = document.createElement('img');
    img.className = `egg-sticker egg-sticker--${mode}`;
    img.src = pick(sources);
    img.alt = '';
    img.draggable = false;

    const size = rand(28, 56);
    img.style.width = `${size}px`;
    img.style.height = 'auto';

    if (mode === 'rain') {
      img.style.left = `${rand(4, 96)}vw`;
      img.style.top = `${rand(-18, -4)}vh`;
      img.style.setProperty('--egg-drift', `${rand(-40, 40)}px`);
      img.style.setProperty('--egg-spin', `${rand(-260, 260)}deg`);
      img.style.setProperty('--egg-fall', `${rand(105, 125)}vh`);
      img.style.animationDelay = `${rand(0, 0.45)}s`;
      img.style.animationDuration = `${rand(1.6, 2.6)}s`;
    } else {
      const angle = rand(0, Math.PI * 2);
      const dist = rand(80, 240);
      img.style.left = `${ox}px`;
      img.style.top = `${oy}px`;
      img.style.setProperty('--egg-tx', `${Math.cos(angle) * dist}px`);
      img.style.setProperty('--egg-ty', `${Math.sin(angle) * dist - rand(20, 90)}px`);
      img.style.setProperty('--egg-spin', `${rand(-400, 400)}deg`);
      img.style.animationDelay = `${rand(0, 0.12)}s`;
      img.style.animationDuration = `${rand(0.9, 1.5)}s`;
    }

    layer.appendChild(img);
    window.setTimeout(() => img.remove(), durationMs + 600);
  }
}

export function screenShake(ms = 520) {
  if (prefersReducedMotion()) return;
  document.body.classList.add('egg-shake');
  window.setTimeout(() => document.body.classList.remove('egg-shake'), ms);
}

export function flashOverlay(kind = 'pink', ms = 700) {
  if (prefersReducedMotion()) return;
  const layer = ensureFxLayer();
  const flash = document.createElement('div');
  flash.className = `egg-flash egg-flash--${kind}`;
  layer.appendChild(flash);
  window.setTimeout(() => flash.remove(), ms);
}

export function showMuruToast(message, { ms = 2800 } = {}) {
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

function whisperMessenger(root, text, restoreMs = 3200) {
  const bubble = root.querySelector('[data-messenger-bubble]');
  if (!bubble) return;
  if (!whisperMessenger._base) whisperMessenger._base = bubble.textContent;
  bubble.classList.add('is-fading');
  window.setTimeout(() => {
    bubble.textContent = text;
    bubble.classList.remove('is-fading');
    bubble.classList.add('egg-messenger-pop');
  }, 180);
  clearTimeout(whisperMessenger._timer);
  whisperMessenger._timer = window.setTimeout(() => {
    bubble.classList.add('is-fading');
    window.setTimeout(() => {
      bubble.textContent = whisperMessenger._base || pick(MESSENGER_LINES);
      bubble.classList.remove('is-fading', 'egg-messenger-pop');
    }, 200);
  }, restoreMs);
}

function showPioneerSealCard({ title = 'Pioneiro da Muru', subtitle = 'Desde antes de existir.' } = {}) {
  const existing = document.querySelector('.pioneer-seal-card');
  if (existing) existing.remove();

  const card = document.createElement('div');
  card.className = 'pioneer-seal-card';
  card.setAttribute('role', 'status');
  card.innerHTML = `
    <img class="pioneer-seal-card__star" src="/assets/decorations/pixel/stickers/star.png" alt="" width="48" height="48" decoding="async" />
    <div class="pioneer-seal-card__text">
      <p class="pioneer-seal-card__title">${title}</p>
      <p class="pioneer-seal-card__sub">${subtitle}</p>
      <p class="pioneer-seal-card__note">selo exclusivo de pré-lançamento</p>
    </div>
  `;
  document.body.appendChild(card);
  requestAnimationFrame(() => {
    card.dataset.show = 'true';
  });
  window.setTimeout(() => {
    delete card.dataset.show;
    window.setTimeout(() => card.remove(), 320);
  }, prefersReducedMotion() ? 2800 : 4800);
}

export function celebrateWaitlistSuccess(event) {
  const line = pick(TOAST_SUCCESS);
  showMuruToast(line);
  showPioneerSealCard();
  document.body.classList.add('egg-celebrate');
  window.setTimeout(
    () => document.body.classList.remove('egg-celebrate'),
    prefersReducedMotion() ? 200 : 1600,
  );

  const origin = event
    ? { x: event.clientX || window.innerWidth / 2, y: event.clientY || window.innerHeight * 0.7 }
    : null;
  spawnStickerBurst({
    count: 22,
    mode: 'burst',
    origin,
    sources: STICKER_FILES.filter((s) => /heart|star|frog|cat|fire|ghost/.test(s)),
  });
  flashOverlay('pink', 900);
}

export function initLandingEggs(root = document) {
  initMessengerRotation(root);
  initLogoEgg(root);
  initConstructionEgg(root);
  initSmileyHover(root);
  initMp4TaglineEgg(root);
  initFloppyEgg(root);
  initEnvelopeEgg(root);
  initCrtEgg(root);
  initBuddyPokePeek(root);
}

function initMessengerRotation(root) {
  const bubble = root.querySelector('[data-messenger-bubble]');
  if (!bubble) return;
  let i = 0;
  if (prefersReducedMotion()) return;

  setInterval(() => {
    if (document.body.classList.contains('egg-busy')) return;
    i = (i + 1) % MESSENGER_LINES.length;
    bubble.classList.add('is-fading');
    setTimeout(() => {
      bubble.textContent = MESSENGER_LINES[i];
      whisperMessenger._base = MESSENGER_LINES[i];
      bubble.classList.remove('is-fading');
    }, 280);
  }, 5200);
}

function withEggBusy(ms, fn) {
  document.body.classList.add('egg-busy');
  try {
    fn();
  } finally {
    window.setTimeout(() => document.body.classList.remove('egg-busy'), ms);
  }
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
    clicks += 1;
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      clicks = 0;
    }, 1600);
    if (clicks < 5) return;
    clicks = 0;
    event.preventDefault();
    withEggBusy(2600, () => {
      document.body.classList.add('egg-secret');
      screenShake(600);
      flashOverlay('holo', 1100);
      spawnStickerBurst({ count: 18, mode: 'rain', sources: STICKER_FILES });
      whisperMessenger(root, 'shh… isso aqui é segredo da muru. ;)', 3500);
      showMuruToast('modo secreto desbloqueado');
      window.setTimeout(() => document.body.classList.remove('egg-secret'), 2400);
    });
  };
  targets.forEach((el) => el.addEventListener('click', onClick));
}

function initConstructionEgg(root) {
  const btn = root.querySelector('[data-egg-construction]');
  if (!btn) return;
  btn.addEventListener('click', (event) => {
    withEggBusy(2000, () => {
      btn.classList.add('egg-wiggle');
      screenShake(420);
      spawnStickerBurst({
        count: 12,
        mode: 'burst',
        origin: { x: event.clientX, y: event.clientY },
        sources: STICKER_FILES.filter((s) => /bone|skull|potion|cauldron|fire|lightning/.test(s)),
      });
      whisperMessenger(root, 'ainda martelando pixels… :P', 2800);
      showMuruToast('obra em andamento · lista já aberta');
      window.setTimeout(() => btn.classList.remove('egg-wiggle'), 900);
    });
  });
}

function initSmileyHover(root) {
  const smiley = root.querySelector('.egg-smiley');
  if (!smiley) return;
  const base = smiley.dataset.smileySrc || smiley.getAttribute('src');
  const alt = smiley.dataset.smileyAlt;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  if (fine.matches) {
    smiley.style.pointerEvents = 'auto';
    if (alt) {
      smiley.addEventListener('mouseenter', () => {
        if (!smiley.dataset.cycling) smiley.src = alt;
      });
      smiley.addEventListener('mouseleave', () => {
        if (!smiley.dataset.cycling) smiley.src = base;
      });
    }
  }

  smiley.addEventListener('click', (event) => {
    withEggBusy(2200, () => {
      smiley.dataset.cycling = '1';
      let i = 0;
      const timer = window.setInterval(() => {
        smiley.src = SMILEY_CYCLE[i % SMILEY_CYCLE.length];
        i += 1;
      }, 90);
      window.setTimeout(() => {
        clearInterval(timer);
        delete smiley.dataset.cycling;
        smiley.src = '/assets/decorations/pixel/smiley-hearts.png';
        window.setTimeout(() => {
          smiley.src = base;
        }, 900);
      }, 900);

      spawnStickerBurst({
        count: 16,
        mode: 'burst',
        origin: { x: event.clientX, y: event.clientY },
        sources: STICKER_FILES.filter((s) => /heart|star|frog|cat-face|ghost/.test(s)),
      });
      whisperMessenger(root, 'hihi ;) muru. te viu', 2600);
    });
  });
}

function initMp4TaglineEgg(root) {
  const tag = root.querySelector('[data-mp4-egg]');
  if (!tag) return;
  tag.style.pointerEvents = 'auto';
  let n = 0;
  tag.addEventListener('click', (event) => {
    n += 1;
    withEggBusy(1800, () => {
      document.body.classList.add('egg-crt');
      screenShake(380);
      spawnStickerBurst({
        count: 10,
        mode: 'burst',
        origin: { x: event.clientX, y: event.clientY },
        sources: STICKER_FILES.filter((s) => /star|lightning|fire|eyeball|speech/.test(s)),
      });
      const msg =
        n % 3 === 0
          ? 'volume no máximo · anos 2000 mode on'
          : '♪ playlist muru. carregada';
      whisperMessenger(root, msg, 2600);
      showMuruToast(msg);
      window.setTimeout(() => document.body.classList.remove('egg-crt'), 1200);
    });
  });
}

function initFloppyEgg(root) {
  const floppy = root.querySelector('[data-egg="floppy"]');
  if (!floppy) return;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  if (!fine.matches) return;
  floppy.style.pointerEvents = 'auto';
  floppy.addEventListener('click', (event) => {
    withEggBusy(2200, () => {
      floppy.classList.add('egg-eject');
      screenShake(300);
      spawnStickerBurst({
        count: 10,
        mode: 'burst',
        origin: { x: event.clientX, y: event.clientY },
        sources: STICKER_FILES.filter((s) => /star|bone|speech|cloud|icecream/.test(s)),
      });
      whisperMessenger(root, 'disquete ejetado · 1.44 MB de saudade', 3000);
      showMuruToast('ejetando…');
      window.setTimeout(() => floppy.classList.remove('egg-eject'), 1400);
    });
  });
}

function initEnvelopeEgg(root) {
  const envelope = root.querySelector('.deco--envelope');
  if (!envelope) return;
  envelope.classList.add('egg-hover');
  envelope.style.pointerEvents = 'auto';
  envelope.addEventListener('click', (event) => {
    withEggBusy(2400, () => {
      envelope.classList.add('egg-bounce');
      spawnStickerBurst({
        count: 14,
        mode: 'burst',
        origin: { x: event.clientX, y: event.clientY },
        sources: STICKER_FILES.filter((s) => /heart|speech|ghost|star|frog|cat/.test(s)),
      });
      whisperMessenger(root, 'Você tem 1 recado novo! ♥', 3400);
      flashOverlay('pink', 600);
      showMuruToast('1 mensagem na caixa de entrada');
      window.setTimeout(() => envelope.classList.remove('egg-bounce'), 900);
    });
  });
}

function initCrtEgg(root) {
  const crt = root.querySelector('.deco--crt');
  if (!crt) return;
  crt.classList.add('egg-hover');
  crt.style.pointerEvents = 'auto';
  crt.addEventListener('click', (event) => {
    withEggBusy(2000, () => {
      document.body.classList.add('egg-crt');
      screenShake(500);
      spawnStickerBurst({
        count: 12,
        mode: 'rain',
        sources: STICKER_FILES.filter((s) => /eyeball|eyes|ghost|skull|cat|frog/.test(s)),
      });
      whisperMessenger(root, 'sinal analógico · sem buffering de alma', 3000);
      showMuruToast('CRT aquecendo…');
      window.setTimeout(() => document.body.classList.remove('egg-crt'), 1400);
    });
  });
}

/** BuddyPoke espiando atrás do player / messenger, some e reaparece noutro canto. */
function initBuddyPokePeek(root) {
  if (prefersReducedMotion()) return;
  if (window.matchMedia('(max-width: 900px)').matches) return;

  const hosts = [
    root.querySelector('#muru-mp4'),
    root.querySelector('[data-messenger]'),
  ].filter(Boolean);
  if (!hosts.length) return;

  /*
    Frame com overflow:hidden: a borda cortada do asset fica SEMPRE
    no fundo do frame, encostada no host — nunca flutua no vazio.
  */
  const frame = document.createElement('div');
  frame.className = 'egg-buddypoke-frame';
  frame.dataset.state = 'hidden';
  frame.setAttribute('aria-hidden', 'true');

  const img = document.createElement('img');
  img.className = 'egg-buddypoke-img';
  img.src = '/assets/decorations/pixel/buddypoke-peek.png';
  img.alt = '';
  img.decoding = 'async';
  img.draggable = false;
  frame.appendChild(img);

  const spots = ['top', 'top-left', 'top-right', 'side-left', 'side-right'];
  let hideTimer = null;
  let loopTimer = null;
  let lastKey = '';

  function relBox(host, parent) {
    const hr = host.getBoundingClientRect();
    const pr = parent.getBoundingClientRect();
    return {
      left: hr.left - pr.left,
      top: hr.top - pr.top,
      width: hr.width,
      height: hr.height,
    };
  }

  function placeBehind(host, spot) {
    const parent = host.parentElement;
    if (!parent) return;
    if (getComputedStyle(parent).position === 'static') {
      parent.style.position = 'relative';
    }
    parent.appendChild(frame);

    const hostZ = Number.parseInt(getComputedStyle(host).zIndex, 10);
    frame.style.zIndex = String(Number.isFinite(hostZ) ? Math.max(0, hostZ - 1) : 2);

    const box = relBox(host, parent);
    frame.dataset.spot = spot;

    const faceW = Math.min(120, Math.max(84, box.width * 0.44));
    const faceH = faceW * (157 / 220);
    // Olhos ficam na metade de baixo do asset: precisa vazar bastante pra aparecer metade dos olhinhos.
    // tuck só o suficiente pra esconder a borda cortada atrás do host.
    const peek = Math.round(faceH * 0.78);
    const tuck = Math.max(14, Math.round(faceH * 0.22));

    img.style.width = `${faceW}px`;

    img.style.marginLeft = '0';
    img.style.transformOrigin = '50% 100%'; // base cortada

    if (spot === 'top' || spot === 'top-left' || spot === 'top-right') {
      const xRatio = spot === 'top-left' ? 0.12 : spot === 'top-right' ? 0.55 : 0.32;
      frame.style.width = `${faceW}px`;
      frame.style.height = `${peek + tuck}px`;
      frame.style.left = `${box.left + box.width * xRatio}px`;
      // peek acima do host; tuck (com o corte) por cima do host / atrás dele
      frame.style.top = `${box.top - peek}px`;
      img.style.left = '0';
      img.style.right = 'auto';
      img.style.top = 'auto';
      img.style.bottom = '0';
      img.style.transform = '';
    } else if (spot === 'side-left') {
      // -90°: base cortada vira a borda direita do peep (= encosta no host)
      // getBoundingClientRect de host rotacionado é maior que o visual — puxa pra dentro
      const edgeFudge = Math.round(box.width * 0.07);
      const sideTuck = Math.max(tuck, Math.round(faceH * 0.32));
      frame.style.width = `${peek + sideTuck}px`;
      frame.style.height = `${faceW}px`;
      frame.style.left = `${box.left - peek + edgeFudge}px`;
      frame.style.top = `${box.top + box.height * 0.16}px`;
      img.style.left = `${peek + sideTuck - faceW / 2 - 2}px`;
      img.style.top = `${faceW / 2 - faceH}px`;
      img.style.bottom = 'auto';
      img.style.right = 'auto';
      img.style.transform = 'rotate(-90deg)';
    } else {
      // +90°: base cortada vira a borda esquerda (= encosta no host)
      const edgeFudge = Math.round(box.width * 0.08);
      const sideTuck = Math.max(tuck, Math.round(faceH * 0.34));
      frame.style.width = `${peek + sideTuck}px`;
      frame.style.height = `${faceW}px`;
      // encosta no visual direito (AABB sobra pra fora por causa do rotate do player)
      frame.style.left = `${box.left + box.width - sideTuck - edgeFudge}px`;
      frame.style.top = `${box.top + box.height * 0.14}px`;
      img.style.left = `${-faceW / 2 + 2}px`;
      img.style.top = `${faceW / 2 - faceH}px`;
      img.style.bottom = 'auto';
      img.style.right = 'auto';
      img.style.transform = 'rotate(90deg)';
    }
  }

  function hideBuddy() {
    frame.dataset.state = 'hiding';
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      frame.dataset.state = 'hidden';
    }, 480);
  }

  function showPeek() {
    if (document.body.classList.contains('egg-busy')) {
      scheduleNext(4000);
      return;
    }
    const host = pick(hosts);
    let spot = pick(spots);
    const key = `${host.id || 'host'}:${spot}`;
    if (key === lastKey && spots.length > 1) {
      spot = pick(spots.filter((s) => s !== spot));
    }
    lastKey = `${host.id || 'host'}:${spot}`;

    placeBehind(host, spot);
    void frame.offsetWidth;
    frame.dataset.state = 'peek';

    const visibleFor = rand(1800, 3400);
    hideTimer = window.setTimeout(hideBuddy, visibleFor);
    scheduleNext(visibleFor + rand(7000, 16000));
  }

  function scheduleNext(delay) {
    window.clearTimeout(loopTimer);
    loopTimer = window.setTimeout(showPeek, delay);
  }

  scheduleNext(rand(4000, 9000));
}
