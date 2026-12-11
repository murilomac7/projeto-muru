import { config } from './config.js';

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function layout({ title, preheader, bodyHtml }) {
  const privacy = escapeHtml(config.privacy.contactEmail);
  const site = escapeHtml(config.publicBaseUrl);

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <title>${escapeHtml(title)}</title>
  <!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
</head>
<body style="margin:0;padding:0;background-color:#f8f5fb;color:#292333;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8f5fb;background-image:radial-gradient(rgba(105,67,165,0.045) 0.7px, transparent 0.7px);background-size:20px 20px;">
    <tr>
      <td align="center" style="padding:28px 16px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#fffefc;border:1px solid #d8cfdf;border-radius:12px;">
          <tr>
            <td style="padding:28px 28px 12px;font-family:Georgia,'Iowan Old Style',serif;font-size:22px;line-height:1.3;color:#6943a5;">
              projeto muru<span style="color:#95869e;">.</span>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 28px 28px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:#292333;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:0 28px 28px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#60586a;border-top:1px solid #d8cfdf;">
              <p style="margin:16px 0 0;">Um projeto da MACODE.</p>
              <p style="margin:8px 0 0;">Privacidade: <a href="mailto:${privacy}" style="color:#6943a5;">${privacy}</a></p>
              <p style="margin:8px 0 0;"><a href="${site}" style="color:#6943a5;">${site.replace(/^https?:\/\//, '')}</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function ctaButton(href, label) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
    <tr>
      <td style="border-radius:999px;background-color:#6943a5;">
        <a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 22px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">
          ${escapeHtml(label)}
        </a>
      </td>
    </tr>
  </table>`;
}

function pioneerSealHtml() {
  const sealUrl = `${config.publicBaseUrl}/assets/decorations/pixel/pioneer-seal.png`;
  return `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:18px 0 8px;">
      <tr>
        <td>
          <img src="${escapeHtml(sealUrl)}" width="320" height="80" alt="Pioneiro da Muru — Desde antes de existir." style="display:block;border:0;max-width:100%;height:auto;" />
        </td>
      </tr>
    </table>
    <p style="margin:0 0 14px;font-size:13px;color:#60586a;">Selo exclusivo de pré-lançamento — quem entra agora carrega essa história na comunidade.</p>
  `;
}

export function buildConfirmationEmail({ confirmUrl, cancelUrl }) {
  const privacy = config.privacy.contactEmail;
  const subject = 'Só falta confirmar seu e-mail';
  const text = [
    'Oi! Que bom que você quer fazer parte do Projeto Muru.',
    '',
    'Confirme seu e-mail para entrar na nossa lista de espera. Quando chegar sua vez, a gente te avisa.',
    '',
    'Pioneiro da Muru — Desde antes de existir.',
    'Selo exclusivo de pré-lançamento pra quem entra agora.',
    '',
    `Confirmar meu e-mail: ${confirmUrl}`,
    '',
    `Se quiser sair da lista: ${cancelUrl}`,
    '',
    `Dúvidas de privacidade: ${privacy}`,
    '',
    'Se não foi você quem pediu o convite, pode ignorar esta mensagem.',
  ].join('\n');

  const html = layout({
    title: subject,
    preheader: 'Confirme seu e-mail e garanta seu selo de Pioneiro da Muru.',
    bodyHtml: `
      <p style="margin:0 0 12px;font-family:Georgia,'Iowan Old Style',serif;font-size:24px;line-height:1.25;color:#292333;">Só falta confirmar seu e-mail</p>
      <p style="margin:0 0 12px;">Oi! Que bom que você quer fazer parte do Projeto Muru.</p>
      <p style="margin:0 0 8px;">Confirme seu e-mail para entrar na nossa lista de espera. Quando chegar sua vez, a gente te avisa.</p>
      ${pioneerSealHtml()}
      ${ctaButton(confirmUrl, 'Confirmar meu e-mail')}
      <p style="margin:0 0 12px;font-size:14px;color:#60586a;">Se o botão não funcionar, use este link:<br /><a href="${escapeHtml(confirmUrl)}" style="color:#6943a5;word-break:break-all;">${escapeHtml(confirmUrl)}</a></p>
      <p style="margin:0 0 12px;font-size:14px;"><a href="${escapeHtml(cancelUrl)}" style="color:#6943a5;">Sair da lista de espera</a></p>
      <p style="margin:0;font-size:14px;color:#60586a;">Se não foi você quem pediu o convite, pode ignorar esta mensagem.</p>
    `,
  });

  return { subject, text, html, kind: 'confirm' };
}

export function buildCancellationEmail() {
  const privacy = config.privacy.contactEmail;
  const subject = 'Você saiu da lista de espera';
  const text = [
    'Tudo certo. Você saiu da lista de espera do Projeto Muru.',
    '',
    'Não enviaremos mais convites nem novidades relacionados a essa inscrição.',
    '',
    `Se mudar de ideia no futuro, você pode se inscrever de novo em ${config.publicBaseUrl}.`,
    '',
    `Dúvidas de privacidade: ${privacy}`,
  ].join('\n');

  const html = layout({
    title: subject,
    preheader: 'Sua inscrição na lista de espera do Projeto Muru foi cancelada.',
    bodyHtml: `
      <p style="margin:0 0 12px;font-family:Georgia,'Iowan Old Style',serif;font-size:24px;line-height:1.25;color:#292333;">Tudo certo</p>
      <p style="margin:0 0 12px;">Você saiu da lista de espera do Projeto Muru.</p>
      <p style="margin:0 0 12px;">Não enviaremos mais convites nem novidades relacionados a essa inscrição.</p>
      <p style="margin:0;">Se mudar de ideia no futuro, você pode se inscrever de novo em <a href="${escapeHtml(config.publicBaseUrl)}" style="color:#6943a5;">${escapeHtml(config.publicBaseUrl)}</a>.</p>
    `,
  });

  return { subject, text, html, kind: 'cancel' };
}

export function buildInviteEmail({ inviteUrl, cancelUrl }) {
  const privacy = config.privacy.contactEmail;
  const subject = 'Seu convite para o Projeto Muru';
  const text = [
    'Chegou a sua vez no Projeto Muru.',
    '',
    'Use o link abaixo para acessar com o seu convite:',
    inviteUrl,
    '',
    cancelUrl ? `Se preferir sair da lista: ${cancelUrl}` : '',
    '',
    `Dúvidas de privacidade: ${privacy}`,
  ]
    .filter(Boolean)
    .join('\n');

  const html = layout({
    title: subject,
    preheader: 'Seu convite para entrar no Projeto Muru chegou.',
    bodyHtml: `
      <p style="margin:0 0 12px;font-family:Georgia,'Iowan Old Style',serif;font-size:24px;line-height:1.25;color:#292333;">Seu convite chegou</p>
      <p style="margin:0 0 12px;">Oi! Chegou a sua vez no Projeto Muru.</p>
      <p style="margin:0;">Use o botão abaixo para acessar com o seu convite.</p>
      ${ctaButton(inviteUrl, 'Abrir meu convite')}
      <p style="margin:0 0 12px;font-size:14px;color:#60586a;">Se o botão não funcionar, use este link:<br /><a href="${escapeHtml(inviteUrl)}" style="color:#6943a5;word-break:break-all;">${escapeHtml(inviteUrl)}</a></p>
      ${
        cancelUrl
          ? `<p style="margin:0;font-size:14px;"><a href="${escapeHtml(cancelUrl)}" style="color:#6943a5;">Sair da lista de espera</a></p>`
          : ''
      }
    `,
  });

  return { subject, text, html, kind: 'invite' };
}
