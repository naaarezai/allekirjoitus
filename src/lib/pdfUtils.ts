import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { OverlayField } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface LoadedPdf {
  doc: pdfjsLib.PDFDocumentProxy;
  pageCount: number;
  pageSizes: Array<{ width: number; height: number }>;
}

export async function loadPdfFromBytes(bytes: Uint8Array): Promise<LoadedPdf> {
  // Clone bytes because pdfjs transfers/detaches the underlying ArrayBuffer
  const copy = new Uint8Array(bytes);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const doc = await loadingTask.promise;
  const pageCount = doc.numPages;
  const pageSizes: Array<{ width: number; height: number }> = [];

  for (let i = 1; i <= pageCount; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    pageSizes.push({ width: vp.width, height: vp.height });
  }

  return { doc, pageCount, pageSizes };
}

export async function renderPdfPageToCanvas(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  cssWidth: number,
  signal?: { cancelled: boolean; task?: { cancel: () => void } }
): Promise<void> {
  const page = await pdfDoc.getPage(pageNumber);
  if (signal?.cancelled) return;

  const baseViewport = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = (cssWidth / baseViewport.width) * dpr;
  const viewport = page.getViewport({ scale });
  const targetW = Math.max(1, Math.round(viewport.width));
  const targetH = Math.max(1, Math.round(viewport.height));

  // Render into a fresh offscreen canvas so interrupted/concurrent pdfjs renders
  // can NEVER leave the visible canvas transform matrix flipped upside-down.
  const offscreen = document.createElement('canvas');
  offscreen.width = targetW;
  offscreen.height = targetH;
  const offCtx = offscreen.getContext('2d');
  if (!offCtx) return;

  const renderTask = page.render({ canvasContext: offCtx, viewport });
  if (signal) signal.task = renderTask;

  try {
    await renderTask.promise;
  } catch (err) {
    // RenderingCancelledException is expected when zooming/resizing quickly
    if (err instanceof Error && err.name === 'RenderingCancelledException') return;
    if (signal?.cancelled) return;
    throw err;
  }

  if (signal?.cancelled) return;

  canvas.width = targetW;
  canvas.height = targetH;
  canvas.style.width = `${Math.round(cssWidth)}px`;
  canvas.style.height = `${Math.round((baseViewport.height / baseViewport.width) * cssWidth)}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(offscreen, 0, 0);
}

function winAnsiSafe(text: string): string {
  return text
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

/**
 * Pure client-side PDF signing for "Allekirjoita ja lataa" mode.
 * The PDF never leaves the user's browser!
 */
export async function applyOverlaysToPdfClient(
  originalBytes: Uint8Array,
  fields: OverlayField[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(originalBytes);
  const pages = pdfDoc.getPages();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const imageCache = new Map<string, Awaited<ReturnType<typeof pdfDoc.embedPng>>>();

  for (const field of fields) {
    if (!field.value) continue;
    const pageIndex = Math.max(0, Math.min(pages.length - 1, field.page - 1));
    const page = pages[pageIndex];
    const { width: pageW, height: pageH } = page.getSize();

    const boxW = Math.max(0.02, Math.min(1, field.width)) * pageW;
    const boxH = Math.max(0.015, Math.min(1, field.height)) * pageH;
    const boxX = Math.max(0, Math.min(1, field.x)) * pageW;
    const boxY = pageH - Math.max(0, Math.min(1, field.y)) * pageH - boxH;

    if ((field.type === 'signature' || field.type === 'initials') && field.value.startsWith('data:image/')) {
      let img = imageCache.get(field.value);
      if (!img) {
        const res = await fetch(field.value);
        const buf = new Uint8Array(await res.arrayBuffer());
        img = field.value.startsWith('data:image/png')
          ? await pdfDoc.embedPng(buf)
          : await pdfDoc.embedJpg(buf);
        imageCache.set(field.value, img);
      }

      const imgAspect = img.width / Math.max(1, img.height);
      const boxAspect = boxW / Math.max(1, boxH);
      let drawW = boxW;
      let drawH = boxH;
      if (imgAspect > boxAspect) {
        drawH = boxW / imgAspect;
      } else {
        drawW = boxH * imgAspect;
      }
      page.drawImage(img, {
        x: boxX + (boxW - drawW) / 2,
        y: boxY + (boxH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    } else {
      const safe = winAnsiSafe(field.value);
      const fontSize = Math.max(7.5, Math.min(14, boxH * 0.56));
      page.drawText(safe, {
        x: boxX + 2,
        y: boxY + (boxH - fontSize) / 2 + 1.5,
        size: fontSize,
        font: field.type === 'date' ? fontRegular : fontBold,
        color: rgb(0.07, 0.14, 0.18),
        maxWidth: boxW - 4,
      });
    }
  }

  pdfDoc.setProducer('Sido Allekirjoitus (allekirjoitus.sido.fi)');
  pdfDoc.setModificationDate(new Date());
  return pdfDoc.save();
}

export function triggerPdfDownload(bytes: Uint8Array, originalFilename: string): void {
  const cleanName = originalFilename.toLowerCase().endsWith('.pdf')
    ? `${originalFilename.slice(0, -4)}_allekirjoitettu.pdf`
    : `${originalFilename}_allekirjoitettu.pdf`;
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = cleanName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
