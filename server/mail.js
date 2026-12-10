import nodemailer from 'nodemailer';
import { config, smtpConfigured } from './config.js';

function createTransport() {
  if (!smtpConfigured()) return null;
  return nodemailer.createTransport({
    host: config.mail.host,
    port: config.mail.port,
    secure: config.mail.secure,
    auth: {
      user: config.mail.user,
      pass: config.mail.pass,
    },
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildConfirmationEmail({ confirmUrl, cancelUrl }) {
  const subject = 'Só falta confirmar seu e-mail';
  const privacy = config.privacy.contactEmail;
  const text = [
    'Oi! Que bom que você quer fazer parte do Projeto Muru.',
    '',
    'Confirme seu e-mail para entrar na nossa lista de espera. Quando chegar sua vez, a gente te avisa.',
    '',
    `Confirmar meu e-mail: ${confirmUrl}`,
    '',
    `Se quiser sair da lista: ${cancelUrl}`,
    '',
    `Dúvidas de privacidade: ${privacy}`,
    '',
    'Se não foi você quem pediu o convite, pode ignorar esta mensagem.',
  ].join('\n');

  const html = `
    <p>Oi! Que bom que você quer fazer parte do Projeto Muru.</p>
    <p>Confirme seu e-mail para entrar na nossa lista de espera. Quando chegar sua vez, a gente te avisa.</p>
    <p><a href="${escapeHtml(confirmUrl)}"><strong>Confirmar meu e-mail</strong></a></p>
    <p><a href="${escapeHtml(cancelUrl)}">Sair da lista de espera</a></p>
    <p>Dúvidas de privacidade: <a href="mailto:${escapeHtml(privacy)}">${escapeHtml(privacy)}</a></p>
    <p>Se não foi você quem pediu o convite, pode ignorar esta mensagem.</p>
  `.trim();

  return { subject, text, html };
}

export async function sendMail({ to, subject, text, html }) {
  const transport = createTransport();

  if (!transport) {
    console.info('[muru][mail-skipped-no-smtp]', { to, subject });
    return { delivered: false, simulated: true };
  }

  await transport.sendMail({
    from: config.mail.from,
    replyTo: config.mail.replyTo,
    to,
    subject,
    text,
    html,
  });

  return { delivered: true, simulated: false };
}

export function mailReady() {
  return smtpConfigured();
}
