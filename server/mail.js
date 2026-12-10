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
  const subject = 'Confirme seu pré-cadastro no Projeto Muru';
  const text = [
    'Oi! Que bom ter você por aqui.',
    '',
    'O Projeto Muru está nascendo para trazer as pessoas de volta ao centro das redes sociais. Confirme seu e-mail para entrar na lista de espera e receber seu convite quando chegar a sua vez.',
    '',
    `Confirmar meu e-mail: ${confirmUrl}`,
    '',
    'Se você não solicitou este pré-cadastro, pode ignorar esta mensagem.',
    '',
    'Até breve,',
    'Projeto Muru',
  ].join('\n');

  const html = `
    <p>Oi! Que bom ter você por aqui.</p>
    <p>O Projeto Muru está nascendo para trazer as pessoas de volta ao centro das redes sociais. Confirme seu e-mail para entrar na lista de espera e receber seu convite quando chegar a sua vez.</p>
    <p><a href="${escapeHtml(confirmUrl)}"><strong>Confirmar meu e-mail</strong></a></p>
    <p>Se você não solicitou este pré-cadastro, pode ignorar esta mensagem.</p>
    <p>Até breve,<br>Projeto Muru</p>
  `.trim();

  return { subject, text, html };
}

export async function sendMail({ to, subject, text, html }) {
  const transport = createTransport();

  if (!transport) {
    // Sem SMTP: persiste o cadastro normalmente e registra o conteúdo para operação manual.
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
