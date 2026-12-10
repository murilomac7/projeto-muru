const SHARE_TEXT =
  'Descobri um projeto de rede social sem anúncios e com feed cronológico. Tá começando agora. Dá uma olhada:';

export function pageUrl() {
  return `${window.location.origin}/`;
}

export async function sharePage() {
  const url = pageUrl();

  if (navigator.share) {
    try {
      await navigator.share({
        title: 'Projeto Muru',
        text: `${SHARE_TEXT} ${url}`,
        url,
      });
      return { ok: true, method: 'share' };
    } catch (error) {
      if (error?.name === 'AbortError') return { ok: false, method: 'share', aborted: true };
    }
  }

  return copyLink();
}

export async function copyLink() {
  const url = pageUrl();
  try {
    await navigator.clipboard.writeText(url);
    return { ok: true, method: 'clipboard' };
  } catch {
    const input = document.createElement('input');
    input.value = url;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    const ok = document.execCommand('copy');
    input.remove();
    return { ok, method: 'fallback' };
  }
}

export function wireShareButtons({ shareBtn, copyBtn, onMessage }) {
  shareBtn?.addEventListener('click', async () => {
    const result = await sharePage();
    if (result.aborted) return;
    if (result.ok && result.method === 'share') {
      onMessage?.('Obrigado por compartilhar!');
    } else if (result.ok) {
      onMessage?.('Link copiado!');
    } else {
      onMessage?.('Não deu para compartilhar agora. Copie o endereço da página manualmente.');
    }
  });

  copyBtn?.addEventListener('click', async () => {
    const result = await copyLink();
    onMessage?.(
      result.ok ? 'Link copiado!' : 'Não deu para copiar. Selecione o endereço na barra do navegador.',
    );
  });
}
