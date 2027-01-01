import nodemailer from 'nodemailer';
import crypto from 'node:crypto';
import { config } from './config.js';
import type { EmailLogItem } from './types.js';

let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter | null {
  if (config.emailProvider !== 'smtp') return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_SECURE,
      auth:
        config.SMTP_USER && config.SMTP_PASS
          ? {
              user: config.SMTP_USER,
              pass: config.SMTP_PASS,
            }
          : undefined,
    });
  }
  return transporter;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapEmailLayout(params: {
  preheader: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `
      <div style="margin:28px 0 24px;">
        <a href="${escapeHtml(params.ctaUrl)}"
           style="display:inline-block;background:#0F4C5C;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:14px 26px;border-radius:10px;">
          ${escapeHtml(params.ctaLabel)}
        </a>
      </div>
      <p style="font-size:12px;color:#5b6b73;word-break:break-all;margin:0 0 8px;">
        Jos painike ei toimi, kopioi tämä linkki selaimeen:<br/>
        <a href="${escapeHtml(params.ctaUrl)}" style="color:#0F4C5C;">${escapeHtml(params.ctaUrl)}</a>
      </p>`
      : '';

  return `<!doctype html>
<html lang="fi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(params.heading)}</title>
</head>
<body style="margin:0;padding:0;background:#F4F7F8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#102027;">
  <span style="display:none;max-height:0;overflow:hidden;">${escapeHtml(params.preheader)}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e1e8ec;">
          <tr>
            <td style="background:#0F4C5C;padding:24px 30px;border-bottom:4px solid #7AD7C7;">
              <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;font-weight:700;color:#7AD7C7;">Sido Allekirjoitus</div>
              <div style="font-size:21px;font-weight:700;color:#ffffff;margin-top:6px;">${escapeHtml(params.heading)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 30px;font-size:15px;line-height:1.6;color:#243840;">
              ${params.bodyHtml}
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="background:#F8FAFB;padding:18px 30px;border-top:1px solid #e7edf0;font-size:12px;color:#62757e;line-height:1.5;">
              ${escapeHtml(params.footerNote ?? 'Tämä viesti lähetettiin palvelusta allekirjoitus.sido.fi. Jos et odottanut tätä asiakirjaa, voit jättää viestin huomiotta.')}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function parseFromHeader(raw: string): { name: string; email: string } {
  const match = /^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/.exec(raw);
  if (match) {
    return { name: match[1].trim() || 'Sido Allekirjoitus', email: match[2].trim() };
  }
  return { name: 'Sido Allekirjoitus', email: raw.trim() };
}

async function sendViaResendApi(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: Array<{ filename: string; content: Buffer | Uint8Array; contentType: string }>;
}): Promise<void> {
  const payload: Record<string, unknown> = {
    from: config.SMTP_FROM,
    to: [params.to],
    subject: params.subject,
    html: params.html,
    text: params.text,
  };
  if (config.SMTP_REPLY_TO) {
    payload.reply_to = config.SMTP_REPLY_TO;
  }
  if (params.attachments && params.attachments.length > 0) {
    payload.attachments = params.attachments.map((a) => ({
      filename: a.filename,
      content: Buffer.from(a.content).toString('base64'),
    }));
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Resend API virhe (${res.status}): ${body.slice(0, 240)}`);
  }
}

async function sendViaBrevoApi(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: Array<{ filename: string; content: Buffer | Uint8Array; contentType: string }>;
}): Promise<void> {
  const sender = parseFromHeader(config.SMTP_FROM);
  const payload: Record<string, unknown> = {
    sender,
    to: [{ email: params.to }],
    subject: params.subject,
    htmlContent: params.html,
    textContent: params.text,
  };
  if (config.SMTP_REPLY_TO) {
    payload.replyTo = parseFromHeader(config.SMTP_REPLY_TO);
  }
  if (params.attachments && params.attachments.length > 0) {
    payload.attachment = params.attachments.map((a) => ({
      name: a.filename,
      content: Buffer.from(a.content).toString('base64'),
    }));
  }
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': config.BREVO_API_KEY,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Brevo API virhe (${res.status}): ${body.slice(0, 240)}`);
  }
}

async function sendMail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  kind: EmailLogItem['kind'];
  actionUrl?: string;
  attachments?: Array<{ filename: string; content: Buffer | Uint8Array; contentType: string }>;
}): Promise<EmailLogItem> {
  const sentAt = new Date().toISOString();
  const id = crypto.randomUUID();

  if (config.emailProvider === 'none') {
    console.info(
      `[EMAIL-DEV] Sähköpostia ei määritetty. Viesti osoitteeseen ${params.to} | Aihe: ${params.subject}` +
        (params.actionUrl ? ` | Linkki: ${params.actionUrl}` : '')
    );
    return {
      id,
      to: params.to,
      subject: params.subject,
      kind: params.kind,
      delivered: false,
      previewNote: 'Sähköpostiasetuksia ei ole vielä määritetty (.env / Render). Jaa linkki alla tai lisää API-avain / SMTP.',
      actionUrl: params.actionUrl,
      sentAt,
    };
  }

  try {
    if (config.emailProvider === 'resend') {
      await sendViaResendApi(params);
    } else if (config.emailProvider === 'brevo') {
      await sendViaBrevoApi(params);
    } else {
      const tx = getTransporter();
      if (!tx) throw new Error('SMTP-yhteyttä ei voitu alustaa.');
      await tx.sendMail({
        from: config.SMTP_FROM,
        replyTo: config.SMTP_REPLY_TO || undefined,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
        attachments: params.attachments?.map((a) => ({
          filename: a.filename,
          content: Buffer.from(a.content),
          contentType: a.contentType,
        })),
      });
    }
    return {
      id,
      to: params.to,
      subject: params.subject,
      kind: params.kind,
      delivered: true,
      actionUrl: params.actionUrl,
      sentAt,
    };
  } catch (err) {
    console.error(`Sähköpostin lähetys epäonnistui (${config.emailProvider}):`, err);
    return {
      id,
      to: params.to,
      subject: params.subject,
      kind: params.kind,
      delivered: false,
      previewNote: 'Sähköpostin lähetys epäonnistui. Tarkista sähköpostiasetukset palvelimelta.',
      actionUrl: params.actionUrl,
      sentAt,
    };
  }
}

export async function sendSigningInviteEmail(params: {
  to: string;
  recipientName: string;
  senderName: string;
  senderEmail: string;
  documentTitle: string;
  message: string;
  signUrl: string;
  isReminder?: boolean;
}): Promise<EmailLogItem> {
  const subject = params.isReminder
    ? `Muistutus: Allekirjoita asiakirja "${params.documentTitle}"`
    : `${params.senderName} pyytää allekirjoitustasi: ${params.documentTitle}`;

  const messageHtml = params.message
    ? `<div style="margin:18px 0;padding:14px 16px;background:#F3F8F8;border-left:4px solid #136F63;border-radius:8px;font-size:14px;color:#1d353c;">
         <strong>Viesti lähettäjältä:</strong><br/>${escapeHtml(params.message).replace(/\n/g, '<br/>')}
       </div>`
    : '';

  const html = wrapEmailLayout({
    preheader: `${params.senderName} on lähettänyt sinulle asiakirjan allekirjoitettavaksi.`,
    heading: params.isReminder ? 'Muistutus allekirjoituksesta' : 'Allekirjoituspyyntö',
    bodyHtml: `
      <p style="margin:0 0 12px;">Hei <strong>${escapeHtml(params.recipientName)}</strong>,</p>
      <p style="margin:0 0 12px;">
        <strong>${escapeHtml(params.senderName)}</strong> (${escapeHtml(params.senderEmail)}) on lähettänyt sinulle asiakirjan <strong>"${escapeHtml(params.documentTitle)}"</strong> sähköisesti allekirjoitettavaksi.
      </p>
      ${messageHtml}
      <p style="margin:12px 0 0;">
        Avaa asiakirja alla olevasta painikkeesta, tarkista sisältö ja lisää allekirjoituksesi. Kun molemmat osapuolet ovat allekirjoittaneet, valmis PDF-tiedosto lähetetään automaattisesti molemmille sähköpostiin.
      </p>`,
    ctaLabel: 'Avaa ja allekirjoita asiakirja',
    ctaUrl: params.signUrl,
  });

  const text = [
    `Hei ${params.recipientName},`,
    '',
    `${params.senderName} (${params.senderEmail}) on lähettänyt sinulle asiakirjan "${params.documentTitle}" allekirjoitettavaksi.`,
    params.message ? `\nViesti lähettäjältä:\n${params.message}\n` : '',
    `Avaa ja allekirjoita asiakirja tästä linkistä:`,
    params.signUrl,
    '',
    'Kun molemmat osapuolet ovat allekirjoittaneet, valmis PDF lähetetään molemmille.',
  ]
    .filter(Boolean)
    .join('\n');

  return sendMail({
    to: params.to,
    subject,
    text,
    html,
    kind: params.isReminder ? 'REMINDER' : 'INVITE',
    actionUrl: params.signUrl,
  });
}

export async function sendSenderManageLinkEmail(params: {
  to: string;
  senderName: string;
  recipientName: string;
  documentTitle: string;
  manageUrl: string;
  senderSignUrl?: string;
}): Promise<EmailLogItem> {
  const needsSenderSign = Boolean(params.senderSignUrl);
  const subject = needsSenderSign
    ? `Allekirjoita ja seuraa: ${params.documentTitle}`
    : `Kutsu lähetetty: ${params.documentTitle}`;

  const html = wrapEmailLayout({
    preheader: `Asiakirja "${params.documentTitle}" on lähetetty vastaanottajalle.`,
    heading: 'Asiakirja luotu ja kutsu valmis',
    bodyHtml: `
      <p style="margin:0 0 12px;">Hei <strong>${escapeHtml(params.senderName)}</strong>,</p>
      <p style="margin:0 0 12px;">
        Asiakirja <strong>"${escapeHtml(params.documentTitle)}"</strong> on tallennettu palveluun ja kutsu on osoitettu vastaanottajalle <strong>${escapeHtml(params.recipientName)}</strong>.
      </p>
      ${
        needsSenderSign
          ? `<p style="margin:0 0 12px;">Oma allekirjoituksesi on vielä lisäämättä. Voit allekirjoittaa oman osuutesi milloin tahansa seurantasivulta.</p>`
          : `<p style="margin:0 0 12px;">Oma allekirjoituksesi on jo mukana asiakirjassa. Saat valmiin PDF-tiedoston sähköpostiisi heti, kun vastaanottaja on allekirjoittanut.</p>`
      }`,
    ctaLabel: 'Avaa asiakirjan seurantasivu',
    ctaUrl: params.manageUrl,
    footerNote: 'Pidä tämä seurantalinkki tallessa ja yksityisenä – sen avulla hallitset asiakirjan tilaa ja lataat valmiin PDF:n.',
  });

  const text = [
    `Hei ${params.senderName},`,
    '',
    `Asiakirja "${params.documentTitle}" on luotu ja lähetetty vastaanottajalle ${params.recipientName}.`,
    `Seuraa tilaa ja lataa valmis asiakirja:`,
    params.manageUrl,
  ].join('\n');

  return sendMail({
    to: params.to,
    subject,
    text,
    html,
    kind: 'SENDER_ACTION',
    actionUrl: params.manageUrl,
  });
}

export async function sendSenderYourTurnEmail(params: {
  to: string;
  senderName: string;
  recipientName: string;
  documentTitle: string;
  signUrl: string;
}): Promise<EmailLogItem> {
  const subject = `Vuorosi allekirjoittaa: ${params.documentTitle}`;
  const html = wrapEmailLayout({
    preheader: `${params.recipientName} on allekirjoittanut asiakirjan.`,
    heading: 'Vastaanottaja on allekirjoittanut',
    bodyHtml: `
      <p style="margin:0 0 12px;">Hei <strong>${escapeHtml(params.senderName)}</strong>,</p>
      <p style="margin:0 0 12px;">
        <strong>${escapeHtml(params.recipientName)}</strong> on allekirjoittanut asiakirjan <strong>"${escapeHtml(params.documentTitle)}"</strong>.
      </p>
      <p style="margin:0 0 12px;">
        Lisää vielä oma allekirjoituksesi, niin valmis PDF-asiakirja todistuksineen lähetetään automaattisesti molemmille osapuolille.
      </p>`,
    ctaLabel: 'Allekirjoita nyt',
    ctaUrl: params.signUrl,
  });

  const text = [
    `Hei ${params.senderName},`,
    '',
    `${params.recipientName} on allekirjoittanut asiakirjan "${params.documentTitle}".`,
    `Lisää vielä oma allekirjoituksesi täältä:`,
    params.signUrl,
  ].join('\n');

  return sendMail({
    to: params.to,
    subject,
    text,
    html,
    kind: 'SENDER_ACTION',
    actionUrl: params.signUrl,
  });
}

export async function sendCompletedPdfEmail(params: {
  to: string;
  recipientName: string;
  documentTitle: string;
  otherPartyName: string;
  downloadUrl: string;
  pdfFilename: string;
  pdfBytes: Uint8Array;
  sha256: string;
}): Promise<EmailLogItem> {
  const subject = `Valmis ja allekirjoitettu: ${params.documentTitle}`;
  const html = wrapEmailLayout({
    preheader: `Asiakirja "${params.documentTitle}" on molempien osapuolten allekirjoittama.`,
    heading: 'Asiakirja on valmis!',
    bodyHtml: `
      <p style="margin:0 0 12px;">Hei <strong>${escapeHtml(params.recipientName)}</strong>,</p>
      <p style="margin:0 0 12px;">
        Asiakirja <strong>"${escapeHtml(params.documentTitle)}"</strong> on nyt molempien osapuolten (${escapeHtml(params.recipientName)} ja ${escapeHtml(params.otherPartyName)}) allekirjoittama.
      </p>
      <p style="margin:0 0 12px;">
        Lopullinen PDF-tiedosto ja siihen liitetty sähköinen allekirjoitustodistus ovat tämän sähköpostin liitteenä. Voit myös ladata asiakirjan alla olevasta linkistä.
      </p>
      <p style="margin:12px 0 0;font-size:12px;color:#62757e;">
        Tiedoston SHA-256-tarkistesumma:<br/>
        <code style="font-family:ui-monospace,Consolas,monospace;font-size:11px;color:#243840;">${escapeHtml(params.sha256)}</code>
      </p>`,
    ctaLabel: 'Lataa allekirjoitettu PDF',
    ctaUrl: params.downloadUrl,
  });

  const text = [
    `Hei ${params.recipientName},`,
    '',
    `Asiakirja "${params.documentTitle}" on nyt molempien osapuolten allekirjoittama.`,
    'Allekirjoitettu PDF-tiedosto on tämän viestin liitteenä.',
    `Voit myös ladata sen tästä linkistä: ${params.downloadUrl}`,
    `SHA-256: ${params.sha256}`,
  ].join('\n');

  return sendMail({
    to: params.to,
    subject,
    text,
    html,
    kind: 'COMPLETED',
    actionUrl: params.downloadUrl,
    attachments: [
      {
        filename: params.pdfFilename,
        content: params.pdfBytes,
        contentType: 'application/pdf',
      },
    ],
  });
}

export async function sendDeclinedEmail(params: {
  to: string;
  senderName: string;
  recipientName: string;
  documentTitle: string;
  reason: string | null;
  manageUrl: string;
}): Promise<EmailLogItem> {
  const subject = `Allekirjoitus hylätty: ${params.documentTitle}`;
  const reasonBlock = params.reason
    ? `<div style="margin:16px 0;padding:12px 14px;background:#FEF2F2;border-left:4px solid #C0392B;border-radius:8px;font-size:14px;">
         <strong>Perustelu:</strong><br/>${escapeHtml(params.reason)}
       </div>`
    : '';

  const html = wrapEmailLayout({
    preheader: `${params.recipientName} hylkäsi asiakirjan allekirjoituspyynnön.`,
    heading: 'Allekirjoituspyyntö hylättiin',
    bodyHtml: `
      <p style="margin:0 0 12px;">Hei <strong>${escapeHtml(params.senderName)}</strong>,</p>
      <p style="margin:0 0 12px;">
        <strong>${escapeHtml(params.recipientName)}</strong> ilmoitti, ettei allekirjoita asiakirjaa <strong>"${escapeHtml(params.documentTitle)}"</strong>.
      </p>
      ${reasonBlock}`,
    ctaLabel: 'Avaa asiakirjan tiedot',
    ctaUrl: params.manageUrl,
  });

  const text = [
    `Hei ${params.senderName},`,
    '',
    `${params.recipientName} hylkäsi asiakirjan "${params.documentTitle}" allekirjoituspyynnön.`,
    params.reason ? `Perustelu: ${params.reason}` : '',
    `Tiedot: ${params.manageUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  return sendMail({
    to: params.to,
    subject,
    text,
    html,
    kind: 'DECLINED',
    actionUrl: params.manageUrl,
  });
}
