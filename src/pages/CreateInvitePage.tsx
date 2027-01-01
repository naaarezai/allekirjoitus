import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Mail,
  PenTool,
  Send,
  Type as TypeIcon,
  UserPlus,
  AlertTriangle,
} from 'lucide-react';
import { Dropzone } from '../components/Dropzone';
import { PdfWorkspace } from '../components/PdfWorkspace';
import { SignatureModal } from '../components/SignatureModal';
import { createDocumentEnvelope } from '../lib/api';
import { saveRecentDoc } from '../lib/localDocs';
import { loadPdfFromBytes, type LoadedPdf } from '../lib/pdfUtils';
import { formatFileSize, formatTodayFi } from '../lib/signatureUtils';
import type { CreateDocumentResponse, OverlayField, SignatureResult } from '../types';

interface CreateInvitePageProps {
  onNavigate: (path: string) => void;
  initialFile?: File | null;
  maxPdfMb: number;
}

type Step = 1 | 2 | 3;

export function CreateInvitePage({ onNavigate, initialFile, maxPdfMb }: CreateInvitePageProps) {
  const [step, setStep] = useState<Step>(1);

  const [file, setFile] = useState<File | null>(null);
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdf | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [senderSignsNow, setSenderSignsNow] = useState(true);
  const [expiresInDays, setExpiresInDays] = useState(30);

  const [fields, setFields] = useState<OverlayField[]>([]);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [senderSigResult, setSenderSigResult] = useState<SignatureResult | null>(null);

  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [textEditingId, setTextEditingId] = useState<string | null>(null);
  const [textValue, setTextValue] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateDocumentResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const loadFile = async (selected: File) => {
    setPdfError(null);
    try {
      const ab = await selected.arrayBuffer();
      const loaded = await loadPdfFromBytes(new Uint8Array(ab));
      setFile(selected);
      setLoadedPdf(loaded);
      setTitle((prev) => prev || selected.name.replace(/\.pdf$/i, ''));
      setFields([]);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : 'PDF-tiedoston lukeminen epäonnistui. Varmista, ettei se ole salasanasuojattu.'
      );
    }
  };

  useEffect(() => {
    if (initialFile) {
      void loadFile(initialFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  const canGoStep2 =
    Boolean(file && loadedPdf) &&
    title.trim().length > 0 &&
    senderName.trim().length > 0 &&
    senderEmail.includes('@') &&
    recipientName.trim().length > 0 &&
    recipientEmail.includes('@');

  const addField = (
    signerRole: OverlayField['signerRole'],
    type: OverlayField['type'],
    value?: string | null
  ) => {
    if (!loadedPdf) return;
    const id = crypto.randomUUID();
    const targetPage = loadedPdf.pageCount;
    const sizes: Record<OverlayField['type'], { w: number; h: number }> = {
      signature: { w: 0.28, h: 0.085 },
      initials: { w: 0.14, h: 0.07 },
      date: { w: 0.18, h: 0.042 },
      text: { w: 0.26, h: 0.045 },
    };
    const size = sizes[type];
    const baseX = signerRole === 'SENDER' ? 0.1 : 0.56;
    const offset = (fields.filter((f) => f.signerRole === signerRole).length % 4) * 0.06;

    const next: OverlayField = {
      id,
      signerRole,
      type,
      page: targetPage,
      x: Math.min(0.95 - size.w, baseX),
      y: Math.max(0.08, Math.min(0.92 - size.h, 0.74 - offset)),
      width: size.w,
      height: size.h,
      label:
        signerRole === 'RECIPIENT'
          ? type === 'signature'
            ? `${recipientName || 'Vastaanottaja'}: Allekirjoitus`
            : type === 'date'
              ? 'Vastaanottajan päivämäärä'
              : 'Vastaanottajan teksti'
          : undefined,
      value: value ?? null,
      isNew: signerRole === 'SENDER',
    };
    setFields((prev) => [...prev, next]);
    setSelectedFieldId(id);
    pageRefs.current[targetPage]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSenderSigConfirm = (res: SignatureResult) => {
    setSenderSigResult(res);
    // If sender already placed a signature box, fill it; otherwise add one on the last page
    const existing = fields.find((f) => f.signerRole === 'SENDER' && f.type === 'signature');
    if (existing) {
      setFields((prev) => prev.map((f) => (f.id === existing.id ? { ...f, value: res.dataUrl } : f)));
      setSelectedFieldId(existing.id);
    } else {
      addField('SENDER', 'signature', res.dataUrl);
    }
  };

  const handleSubmit = async () => {
    if (!file || !loadedPdf) return;
    setSubmitError(null);

    if (senderSignsNow && !senderSigResult) {
      setSubmitError('Lisää ensin oma allekirjoituksesi tai valitse "Allekirjoitan myöhemmin".');
      return;
    }

    // Ensure sender's signature is actually placed on the PDF if they signed now and deleted the box
    let finalFields = fields;
    if (
      senderSignsNow &&
      senderSigResult &&
      !fields.some((f) => f.signerRole === 'SENDER' && f.type === 'signature' && f.value)
    ) {
      finalFields = [
        ...fields,
        {
          id: crypto.randomUUID(),
          signerRole: 'SENDER',
          type: 'signature',
          page: loadedPdf.pageCount,
          x: 0.1,
          y: 0.74,
          width: 0.28,
          height: 0.085,
          value: senderSigResult.dataUrl,
          isNew: true,
        },
      ];
    }

    setSubmitting(true);
    try {
      const response = await createDocumentEnvelope({
        file,
        title: title.trim(),
        message: message.trim(),
        senderName: senderName.trim(),
        senderEmail: senderEmail.trim(),
        recipientName: recipientName.trim(),
        recipientEmail: recipientEmail.trim(),
        senderSignsNow,
        senderSignatureData: senderSignsNow ? senderSigResult?.dataUrl : null,
        senderSignatureMethod: senderSignsNow ? senderSigResult?.method : null,
        expiresInDays,
        fields: finalFields,
      });

      saveRecentDoc({
        id: response.document.id,
        title: response.document.title,
        recipientName: recipientName.trim(),
        recipientEmail: recipientEmail.trim(),
        manageToken: response.manageToken,
        manageUrl: response.manageUrl,
        createdAt: response.document.createdAt,
      });

      setResult(response);
      setStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Asiakirjan lähetys epäonnistui.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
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
            Lähetä asiakirja allekirjoitettavaksi
          </h1>
          <p className="mt-1 text-sm text-[#5A6E77]">
            Kun molemmat osapuolet ovat allekirjoittaneet, valmis PDF lähetetään molemmille sähköpostiin.
          </p>
        </div>

        {/* Stepper */}
        <ol className="flex items-center gap-2 text-xs font-semibold">
          {[
            { n: 1, label: 'Tiedot' },
            { n: 2, label: 'Allekirjoituskohdat' },
            { n: 3, label: 'Lähetetty' },
          ].map((item, idx) => (
            <li key={item.n} className="flex items-center gap-2">
              <span
                className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${
                  step > item.n
                    ? 'bg-[#136F63] text-white'
                    : step === item.n
                      ? 'bg-[#0F4C5C] text-white'
                      : 'bg-[#E2E8EB] text-[#6A7F88]'
                }`}
              >
                {step > item.n ? <Check className="h-3.5 w-3.5" /> : item.n}
              </span>
              <span className={step === item.n ? 'text-[#082933]' : 'text-[#6A7F88]'}>
                {item.label}
              </span>
              {idx < 2 && <span className="h-px w-4 bg-[#CFDADF]" />}
            </li>
          ))}
        </ol>
      </div>

      {/* STEP 1: PDF & Details */}
      {step === 1 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-2xl border border-[#DCE4E8] bg-white p-6 shadow-sm">
              <h2 className="mb-4 font-display text-lg font-bold text-[#082933]">
                1. Valitse PDF-asiakirja
              </h2>
              {file && loadedPdf ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#136F63]/30 bg-[#EBF7F4] p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#136F63] text-white">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#082933]">{file.name}</p>
                      <p className="text-xs text-[#3A505A]">
                        {loadedPdf.pageCount} sivua · {formatFileSize(file.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null);
                      setLoadedPdf(null);
                      setFields([]);
                    }}
                    className="shrink-0 rounded-lg border border-[#CBD6DC] bg-white px-3 py-1.5 text-xs font-semibold text-[#3A505A] hover:bg-[#F3F6F8]"
                  >
                    Vaihda
                  </button>
                </div>
              ) : (
                <Dropzone
                  maxMb={maxPdfMb}
                  title="Pudota lähetettävä PDF tähän"
                  subtitle="Tiedosto tallennetaan suojattuna allekirjoituksen ajaksi"
                  onFileSelected={(f) => void loadFile(f)}
                />
              )}
              {pdfError && <p className="mt-3 text-sm font-medium text-red-600">{pdfError}</p>}
            </div>

            <div className="rounded-2xl border border-[#DCE4E8] bg-white p-6 shadow-sm space-y-4">
              <h2 className="font-display text-lg font-bold text-[#082933]">2. Asiakirjan tiedot</h2>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A505A]">
                  Asiakirjan nimi *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Esim. Vuokrasopimus 2026"
                  className="w-full rounded-xl border border-[#CBD6DC] px-3.5 py-2.5 text-sm text-[#082933] focus:border-[#0F4C5C] focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3A505A]">
                  Viesti vastaanottajalle (valinnainen)
                </label>
                <textarea
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Hei! Tarkistathan ja allekirjoitatko liitteenä olevan asiakirjan."
                  className="w-full resize-none rounded-xl border border-[#CBD6DC] px-3.5 py-2.5 text-sm text-[#082933] focus:border-[#0F4C5C] focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="text-xs font-semibold text-[#3A505A]">Linkin voimassaolo</label>
                <select
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(Number(e.target.value))}
                  className="rounded-lg border border-[#CBD6DC] bg-white px-3 py-1.5 text-xs font-medium text-[#082933] focus:border-[#0F4C5C] focus:outline-none"
                >
                  <option value={7}>7 päivää</option>
                  <option value={14}>14 päivää</option>
                  <option value={30}>30 päivää</option>
                  <option value={60}>60 päivää</option>
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-2xl border border-[#DCE4E8] bg-white p-6 shadow-sm space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-[#082933]">3. Osapuolet</h2>
                <p className="mt-1 text-xs text-[#5A6E77]">
                  Valmis PDF lähetetään molempiin alla oleviin sähköpostiosoitteisiin.
                </p>
              </div>

              {/* Sender */}
              <div className="space-y-3 rounded-xl bg-[#F6F9FA] p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#0F4C5C]">
                  Osapuoli 1 · Sinä (Lähettäjä)
                </p>
                <input
                  type="text"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Oma nimesi *"
                  className="w-full rounded-xl border border-[#CBD6DC] bg-white px-3.5 py-2.5 text-sm text-[#082933] focus:border-[#0F4C5C] focus:outline-none"
                />
                <input
                  type="email"
                  value={senderEmail}
                  onChange={(e) => setSenderEmail(e.target.value)}
                  placeholder="Oma sähköpostisi *"
                  className="w-full rounded-xl border border-[#CBD6DC] bg-white px-3.5 py-2.5 text-sm text-[#082933] focus:border-[#0F4C5C] focus:outline-none"
                />
              </div>

              {/* Recipient */}
              <div className="space-y-3 rounded-xl bg-[#EFF8F6] p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#136F63]">
                  Osapuoli 2 · Vastaanottaja
                </p>
                <input
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Vastaanottajan nimi *"
                  className="w-full rounded-xl border border-[#BFE0DA] bg-white px-3.5 py-2.5 text-sm text-[#082933] focus:border-[#136F63] focus:outline-none"
                />
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="Vastaanottajan sähköposti *"
                  className="w-full rounded-xl border border-[#BFE0DA] bg-white px-3.5 py-2.5 text-sm text-[#082933] focus:border-[#136F63] focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E1E7EA] p-3 text-xs">
                <input
                  type="checkbox"
                  checked={senderSignsNow}
                  onChange={(e) => setSenderSignsNow(e.target.checked)}
                  className="mt-0.5 rounded accent-[#0F4C5C]"
                />
                <span>
                  <strong className="block text-[#082933]">Allekirjoitan oman osuuteni jo nyt</strong>
                  <span className="text-[#5A6E77]">
                    Jos poistat valinnan, saat linkin allekirjoittaa sitten kun vastaanottaja on allekirjoittanut.
                  </span>
                </span>
              </label>

              <button
                type="button"
                disabled={!canGoStep2}
                onClick={() => {
                  setStep(2);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F4C5C] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#082933] disabled:cursor-not-allowed disabled:opacity-45"
              >
                Jatka asettamaan allekirjoituskohdat
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Place Signatures & Recipient Fields */}
      {step === 2 && loadedPdf && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <aside className="space-y-4 lg:col-span-4 lg:sticky lg:top-20 lg:self-start">
            <div className="rounded-2xl border border-[#DCE4E8] bg-white p-5 shadow-sm space-y-5">
              <div>
                <h2 className="font-display text-base font-bold text-[#082933]">{title}</h2>
                <p className="mt-0.5 text-xs text-[#5A6E77]">
                  Vastaanottaja: {recipientName} ({recipientEmail})
                </p>
              </div>

              {/* Sender tools */}
              {senderSignsNow && (
                <div className="space-y-2.5 border-t border-[#EDF1F3] pt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#0F4C5C]">
                    Oma allekirjoituksesi
                  </p>
                  <button
                    type="button"
                    onClick={() => setSigModalOpen(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#0F4C5C]/30 bg-[#EFF5F7] px-3.5 py-2.5 text-xs font-semibold text-[#0F4C5C] transition-colors hover:bg-[#E1EEF2]"
                  >
                    <PenTool className="h-4 w-4" />
                    {senderSigResult ? 'Vaihda oma allekirjoitus' : 'Lisää oma allekirjoitus'}
                  </button>
                  {senderSigResult && (
                    <div className="flex items-center justify-center rounded-lg border border-[#E2E8EB] bg-[#FCFDFE] p-2">
                      <img src={senderSigResult.dataUrl} alt="Oma allekirjoitus" className="max-h-12 object-contain" />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => addField('SENDER', 'date', formatTodayFi())}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-[#DCE4E8] px-2.5 py-2 text-xs font-medium text-[#3A505A] hover:bg-[#F3F6F8]"
                    >
                      <Calendar className="h-3.5 w-3.5" />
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
                          x: 0.1,
                          y: 0.65,
                          width: 0.28,
                          height: 0.044,
                          value: senderName,
                          isNew: true,
                        };
                        setFields((prev) => [...prev, next]);
                        setSelectedFieldId(id);
                        setTextEditingId(id);
                        setTextValue(senderName);
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-[#DCE4E8] px-2.5 py-2 text-xs font-medium text-[#3A505A] hover:bg-[#F3F6F8]"
                    >
                      <TypeIcon className="h-3.5 w-3.5" />
                      Oma nimi
                    </button>
                  </div>
                </div>
              )}

              {/* Recipient placeholder tools */}
              <div className="space-y-2.5 border-t border-[#EDF1F3] pt-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#136F63]">
                  Merkitse vastaanottajalle (valinnainen)
                </p>
                <p className="text-[11px] leading-relaxed text-[#5A6E77]">
                  Voit merkitä kohdat valmiiksi, niin vastaanottaja näkee heti mihin allekirjoittaa.
                  Hän voi myös lisätä allekirjoituksensa vapaasti.
                </p>
                <button
                  type="button"
                  onClick={() => addField('RECIPIENT', 'signature')}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#136F63] bg-[#E8F6F3] px-3.5 py-2.5 text-xs font-semibold text-[#0F6155] transition-colors hover:bg-[#D8F0EA]"
                >
                  <UserPlus className="h-4 w-4" />
                  Vastaanottajan allekirjoituskohta
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => addField('RECIPIENT', 'date')}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-[#BFE0DA] bg-[#F4FBF9] px-2.5 py-2 text-xs font-medium text-[#0F6155] hover:bg-[#E6F6F2]"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    Päivämäärä
                  </button>
                  <button
                    type="button"
                    onClick={() => addField('RECIPIENT', 'text')}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-[#BFE0DA] bg-[#F4FBF9] px-2.5 py-2 text-xs font-medium text-[#0F6155] hover:bg-[#E6F6F2]"
                  >
                    <TypeIcon className="h-3.5 w-3.5" />
                    Tekstikenttä
                  </button>
                </div>
              </div>

              {textEditingId && (
                <div className="rounded-xl border border-[#0F4C5C]/25 bg-[#F2F8FA] p-3">
                  <label className="mb-1 block text-xs font-semibold text-[#0F4C5C]">Muokkaa tekstiä</label>
                  <input
                    type="text"
                    value={textValue}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTextValue(val);
                      setFields((prev) =>
                        prev.map((f) => (f.id === textEditingId ? { ...f, value: val } : f))
                      );
                    }}
                    className="w-full rounded-lg border border-[#CBD6DC] bg-white px-3 py-1.5 text-xs focus:border-[#0F4C5C] focus:outline-none"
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

              {submitError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                  {submitError}
                </div>
              )}

              <div className="space-y-2 border-t border-[#EDF1F3] pt-4">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmit()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#136F63] px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#0E594F] disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  {submitting ? 'Lähetetään kutsua…' : 'Lähetä allekirjoituskutsu'}
                </button>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="w-full rounded-xl py-2 text-xs font-semibold text-[#5A6E77] hover:bg-[#F3F6F8] hover:text-[#082933]"
                >
                  ← Muokkaa tietoja
                </button>
              </div>
            </div>
          </aside>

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
              }}
              onFieldActivate={(field) => {
                if (field.signerRole === 'SENDER' && field.type === 'signature') {
                  setSigModalOpen(true);
                } else if (field.signerRole === 'SENDER' && (field.type === 'text' || field.type === 'date')) {
                  setTextEditingId(field.id);
                  setTextValue(field.value ?? '');
                }
              }}
              editableRole="ALL"
              pageRefs={pageRefs}
            />
          </div>
        </div>
      )}

      {/* STEP 3: Done! */}
      {step === 3 && result && (
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="rounded-3xl border border-[#DCE4E8] bg-white p-7 text-center shadow-sm sm:p-10">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E6F6F2] text-[#136F63]">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <h2 className="mt-4 font-display text-2xl font-bold text-[#082933]">
              Asiakirja luotu ja kutsu valmis!
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-[#4E636D]">
              <strong>"{result.document.title}"</strong> odottaa nyt vastaanottajan{' '}
              <strong>{recipientName}</strong> ({recipientEmail}) allekirjoitusta. Kun molemmat ovat
              allekirjoittaneet, lopullinen PDF lähetetään automaattisesti molemmille.
            </p>

            {!result.smtpConfigured && (
              <div className="mx-auto mt-5 flex max-w-xl items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-bold">SMTP-sähköpostipalvelinta ei ole vielä määritetty</p>
                  <p className="mt-1 leading-relaxed">
                    Voit testata allekirjoituksen heti kopioimalla ja avaamalla alla olevan
                    vastaanottajan linkin. Tuotannossa (allekirjoitus.sido.fi) lisää SMTP-tiedot
                    <code className="mx-1 rounded bg-amber-100 px-1">.env</code>-tiedostoon, jotta
                    kutsut ja valmiit PDF:t lähtevät sähköpostitse automaattisesti.
                  </p>
                </div>
              </div>
            )}

            {result.smtpConfigured && (
              <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full bg-[#E6F6F2] px-4 py-1.5 text-xs font-semibold text-[#0F6155]">
                <Mail className="h-4 w-4" />
                Sähköpostikutsu lähetetty osoitteeseen {recipientEmail}
              </div>
            )}
          </div>

          {/* Link cards */}
          <div className="space-y-3 rounded-2xl border border-[#DCE4E8] bg-white p-6 shadow-sm">
            <h3 className="font-display text-base font-bold text-[#082933]">Asiakirjan linkit</h3>

            <LinkCopyRow
              keyId="recipient"
              label={`Vastaanottajan allekirjoituslinkki (${recipientName})`}
              url={result.recipientSignUrl}
              copiedKey={copiedKey}
              onCopy={copyText}
              onOpen={() => onNavigate(new URL(result.recipientSignUrl).pathname)}
              highlight
            />

            <LinkCopyRow
              keyId="manage"
              label="Sinun seurantasivusi (tila, muistutus, lataus ja poisto)"
              url={result.manageUrl}
              copiedKey={copiedKey}
              onCopy={copyText}
              onOpen={() => onNavigate(`/status/${result.manageToken}`)}
            />

            {!senderSignsNow && (
              <LinkCopyRow
                keyId="senderSign"
                label="Oma allekirjoituslinkkisi"
                url={result.senderSignUrl}
                copiedKey={copiedKey}
                onCopy={copyText}
                onOpen={() => onNavigate(new URL(result.senderSignUrl).pathname)}
              />
            )}

            <div className="flex flex-wrap justify-between gap-3 border-t border-[#EDF1F3] pt-4">
              <button
                type="button"
                onClick={() => onNavigate(`/status/${result.manageToken}`)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C5C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#082933]"
              >
                Avaa seurantasivu
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setFile(null);
                  setLoadedPdf(null);
                  setFields([]);
                  setSenderSigResult(null);
                  setResult(null);
                  setTitle('');
                  setMessage('');
                }}
                className="rounded-xl border border-[#CBD6DC] px-4 py-2.5 text-sm font-semibold text-[#3A505A] hover:bg-[#F3F6F8]"
              >
                Lähetä toinen asiakirja
              </button>
            </div>
          </div>
        </div>
      )}

      <SignatureModal
        open={sigModalOpen}
        onClose={() => setSigModalOpen(false)}
        onConfirm={handleSenderSigConfirm}
        defaultName={senderName}
        title="Oma allekirjoituksesi"
      />
    </div>
  );
}

function LinkCopyRow({
  keyId,
  label,
  url,
  copiedKey,
  onCopy,
  onOpen,
  highlight,
}: {
  keyId: string;
  label: string;
  url: string;
  copiedKey: string | null;
  onCopy: (key: string, val: string) => void;
  onOpen: () => void;
  highlight?: boolean;
}) {
  const isCopied = copiedKey === keyId;
  return (
    <div
      className={`rounded-xl border p-3.5 ${
        highlight ? 'border-[#136F63]/30 bg-[#F2FBF8]' : 'border-[#E1E7EA] bg-[#F8FAFB]'
      }`}
    >
      <p className="mb-1.5 text-xs font-semibold text-[#3A505A]">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          readOnly
          value={url}
          className="min-w-[200px] flex-1 rounded-lg border border-[#DCE4E8] bg-white px-3 py-2 font-mono text-xs text-[#082933]"
        />
        <button
          type="button"
          onClick={() => onCopy(keyId, url)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD6DC] bg-white px-3 py-2 text-xs font-semibold text-[#082933] hover:bg-[#EFF4F6]"
        >
          {isCopied ? <Check className="h-3.5 w-3.5 text-[#136F63]" /> : <Copy className="h-3.5 w-3.5" />}
          {isCopied ? 'Kopioitu' : 'Kopioi'}
        </button>
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex items-center gap-1 rounded-lg bg-[#0F4C5C] px-3 py-2 text-xs font-semibold text-white hover:bg-[#082933]"
        >
          Avaa
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
