import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  PenTool,
  RefreshCw,
  Type as TypeIcon,
  UserCheck,
  ShieldCheck,
} from 'lucide-react';
import { Dropzone } from '../components/Dropzone';
import { PdfWorkspace } from '../components/PdfWorkspace';
import { SignatureModal } from '../components/SignatureModal';
import {
  applyOverlaysToPdfClient,
  loadPdfFromBytes,
  triggerPdfDownload,
  type LoadedPdf,
} from '../lib/pdfUtils';
import { formatFileSize, formatTodayFi } from '../lib/signatureUtils';
import type { OverlayField, SignatureResult } from '../types';

interface SoloSignPageProps {
  onNavigate: (path: string, initialFile?: File) => void;
  initialFile?: File | null;
  maxPdfMb: number;
}

export function SoloSignPage({ onNavigate, initialFile, maxPdfMb }: SoloSignPageProps) {
  const [file, setFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdf | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fields, setFields] = useState<OverlayField[]>([]);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);

  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [sigModalMode, setSigModalMode] = useState<'signature' | 'initials'>('signature');
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);

  const [textPromptValue, setTextPromptValue] = useState('');
  const [textEditingId, setTextEditingId] = useState<string | null>(null);

  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const handleLoadFile = async (selected: File) => {
    setLoading(true);
    setError(null);
    setDownloaded(false);
    try {
      const ab = await selected.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const loaded = await loadPdfFromBytes(bytes);
      setFile(selected);
      setPdfBytes(bytes);
      setLoadedPdf(loaded);
      setFields([]);
      setSelectedFieldId(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'PDF-tiedoston avaaminen epäonnistui. Varmista, ettei tiedosto ole salasanasuojattu.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialFile) {
      void handleLoadFile(initialFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  const addOverlay = (type: OverlayField['type'], value: string) => {
    if (!loadedPdf) return;
    const id = crypto.randomUUID();
    const targetPage = loadedPdf.pageCount; // Default new signature to last page where signature lines usually sit
    const defaults: Record<OverlayField['type'], { w: number; h: number }> = {
      signature: { w: 0.28, h: 0.085 },
      initials: { w: 0.14, h: 0.07 },
      date: { w: 0.18, h: 0.042 },
      text: { w: 0.26, h: 0.045 },
    };
    const size = defaults[type];
    const offset = (fields.length % 4) * 0.025;
    const next: OverlayField = {
      id,
      signerRole: 'SENDER',
      type,
      page: targetPage,
      x: Math.min(0.95 - size.w, 0.12 + offset),
      y: Math.min(0.92 - size.h, 0.72 - offset),
      width: size.w,
      height: size.h,
      value,
      isNew: true,
    };
    setFields((prev) => [...prev, next]);
    setSelectedFieldId(id);
    setDownloaded(false);
    pageRefs.current[targetPage]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSignatureConfirm = (res: SignatureResult) => {
    if (editingFieldId) {
      setFields((prev) => prev.map((f) => (f.id === editingFieldId ? { ...f, value: res.dataUrl } : f)));
      setEditingFieldId(null);
      setDownloaded(false);
    } else {
      addOverlay(sigModalMode, res.dataUrl);
    }
  };

  const handleFieldActivate = (field: OverlayField) => {
    if (field.type === 'signature' || field.type === 'initials') {
      setEditingFieldId(field.id);
      setSigModalMode(field.type);
      setSigModalOpen(true);
    } else {
      setTextEditingId(field.id);
      setTextPromptValue(field.value ?? '');
    }
  };

  const handleDownload = async () => {
    if (!pdfBytes || !file) return;
    setDownloading(true);
    setError(null);
    try {
      const signed = await applyOverlaysToPdfClient(pdfBytes, fields);
      triggerPdfDownload(signed, file.name);
      setDownloaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF-tiedoston tallennus epäonnistui.');
    } finally {
      setDownloading(false);
    }
  };

  const resetAll = () => {
    setFile(null);
    setPdfBytes(null);
    setLoadedPdf(null);
    setFields([]);
    setSelectedFieldId(null);
    setDownloaded(false);
    setError(null);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#5A6E77] hover:text-[#082933]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Takaisin etusivulle
          </button>
          <h1 className="font-display text-2xl font-bold text-[#082933] sm:text-3xl">
            Allekirjoita ja lataa
          </h1>
          <p className="mt-1 text-sm text-[#5A6E77]">
            Tiedosto pysyy selaimessasi — lisää allekirjoitus, siirrä oikeaan kohtaan ja lataa valmis PDF.
          </p>
        </div>

        {file && (
          <div className="inline-flex items-center gap-2 rounded-xl bg-[#E6F6F2] px-3 py-1.5 text-xs font-semibold text-[#0F6155]">
            <ShieldCheck className="h-4 w-4" />
            Käsitellään paikallisesti laitteellasi
          </div>
        )}
      </div>

      {!loadedPdf ? (
        <div className="mx-auto max-w-2xl rounded-3xl border border-[#DCE4E8] bg-white p-6 shadow-sm sm:p-8">
          <Dropzone
            maxMb={maxPdfMb}
            title="Valitse allekirjoitettava PDF"
            subtitle="Tiedostoa ei ladata palvelimelle — kaikki tapahtuu selaimessasi"
            onFileSelected={(f) => void handleLoadFile(f)}
          />
          {loading && (
            <p className="mt-4 text-center text-sm font-medium text-[#0F4C5C]">Avataan PDF-tiedostoa…</p>
          )}
          {error && (
            <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sidebar toolbar */}
          <aside className="space-y-4 lg:col-span-4 lg:sticky lg:top-20 lg:self-start">
            <div className="rounded-2xl border border-[#DCE4E8] bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECF3F5] text-[#0F4C5C]">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#082933]">{file?.name}</p>
                    <p className="text-xs text-[#5A6E77]">
                      {loadedPdf.pageCount} sivua · {file ? formatFileSize(file.size) : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetAll}
                  title="Vaihda tiedosto"
                  className="rounded-lg p-1.5 text-[#5A6E77] hover:bg-[#F2F6F7] hover:text-[#082933]"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 border-t border-[#EDF1F3] pt-4">
                <p className="mb-3 text-xs font-bold uppercase tracking-wider text-[#5A6E77]">
                  Lisää asiakirjaan
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFieldId(null);
                      setSigModalMode('signature');
                      setSigModalOpen(true);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[#DCE4E8] bg-[#F8FAFB] px-3 py-2.5 text-left text-xs font-semibold text-[#082933] transition-colors hover:border-[#0F4C5C] hover:bg-[#EDF5F7]"
                  >
                    <PenTool className="h-4 w-4 text-[#0F4C5C]" />
                    Allekirjoitus
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFieldId(null);
                      setSigModalMode('initials');
                      setSigModalOpen(true);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[#DCE4E8] bg-[#F8FAFB] px-3 py-2.5 text-left text-xs font-semibold text-[#082933] transition-colors hover:border-[#0F4C5C] hover:bg-[#EDF5F7]"
                  >
                    <UserCheck className="h-4 w-4 text-[#0F4C5C]" />
                    Nimikirjaimet
                  </button>
                  <button
                    type="button"
                    onClick={() => addOverlay('date', formatTodayFi())}
                    className="flex items-center gap-2 rounded-xl border border-[#DCE4E8] bg-[#F8FAFB] px-3 py-2.5 text-left text-xs font-semibold text-[#082933] transition-colors hover:border-[#0F4C5C] hover:bg-[#EDF5F7]"
                  >
                    <Calendar className="h-4 w-4 text-[#0F4C5C]" />
                    Päivämäärä
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = crypto.randomUUID();
                      const next: OverlayField = {
                        id,
                        signerRole: 'SENDER',
                        type: 'text',
                        page: loadedPdf.pageCount,
                        x: 0.14,
                        y: 0.66,
                        width: 0.28,
                        height: 0.044,
                        value: '',
                        label: 'Teksti / nimi',
                        isNew: true,
                      };
                      setFields((prev) => [...prev, next]);
                      setSelectedFieldId(id);
                      setTextEditingId(id);
                      setTextPromptValue('');
                      pageRefs.current[loadedPdf.pageCount]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[#DCE4E8] bg-[#F8FAFB] px-3 py-2.5 text-left text-xs font-semibold text-[#082933] transition-colors hover:border-[#0F4C5C] hover:bg-[#EDF5F7]"
                  >
                    <TypeIcon className="h-4 w-4 text-[#0F4C5C]" />
                    Teksti / nimi
                  </button>
                </div>

                <p className="mt-3 text-[11px] leading-relaxed text-[#6A7F88]">
                  Vinkki: Voit raahata elementtejä haluamaasi kohtaan ja muuttaa kokoa alanurkan kahvasta.
                  Klikkaa lisättyä elementtiä muokataksesi sitä.
                </p>
              </div>

              {/* Inline text editor for selected text/date field */}
              {textEditingId && (
                <div className="mt-4 rounded-xl border border-[#0F4C5C]/25 bg-[#F2F8FA] p-3">
                  <label className="mb-1 block text-xs font-semibold text-[#0F4C5C]">
                    Muokkaa tekstiä
                  </label>
                  <input
                    type="text"
                    value={textPromptValue}
                    autoFocus
                    onChange={(e) => {
                      const val = e.target.value;
                      setTextPromptValue(val);
                      setFields((prev) =>
                        prev.map((f) => (f.id === textEditingId ? { ...f, value: val } : f))
                      );
                    }}
                    placeholder="Kirjoita teksti tai päivämäärä"
                    className="w-full rounded-lg border border-[#CBD6DC] bg-white px-3 py-2 text-xs text-[#082933] focus:border-[#0F4C5C] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setTextEditingId(null)}
                    className="mt-2 text-xs font-semibold text-[#0F4C5C] hover:underline"
                  >
                    Valmis
                  </button>
                </div>
              )}

              <div className="mt-5 border-t border-[#EDF1F3] pt-4">
                <button
                  type="button"
                  disabled={downloading || fields.length === 0}
                  onClick={() => void handleDownload()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F4C5C] px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#082933] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Download className="h-4 w-4" />
                  {downloading ? 'Valmistellaan PDF…' : 'Lataa allekirjoitettu PDF'}
                </button>

                {fields.length === 0 && (
                  <p className="mt-2 text-center text-[11px] text-[#6A7F88]">
                    Lisää ensin vähintään yksi allekirjoitus tai teksti.
                  </p>
                )}

                {downloaded && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#E6F6F2] px-3 py-2.5 text-xs font-semibold text-[#0F6155]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Valmis PDF ladattiin laitteellesi!
                  </div>
                )}

                {error && (
                  <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                    {error}
                  </div>
                )}
              </div>
            </div>

            {file && (
              <div className="rounded-2xl border border-[#DCE4E8] bg-white p-4 text-xs text-[#4E636D]">
                <p className="font-semibold text-[#082933]">Tarvitsetko myös toisen osapuolen allekirjoituksen?</p>
                <button
                  type="button"
                  onClick={() => onNavigate('/laheta', file)}
                  className="mt-2 font-semibold text-[#136F63] hover:underline"
                >
                  Lähetä tämä PDF allekirjoitettavaksi sähköpostilla →
                </button>
              </div>
            )}
          </aside>

          {/* PDF Canvas Area */}
          <div className="lg:col-span-8">
            <PdfWorkspace
              loadedPdf={loadedPdf}
              fields={fields}
              selectedFieldId={selectedFieldId}
              onSelectField={(id) => {
                setSelectedFieldId(id);
                if (!id) setTextEditingId(null);
              }}
              onUpdateField={(id, patch) =>
                setFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)))
              }
              onDeleteField={(id) => {
                setFields((prev) => prev.filter((f) => f.id !== id));
                if (selectedFieldId === id) setSelectedFieldId(null);
                if (textEditingId === id) setTextEditingId(null);
              }}
              onFieldActivate={handleFieldActivate}
              editableRole="ALL"
              pageRefs={pageRefs}
            />
          </div>
        </div>
      )}

      <SignatureModal
        open={sigModalOpen}
        onClose={() => {
          setSigModalOpen(false);
          setEditingFieldId(null);
        }}
        onConfirm={handleSignatureConfirm}
        mode={sigModalMode}
        title={sigModalMode === 'initials' ? 'Lisää nimikirjaimet' : 'Lisää allekirjoitus'}
      />
    </div>
  );
}
