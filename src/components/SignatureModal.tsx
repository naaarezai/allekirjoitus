import { useEffect, useRef, useState } from 'react';
import { X, PenTool, Type, ImageUp, RotateCcw, Check, Sparkles } from 'lucide-react';
import type { SignatureMethod, SignatureResult } from '../types';
import {
  processUploadedSignatureFile,
  renderTypedSignature,
  trimCanvasToDataUrl,
} from '../lib/signatureUtils';

interface SignatureModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (result: SignatureResult) => void;
  title?: string;
  defaultName?: string;
  mode?: 'signature' | 'initials';
}

const PEN_COLORS = [
  { id: 'ink', label: 'Muste', hex: '#0F222E' },
  { id: 'blue', label: 'Sininen', hex: '#143D8D' },
  { id: 'teal', label: 'Petrooli', hex: '#0F4C5C' },
];

const CURSIVE_FONTS = [
  { id: 'caveat', label: 'Rento', family: 'Caveat', className: 'font-sig-caveat text-[28px]' },
  { id: 'dancing', label: 'Klassinen', family: 'Dancing Script', className: 'font-sig-dancing text-[23px]' },
  { id: 'vibes', label: 'Juhlava', family: 'Great Vibes', className: 'font-sig-vibes text-[27px]' },
];

export function SignatureModal({
  open,
  onClose,
  onConfirm,
  title = 'Lisää allekirjoitus',
  defaultName = '',
  mode = 'signature',
}: SignatureModalProps) {
  const [tab, setTab] = useState<SignatureMethod>('draw');
  const [penColor, setPenColor] = useState(PEN_COLORS[0].hex);
  const [penWidth, setPenWidth] = useState(3.2);
  const [hasDrawing, setHasDrawing] = useState(false);

  const [typedText, setTypedText] = useState(defaultName);
  const [selectedFont, setSelectedFont] = useState(CURSIVE_FONTS[0]);

  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [uploadedRawFile, setUploadedRawFile] = useState<File | null>(null);
  const [removeWhiteBg, setRemoveWhiteBg] = useState(true);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTypedText(defaultName);
      setUploadError(null);
      // Reset canvas size cleanly when modal opens
      requestAnimationFrame(() => initCanvas());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultName]);

  useEffect(() => {
    if (open && tab === 'draw') {
      requestAnimationFrame(() => initCanvas());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (!uploadedRawFile) return;
    let cancelled = false;
    processUploadedSignatureFile(uploadedRawFile, removeWhiteBg)
      .then((url) => {
        if (!cancelled) setUploadedPreview(url);
      })
      .catch((err) => {
        if (!cancelled) setUploadError(err instanceof Error ? err.message : 'Kuvan käsittely epäonnistui.');
      });
    return () => {
      cancelled = true;
    };
  }, [uploadedRawFile, removeWhiteBg]);

  if (!open) return null;

  const initCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
      setHasDrawing(false);
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    setHasDrawing(false);
  };

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width === 0 || canvas.height === 0) initCanvas();
    canvas.setPointerCapture(e.pointerId);
    const pos = getPointerPos(e);
    drawingRef.current = true;
    lastPointRef.current = pos;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = penColor;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, penWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    setHasDrawing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pos = getPointerPos(e);
    const prev = lastPointRef.current;
    const midX = (prev.x + pos.x) / 2;
    const midY = (prev.y + pos.y) / 2;

    ctx.strokeStyle = penColor;
    ctx.lineWidth = penWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();

    lastPointRef.current = pos;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = false;
    lastPointRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const canConfirm =
    (tab === 'draw' && hasDrawing) ||
    (tab === 'type' && typedText.trim().length > 0) ||
    (tab === 'upload' && Boolean(uploadedPreview));

  const handleSave = async () => {
    if (tab === 'draw' && canvasRef.current && hasDrawing) {
      const dataUrl = trimCanvasToDataUrl(canvasRef.current, 12);
      onConfirm({ dataUrl, method: 'draw' });
      onClose();
      return;
    }
    if (tab === 'type' && typedText.trim()) {
      const dataUrl = await renderTypedSignature({
        text: typedText.trim(),
        fontFamily: selectedFont.family,
        color: penColor,
      });
      onConfirm({ dataUrl, method: 'type' });
      onClose();
      return;
    }
    if (tab === 'upload' && uploadedPreview) {
      onConfirm({ dataUrl: uploadedPreview, method: 'upload' });
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#082933]/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sig-modal-title"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#DCE4E8] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E7ECEF] px-6 py-4">
          <div>
            <h2 id="sig-modal-title" className="font-display text-lg font-bold text-[#082933]">
              {title}
            </h2>
            <p className="text-xs text-[#5A6E77]">
              {mode === 'initials'
                ? 'Piirrä, kirjoita tai liitä nimikirjaimesi'
                : 'Piirrä sormella tai hiirellä, kirjoita nimi tai liitä kuva'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#5A6E77] transition-colors hover:bg-[#F2F6F7] hover:text-[#082933]"
            aria-label="Sulje"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[#E7ECEF] bg-[#F8FAFB] px-4 pt-2">
          {[
            { id: 'draw' as const, label: 'Piirrä', icon: PenTool },
            { id: 'type' as const, label: 'Kirjoita', icon: Type },
            { id: 'upload' as const, label: 'Liitä kuva', icon: ImageUp },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                tab === id
                  ? 'border-[#0F4C5C] text-[#0F4C5C]'
                  : 'border-transparent text-[#5A6E77] hover:text-[#082933]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-6">
          {/* Color selector shared between draw & type */}
          {tab !== 'upload' && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-[#5A6E77]">Väri:</span>
                {PEN_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setPenColor(c.hex)}
                    title={c.label}
                    className={`h-7 w-7 rounded-full border-2 transition-transform ${
                      penColor === c.hex ? 'scale-110 border-[#0F4C5C] ring-2 ring-[#0F4C5C]/25' : 'border-white shadow'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>

              {tab === 'draw' && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-[#5A6E77]">Kynä:</span>
                  <input
                    type="range"
                    min={1.8}
                    max={6}
                    step={0.4}
                    value={penWidth}
                    onChange={(e) => setPenWidth(Number(e.target.value))}
                    className="w-20 accent-[#0F4C5C]"
                  />
                  <button
                    type="button"
                    onClick={clearCanvas}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE4E8] px-2.5 py-1 text-xs font-medium text-[#475D67] hover:bg-[#F3F6F8]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Tyhjennä
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'draw' && (
            <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-[#C7D4DA] bg-[#FCFDFE]">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="block h-52 w-full cursor-crosshair touch-none"
              />
              {/* Signature baseline guide */}
              <div className="pointer-events-none absolute inset-x-8 bottom-9 border-b border-[#CFDADF]" />
              {!hasDrawing && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-[#8CA0A8]">
                  Piirrä allekirjoituksesi tähän
                </div>
              )}
            </div>
          )}

          {tab === 'type' && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A505A]">
                  {mode === 'initials' ? 'Kirjoita nimikirjaimesi' : 'Kirjoita koko nimesi'}
                </label>
                <input
                  type="text"
                  value={typedText}
                  onChange={(e) => setTypedText(e.target.value)}
                  placeholder={mode === 'initials' ? 'Esim. MM' : 'Esim. Matti Meikäläinen'}
                  className="w-full rounded-xl border border-[#CBD6DC] px-4 py-2.5 text-sm text-[#082933] focus:border-[#0F4C5C] focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {CURSIVE_FONTS.map((f) => {
                  const active = selectedFont.id === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSelectedFont(f)}
                      className={`flex min-h-[82px] flex-col items-center justify-center rounded-xl border-2 px-3 py-2 transition-all ${
                        active
                          ? 'border-[#0F4C5C] bg-[#EFF6F8]'
                          : 'border-[#E2E8EB] bg-white hover:border-[#B5C6CE]'
                      }`}
                    >
                      <span className={`${f.className} truncate max-w-full`} style={{ color: penColor }}>
                        {typedText.trim() || (mode === 'initials' ? 'MM' : 'Nimesi')}
                      </span>
                      <span className="mt-1 text-[10px] font-medium uppercase tracking-wide text-[#6A7F88]">
                        {f.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setUploadError(null);
                    setUploadedRawFile(f);
                  }
                  e.target.value = '';
                }}
              />

              {uploadedPreview ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-[#DCE4E8] bg-[#F8FAFB] p-6">
                  <div
                    className="flex min-h-[120px] w-full items-center justify-center rounded-lg border border-[#E5EBEE] p-4"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg, #f0f3f5 25%, transparent 25%), linear-gradient(-45deg, #f0f3f5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f0f3f5 75%), linear-gradient(-45deg, transparent 75%, #f0f3f5 75%)',
                      backgroundSize: '16px 16px',
                      backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                    }}
                  >
                    <img
                      src={uploadedPreview}
                      alt="Ladattu allekirjoitus"
                      className="max-h-28 max-w-full object-contain"
                    />
                  </div>
                  <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#3A505A]">
                      <input
                        type="checkbox"
                        checked={removeWhiteBg}
                        onChange={(e) => setRemoveWhiteBg(e.target.checked)}
                        className="rounded accent-[#0F4C5C]"
                      />
                      <Sparkles className="h-3.5 w-3.5 text-[#136F63]" />
                      Poista valkoinen tausta automaattisesti
                    </label>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs font-semibold text-[#0F4C5C] hover:underline"
                    >
                      Vaihda kuva
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-48 w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#C7D4DA] bg-[#FCFDFE] text-center transition-colors hover:border-[#0F4C5C] hover:bg-[#F3F8F9]"
                >
                  <ImageUp className="mb-3 h-8 w-8 text-[#0F4C5C]" />
                  <span className="text-sm font-semibold text-[#082933]">Valitse kuva allekirjoituksesta</span>
                  <span className="mt-1 text-xs text-[#5A6E77]">PNG tai JPG (valkoinen tausta voidaan poistaa)</span>
                </button>
              )}

              {uploadError && <p className="text-xs font-medium text-red-600">{uploadError}</p>}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#E7ECEF] bg-[#F8FAFB] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#475D67] transition-colors hover:bg-[#E9EFF2]"
          >
            Peruuta
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C5C] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#082933] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Check className="h-4 w-4" />
            Käytä allekirjoitusta
          </button>
        </div>
      </div>
    </div>
  );
}
