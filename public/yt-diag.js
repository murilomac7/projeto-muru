/** Diagnóstico isolado do embed YouTube (sem player.js / sem estética MP4). */

const CONTROL_ID = 'M7lc1UVf-VE'; // doc oficial YouTube IFrame API
const PLAYLIST_SAMPLES = [
  { id: 'eVTXPUF4Oz4', label: 'Linkin Park — In The End' },
  { id: 'gGdGFtwCNBE', label: 'The Killers — Mr. Brightside' },
  { id: '5NPBIwQyPWE', label: 'Avril Lavigne — Complicated' },
  { id: 'LOZuxwVk7TU', label: 'Britney Spears — Toxic' },
];

const YT_ERROR = {
  2: 'parâmetro inválido (integração)',
  5: 'erro HTML5 player (integração/reprodução)',
  100: 'vídeo não encontrado (vídeo)',
  101: 'embed bloqueado pelo dono (vídeo/domínio)',
  150: 'embed bloqueado pelo dono — alias 101 (vídeo/domínio)',
  153: 'Referer ausente (integração)',
};

const logEl = document.getElementById('log');
const metaEl = document.getElementById('meta');
const apiGrid = document.getElementById('api-grid');

function log(line) {
  const stamp = new Date().toISOString().slice(11, 23);
  logEl.textContent += `[${stamp}] ${line}\n`;
}

function classify(code) {
  if (code === 153 || code === 2 || code === 5) return 'integração';
  if (code === 100 || code === 101 || code === 150) return 'vídeo/domínio';
  return 'desconhecido';
}

function collectMeta() {
  const iframeSample = document.querySelector('iframe.frame');
  const headersHint = {
    locationOrigin: window.location.origin,
    locationHref: window.location.href,
    documentReferrer: document.referrer || '(vazio — normal em navegação direta)',
    documentReferrerPolicy: document.referrerPolicy || '(indisponível)',
    metaReferrer: document.querySelector('meta[name="referrer"]')?.content || '(ausente)',
    iframeReferrerpolicy: iframeSample?.getAttribute('referrerpolicy') || '(n/d)',
    iframeSize: iframeSample
      ? `${iframeSample.clientWidth}×${iframeSample.clientHeight}`
      : '(n/d)',
    expectedOriginParam: window.location.origin,
    userAgent: navigator.userAgent.slice(0, 120),
  };
  metaEl.textContent = JSON.stringify(headersHint, null, 2);
  log(`origin=${headersHint.locationOrigin}`);
  log(`referrerPolicy(doc)=${headersHint.documentReferrerPolicy}`);
  log(`meta referrer=${headersHint.metaReferrer}`);
  return headersHint;
}

function nativeSrc(videoId, host) {
  const u = new URL(`https://${host}/embed/${videoId}`);
  // Diagnóstico: autoplay off, controles nativos, sem params obsoletos (modestbranding etc.)
  u.searchParams.set('controls', '1');
  u.searchParams.set('autoplay', '0');
  u.searchParams.set('playsinline', '1');
  u.searchParams.set('rel', '0');
  u.searchParams.set('enablejsapi', '1');
  u.searchParams.set('origin', window.location.origin);
  return u.toString();
}

function wireNativeIframes() {
  document.querySelectorAll('iframe[data-yt-native]').forEach((iframe) => {
    const id = iframe.dataset.videoId;
    const host = iframe.dataset.host;
    iframe.width = 200;
    iframe.height = 200;
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.setAttribute(
      'allow',
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
    );
    iframe.allowFullscreen = true;
    iframe.src = nativeSrc(id, host);
    log(`native iframe ${host} id=${id} src set`);
  });
}

function loadYoutubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout IFrame API')), 12_000);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(t);
      resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      clearTimeout(t);
      reject(new Error('falha ao carregar iframe_api'));
    };
    document.head.appendChild(s);
  });
}

function mountApiCard(videoId, label, host) {
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<h3>${label}<br><span class="note">${host} · ${videoId}</span></h3>
    <div class="frame" id="api-${host.replace(/\./g, '-')}-${videoId}"></div>
    <div class="status" data-status>aguardando…</div>`;
  apiGrid.appendChild(card);
  const statusEl = card.querySelector('[data-status]');
  const hostEl = card.querySelector('.frame');

  return new Promise((resolve) => {
    // eslint-disable-next-line no-new
    new YT.Player(hostEl.id, {
      width: 200,
      height: 200,
      videoId,
      host: `https://${host}`,
      playerVars: {
        autoplay: 0,
        controls: 1,
        playsinline: 1,
        rel: 0,
        enablejsapi: 1,
        origin: window.location.origin,
        widget_referrer: window.location.origin,
      },
      events: {
        onReady(e) {
          const iframe = e.target.getIframe?.();
          if (iframe) {
            iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
          }
          const w = iframe?.clientWidth ?? hostEl.clientWidth;
          const h = iframe?.clientHeight ?? hostEl.clientHeight;
          statusEl.textContent = `onReady · ${w}×${h} · origin=${window.location.origin}`;
          statusEl.className = 'status ok';
          log(`API ready ${host} ${videoId} size=${w}x${h}`);
          // tenta play mudo só para confirmar estado (não autoplay na carga)
          try {
            e.target.mute();
            e.target.playVideo();
          } catch {
            /* ignore */
          }
          setTimeout(() => {
            const state = e.target.getPlayerState?.();
            statusEl.textContent += ` · state=${state}`;
            resolve({ videoId, host, label, ok: true, state, code: null });
          }, 1500);
        },
        onError(e) {
          const code = Number(e?.data);
          const kind = classify(code);
          const reason = YT_ERROR[code] || `código ${code}`;
          statusEl.textContent = `onError ${code} (${kind}) — ${reason}`;
          statusEl.className = 'status bad';
          log(`API error ${host} ${videoId} code=${code} kind=${kind}`);
          resolve({ videoId, host, label, ok: false, state: null, code, kind, reason });
        },
      },
    });
  });
}

async function runApiBattery() {
  log('carregando YouTube IFrame API…');
  await loadYoutubeApi();
  log('API disponível — iniciando bateria (autoplay=0, controls=1, 200×200)');

  const jobs = [];
  jobs.push(mountApiCard(CONTROL_ID, 'CONTROLE (doc oficial)', 'www.youtube.com'));
  jobs.push(mountApiCard(CONTROL_ID, 'CONTROLE (nocookie)', 'www.youtube-nocookie.com'));

  for (const track of PLAYLIST_SAMPLES) {
    jobs.push(mountApiCard(track.id, track.label, 'www.youtube.com'));
  }

  // um sample em nocookie para comparar host
  jobs.push(
    mountApiCard(PLAYLIST_SAMPLES[0].id, `${PLAYLIST_SAMPLES[0].label} (nocookie)`, 'www.youtube-nocookie.com'),
  );

  const results = await Promise.all(jobs);
  const controlOk = results.filter((r) => r.videoId === CONTROL_ID && r.ok);
  const playlistFail = results.filter((r) => r.videoId !== CONTROL_ID && !r.ok);
  const playlistOk = results.filter((r) => r.videoId !== CONTROL_ID && r.ok);

  log('—— resumo ——');
  log(`controle OK: ${controlOk.length}`);
  log(`playlist OK: ${playlistOk.length}`);
  log(`playlist FAIL: ${playlistFail.length}`);

  if (controlOk.length && playlistFail.length && playlistFail.every((r) => r.code === 150 || r.code === 101)) {
    log(
      'CONCLUSÃO PROVÁVEL: integração OK (controle reproduz); erro 150/101 é restrição de conteúdo/domínio nos clipes da playlist — não é Referer/CSP/player.js.',
    );
  } else if (!controlOk.length && playlistFail.every((r) => r.code === 153)) {
    log('CONCLUSÃO PROVÁVEL: falha de integração (Referer/identidade do cliente).');
  } else if (!controlOk.length) {
    log('CONCLUSÃO PROVÁVEL: falha de integração (controle também falhou).');
  } else {
    log('CONCLUSÃO: mista — ver códigos individuais acima.');
  }

  return results;
}

collectMeta();
wireNativeIframes();
runApiBattery().catch((err) => {
  log(`falha na bateria API: ${err?.message || err}`);
});
