/**
 * Trims transparent borders from a canvas so placed signatures fit their box cleanly.
 */
export function trimCanvasToDataUrl(canvas: HTMLCanvasElement, padding = 10): string {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.toDataURL('image/png');

  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha > 12) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX === -1 || maxY === -1) {
    return canvas.toDataURL('image/png');
  }

  const cropX = Math.max(0, minX - padding);
  const cropY = Math.max(0, minY - padding);
  const cropW = Math.min(width - cropX, maxX - minX + 1 + padding * 2);
  const cropH = Math.min(height - cropY, maxY - minY + 1 + padding * 2);

  const out = document.createElement('canvas');
  out.width = Math.max(1, cropW);
  out.height = Math.max(1, cropH);
  const outCtx = out.getContext('2d');
  if (!outCtx) return canvas.toDataURL('image/png');

  outCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return out.toDataURL('image/png');
}

/**
 * Renders a typed cursive signature onto a crisp transparent high-DPI PNG data URL.
 */
export async function renderTypedSignature(params: {
  text: string;
  fontFamily: string;
  color: string;
}): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.load(`600 96px "${params.fontFamily}"`);
      await document.fonts.ready;
    } catch {
      // Proceed even if webfont loading fails offline
    }
  }
  const clean = params.text.trim();
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 280;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = params.color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  let fontSize = 116;
  ctx.font = `600 ${fontSize}px "${params.fontFamily}", cursive`;
  while (fontSize > 42 && ctx.measureText(clean).width > canvas.width - 60) {
    fontSize -= 6;
    ctx.font = `600 ${fontSize}px "${params.fontFamily}", cursive`;
  }

  ctx.fillText(clean, canvas.width / 2, canvas.height / 2 + 6);
  return trimCanvasToDataUrl(canvas, 14);
}

/**
 * Loads an uploaded image file and optionally removes near-white paper background.
 */
export async function processUploadedSignatureFile(
  file: File,
  removeWhiteBg: boolean
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Kuvan lukeminen epäonnistui.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Kuvaa ei voitu avata. Käytä PNG- tai JPG-tiedostoa.'));
    el.src = dataUrl;
  });

  const maxW = 900;
  const maxH = 380;
  const scale = Math.min(1, maxW / img.width, maxH / img.height);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.drawImage(img, 0, 0, w, h);

  if (removeWhiteBg) {
    const imageData = ctx.getImageData(0, 0, w, h);
    const d = imageData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const brightness = (r + g + b) / 3;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      // Make white/light-gray paper pixels transparent cleanly
      if (brightness > 218 && spread < 28) {
        d[i + 3] = 0;
      } else if (brightness > 180 && spread < 22) {
        d[i + 3] = Math.round(((218 - brightness) / 38) * d[i + 3]);
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }

  return trimCanvasToDataUrl(canvas, 8);
}

export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function formatTodayFi(): string {
  return new Intl.DateTimeFormat('fi-FI', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());
}

export function formatDateTimeFi(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('fi-FI', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} t`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} kt`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} Mt`;
}
