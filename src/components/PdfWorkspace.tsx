import { useEffect, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Trash2,
  PenTool,
  Calendar,
  Type as TypeIcon,
  UserCheck,
  GripHorizontal,
} from 'lucide-react';
import type { LoadedPdf } from '../lib/pdfUtils';
import { renderPdfPageToCanvas } from '../lib/pdfUtils';
import type { FieldType, OverlayField, SignerRole } from '../types';

interface PdfWorkspaceProps {
  loadedPdf: LoadedPdf;
  fields: OverlayField[];
  selectedFieldId: string | null;
  onSelectField: (id: string | null) => void;
  onUpdateField: (id: string, patch: Partial<OverlayField>) => void;
  onDeleteField: (id: string) => void;
  onPageClick?: (page: number, x: number, y: number) => void;
  onFieldActivate?: (field: OverlayField) => void;
  /** Which role's fields are editable/movable. Undefined = all fields editable (solo mode). */
  editableRole?: SignerRole | 'ALL';
  /** Highlight unsigned required fields belonging to this role (used on SignPage) */
  highlightRole?: SignerRole;
  /** Active placement tool hint cursor */
  placingLabel?: string | null;
  /** Show page scroll helper IDs */
  pageRefs?: React.MutableRefObject<Record<number, HTMLDivElement | null>>;
}

interface PageCardProps {
  loadedPdf: LoadedPdf;
  pageNumber: number;
  width: number;
  fields: OverlayField[];
  selectedFieldId: string | null;
  onSelectField: (id: string | null) => void;
  onUpdateField: (id: string, patch: Partial<OverlayField>) => void;
  onDeleteField: (id: string) => void;
  onPageClick?: (page: number, x: number, y: number) => void;
  onFieldActivate?: (field: OverlayField) => void;
  editableRole: SignerRole | 'ALL';
  highlightRole?: SignerRole;
  placingLabel?: string | null;
  registerRef?: (el: HTMLDivElement | null) => void;
}

function fieldIcon(type: FieldType) {
  switch (type) {
    case 'signature':
      return <PenTool className="h-3.5 w-3.5 shrink-0" />;
    case 'initials':
      return <UserCheck className="h-3.5 w-3.5 shrink-0" />;
    case 'date':
      return <Calendar className="h-3.5 w-3.5 shrink-0" />;
    default:
      return <TypeIcon className="h-3.5 w-3.5 shrink-0" />;
  }
}

function fieldLabelFi(type: FieldType, signerRole: SignerRole) {
  const prefix = signerRole === 'RECIPIENT' ? 'Vastaanottaja: ' : '';
  switch (type) {
    case 'signature':
      return `${prefix}Allekirjoitus`;
    case 'initials':
      return `${prefix}Nimikirjaimet`;
    case 'date':
      return `${prefix}Päivämäärä`;
    default:
      return `${prefix}Teksti`;
  }
}

function PdfPageCard({
  loadedPdf,
  pageNumber,
  width,
  fields,
  selectedFieldId,
  onSelectField,
  onUpdateField,
  onDeleteField,
  onPageClick,
  onFieldActivate,
  editableRole,
  highlightRole,
  placingLabel,
  registerRef,
}: PageCardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const [rendering, setRendering] = useState(true);

  const pageSize = loadedPdf.pageSizes[pageNumber - 1] ?? { width: 595, height: 842 };
  const height = Math.round((pageSize.height / pageSize.width) * width);

  useEffect(() => {
    const signal: { cancelled: boolean; task?: { cancel: () => void } } = { cancelled: false };
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRendering(true);
    renderPdfPageToCanvas(loadedPdf.doc, pageNumber, canvas, width, signal)
      .catch((err) => {
        if (!signal.cancelled) console.error('Sivun piirto epäonnistui:', err);
      })
      .finally(() => {
        if (!signal.cancelled) setRendering(false);
      });
    return () => {
      signal.cancelled = true;
      try {
        signal.task?.cancel();
      } catch {
        // Ignore cancel errors
      }
    };
  }, [loadedPdf, pageNumber, width]);

  const startDrag = (e: React.PointerEvent, field: OverlayField) => {
    e.stopPropagation();
    const layer = layerRef.current;
    if (!layer) return;

    const canMove = editableRole === 'ALL' || field.signerRole === editableRole || Boolean(field.isNew);
    onSelectField(field.id);
    if (!canMove) return;

    const rect = layer.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const initX = field.x;
    const initY = field.y;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      if (Math.abs(ev.clientX - startX) > 3 || Math.abs(ev.clientY - startY) > 3) {
        moved = true;
      }
      const nextX = Math.max(0, Math.min(1 - field.width, initX + dx));
      const nextY = Math.max(0, Math.min(1 - field.height, initY + dy));
      onUpdateField(field.id, { x: nextX, y: nextY });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (!moved && onFieldActivate) {
        onFieldActivate(field);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResize = (e: React.PointerEvent, field: OverlayField) => {
    e.stopPropagation();
    const layer = layerRef.current;
    if (!layer) return;
    const rect = layer.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const initW = field.width;
    const initH = field.height;

    const onMove = (ev: PointerEvent) => {
      const dw = (ev.clientX - startX) / rect.width;
      const dh = (ev.clientY - startY) / rect.height;
      const nextW = Math.max(0.08, Math.min(1 - field.x, initW + dw));
      const nextH = Math.max(0.032, Math.min(1 - field.y, initH + dh));
      onUpdateField(field.id, { width: nextW, height: nextH });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div ref={registerRef} className="flex flex-col items-center gap-2">
      <div className="flex w-full items-center justify-between px-1 text-[11px] font-medium text-[#6A7F88]" style={{ maxWidth: width }}>
        <span>Sivu {pageNumber} / {loadedPdf.pageCount}</span>
        {placingLabel && <span className="text-[#0F4C5C] font-semibold">Klikkaa kohtaa: {placingLabel}</span>}
      </div>

      <div
        className={`pdf-paper-shadow relative select-none overflow-hidden rounded-lg bg-white ring-1 ring-[#DCE4E8] ${
          placingLabel ? 'cursor-crosshair' : ''
        }`}
        style={{ width, height }}
      >
        <canvas ref={canvasRef} className="block" />

        {rendering && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/60 text-xs font-medium text-[#5A6E77]">
            Ladataan sivua…
          </div>
        )}

        {/* Interactive Overlay Layer */}
        <div
          ref={layerRef}
          className="absolute inset-0"
          onClick={(e) => {
            if (!layerRef.current) return;
            if (onPageClick) {
              const rect = layerRef.current.getBoundingClientRect();
              const x = (e.clientX - rect.left) / rect.width;
              const y = (e.clientY - rect.top) / rect.height;
              onPageClick(pageNumber, Math.max(0, Math.min(0.95, x)), Math.max(0, Math.min(0.95, y)));
            } else {
              onSelectField(null);
            }
          }}
        >
          {fields.map((field) => {
            const isSelected = field.id === selectedFieldId;
            const isRecipientPlaceholder = field.signerRole === 'RECIPIENT';
            const canEdit =
              editableRole === 'ALL' || field.signerRole === editableRole || Boolean(field.isNew);
            const canDelete = editableRole === 'ALL' || Boolean(field.isNew);
            const needsAction =
              highlightRole && field.signerRole === highlightRole && !field.value;
            const isImageField = field.type === 'signature' || field.type === 'initials';

            return (
              <div
                key={field.id}
                data-field-id={field.id}
                data-field-role={field.signerRole}
                data-field-type={field.type}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectField(field.id);
                  // Editable fields fire onFieldActivate once on pointerup (when not dragged)
                  if (!canEdit && onFieldActivate) {
                    onFieldActivate(field);
                  }
                }}
                onPointerDown={(e) => {
                  if (canEdit) {
                    startDrag(e, field);
                  }
                }}
                style={{
                  left: `${field.x * 100}%`,
                  top: `${field.y * 100}%`,
                  width: `${field.width * 100}%`,
                  height: `${field.height * 100}%`,
                }}
                className={`group absolute flex items-center justify-center rounded-md transition-shadow ${
                  canEdit ? 'cursor-move' : 'cursor-pointer'
                } ${
                  needsAction
                    ? 'animate-field-pulse border-2 border-dashed border-[#136F63] bg-[#E6F6F2]/85 text-[#0F6155]'
                    : field.value
                      ? isSelected
                        ? 'border-2 border-[#0F4C5C] bg-[#0F4C5C]/5 ring-2 ring-[#0F4C5C]/15'
                        : 'border border-transparent hover:border-[#0F4C5C]/50 hover:bg-[#0F4C5C]/5'
                      : isRecipientPlaceholder
                        ? isSelected
                          ? 'border-2 border-[#136F63] bg-[#E6F6F2]/90 text-[#0F6155]'
                          : 'border-2 border-dashed border-[#136F63]/80 bg-[#E6F6F2]/70 text-[#0F6155]'
                        : isSelected
                          ? 'border-2 border-[#0F4C5C] bg-[#EBF3F6]/90 text-[#0F4C5C]'
                          : 'border-2 border-dashed border-[#0F4C5C]/65 bg-[#EBF3F6]/70 text-[#0F4C5C]'
                }`}
              >
                {/* Field content */}
                {field.value ? (
                  isImageField && field.value.startsWith('data:image/') ? (
                    <img
                      src={field.value}
                      alt={field.label ?? 'Allekirjoitus'}
                      draggable={false}
                      className="h-full w-full select-none object-contain p-0.5 pointer-events-none"
                    />
                  ) : (
                    <span
                      className="w-full truncate px-1.5 text-left font-medium text-[#102027] pointer-events-none"
                      style={{
                        fontSize: Math.max(9, Math.min(18, Math.round(field.height * height * 0.5))),
                      }}
                    >
                      {field.value}
                    </span>
                  )
                ) : (
                  <div className="flex max-w-full flex-col items-center justify-center gap-0.5 px-1 text-center pointer-events-none">
                    <div className="flex items-center gap-1 text-[11px] font-semibold leading-tight">
                      {fieldIcon(field.type)}
                      <span className="truncate">
                        {field.label || fieldLabelFi(field.type, field.signerRole)}
                      </span>
                    </div>
                    {needsAction && (
                      <span className="text-[9px] font-bold uppercase tracking-wide text-[#136F63]">
                        Klikkaa tästä
                      </span>
                    )}
                  </div>
                )}

                {/* Controls when selected & editable */}
                {isSelected && canEdit && (
                  <>
                    <div className="absolute -top-7 left-0 flex items-center gap-1 rounded-md bg-[#082933] px-1.5 py-0.5 text-[10px] font-medium text-white shadow">
                      <GripHorizontal className="h-3 w-3 opacity-70" />
                      <span className="whitespace-nowrap">
                        {field.signerRole === 'RECIPIENT' && editableRole === 'ALL'
                          ? 'Vastaanottaja'
                          : field.type === 'signature'
                            ? 'Allekirjoitus'
                            : field.type === 'initials'
                              ? 'Nimikirjaimet'
                              : field.type === 'date'
                                ? 'Päivämäärä'
                                : 'Teksti'}
                      </span>
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteField(field.id);
                        }}
                        title="Poista kenttä"
                        className="absolute -right-2.5 -top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shadow transition-transform hover:scale-110"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}

                    {/* Resize handle */}
                    <div
                      onPointerDown={(e) => startResize(e, field)}
                      title="Muuta kokoa"
                      className="absolute -bottom-1.5 -right-1.5 h-4 w-4 cursor-nwse-resize rounded-sm border-2 border-white bg-[#0F4C5C] shadow"
                    />
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function PdfWorkspace({
  loadedPdf,
  fields,
  selectedFieldId,
  onSelectField,
  onUpdateField,
  onDeleteField,
  onPageClick,
  onFieldActivate,
  editableRole = 'ALL',
  highlightRole,
  placingLabel,
  pageRefs,
}: PdfWorkspaceProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [baseWidth, setBaseWidth] = useState(740);

  useEffect(() => {
    const updateWidth = () => {
      const containerW = containerRef.current?.clientWidth ?? 780;
      setBaseWidth(Math.max(290, Math.min(820, containerW - 32)));
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const renderWidth = Math.round(baseWidth * zoom);

  return (
    <div ref={containerRef} className="flex flex-col gap-4">
      {/* Zoom bar */}
      <div className="flex items-center justify-between rounded-xl border border-[#E1E7EA] bg-white px-3 py-2 text-xs text-[#475D67]">
        <span className="font-medium">
          {loadedPdf.pageCount === 1 ? '1 sivu' : `${loadedPdf.pageCount} sivua`}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
            className="rounded-lg p-1.5 hover:bg-[#F1F5F7]"
            aria-label="Loitonna"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[44px] text-center font-semibold text-[#082933]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
            className="rounded-lg p-1.5 hover:bg-[#F1F5F7]"
            aria-label="Lähennä"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Pages */}
      <div className="flex flex-col items-center gap-7 overflow-x-auto rounded-2xl border border-[#E1E7EA] bg-[#EEF2F4] px-3 py-6 sm:px-4">
        {Array.from({ length: loadedPdf.pageCount }, (_, i) => i + 1).map((pageNumber) => (
          <PdfPageCard
            key={pageNumber}
            loadedPdf={loadedPdf}
            pageNumber={pageNumber}
            width={renderWidth}
            fields={fields.filter((f) => f.page === pageNumber)}
            selectedFieldId={selectedFieldId}
            onSelectField={onSelectField}
            onUpdateField={onUpdateField}
            onDeleteField={onDeleteField}
            onPageClick={onPageClick}
            onFieldActivate={onFieldActivate}
            editableRole={editableRole}
            highlightRole={highlightRole}
            placingLabel={placingLabel}
            registerRef={(el) => {
              if (pageRefs) pageRefs.current[pageNumber] = el;
            }}
          />
        ))}
      </div>
    </div>
  );
}
