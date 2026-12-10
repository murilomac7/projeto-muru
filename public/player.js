const TRACKS = [
  {
    title: 'Pop Sparkle (trecho)',
    artist: 'Muru · loop original',
    src: '/assets/music/pop-sparkle.mp3',
    license: 'Obra original do Projeto Muru (uso livre nesta landing)',
  },
  {
    title: 'Dance Pulse (trecho)',
    artist: 'Muru · loop original',
    src: '/assets/music/dance-pulse.mp3',
    license: 'Obra original do Projeto Muru (uso livre nesta landing)',
  },
  {
    title: 'Soft Glow (trecho)',
    artist: 'Muru · loop original',
    src: '/assets/music/soft-glow.mp3',
    license: 'Obra original do Projeto Muru (uso livre nesta landing)',
  },
];

const SNIPPET_MS = 9000;

export function initY2kPlayer(root = document) {
  const player = root.querySelector('#y2k-player');
  if (!player) return;

  const audio = new Audio();
  audio.preload = 'metadata';
  let index = 0;
  let timer = null;
  let playing = false;

  const titleEl = player.querySelector('[data-track-title]');
  const playBtn = player.querySelector('[data-play]');
  const pauseBtn = player.querySelector('[data-pause]');
  const nextBtn = player.querySelector('[data-next]');
  const bars = [...player.querySelectorAll('[data-eq-bar]')];

  function render() {
    const track = TRACKS[index];
    titleEl.textContent = `${track.title} — ${track.artist}`;
    playBtn.classList.toggle('is-active', playing);
    pauseBtn.classList.toggle('is-active', !playing);
    player.dataset.playing = playing ? 'true' : 'false';
  }

  function clearTimer() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function scheduleNext() {
    clearTimer();
    timer = setTimeout(() => {
      next(true);
    }, SNIPPET_MS);
  }

  async function play() {
    const track = TRACKS[index];
    if (audio.src !== new URL(track.src, window.location.origin).href) {
      audio.src = track.src;
    }
    try {
      await audio.play();
      playing = true;
      scheduleNext();
    } catch {
      playing = false;
    }
    render();
  }

  function pause() {
    audio.pause();
    playing = false;
    clearTimer();
    render();
  }

  function next(auto = false) {
    index = (index + 1) % TRACKS.length;
    audio.currentTime = 0;
    if (playing || auto) play();
    else render();
  }

  playBtn?.addEventListener('click', () => play());
  pauseBtn?.addEventListener('click', () => pause());
  nextBtn?.addEventListener('click', () => next(true));
  audio.addEventListener('ended', () => next(true));

  // visualizer fake pulse
  let raf;
  function pulse() {
    const active = playing;
    bars.forEach((bar, i) => {
      const h = active ? 30 + Math.abs(Math.sin(Date.now() / 180 + i) * 70) : 18 + (i % 3) * 8;
      bar.style.height = `${h}%`;
    });
    raf = requestAnimationFrame(pulse);
  }
  pulse();

  render();

  // Auto-start muted-friendly: wait for first gesture then keep cycling
  const unlock = () => {
    play();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });

  return () => {
    clearTimer();
    cancelAnimationFrame(raf);
    audio.pause();
  };
}
