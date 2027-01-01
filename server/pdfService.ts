import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, rgb, StandardFonts, degrees } from 'pdf-lib';
import { config } from './config.js';
import type { DocumentRow, FieldRow, SignerRow } from './types.js';

export function computeSha256(buffer: Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function isPdfMagicHeader(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

/**
 * Fixes UTF-8 filenames decoded as latin1 by multipart parsers (e.g. multer/busboy),
 * turning "MÃ¤kinen.pdf" back into "Mäkinen.pdf".
 */
export function decodeMultipartFilename(raw: string): string {
  if (!raw) return 'asiakirja.pdf';
  // Detect common UTF-8-as-latin1 mojibake markers (Ã = 0xC3, Â = 0xC2, â = 0xE2)
  if (/[\u00C2-\u00C5\u00E2]/.test(raw)) {
    try {
      const recovered = Buffer.from(raw, 'latin1').toString('utf8');
      if (!recovered.includes('\uFFFD')) {
        return recovered;
      }
    } catch {
      // Fall through to original string
    }
  }
  return raw;
}

export function sanitizeFilename(name: string): string {
  const decoded = decodeMultipartFilename(name);
  const base = path.basename(decoded).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  const safe = base.length > 0 ? base : 'asiakirja.pdf';
  return safe.length > 140 ? safe.slice(0, 140) : safe;
}

export function toAsciiFilenameFallback(name: string): string {
  return name
    .replace(/ä/g, 'a')
    .replace(/Ä/g, 'A')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'O')
    .replace(/å/g, 'a')
    .replace(/Å/g, 'A')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/"/g, '');
}

export function buildSignedDownloadName(originalFilename: string): string {
  const safe = sanitizeFilename(originalFilename);
  const withoutExt = safe.toLowerCase().endsWith('.pdf') ? safe.slice(0, -4) : safe;
  return `${withoutExt}_allekirjoitettu.pdf`;
}

export function safeFilePath(dir: string, filename: string): string {
  const resolved = path.resolve(dir, path.basename(filename));
  if (!resolved.startsWith(path.resolve(dir) + path.sep)) {
    throw new Error('Virheellinen tiedostopolku');
  }
  return resolved;
}

/**
 * Strips characters unsupported by PDF WinAnsi (StandardFonts Helvetica),
 * while keeping all Nordic/Finnish letters (ä, ö, å, Ä, Ö, Å, é, etc.).
 */
function winAnsiSafe(text: string): string {
  return text
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function formatFinnishDateTime(iso: string | null): string {
  if (!iso) return '-';
  try {
    const formatted = new Intl.DateTimeFormat('fi-FI', {
      timeZone: 'Europe/Helsinki',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    }).format(new Date(iso));
    return formatted.replace('UTC+2', 'EET').replace('UTC+3', 'EEST').replace('GMT+2', 'EET').replace('GMT+3', 'EEST');
  } catch {
    return iso;
  }
}

function truncateToWidth(text: string, maxChars: number): string {
  const safe = winAnsiSafe(text);
  if (safe.length <= maxChars) return safe;
  return safe.slice(0, Math.max(1, maxChars - 3)) + '...';
}

export async function inspectPdfBuffer(buffer: Buffer): Promise<{ pageCount: number }> {
  if (!isPdfMagicHeader(buffer)) {
    throw new Error('Tiedosto ei ole kelvollinen PDF-asiakirja.');
  }
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: false });
  const pageCount = pdfDoc.getPageCount();
  if (pageCount < 1) {
    throw new Error('PDF-asiakirjassa ei ole yhtään sivua.');
  }
  return { pageCount };
}

function decodeImageDataUrl(dataUrl: string): { mime: 'image/png' | 'image/jpeg'; bytes: Uint8Array } | null {
  const match = /^data:(image\/(?:png|jpeg|jpg));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  const rawMime = match[1];
  const mime = rawMime === 'image/png' ? 'image/png' : 'image/jpeg';
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > 5 * 1024 * 1024) return null;
  return { mime, bytes };
}

function wrapText(text: string, maxChars: number): string[] {
  const safe = winAnsiSafe(text);
  const words = safe.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function methodLabelFi(method: string | null): string {
  switch (method) {
    case 'draw':
      return 'Piirretty allekirjoitus';
    case 'type':
      return 'Kirjoitettu allekirjoitus';
    case 'upload':
      return 'Liitetty kuva-allekirjoitus';
    default:
      return 'Sähköinen allekirjoitus';
  }
}

export async function generateSignedPdf(params: {
  document: DocumentRow;
  signers: SignerRow[];
  fields: FieldRow[];
}): Promise<{ filename: string; sha256: string; bytes: Uint8Array }> {
  const originalPath = safeFilePath(config.uploadsDir, params.document.stored_filename);
  const originalBytes = await fs.readFile(originalPath);
  const pdfDoc = await PDFDocument.load(originalBytes);

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const signerById = new Map(params.signers.map((s) => [s.id, s]));
  const pages = pdfDoc.getPages();

  // Cache embedded signature images per signer / dataURL
  const imageCache = new Map<string, Awaited<ReturnType<typeof pdfDoc.embedPng>>>();
  const loadEmbeddedImage = async (dataUrl: string) => {
    const existing = imageCache.get(dataUrl);
    if (existing) return existing;
    const decoded = decodeImageDataUrl(dataUrl);
    if (!decoded) return null;
    const img =
      decoded.mime === 'image/png'
        ? await pdfDoc.embedPng(decoded.bytes)
        : await pdfDoc.embedJpg(decoded.bytes);
    imageCache.set(dataUrl, img);
    return img;
  };

  // Embed every filled field on its target page
  for (const field of params.fields) {
    const pageIndex = Math.max(0, Math.min(pages.length - 1, field.page - 1));
    const page = pages[pageIndex];
    const { width: pageW, height: pageH } = page.getSize();
    const signer = signerById.get(field.signer_id);

    // Normalized top-left coordinates -> PDF bottom-left coordinates
    const boxW = Math.max(0.02, Math.min(1, field.width)) * pageW;
    const boxH = Math.max(0.015, Math.min(1, field.height)) * pageH;
    const boxX = Math.max(0, Math.min(1, field.x)) * pageW;
    const boxY = pageH - Math.max(0, Math.min(1, field.y)) * pageH - boxH;

    if (field.type === 'signature' || field.type === 'initials') {
      const dataUrl = field.value && field.value.startsWith('data:image/') ? field.value : signer?.signature_data;
      if (dataUrl) {
        try {
          const img = await loadEmbeddedImage(dataUrl);
          if (img) {
            const imgAspect = img.width / Math.max(1, img.height);
            const boxAspect = boxW / Math.max(1, boxH);
            let drawW = boxW;
            let drawH = boxH;
            if (imgAspect > boxAspect) {
              drawW = boxW;
              drawH = boxW / imgAspect;
            } else {
              drawH = boxH;
              drawW = boxH * imgAspect;
            }
            const drawX = boxX + (boxW - drawW) / 2;
            const drawY = boxY + (boxH - drawH) / 2;
            page.drawImage(img, { x: drawX, y: drawY, width: drawW, height: drawH });
          }
        } catch (err) {
          console.error('Kuvan upotus PDF:ään epäonnistui:', err);
        }
      }
    } else if (field.value) {
      const safeText = winAnsiSafe(field.value);
      const fontSize = Math.max(7.5, Math.min(14, boxH * 0.56));
      const textY = boxY + (boxH - fontSize) / 2 + 1.5;
      page.drawText(safeText, {
        x: boxX + 2,
        y: textY,
        size: fontSize,
        font: field.type === 'date' ? fontRegular : fontBold,
        color: rgb(0.07, 0.14, 0.18),
        maxWidth: boxW - 4,
      });
    }
  }

  // Fallback check: if a signed signer has NO signature field placed at all, note them on the certificate (which is always appended)
  // Append clean Nordic Audit Certificate Page (Sähköinen allekirjoitustodistus)
  const certPage = pdfDoc.addPage([595.28, 841.89]); // A4
  const cw = certPage.getWidth();
  const ch = certPage.getHeight();
  const margin = 46;

  // Header band
  certPage.drawRectangle({
    x: 0,
    y: ch - 96,
    width: cw,
    height: 96,
    color: rgb(0.059, 0.298, 0.361), // #0F4C5C
  });
  certPage.drawRectangle({
    x: 0,
    y: ch - 101,
    width: cw,
    height: 5,
    color: rgb(0.478, 0.843, 0.78), // #7AD7C7
  });

  certPage.drawText(winAnsiSafe('SIDO ALLEKIRJOITUS'), {
    x: margin,
    y: ch - 42,
    size: 11,
    font: fontBold,
    color: rgb(0.478, 0.843, 0.78),
  });
  certPage.drawText(winAnsiSafe('Sähköinen allekirjoitustodistus'), {
    x: margin,
    y: ch - 68,
    size: 20,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  const domainText = 'allekirjoitus.sido.fi';
  const domainW = fontRegular.widthOfTextAtSize(domainText, 10);
  certPage.drawText(domainText, {
    x: cw - margin - domainW,
    y: ch - 42,
    size: 10,
    font: fontRegular,
    color: rgb(0.84, 0.94, 0.95),
  });

  let y = ch - 134;

  // Document summary card
  certPage.drawRectangle({
    x: margin,
    y: y - 108,
    width: cw - margin * 2,
    height: 112,
    color: rgb(0.965, 0.976, 0.98),
    borderColor: rgb(0.84, 0.88, 0.9),
    borderWidth: 1,
  });

  const drawMetaRow = (label: string, value: string, rowY: number) => {
    certPage.drawText(winAnsiSafe(label), {
      x: margin + 16,
      y: rowY,
      size: 9,
      font: fontBold,
      color: rgb(0.32, 0.4, 0.44),
    });
    certPage.drawText(winAnsiSafe(value), {
      x: margin + 148,
      y: rowY,
      size: 9,
      font: fontRegular,
      color: rgb(0.08, 0.14, 0.18),
      maxWidth: cw - margin * 2 - 164,
    });
  };

  drawMetaRow('Asiakirjan nimi:', truncateToWidth(params.document.title, 66), y - 18);
  drawMetaRow('Alkuperäinen tiedosto:', truncateToWidth(params.document.original_filename, 66), y - 36);
  drawMetaRow('Asiakirjan tunnus:', params.document.id, y - 54);
  drawMetaRow('Alkuperäinen SHA-256:', params.document.original_sha256, y - 72);
  drawMetaRow(
    'Valmistumisaika:',
    formatFinnishDateTime(params.document.completed_at ?? new Date().toISOString()),
    y - 90
  );

  y -= 136;

  // Signers header
  certPage.drawText(winAnsiSafe('Allekirjoittajat ja vahvistustiedot'), {
    x: margin,
    y,
    size: 13,
    font: fontBold,
    color: rgb(0.059, 0.298, 0.361),
  });
  y -= 18;

  for (const signer of params.signers) {
    if (y < 170) break;
    const cardH = 122;
    certPage.drawRectangle({
      x: margin,
      y: y - cardH,
      width: cw - margin * 2,
      height: cardH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.83, 0.88, 0.9),
      borderWidth: 1,
    });

    // Status accent strip
    const isSigned = signer.status === 'SIGNED';
    certPage.drawRectangle({
      x: margin,
      y: y - cardH,
      width: 5,
      height: cardH,
      color: isSigned ? rgb(0.075, 0.435, 0.388) : rgb(0.75, 0.3, 0.2),
    });

    const roleText = signer.role === 'SENDER' ? 'Lähettäjä / Osapuoli 1' : 'Vastaanottaja / Osapuoli 2';
    const roleW = fontBold.widthOfTextAtSize(winAnsiSafe(roleText), 8.5);
    certPage.drawText(truncateToWidth(signer.name, 42), {
      x: margin + 18,
      y: y - 22,
      size: 12,
      font: fontBold,
      color: rgb(0.06, 0.13, 0.17),
    });
    certPage.drawText(winAnsiSafe(roleText), {
      x: cw - margin - 16 - roleW,
      y: y - 22,
      size: 8.5,
      font: fontBold,
      color: rgb(0.075, 0.435, 0.388),
    });

    const line = (lbl: string, val: string, ly: number) => {
      certPage.drawText(winAnsiSafe(lbl), {
        x: margin + 18,
        y: ly,
        size: 8.5,
        font: fontBold,
        color: rgb(0.36, 0.44, 0.48),
      });
      certPage.drawText(winAnsiSafe(val), {
        x: margin + 106,
        y: ly,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.12, 0.18, 0.22),
      });
    };

    line('Sähköposti:', signer.email, y - 42);
    line('Tila:', isSigned ? 'Allekirjoitettu ja vahvistettu' : 'Ei allekirjoitettu', y - 58);
    line('Aikaleima:', formatFinnishDateTime(signer.signed_at), y - 74);
    line('Tapa:', methodLabelFi(signer.signature_method), y - 90);
    line('IP-osoite:', signer.signed_ip ?? 'Ei tallennettu', y - 106);

    // Draw signature preview box on the right
    const sigBoxX = cw - margin - 156;
    const sigBoxY = y - 106;
    const sigBoxW = 140;
    const sigBoxH = 62;
    certPage.drawRectangle({
      x: sigBoxX,
      y: sigBoxY,
      width: sigBoxW,
      height: sigBoxH,
      color: rgb(0.98, 0.985, 0.99),
      borderColor: rgb(0.86, 0.9, 0.92),
      borderWidth: 0.75,
    });

    if (signer.signature_data) {
      try {
        const img = await loadEmbeddedImage(signer.signature_data);
        if (img) {
          const aspect = img.width / Math.max(1, img.height);
          let dw = sigBoxW - 12;
          let dh = sigBoxH - 12;
          if (aspect > dw / dh) {
            dh = dw / aspect;
          } else {
            dw = dh * aspect;
          }
          certPage.drawImage(img, {
            x: sigBoxX + (sigBoxW - dw) / 2,
            y: sigBoxY + (sigBoxH - dh) / 2,
            width: dw,
            height: dh,
          });
        }
      } catch {
        // Ignore thumbnail preview errors
      }
    }

    y -= cardH + 16;
  }

  // Verification footer notice
  const noticeLines = wrapText(
    'Tämä todistus on liitetty automaattisesti allekirjoitettuun PDF-asiakirjaan palvelussa allekirjoitus.sido.fi. Molemmat osapuolet ovat vahvistaneet sähköisen allekirjoituksensa omalla henkilökohtaisella linkillään ja suostumuksellaan. Tämä on kevyt sähköinen allekirjoitus (SES) tavanomaisia sopimuksia ja asiakirjoja varten; se ei sisällä vahvaa sähköistä tunnistautumista (eIDAS QES).',
    92
  );

  let ny = 104;
  certPage.drawLine({
    start: { x: margin, y: ny + 18 },
    end: { x: cw - margin, y: ny + 18 },
    thickness: 0.75,
    color: rgb(0.83, 0.87, 0.89),
  });
  for (const nline of noticeLines) {
    certPage.drawText(nline, {
      x: margin,
      y: ny,
      size: 7.5,
      font: fontRegular,
      color: rgb(0.4, 0.47, 0.5),
    });
    ny -= 11;
  }

  certPage.drawText(winAnsiSafe(`Sido Allekirjoitus  |  Sivuja yhteensä: ${pdfDoc.getPageCount()}`), {
    x: margin,
    y: 28,
    size: 7.5,
    font: fontBold,
    color: rgb(0.059, 0.298, 0.361),
  });

  // Ensure subtle document watermark metadata
  pdfDoc.setTitle(winAnsiSafe(params.document.title));
  pdfDoc.setProducer('Sido Allekirjoitus (allekirjoitus.sido.fi)');
  pdfDoc.setCreator('Sido Allekirjoitus');
  pdfDoc.setModificationDate(new Date());

  // Unused import guard check
  void degrees;

  const bytes = await pdfDoc.save();
  const finalSha256 = computeSha256(bytes);
  const filename = `${params.document.id}_signed.pdf`;
  await fs.writeFile(safeFilePath(config.signedDir, filename), bytes);

  return { filename, sha256: finalSha256, bytes };
}
