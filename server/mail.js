import nodemailer from 'nodemailer';
import { config } from './config.js';

function smtpConfigured() {
  return Boolean(config.mail.host);
}

function createTransport() {
  if (!smtpConfigured()) return null;
  return nodemailer.createTransport({
    host: config.mail.host,
    port: config.mail.port,
    secure: config.mail.secure,
    auth: config.mail.user
      ? {
          user: config.mail.user,
          pass: config.mail.pass,
        }
      : undefined,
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

export function buildConfirmationEmail({ confirmUrl }) {
  const subject = 'Só falta confirmar seu e-mail';
  const text = [
    'Oi!',
    '',
    'Falta só um passo para entrar na lista de espera do Projeto Muru: confirmar seu e-mail.',
    '',
    `Confirmar meu e-mail: ${confirmUrl}`,
    '',
    'Quando chegar a sua vez de entrar na rede, a gente avisa por aqui.',
    '',
    'Se não foi você quem pediu a inscrição, pode ignorar este e-mail.',
    '',
    'Até breve,',
    'Projeto Muru',
  ].join('\n');

  const html = `
    <p>Oi!</p>
    <p>Falta só um passo para entrar na lista de espera do Projeto Muru: confirmar seu e-mail.</p>
    <p><a href="${escapeHtml(confirmUrl)}"><strong>Confirmar meu e-mail</strong></a></p>
    <p>Quando chegar a sua vez de entrar na rede, a gente avisa por aqui.</p>
    <p>Se não foi você quem pediu a inscrição, pode ignorar este e-mail.</p>
    <p>Até breve,<br>Projeto Muru</p>
  `.trim();

  return { subject, text, html };
}

export async function sendMail({ to, subject, text, html }) {
  const transport = createTransport();

  if (!transport) {
    console.info('[muru][mail-skipped-no-smtp]', { to, subject, text });
    return { delivered: false, simulated: true };
  }

  await transport.sendMail({
    from: config.mail.from,
    to,
    subject,
    text,
    html,
  });

  return { delivered: true, simulated: false };
}

export function mailReady() {
  return true;
}
