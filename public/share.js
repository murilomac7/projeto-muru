const SHARE_TEXT =
  'Uma nova rede social sem anúncios e sem feeds feitos para prender sua atenção está chegando. Já fiz meu pré-cadastro no Projeto Muru. Bora conhecer?';

export function pageUrl() {
  return `${window.location.origin}/`;
}

export async function sharePage() {
  const url = pageUrl();

  if (navigator.share) {
    try {
      await navigator.share({
        title: 'Projeto Muru',
        text: SHARE_TEXT,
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
      onMessage?.('Link copiado. É só colar para quem quiser.');
    } else {
      onMessage?.('Não foi possível compartilhar agora. Copie o endereço da página manualmente.');
    }
  });

  copyBtn?.addEventListener('click', async () => {
    const result = await copyLink();
    onMessage?.(
      result.ok
        ? 'Link copiado. É só colar para quem quiser.'
        : 'Não foi possível copiar. Selecione o endereço na barra do navegador.',
    );
  });
}
