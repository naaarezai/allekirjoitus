import fs from 'node:fs/promises';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from './config.js';
import {
  createDocumentRecord,
  createFieldRecord,
  createSignerRecord,
  deleteDocumentRecord,
  generateId,
  generateToken,
  getDocumentById,
  getDocumentByManageToken,
  getEventsForDocument,
  getFieldsForDocument,
  getSignerByToken,
  getSignersForDocument,
  logEvent,
  markDocumentExpiredIfNeeded,
  markSignerDeclined,
  markSignerReminderSent,
  markSignerSigned,
  nowIso,
  updateDocumentStatus,
  updateFieldValue,
} from './db.js';
import {
  buildSignedDownloadName,
  computeSha256,
  generateSignedPdf,
  inspectPdfBuffer,
  safeFilePath,
  sanitizeFilename,
  toAsciiFilenameFallback,
} from './pdfService.js';
import {
  sendCompletedPdfEmail,
  sendDeclinedEmail,
  sendSenderManageLinkEmail,
  sendSenderYourTurnEmail,
  sendSigningInviteEmail,
} from './emailService.js';
import type { DocumentRow, EmailLogItem, SignerRow } from './types.js';

export const apiRouter = express.Router();

// Prevent search engines from indexing private API/document endpoints
apiRouter.use((_req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

const createLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Liian monta pyyntöä. Odota hetki ja yritä uudelleen.' },
});

const signLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Liian monta pyyntöä. Odota hetki ja yritä uudelleen.' },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxPdfBytes,
    files: 1,
    fields: 5,
    fieldSize: 8 * 1024 * 1024, // allow base64 signature PNG in metadata
  },
});

const fieldInputSchema = z.object({
  id: z.string().max(100).optional(),
  signerRole: z.enum(['SENDER', 'RECIPIENT']),
  type: z.enum(['signature', 'initials', 'date', 'text']),
  page: z.number().int().min(1).max(500),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().min(0.015).max(1),
  height: z.number().min(0.012).max(1),
  label: z.string().max(120).nullable().optional(),
  value: z.string().max(2_500_000).nullable().optional(),
  required: z.boolean().optional(),
});

const createMetadataSchema = z.object({
  title: z.string().trim().min(1, 'Anna asiakirjan nimi.').max(160),
  message: z.string().trim().max(2000).optional().default(''),
  senderName: z.string().trim().min(1, 'Anna lähettäjän nimi.').max(120),
  senderEmail: z.string().trim().email('Tarkista lähettäjän sähköpostiosoite.').max(180),
  recipientName: z.string().trim().min(1, 'Anna vastaanottajan nimi.').max(120),
  recipientEmail: z.string().trim().email('Tarkista vastaanottajan sähköpostiosoite.').max(180),
  senderSignsNow: z.boolean().default(false),
  senderSignatureData: z.string().max(2_500_000).nullable().optional(),
  senderSignatureMethod: z.enum(['draw', 'type', 'upload']).nullable().optional(),
  expiresInDays: z.number().int().min(1).max(90).optional(),
  fields: z.array(fieldInputSchema).max(60).default([]),
});

const submitSignSchema = z.object({
  signatureData: z
    .string()
    .regex(/^data:image\/(?:png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/, 'Virheellinen allekirjoituskuva.')
    .max(2_500_000),
  signatureMethod: z.enum(['draw', 'type', 'upload']).default('draw'),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Hyväksy sähköisen allekirjoituksen vahvistus ennen lähetystä.' }),
  }),
  fieldValues: z
    .array(
      z.object({
        id: z.string().max(100),
        value: z.string().max(2_500_000),
      })
    )
    .max(60)
    .optional()
    .default([]),
  extraFields: z
    .array(
      z.object({
        type: z.enum(['signature', 'initials', 'date', 'text']),
        page: z.number().int().min(1).max(500),
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
        width: z.number().min(0.015).max(1),
        height: z.number().min(0.012).max(1),
        value: z.string().max(2_500_000),
        label: z.string().max(120).nullable().optional(),
      })
    )
    .max(40)
    .optional()
    .default([]),
});

const declineSchema = z.object({
  reason: z.string().trim().max(1000).optional().default(''),
});

function getClientIp(req: Request): string | null {
  const ip = req.ip || req.socket.remoteAddress || null;
  if (!ip) return null;
  return ip.replace(/^::ffff:/, '').slice(0, 64);
}

function paramStr(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function getBaseUrl(req: Request): string {
  // In production always use configured PUBLIC_URL (e.g. https://allekirjoitus.sido.fi)
  if (config.isProd) return config.publicUrl;
  const origin = req.get('origin');
  if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return origin.replace(/\/+$/, '');
  }
  return config.publicUrl;
}

function buildPublicSignerSummary(signer: SignerRow) {
  return {
    id: signer.id,
    role: signer.role,
    name: signer.name,
    email: signer.email,
    status: signer.status,
    signatureMethod: signer.signature_method,
    signedAt: signer.signed_at,
    declinedAt: signer.declined_at,
    declineReason: signer.decline_reason,
  };
}

function buildDocumentSummary(doc: DocumentRow) {
  return {
    id: doc.id,
    title: doc.title,
    originalFilename: doc.original_filename,
    pageCount: doc.page_count,
    fileSize: doc.file_size,
    originalSha256: doc.original_sha256,
    finalSha256: doc.final_sha256,
    message: doc.message,
    status: doc.status,
    declineReason: doc.decline_reason,
    createdAt: doc.created_at,
    updatedAt: doc.updated_at,
    expiresAt: doc.expires_at,
    completedAt: doc.completed_at,
    emailsSentAt: doc.emails_sent_at,
  };
}

async function sendPdfFile(
  res: Response,
  filePath: string,
  downloadFilename: string,
  asAttachment: boolean
): Promise<void> {
  const bytes = await fs.readFile(filePath);
  const safeName = sanitizeFilename(downloadFilename);
  const asciiFallback = toAsciiFilenameFallback(safeName);
  const encodedName = encodeURIComponent(safeName);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${asAttachment ? 'attachment' : 'inline'}; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`
  );
  res.setHeader('Content-Length', String(bytes.length));
  res.end(bytes);
}

apiRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'Sido Allekirjoitus',
    domain: 'allekirjoitus.sido.fi',
    smtpConfigured: config.smtpConfigured,
    emailProvider: config.emailProvider,
    maxPdfMb: config.MAX_PDF_MB,
    retentionDays: config.DOC_RETENTION_DAYS,
  });
});

// Create multi-party signing envelope
apiRouter.post(
  '/documents',
  createLimiter,
  (req, res, next) => {
    upload.single('pdf')(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: `PDF-tiedosto on liian suuri. Enimmäiskoko on ${config.MAX_PDF_MB} Mt.`,
          });
          return;
        }
        res.status(400).json({ error: 'Tiedoston lataus epäonnistui.' });
        return;
      }
      if (err) {
        res.status(400).json({ error: 'Virheellinen latauspyyntö.' });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Valitse ensin PDF-tiedosto.' });
      return;
    }

    let rawMetadata: unknown;
    try {
      rawMetadata = JSON.parse(String(req.body?.metadata ?? '{}'));
    } catch {
      res.status(400).json({ error: 'Virheelliset asiakirjan metatiedot.' });
      return;
    }

    const parsed = createMetadataSchema.safeParse(rawMetadata);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        error: firstIssue?.message ?? 'Tarkista syötetyt tiedot.',
        issues: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    const meta = parsed.data;

    let pageCount = 1;
    try {
      const info = await inspectPdfBuffer(file.buffer);
      pageCount = info.pageCount;
    } catch (err) {
      const message =
        err instanceof Error && err.message.includes('Encrypted')
          ? 'Salasanasuojattua PDF-tiedostoa ei voi allekirjoittaa. Poista suojaus ensin.'
          : err instanceof Error
            ? err.message
            : 'PDF-tiedoston lukeminen epäonnistui.';
      res.status(400).json({ error: message });
      return;
    }

    if (meta.senderSignsNow && !meta.senderSignatureData) {
      res.status(400).json({ error: 'Lisää ensin oma allekirjoituksesi tai valitse "Allekirjoitan myöhemmin".' });
      return;
    }

    const docId = generateId();
    const storedFilename = `${docId}.pdf`;
    const originalFilename = sanitizeFilename(file.originalname || 'asiakirja.pdf');
    const originalSha256 = computeSha256(file.buffer);
    const manageToken = generateToken();
    const senderToken = generateToken();
    const recipientToken = generateToken();
    const retentionDays = meta.expiresInDays ?? config.DOC_RETENTION_DAYS;
    const expiresAt = new Date(Date.now() + retentionDays * 24 * 60 * 60 * 1000).toISOString();

    await fs.writeFile(safeFilePath(config.uploadsDir, storedFilename), file.buffer);

    const document = createDocumentRecord({
      id: docId,
      title: meta.title,
      originalFilename,
      storedFilename,
      pageCount,
      fileSize: file.size,
      originalSha256,
      message: meta.message,
      manageToken,
      expiresAt,
    });

    const ip = getClientIp(req);
    const userAgent = (req.get('user-agent') || '').slice(0, 240);
    const now = nowIso();

    const sender = createSignerRecord({
      id: generateId(),
      documentId: docId,
      role: 'SENDER',
      name: meta.senderName,
      email: meta.senderEmail,
      signOrder: 1,
      token: senderToken,
      status: meta.senderSignsNow ? 'SIGNED' : 'PENDING',
      signatureData: meta.senderSignsNow ? (meta.senderSignatureData ?? null) : null,
      signatureMethod: meta.senderSignsNow ? (meta.senderSignatureMethod ?? 'draw') : null,
      signedAt: meta.senderSignsNow ? now : null,
      signedIp: meta.senderSignsNow ? ip : null,
      signedUserAgent: meta.senderSignsNow ? userAgent : null,
      consentAccepted: meta.senderSignsNow,
      invitedAt: now,
    });

    const recipient = createSignerRecord({
      id: generateId(),
      documentId: docId,
      role: 'RECIPIENT',
      name: meta.recipientName,
      email: meta.recipientEmail,
      signOrder: 2,
      token: recipientToken,
      status: 'PENDING',
      invitedAt: now,
    });

    for (const f of meta.fields) {
      const targetSigner = f.signerRole === 'SENDER' ? sender : recipient;
      const safePage = Math.max(1, Math.min(pageCount, f.page));
      createFieldRecord({
        id: generateId(),
        documentId: docId,
        signerId: targetSigner.id,
        type: f.type,
        page: safePage,
        x: f.x,
        y: f.y,
        width: f.width,
        height: f.height,
        label: f.label ?? null,
        value: f.signerRole === 'SENDER' ? (f.value ?? null) : null,
        required: f.required !== false,
      });
    }

    // If sender signed now without explicitly placing a signature field, keep their signature recorded
    logEvent({
      documentId: docId,
      actorName: sender.name,
      actorEmail: sender.email,
      eventType: 'CREATED',
      details: `Asiakirja "${document.title}" ladattu (${pageCount} sivua).`,
      ipAddress: ip,
    });

    if (meta.senderSignsNow) {
      logEvent({
        documentId: docId,
        actorName: sender.name,
        actorEmail: sender.email,
        eventType: 'SIGNED',
        details: 'Lähettäjä lisäsi oman allekirjoituksensa lähetyksen yhteydessä.',
        ipAddress: ip,
      });
    }

    const baseUrl = getBaseUrl(req);
    const manageUrl = `${baseUrl}/status/${manageToken}`;
    const senderSignUrl = `${baseUrl}/sign/${senderToken}`;
    const recipientSignUrl = `${baseUrl}/sign/${recipientToken}`;

    const emailResults: EmailLogItem[] = [];

    const inviteResult = await sendSigningInviteEmail({
      to: recipient.email,
      recipientName: recipient.name,
      senderName: sender.name,
      senderEmail: sender.email,
      documentTitle: document.title,
      message: document.message,
      signUrl: recipientSignUrl,
    });
    emailResults.push(inviteResult);

    logEvent({
      documentId: docId,
      actorName: sender.name,
      actorEmail: recipient.email,
      eventType: inviteResult.delivered ? 'INVITE_SENT' : 'INVITE_CREATED',
      details: inviteResult.delivered
        ? `Sähköpostikutsu lähetetty vastaanottajalle ${recipient.email}.`
        : `Allekirjoituslinkki luotu vastaanottajalle ${recipient.email} (SMTP ei käytössä).`,
      ipAddress: ip,
    });

    const senderEmailResult = await sendSenderManageLinkEmail({
      to: sender.email,
      senderName: sender.name,
      recipientName: recipient.name,
      documentTitle: document.title,
      manageUrl,
      senderSignUrl: meta.senderSignsNow ? undefined : senderSignUrl,
    });
    emailResults.push(senderEmailResult);

    res.status(201).json({
      document: buildDocumentSummary(document),
      manageToken,
      manageUrl,
      senderSignUrl,
      recipientSignUrl,
      smtpConfigured: config.smtpConfigured,
      emailResults,
      signers: [buildPublicSignerSummary(sender), buildPublicSignerSummary(recipient)],
    });
  }
);

// Signer view
apiRouter.get('/sign/:token', (req, res) => {
  const token = paramStr(req.params.token);
  const signer = getSignerByToken(token);
  if (!signer) {
    res.status(404).json({ error: 'Allekirjoituslinkkiä ei löytynyt tai asiakirja on poistettu.' });
    return;
  }
  const rawDoc = getDocumentById(signer.document_id);
  if (!rawDoc) {
    res.status(404).json({ error: 'Asiakirjaa ei löytynyt.' });
    return;
  }
  const doc = markDocumentExpiredIfNeeded(rawDoc);
  const signers = getSignersForDocument(doc.id);
  const signerMap = new Map(signers.map((s) => [s.id, s]));
  const fields = getFieldsForDocument(doc.id).map((f) => ({
    id: f.id,
    signerId: f.signer_id,
    signerRole: signerMap.get(f.signer_id)?.role ?? 'RECIPIENT',
    type: f.type,
    page: f.page,
    x: f.x,
    y: f.y,
    width: f.width,
    height: f.height,
    label: f.label,
    value: f.value,
    required: f.required === 1,
  }));

  res.json({
    document: buildDocumentSummary(doc),
    signer: buildPublicSignerSummary(signer),
    otherSigners: signers.filter((s) => s.id !== signer.id).map(buildPublicSignerSummary),
    fields,
    pdfUrl: `/api/sign/${token}/pdf`,
    signedPdfUrl:
      doc.status === 'COMPLETED' ? `/api/sign/${token}/pdf?variant=signed&download=1` : null,
  });
});

// Serve PDF for signer
apiRouter.get('/sign/:token/pdf', async (req, res) => {
  const signer = getSignerByToken(paramStr(req.params.token));
  if (!signer) {
    res.status(404).json({ error: 'Linkkiä ei löytynyt.' });
    return;
  }
  const doc = getDocumentById(signer.document_id);
  if (!doc) {
    res.status(404).json({ error: 'Asiakirjaa ei löytynyt.' });
    return;
  }

  const wantSigned = req.query.variant === 'signed' && doc.signed_filename;
  const asDownload = req.query.download === '1';

  const filePath = wantSigned
    ? safeFilePath(config.signedDir, doc.signed_filename!)
    : safeFilePath(config.uploadsDir, doc.stored_filename);
  const downloadName = wantSigned ? buildSignedDownloadName(doc.original_filename) : doc.original_filename;

  try {
    await sendPdfFile(res, filePath, downloadName, asDownload);
  } catch {
    res.status(404).json({ error: 'PDF-tiedostoa ei löytynyt palvelimelta.' });
  }
});

// Submit signature
apiRouter.post('/sign/:token/submit', signLimiter, async (req, res) => {
  const token = paramStr(req.params.token);
  const signer = getSignerByToken(token);
  if (!signer) {
    res.status(404).json({ error: 'Allekirjoituslinkkiä ei löytynyt.' });
    return;
  }
  const rawDoc = getDocumentById(signer.document_id);
  if (!rawDoc) {
    res.status(404).json({ error: 'Asiakirjaa ei löytynyt.' });
    return;
  }
  const doc = markDocumentExpiredIfNeeded(rawDoc);

  if (doc.status === 'EXPIRED') {
    res.status(410).json({ error: 'Asiakirjan allekirjoitusaika on päättynyt.' });
    return;
  }
  if (doc.status === 'DECLINED') {
    res.status(409).json({ error: 'Asiakirja on hylätty, joten sitä ei voi enää allekirjoittaa.' });
    return;
  }
  if (signer.status === 'SIGNED') {
    res.status(409).json({ error: 'Olet jo allekirjoittanut tämän asiakirjan.' });
    return;
  }

  const parsed = submitSignSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Tarkista allekirjoitustiedot.',
    });
    return;
  }
  const payload = parsed.data;
  const ip = getClientIp(req);
  const userAgent = (req.get('user-agent') || '').slice(0, 240);

  // Fill existing assigned fields belonging to this signer
  const existingFields = getFieldsForDocument(doc.id).filter((f) => f.signer_id === signer.id);
  const valueMap = new Map(payload.fieldValues.map((fv) => [fv.id, fv.value]));

  for (const field of existingFields) {
    if (valueMap.has(field.id)) {
      updateFieldValue(field.id, valueMap.get(field.id)!);
    } else if (field.type === 'signature' && !field.value) {
      updateFieldValue(field.id, payload.signatureData);
    }
  }

  // Save any new fields added by this signer freely onto the PDF
  for (const extra of payload.extraFields) {
    const safePage = Math.max(1, Math.min(doc.page_count, extra.page));
    createFieldRecord({
      id: generateId(),
      documentId: doc.id,
      signerId: signer.id,
      type: extra.type,
      page: safePage,
      x: extra.x,
      y: extra.y,
      width: extra.width,
      height: extra.height,
      label: extra.label ?? null,
      value: extra.value,
      required: true,
    });
  }

  markSignerSigned({
    signerId: signer.id,
    signatureData: payload.signatureData,
    signatureMethod: payload.signatureMethod,
    signedIp: ip,
    signedUserAgent: userAgent,
  });

  logEvent({
    documentId: doc.id,
    actorName: signer.name,
    actorEmail: signer.email,
    eventType: 'SIGNED',
    details: `${signer.name} allekirjoitti asiakirjan sähköisesti.`,
    ipAddress: ip,
  });

  const updatedSigners = getSignersForDocument(doc.id);
  const allSigned = updatedSigners.every((s) => s.status === 'SIGNED');
  const baseUrl = getBaseUrl(req);
  const emailResults: EmailLogItem[] = [];

  if (allSigned) {
    const completedAt = nowIso();
    const allFields = getFieldsForDocument(doc.id);
    const updatedDocForPdf: DocumentRow = { ...doc, completed_at: completedAt, status: 'COMPLETED' };

    const { filename, sha256, bytes } = await generateSignedPdf({
      document: updatedDocForPdf,
      signers: updatedSigners,
      fields: allFields,
    });

    updateDocumentStatus(doc.id, 'COMPLETED', {
      signedFilename: filename,
      finalSha256: sha256,
      completedAt,
    });

    logEvent({
      documentId: doc.id,
      eventType: 'COMPLETED',
      details: 'Molemmat osapuolet ovat allekirjoittaneet. Lopullinen PDF ja allekirjoitustodistus luotu.',
      ipAddress: ip,
    });

    const downloadFilename = buildSignedDownloadName(doc.original_filename);
    let anyDelivered = false;

    for (const s of updatedSigners) {
      const other = updatedSigners.find((o) => o.id !== s.id);
      const downloadUrl = `${baseUrl}/api/sign/${s.token}/pdf?variant=signed&download=1`;
      const result = await sendCompletedPdfEmail({
        to: s.email,
        recipientName: s.name,
        documentTitle: doc.title,
        otherPartyName: other?.name ?? 'Toinen osapuoli',
        downloadUrl,
        pdfFilename: downloadFilename,
        pdfBytes: bytes,
        sha256,
      });
      emailResults.push(result);
      if (result.delivered) anyDelivered = true;
    }

    if (anyDelivered) {
      updateDocumentStatus(doc.id, 'COMPLETED', { emailsSentAt: nowIso() });
      logEvent({
        documentId: doc.id,
        eventType: 'COMPLETED_EMAILS_SENT',
        details: 'Allekirjoitettu PDF lähetetty sähköpostitse molemmille osapuolille.',
      });
    }

    const finalDoc = getDocumentById(doc.id)!;
    res.json({
      ok: true,
      completed: true,
      document: buildDocumentSummary(finalDoc),
      signers: updatedSigners.map(buildPublicSignerSummary),
      signedPdfUrl: `/api/sign/${token}/pdf?variant=signed&download=1`,
      smtpConfigured: config.smtpConfigured,
      emailResults,
    });
    return;
  }

  // Not everyone has signed yet -> notify the remaining signer (e.g. sender)
  const pendingSigner = updatedSigners.find((s) => s.status === 'PENDING');
  if (pendingSigner) {
    const nextSignUrl = `${baseUrl}/sign/${pendingSigner.token}`;
    const result = await sendSenderYourTurnEmail({
      to: pendingSigner.email,
      senderName: pendingSigner.name,
      recipientName: signer.name,
      documentTitle: doc.title,
      signUrl: nextSignUrl,
    });
    emailResults.push(result);
  }

  const freshDoc = getDocumentById(doc.id)!;
  res.json({
    ok: true,
    completed: false,
    document: buildDocumentSummary(freshDoc),
    signers: updatedSigners.map(buildPublicSignerSummary),
    signedPdfUrl: null,
    smtpConfigured: config.smtpConfigured,
    emailResults,
  });
});

// Decline signing
apiRouter.post('/sign/:token/decline', signLimiter, async (req, res) => {
  const signer = getSignerByToken(paramStr(req.params.token));
  if (!signer) {
    res.status(404).json({ error: 'Allekirjoituslinkkiä ei löytynyt.' });
    return;
  }
  const doc = getDocumentById(signer.document_id);
  if (!doc) {
    res.status(404).json({ error: 'Asiakirjaa ei löytynyt.' });
    return;
  }
  if (doc.status !== 'PENDING') {
    res.status(409).json({ error: 'Tätä asiakirjaa ei voi enää hylätä.' });
    return;
  }

  const parsed = declineSchema.safeParse(req.body ?? {});
  const reason = parsed.success ? parsed.data.reason || null : null;

  markSignerDeclined(signer.id, reason);
  updateDocumentStatus(doc.id, 'DECLINED', { declineReason: reason });

  logEvent({
    documentId: doc.id,
    actorName: signer.name,
    actorEmail: signer.email,
    eventType: 'DECLINED',
    details: reason
      ? `${signer.name} hylkäsi asiakirjan: ${reason}`
      : `${signer.name} hylkäsi asiakirjan.`,
    ipAddress: getClientIp(req),
  });

  const signers = getSignersForDocument(doc.id);
  const sender = signers.find((s) => s.role === 'SENDER');
  if (sender && sender.id !== signer.id) {
    await sendDeclinedEmail({
      to: sender.email,
      senderName: sender.name,
      recipientName: signer.name,
      documentTitle: doc.title,
      reason,
      manageUrl: `${getBaseUrl(req)}/status/${doc.manage_token}`,
    });
  }

  res.json({ ok: true, status: 'DECLINED' });
});

// Sender management / status tracking
apiRouter.get('/manage/:manageToken', (req, res) => {
  const manageToken = paramStr(req.params.manageToken);
  const rawDoc = getDocumentByManageToken(manageToken);
  if (!rawDoc) {
    res.status(404).json({ error: 'Seurantalinkkiä ei löytynyt tai asiakirja on poistettu.' });
    return;
  }
  const doc = markDocumentExpiredIfNeeded(rawDoc);
  const signers = getSignersForDocument(doc.id);
  const events = getEventsForDocument(doc.id);
  const baseUrl = getBaseUrl(req);

  res.json({
    document: buildDocumentSummary(doc),
    signers: signers.map((s) => ({
      ...buildPublicSignerSummary(s),
      signUrl: `${baseUrl}/sign/${s.token}`,
      lastReminderAt: s.last_reminder_at,
    })),
    events: events.map((e) => ({
      id: e.id,
      actorName: e.actor_name,
      actorEmail: e.actor_email,
      eventType: e.event_type,
      details: e.details,
      createdAt: e.created_at,
    })),
    originalPdfUrl: `/api/manage/${manageToken}/pdf`,
    signedPdfUrl:
      doc.status === 'COMPLETED' ? `/api/manage/${manageToken}/pdf?variant=signed&download=1` : null,
    smtpConfigured: config.smtpConfigured,
  });
});

apiRouter.get('/manage/:manageToken/pdf', async (req, res) => {
  const doc = getDocumentByManageToken(paramStr(req.params.manageToken));
  if (!doc) {
    res.status(404).json({ error: 'Asiakirjaa ei löytynyt.' });
    return;
  }
  const wantSigned = req.query.variant === 'signed' && doc.signed_filename;
  const asDownload = req.query.download === '1';

  const filePath = wantSigned
    ? safeFilePath(config.signedDir, doc.signed_filename!)
    : safeFilePath(config.uploadsDir, doc.stored_filename);
  const downloadName = wantSigned ? buildSignedDownloadName(doc.original_filename) : doc.original_filename;

  try {
    await sendPdfFile(res, filePath, downloadName, asDownload);
  } catch {
    res.status(404).json({ error: 'PDF-tiedostoa ei löytynyt.' });
  }
});

// Resend reminder to pending recipient
apiRouter.post('/manage/:manageToken/remind', createLimiter, async (req, res) => {
  const doc = getDocumentByManageToken(paramStr(req.params.manageToken));
  if (!doc) {
    res.status(404).json({ error: 'Asiakirjaa ei löytynyt.' });
    return;
  }
  if (doc.status !== 'PENDING') {
    res.status(409).json({ error: 'Muistutuksen voi lähettää vain odottavalle asiakirjalle.' });
    return;
  }

  const signers = getSignersForDocument(doc.id);
  const sender = signers.find((s) => s.role === 'SENDER');
  const pending = signers.filter((s) => s.status === 'PENDING');
  const targetEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
  const target =
    (targetEmail ? pending.find((s) => s.email.toLowerCase() === targetEmail) : undefined) ??
    pending.find((s) => s.role === 'RECIPIENT') ??
    pending[0];

  if (!target) {
    res.status(400).json({ error: 'Kaikki osapuolet ovat jo allekirjoittaneet.' });
    return;
  }

  if (target.last_reminder_at) {
    const elapsed = Date.now() - new Date(target.last_reminder_at).getTime();
    if (elapsed < 60_000) {
      res.status(429).json({ error: 'Muistutus lähetettiin juuri hetki sitten. Odota minuutti.' });
      return;
    }
  }

  const signUrl = `${getBaseUrl(req)}/sign/${target.token}`;
  const result = await sendSigningInviteEmail({
    to: target.email,
    recipientName: target.name,
    senderName: sender?.name ?? 'Lähettäjä',
    senderEmail: sender?.email ?? '',
    documentTitle: doc.title,
    message: doc.message,
    signUrl,
    isReminder: true,
  });

  markSignerReminderSent(target.id);
  logEvent({
    documentId: doc.id,
    actorName: sender?.name ?? null,
    actorEmail: target.email,
    eventType: 'REMINDER_SENT',
    details: result.delivered
      ? `Muistutus lähetetty osoitteeseen ${target.email}.`
      : `Muistutuslinkki valmis osoitteelle ${target.email} (SMTP ei käytössä).`,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, emailResult: result, signUrl });
});

// Delete document permanently (GDPR)
apiRouter.delete('/manage/:manageToken', async (req, res) => {
  const doc = getDocumentByManageToken(paramStr(req.params.manageToken));
  if (!doc) {
    res.status(404).json({ error: 'Asiakirjaa ei löytynyt.' });
    return;
  }

  const filesToRemove = [safeFilePath(config.uploadsDir, doc.stored_filename)];
  if (doc.signed_filename) {
    filesToRemove.push(safeFilePath(config.signedDir, doc.signed_filename));
  }

  deleteDocumentRecord(doc.id);
  for (const fp of filesToRemove) {
    await fs.unlink(fp).catch(() => {});
  }

  res.json({ ok: true });
});
