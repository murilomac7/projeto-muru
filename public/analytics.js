/**
 * Cloudflare Web Analytics (beacon manual).
 * - Só na landing (importado por app.js).
 * - Não carregar em /confirmar ou /sair (páginas com tokens).
 * - Falhas do beacon nunca devem afetar o cadastro.
 */

const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

/**
 * @param {string} token
 * @returns {boolean}
 */
export function initCloudflareAnalytics(token) {
  const value = String(token || '').trim();
  if (!value) return false;
  if (typeof document === 'undefined') return false;
  if (document.querySelector('script[data-muru-cf-analytics]')) return true;

  try {
    const script = document.createElement('script');
    script.type = 'module';
    script.async = true;
    script.src = BEACON_SRC;
    script.dataset.cfBeacon = JSON.stringify({ token: value });
    script.dataset.muruCfAnalytics = '1';
    script.addEventListener('error', () => {
      /* bloqueio / rede: ignora */
    });
    document.head.appendChild(script);
    return true;
  } catch {
    return false;
  }
}
