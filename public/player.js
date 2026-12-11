const ROTATE_MS = 5000;
const SKIP_DELAY_MS = 350;
/** Pula introduções: fallback antes de saber a duração; depois ~40% da faixa. */
const INTRO_FALLBACK_SEC = 45;
const INTRO_RATIO = 0.4;
const INTRO_TAIL_SEC = 55;

function introStartSeconds(duration) {
  if (!Number.isFinite(duration) || duration <= 0) return INTRO_FALLBACK_SEC;
  if (duration <= 70) return Math.max(15, Math.floor(duration * 0.3));
  const byRatio = duration * INTRO_RATIO;
  const withTail = Math.max(0, duration - INTRO_TAIL_SEC);
  return Math.floor(Math.min(byRatio, withTail));
}

/** “Shhhh” de troca de canal via Web Audio (sem asset externo). */
function createChannelZap() {
  let ctx = null;

  function ensureCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  return {
    unlock() {
      ensureCtx();
    },
    play() {
      const audio = ensureCtx();
      if (!audio) return;
      const duration = 0.22;
      const sampleRate = audio.sampleRate;
      const frames = Math.floor(sampleRate * duration);
      const buffer = audio.createBuffer(1, frames, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frames; i += 1) {
        const t = i / frames;
        const env = Math.min(1, t * 18) * Math.min(1, (1 - t) * 10);
        data[i] = (Math.random() * 2 - 1) * env * 0.55;
      }
      const src = audio.createBufferSource();
      src.buffer = buffer;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2800;
      filter.Q.value = 0.7;
      const gain = audio.createGain();
      gain.gain.value = 0.85;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(audio.destination);
      src.start();
    },
  };
}

/** Catálogo validado (oEmbed OK); incorporação revalidada em runtime via onError. */
const TRACKS = [
  { id: '7KbY8QT0CGI', label: "NX Zero — Razões e Emoções", playlist: 'brasil', start: 45 },
  { id: 'XdglM81b4g8', label: "NX Zero — Cedo ou Tarde", playlist: 'brasil', start: 45 },
  { id: '2dh93xtaRx4', label: "NX Zero — Pela Última Vez", playlist: 'brasil', start: 45 },
  { id: 'E5PQGrRufe8', label: "Fresno — Desde Quando Você Se Foi", playlist: 'brasil', start: 45 },
  { id: 'WkE5yNP-6xQ', label: "Fresno — Alguém Que Te Faz Sorrir", playlist: 'brasil', start: 45 },
  { id: 'TqOMV6NsqrI', label: "CPM 22 — Um Minuto para o Fim do Mundo", playlist: 'brasil', start: 45 },
  { id: 'Y2D7QlxhUP8', label: "CPM 22 — Dias Atrás", playlist: 'brasil', start: 45 },
  { id: 'JRJj4z-prvM', label: "Charlie Brown Jr. — Só os Loucos Sabem", playlist: 'brasil', start: 45 },
  { id: 'vMMrM6XH0HM', label: "Charlie Brown Jr. — Senhor do Tempo", playlist: 'brasil', start: 45 },
  { id: 'bZTwKUJDU1M', label: "Charlie Brown Jr. — Pontes Indestrutíveis", playlist: 'brasil', start: 45 },
  { id: 'aXJ_Ub1xbhw', label: "Pitty — Admirável Chip Novo", playlist: 'brasil', start: 45 },
  { id: 'x7WHL-o5tMo', label: "Pitty — Equalize", playlist: 'brasil', start: 45 },
  { id: 'DP3j6hgS4VY', label: "Pitty — Na Sua Estante", playlist: 'brasil', start: 45 },
  { id: '9s3o85FqiVA', label: "Detonautas — Quando o Sol Se For", playlist: 'brasil', start: 45 },
  { id: '8zsZ3Ql8x7o', label: "Detonautas — Outro Lugar", playlist: 'brasil', start: 45 },
  { id: 'nXLyy2ALJE4', label: "Capital Inicial — À Sua Maneira", playlist: 'brasil', start: 45 },
  { id: 'j9tAJ3ZyLMY', label: "Skank — Vou Deixar", playlist: 'brasil', start: 45 },
  { id: 'PL53fH-x0rw', label: "Skank — Dois Rios", playlist: 'brasil', start: 45 },
  { id: 'TynFsTZlGDU', label: "Jota Quest — Só Hoje", playlist: 'brasil', start: 45 },
  { id: 'h8y-45T_Hak', label: "Jota Quest — Do Seu Lado", playlist: 'brasil', start: 45 },
  { id: '43iERWI5ArY', label: "O Rappa — Pescador de Ilusões", playlist: 'brasil', start: 45 },
  { id: 'z4x1uNCQqtk', label: "O Rappa — Rodo Cotidiano", playlist: 'brasil', start: 45 },
  { id: 'ffcgo0owH9w', label: "Tihuana — Tropa de Elite", playlist: 'brasil', start: 45 },
  { id: 'JitGoK4d91A', label: "Strike — Paraíso Proibido", playlist: 'brasil', start: 45 },
  { id: 'Sz1Ej_k3TQk', label: "Forfun — História de Verão", playlist: 'brasil', start: 45 },
  { id: 'SjU4u6C-eaA', label: "Cine — Garota Radical", playlist: 'brasil', start: 45 },
  { id: '8C5NTA7Y6tg', label: "Restart — Recomeçar", playlist: 'brasil', start: 45 },
  { id: 'hvbuYbwrpxc', label: "Los Hermanos — Último Romance", playlist: 'brasil', start: 45 },
  { id: '7EylePeg4CE', label: "Tribalistas — Já Sei Namorar", playlist: 'brasil', start: 45 },
  { id: 'v4k6JgC7UVA', label: "Vanessa da Mata — Boa Sorte / Good Luck", playlist: 'brasil', start: 45 },
  { id: 'i1Nm-MJ313w', label: "Natiruts — Quero Ser Feliz Também", playlist: 'brasil', start: 45 },
  { id: 'SBHv4ofaSts', label: "Sandy & Junior — A Lenda", playlist: 'brasil', start: 45 },
  { id: '1Ornig3pdMU', label: "Sandy & Junior — Quando Você Passa", playlist: 'brasil', start: 45 },
  { id: 'TIy3n2b7V9k', label: "Avril Lavigne — Sk8er Boi", playlist: 'emo', start: 45 },
  { id: 'r0U0AlLVqpk', label: "Simple Plan — Welcome to My Life", playlist: 'emo', start: 45 },
  { id: 'RUi54JTgL5s', label: "Simple Plan — Perfect", playlist: 'emo', start: 45 },
  { id: 's1tAYmMjLdY', label: "blink-182 — I Miss You", playlist: 'emo', start: 45 },
  { id: 'Ee_uujKuJMI', label: "Green Day — American Idiot", playlist: 'emo', start: 45 },
  { id: 'aCyGvGEtOwc', label: "Paramore — Misery Business", playlist: 'emo', start: 45 },
  { id: 'k6EQAOmJrbw', label: "My Chemical Romance — Teenagers", playlist: 'emo', start: 45 },
  { id: 'C6MOKXm8x50', label: "Fall Out Boy — Dance, Dance", playlist: 'emo', start: 45 },
  { id: 'desJKYvdq9A', label: "Good Charlotte — The Anthem", playlist: 'emo', start: 45 },
  { id: 'QtTR-_Klcq8', label: "The Offspring — Pretty Fly", playlist: 'emo', start: 45 },
  { id: 'gGdGFtwCNBE', label: "The Killers — Mr. Brightside", playlist: 'emo', start: 45 },
  { id: 'eVTXPUF4Oz4', label: "Linkin Park — In The End", playlist: 'emo', start: 45 },
  { id: '3YxaaGgTQYM', label: "Evanescence — Bring Me To Life", playlist: 'emo', start: 45 },
  { id: 'kXYiU_JCYtU', label: "Linkin Park — Numb", playlist: 'emo', start: 45 },
  { id: 'Bg59q4puhmg', label: "Avril Lavigne — Girlfriend", playlist: 'emo', start: 45 },
  { id: 'Soa3gO7tL-c', label: "Green Day — Boulevard of Broken Dreams", playlist: 'emo', start: 45 },
  { id: 'OxK_67i-Cd0', label: "Kelly Key — Baba", playlist: 'festa', start: 45 },
  { id: 'bANQVGy-wq4', label: "Kelly Key — Cachorrinho", playlist: 'festa', start: 45 },
  { id: 'oyikMlvYTC8', label: "Rouge — Ragatanga", playlist: 'festa', start: 45 },
  { id: 'jf4gej764cI', label: "Rouge — Brilha La Luna", playlist: 'festa', start: 45 },
  { id: 'vO8XQD6mHNg', label: "Luka — Tô Nem Aí", playlist: 'festa', start: 45 },
  { id: 'sb-2_VSsefQ', label: "Latino — Festa no Apê", playlist: 'festa', start: 45 },
  { id: 'rdfrVyCYiGM', label: "Bonde do Tigrão — Cerol na Mão", playlist: 'festa', start: 45 },
  { id: 'SNkhZ-RMB7Y', label: "MC Leozinho — Se Ela Dança, Eu Danço", playlist: 'festa', start: 45 },
  { id: 'nvGcaTGcN5A', label: "Claudinho & Buchecha — Quero Te Encontrar", playlist: 'festa', start: 45 },
  { id: 'PVV5qQl_HDo', label: "Perlla — Tremendo Vacilão", playlist: 'festa', start: 45 },
  { id: 'h2xU3E6kePw', label: "Ivete Sangalo — Festa", playlist: 'festa', start: 45 },
  { id: 'dW2MmuA1nI4', label: "Sean Paul — Temperature", playlist: 'festa', start: 45 },
  { id: 'ZaI2IlHwmgQ', label: "Black Eyed Peas — Pump It", playlist: 'festa', start: 45 },
  { id: '5T0utQ-XWGY', label: "Fergie — Fergalicious", playlist: 'festa', start: 45 },
  { id: 'AMT698ArSfQ', label: "Las Ketchup — The Ketchup Song", playlist: 'festa', start: 45 },
  { id: 'PWgvGjAhvIw', label: "OutKast — Hey Ya!", playlist: 'festa', start: 45 },
  { id: 'GeZZr_p6vB8', label: "Nelly — Hot In Herre", playlist: 'festa', start: 45 },
  { id: 'GxBSyx85Kp8', label: "Usher — Yeah!", playlist: 'festa', start: 45 },
  { id: '8mGBaXPlri8', label: "t.A.T.u. — All the Things She Said", playlist: 'intl', start: 45 },
  { id: '6JnGBs88sL0', label: "Nelly Furtado — Say It Right", playlist: 'intl', start: 45 },
  { id: 'weRHyjj34ZE', label: "Shakira — Whenever, Wherever", playlist: 'intl', start: 45 },
  { id: 'kTHNpusq654', label: "Katy Perry — Hot N Cold", playlist: 'intl', start: 45 },
  { id: 'gH476CxJxfg', label: "Daniel Powter — Bad Day", playlist: 'intl', start: 45 },
  { id: '5NPBIwQyPWE', label: "Avril Lavigne — Complicated", playlist: 'intl', start: 45 },
  { id: 'LOZuxwVk7TU', label: "Britney Spears — Toxic", playlist: 'intl', start: 45 },
  { id: 'ViwtNLUqkMY', label: "Beyoncé — Crazy In Love", playlist: 'intl', start: 45 },
  { id: 'C-u5WLJ9Yk4', label: "Britney Spears — …Baby One More Time", playlist: 'intl', start: 45 },
  { id: 'Kgjkth6BRRY', label: "Gwen Stefani — Hollaback Girl", playlist: 'intl', start: 45 },
  { id: '3gOHvDP_vCs', label: "Justin Timberlake — SexyBack", playlist: 'intl', start: 45 },
  { id: 'wt1YkGO2Ieo', label: "No Doubt — Hey Baby", playlist: 'intl', start: 45 },
  { id: 'R7UrFYvl5TE', label: "Kelly Clarkson — Since U Been Gone", playlist: 'intl', start: 45 },
  { id: 'CvBfHwUxHIk', label: "Rihanna — Umbrella", playlist: 'intl', start: 45 },
  { id: 'bESGLojNYSo', label: "Lady Gaga — Poker Face", playlist: 'intl', start: 45 },
  { id: 'oofSnsGkops', label: "James Blunt — You're Beautiful", playlist: 'intl', start: 45 },
  { id: 'LjZ2zwXbta4', label: "Cascada — Everytime We Touch", playlist: 'classics', start: 45 },
  { id: 'YnopHCL1Jk8', label: "O-Zone — Dragostea Din Tei", playlist: 'classics', start: 45 },
  { id: '68ugkg9RePc', label: "Eiffel 65 — Blue (Da Ba Dee)", playlist: 'classics', start: 45 },
  { id: 'mMfxI3r_LyA', label: "Modjo — Lady (Hear Me Tonight)", playlist: 'classics', start: 45 },
  { id: 'w15oWDh02K4', label: "Gigi D'Agostino — L'Amour Toujours", playlist: 'classics', start: 45 },
  { id: 'HyHNuVaZJ-k', label: "Gorillaz — Feel Good Inc.", playlist: 'classics', start: 45 },
  { id: '1V_xRb0x9aw', label: "Gorillaz — Clint Eastwood", playlist: 'classics', start: 45 },
  { id: 'k85mRPqvMbE', label: "Crazy Frog — Axel F", playlist: 'classics', start: 45 },
];

const PLAYLIST_ORDER = ['all', 'brasil', 'emo', 'festa', 'intl', 'classics'];

const PLAYLIST_LABELS = {
  all: 'Todas as músicas',
  brasil: 'Brasil 2000',
  emo: 'Emo & Rock',
  festa: 'Festa no Apê',
  intl: 'Pop internacional',
  classics: 'Internet classics',
};

/** Índices em TRACKS por playlist (all = união na ordem do catálogo). */
const PLAYLISTS = (() => {
  const map = Object.fromEntries(
    PLAYLIST_ORDER.map((id) => [id, { id, label: PLAYLIST_LABELS[id], indices: [] }]),
  );
  TRACKS.forEach((track, index) => {
    map.all.indices.push(index);
    if (map[track.playlist]) map[track.playlist].indices.push(index);
  });
  return map;
})();

const YT_ERROR = {
  2: 'parâmetro inválido',
  5: 'erro do player HTML5',
  100: 'vídeo não encontrado',
  101: 'incorporação não permitida pelo dono',
  150: 'incorporação não permitida pelo dono',
  153: 'configuração do player / Referer ausente',
};

function loadYoutubeIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);

  return new Promise((resolve, reject) => {
    const prior = window.onYouTubeIframeAPIReady;
    const timer = setTimeout(() => reject(new Error('YouTube IFrame API timeout')), 12_000);

    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      try {
        prior?.();
      } catch {
        /* ignore */
      }
      resolve(window.YT);
    };

    if (!document.querySelector('script[data-muru-yt-api]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.muruYtApi = '1';
      script.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Falha ao carregar YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }
  });
}

function ensureIframeReferrerPolicy(shell) {
  const iframe = shell.querySelector('iframe');
  if (!iframe) return false;
  if (iframe.getAttribute('referrerpolicy') !== 'strict-origin-when-cross-origin') {
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  }
  return true;
}

/** Observa a troca div→iframe da IFrame API e aplica referrerpolicy o mais cedo possível. */
function watchYoutubeIframe(shell) {
  const box = shell.querySelector('.muru-mp4__video') || shell;
  const apply = () => ensureIframeReferrerPolicy(shell);
  apply();
  const mo = new MutationObserver(apply);
  mo.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  return mo;
}

function firstAliveIndex(playlistId, blocked) {
  for (const i of PLAYLISTS[playlistId].indices) {
    if (!blocked.has(TRACKS[i].id)) return i;
  }
  return -1;
}

/** Fisher–Yates in-place. */
function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function initMuruMp4(root = document) {
  const shell = root.querySelector('#muru-mp4');
  if (!shell) return;

  const host = shell.querySelector('[data-yt-host]');
  const titleEl = shell.querySelector('[data-track-title]');
  const progress = shell.querySelector('[data-progress]');
  const playBtn = shell.querySelector('[data-play]');
  const prevBtn = shell.querySelector('[data-prev]');
  const nextBtn = shell.querySelector('[data-next]');
  const menuBtn = shell.querySelector('[data-menu-btn]');
  const menuEl = shell.querySelector('[data-mp4-menu]');
  const videoWrap = shell.querySelector('.muru-mp4__video');
  if (!host) return;

  watchYoutubeIframe(shell);

  let currentPlaylistId = 'all';
  /** Filas sem reposição: só repete depois de esgotar o ciclo da playlist. */
  let shuffleBag = [];
  /** Histórico real pra botão voltar (a que acabou de tocar). */
  let playHistory = [];
  let index = 0;

  let playing = false;
  let rotateTimer = null;
  let skipTimer = null;
  let ytPlayer = null;
  let ready = false;
  let soundUnlocked = false;
  let pendingIntroSeek = false;
  let bootPromise = null;
  const blocked = new Set();
  let skipStreak = 0;
  const channelZap = createChannelZap();
  let zapTimer = null;

  let menuHighlight = Math.max(0, PLAYLIST_ORDER.indexOf(currentPlaylistId));
  let uiMode = shell.dataset.mode === 'menu' ? 'menu' : 'now';

  function playlistIndices() {
    return PLAYLISTS[currentPlaylistId]?.indices ?? [];
  }

  function aliveCount() {
    return playlistIndices().filter((i) => !blocked.has(TRACKS[i].id)).length;
  }

  function nextAliveIndex(from, dir = 1) {
    const indices = playlistIndices();
    if (indices.length === 0) return -1;
    let pos = indices.indexOf(from);
    if (pos < 0) pos = 0;
    for (let n = 0; n < indices.length; n += 1) {
      pos = (pos + dir + indices.length) % indices.length;
      const i = indices[pos];
      if (!blocked.has(TRACKS[i].id)) return i;
    }
    return -1;
  }

  /** Remonta o baralho da playlist atual (ordem aleatória, sem reposição). */
  function rebuildShuffleBag(avoidIndex = -1) {
    const pool = playlistIndices().filter((i) => !blocked.has(TRACKS[i].id));
    shuffleBag = shuffleInPlace(pool.slice());
    // Evita tocar a mesma de novo na virada do ciclo
    if (avoidIndex >= 0 && shuffleBag.length > 1 && shuffleBag[0] === avoidIndex) {
      const swapWith = 1 + Math.floor(Math.random() * (shuffleBag.length - 1));
      const tmp = shuffleBag[0];
      shuffleBag[0] = shuffleBag[swapWith];
      shuffleBag[swapWith] = tmp;
    }
  }

  /** Próxima faixa do ciclo aleatório; só repete depois de passar por todas. */
  function randomNextIndex(from) {
    shuffleBag = shuffleBag.filter(
      (i) => i !== from && !blocked.has(TRACKS[i].id),
    );
    if (shuffleBag.length === 0) {
      rebuildShuffleBag(from);
    }
    if (shuffleBag.length === 0) {
      return playlistIndices().find((i) => !blocked.has(TRACKS[i].id)) ?? -1;
    }
    return shuffleBag.shift();
  }

  rebuildShuffleBag();
  index = shuffleBag.length ? shuffleBag.shift() : firstAliveIndex('all', blocked);
  if (index < 0) index = 0;

  function applyAudio() {
    if (!ytPlayer) return;
    try {
      if (soundUnlocked) {
        ytPlayer.unMute();
        ytPlayer.setVolume(100);
      } else {
        ytPlayer.mute();
      }
    } catch {
      /* ignore */
    }
  }

  function unlockSound() {
    soundUnlocked = true;
    channelZap.unlock();
    applyAudio();
  }

  function playChannelZap() {
    if (!soundUnlocked) return;
    channelZap.play();
    shell.dataset.zapping = 'true';
    clearTimeout(zapTimer);
    zapTimer = setTimeout(() => {
      delete shell.dataset.zapping;
    }, 240);
  }

  function setUiPlaying(isPlaying) {
    playing = isPlaying;
    shell.dataset.playing = isPlaying ? 'true' : 'false';
    updateControlLabels();
  }

  function updateControlLabels() {
    const inMenu = uiMode === 'menu';
    if (prevBtn) {
      prevBtn.setAttribute('aria-label', inMenu ? 'Playlist anterior' : 'Faixa anterior');
    }
    if (nextBtn) {
      nextBtn.setAttribute('aria-label', inMenu ? 'Próxima playlist' : 'Próxima faixa');
    }
    if (menuBtn) {
      menuBtn.setAttribute('aria-label', inMenu ? 'Fechar menu de playlists' : 'Abrir menu de playlists');
      menuBtn.setAttribute('aria-expanded', inMenu ? 'true' : 'false');
    }
    if (!playBtn) return;
    if (inMenu) {
      playBtn.setAttribute('aria-label', 'Tocar playlist selecionada');
      playBtn.dataset.state = 'menu';
      return;
    }
    playBtn.setAttribute('aria-label', playing ? 'Pausar' : 'Tocar');
    playBtn.dataset.state = playing ? 'playing' : 'paused';
  }

  function syncMenuHighlight() {
    const pid = PLAYLIST_ORDER[menuHighlight];
    if (!menuEl) return;
    menuEl.querySelectorAll('[data-playlist-id]').forEach((btn) => {
      const active = btn.dataset.playlistId === pid;
      btn.setAttribute('aria-current', active ? 'true' : 'false');
      if (active) btn.dataset.selected = 'true';
      else delete btn.dataset.selected;
    });
  }

  function setMode(mode) {
    uiMode = mode;
    shell.dataset.mode = mode;

    if (menuEl) menuEl.hidden = mode !== 'menu';
    if (videoWrap) {
      videoWrap.hidden = mode === 'menu';
      videoWrap.setAttribute('aria-hidden', mode === 'menu' ? 'true' : 'false');
    }

    if (mode === 'menu') {
      menuHighlight = Math.max(0, PLAYLIST_ORDER.indexOf(currentPlaylistId));
      syncMenuHighlight();
      clearRotate();
    } else if (playing) {
      scheduleRotate();
    }

    updateControlLabels();
  }

  function toggleMenu() {
    setMode(uiMode === 'menu' ? 'now' : 'menu');
  }

  function restartProgress() {
    if (!progress) return;
    progress.style.animation = 'none';
    void progress.offsetWidth;
    if (playing && uiMode === 'now') {
      progress.style.width = '';
      progress.style.animation = `mp4-progress ${ROTATE_MS}ms linear forwards`;
    } else {
      progress.style.width = '12%';
    }
  }

  function clearRotate() {
    clearTimeout(rotateTimer);
    rotateTimer = null;
  }

  function clearSkip() {
    clearTimeout(skipTimer);
    skipTimer = null;
  }

  function scheduleRotate() {
    clearRotate();
    if (!playing || uiMode !== 'now' || aliveCount() === 0) return;
    rotateTimer = setTimeout(() => {
      go(1);
    }, ROTATE_MS);
  }

  function loadCurrent() {
    const track = TRACKS[index];
    if (!track) return;
    if (titleEl) titleEl.textContent = track.label;
    shell.dataset.track = String(index);
    shell.dataset.playlist = currentPlaylistId;
    restartProgress();
    ensureIframeReferrerPolicy(shell);

    if (!ytPlayer || !ready) return;

    try {
      const startAt = track.start ?? INTRO_FALLBACK_SEC;
      pendingIntroSeek = true;
      ytPlayer.loadVideoById({
        videoId: track.id,
        startSeconds: startAt,
      });
      applyAudio();
      if (playing) ytPlayer.playVideo();
      else ytPlayer.pauseVideo();
    } catch (err) {
      console.warn('[muru-mp4] loadVideoById falhou', track.id, err);
      onEmbedError(5);
    }
  }

  function seekPastIntro() {
    if (!ytPlayer || !pendingIntroSeek) return;
    try {
      const duration = Number(ytPlayer.getDuration?.());
      if (!Number.isFinite(duration) || duration <= 0) return;
      const target = introStartSeconds(duration);
      pendingIntroSeek = false;
      const current = Number(ytPlayer.getCurrentTime?.()) || 0;
      if (current + 2 < target) {
        ytPlayer.seekTo(target, true);
      }
    } catch {
      pendingIntroSeek = false;
    }
  }

  function exhaustPlaylist() {
    clearRotate();
    clearSkip();
    setUiPlaying(false);
    if (titleEl) titleEl.textContent = 'Nenhum clipe disponível agora';
    if (progress) {
      progress.style.animation = 'none';
      progress.style.width = '12%';
    }
    console.warn('[muru-mp4] playlist esgotada / loop evitado');
  }

  function onEmbedError(code) {
    const track = TRACKS[index];
    const reason = YT_ERROR[code] || `código ${code}`;
    console.warn(
      `[muru-mp4] onError code=${code} reason=${reason} videoId=${track?.id || '?'} label=${track?.label || '?'}`,
    );

    if (track) blocked.add(track.id);
    skipStreak += 1;

    const cap = Math.max(playlistIndices().length, TRACKS.length);
    if (aliveCount() === 0 || skipStreak > cap) {
      exhaustPlaylist();
      return;
    }

    clearSkip();
    skipTimer = setTimeout(() => {
      const next = randomNextIndex(index);
      if (next < 0) {
        exhaustPlaylist();
        return;
      }
      index = next;
      loadCurrent();
      if (playing && uiMode === 'now') scheduleRotate();
    }, SKIP_DELAY_MS);
  }

  function rememberCurrentInHistory() {
    if (index < 0) return;
    playHistory.push(index);
    if (playHistory.length > 80) playHistory.shift();
  }

  function returnIndexToBag(i) {
    if (i < 0 || blocked.has(TRACKS[i]?.id)) return;
    if (!playlistIndices().includes(i)) return;
    if (!shuffleBag.includes(i)) shuffleBag.unshift(i);
  }

  /** Frente / rotação: aleatório sem reposição. */
  function goNext() {
    clearSkip();
    rememberCurrentInHistory();
    const next = randomNextIndex(index);
    if (next < 0) return;
    skipStreak = 0;
    index = next;
    if (!playing) setUiPlaying(true);
    playChannelZap();
    loadCurrent();
    scheduleRotate();
  }

  /** Voltar: a faixa que acabou de tocar (histórico), não outro aleatório. */
  function goPrevious() {
    clearSkip();
    while (playHistory.length) {
      const prev = playHistory.pop();
      if (prev === index) continue;
      if (blocked.has(TRACKS[prev]?.id)) continue;
      returnIndexToBag(index);
      skipStreak = 0;
      index = prev;
      if (!playing) setUiPlaying(true);
      playChannelZap();
      loadCurrent();
      scheduleRotate();
      return;
    }
  }

  function go(dir) {
    if (dir < 0) goPrevious();
    else goNext();
  }

  function activatePlaylist(playlistId) {
    currentPlaylistId = playlistId;
    playHistory = [];
    rebuildShuffleBag();
    const start = shuffleBag.length ? shuffleBag.shift() : firstAliveIndex(playlistId, blocked);
    if (start < 0) {
      if (titleEl) titleEl.textContent = 'Nenhum clipe nesta lista agora';
      return;
    }
    index = start;
    skipStreak = 0;
    setMode('now');
    if (!playing) setUiPlaying(true);
    playChannelZap();
    loadCurrent();
    scheduleRotate();
  }

  function togglePlay() {
    if (!ytPlayer || !ready) return;
    unlockSound();
    if (playing) {
      clearRotate();
      setUiPlaying(false);
      ytPlayer.pauseVideo();
      if (progress) {
        progress.style.animation = 'none';
        progress.style.width = '12%';
      }
      return;
    }
    setUiPlaying(true);
    applyAudio();
    ytPlayer.playVideo();
    restartProgress();
    scheduleRotate();
  }

  /** YouTube só carrega depois da primeira interação real com o player. */
  function ensurePlayer() {
    if (bootPromise) return bootPromise;

    if (titleEl) titleEl.textContent = 'Ligando o MP4…';

    bootPromise = new Promise((resolve, reject) => {
      loadYoutubeIframeApi()
        .then((YT) => {
          const track = TRACKS[index];

          ytPlayer = new YT.Player(host, {
            width: 320,
            height: 200,
            videoId: track.id,
            host: 'https://www.youtube.com',
            playerVars: {
              autoplay: 0,
              mute: 1,
              controls: 0,
              rel: 0,
              modestbranding: 1,
              playsinline: 1,
              enablejsapi: 1,
              origin: window.location.origin,
              widget_referrer: window.location.origin,
              start: track.start ?? INTRO_FALLBACK_SEC,
            },
            events: {
              onReady(event) {
                ready = true;
                skipStreak = 0;
                pendingIntroSeek = true;
                ensureIframeReferrerPolicy(shell);
                applyAudio();
                if (titleEl) titleEl.textContent = TRACKS[index].label;
                if (playing && uiMode === 'now') {
                  event.target.playVideo();
                  restartProgress();
                  scheduleRotate();
                }
                seekPastIntro();
                resolve(event.target);
              },
              onError(event) {
                onEmbedError(Number(event?.data));
              },
              onStateChange(event) {
                if (
                  event.data === YT.PlayerState.PLAYING ||
                  event.data === YT.PlayerState.BUFFERING
                ) {
                  seekPastIntro();
                }
                if (event.data === YT.PlayerState.ENDED && playing && uiMode === 'now') {
                  go(1);
                }
              },
            },
          });

          ensureIframeReferrerPolicy(shell);
          setTimeout(() => ensureIframeReferrerPolicy(shell), 400);
        })
        .catch((err) => {
          console.error('[muru-mp4] API indisponível', err);
          if (titleEl) titleEl.textContent = 'Player indisponível';
          setUiPlaying(false);
          bootPromise = null;
          reject(err);
        });
    });

    return bootPromise;
  }

  async function withPlayer(action) {
    unlockSound();
    try {
      await ensurePlayer();
    } catch {
      return;
    }
    action();
  }

  function onPlayClick() {
    if (uiMode === 'menu') {
      void withPlayer(() => activatePlaylist(PLAYLIST_ORDER[menuHighlight]));
      return;
    }
    void withPlayer(() => {
      if (!ready || !ytPlayer) return;
      if (!playing) {
        setUiPlaying(true);
        applyAudio();
        ytPlayer.playVideo();
        restartProgress();
        scheduleRotate();
        return;
      }
      togglePlay();
    });
  }

  function onPrevClick() {
    if (uiMode === 'menu') {
      unlockSound();
      menuHighlight = (menuHighlight - 1 + PLAYLIST_ORDER.length) % PLAYLIST_ORDER.length;
      syncMenuHighlight();
      return;
    }
    void withPlayer(() => go(-1));
  }

  function onNextClick() {
    if (uiMode === 'menu') {
      unlockSound();
      menuHighlight = (menuHighlight + 1) % PLAYLIST_ORDER.length;
      syncMenuHighlight();
      return;
    }
    void withPlayer(() => go(1));
  }

  playBtn?.addEventListener('click', onPlayClick);
  prevBtn?.addEventListener('click', onPrevClick);
  nextBtn?.addEventListener('click', onNextClick);
  menuBtn?.addEventListener('click', () => {
    unlockSound();
    toggleMenu();
  });
  // Clique na tela: ligar / pausar / tocar sem sair do modo now
  videoWrap?.addEventListener('click', () => {
    if (uiMode !== 'now') return;
    void withPlayer(() => {
      if (!ready) return;
      if (!playing) {
        setUiPlaying(true);
        applyAudio();
        ytPlayer.playVideo();
        restartProgress();
        scheduleRotate();
        return;
      }
      togglePlay();
    });
  });

  menuEl?.querySelectorAll('[data-playlist-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.playlistId;
      if (!pid || !PLAYLISTS[pid]) return;
      menuHighlight = Math.max(0, PLAYLIST_ORDER.indexOf(pid));
      syncMenuHighlight();
      void withPlayer(() => activatePlaylist(pid));
    });
  });

  setMode(uiMode);
  setUiPlaying(false);
  if (titleEl) titleEl.textContent = 'Toque pra ligar o MP4';
}