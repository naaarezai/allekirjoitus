import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  Mail,
  PenTool,
  Type as TypeIcon,
  XCircle,
} from 'lucide-react';
import { PdfWorkspace } from '../components/PdfWorkspace';
import { SignatureModal } from '../components/SignatureModal';
import { DocumentStatusBadge, SignerStatusBadge } from '../components/StatusBadge';
import { declineDocument, fetchSignView, submitSignature } from '../lib/api';
import { loadPdfFromBytes, type LoadedPdf } from '../lib/pdfUtils';
import { formatDateTimeFi, formatTodayFi } from '../lib/signatureUtils';
import type { OverlayField, SignatureResult, SignViewResponse } from '../types';

interface SignPageProps {
  token: string;
  onNavigate: (path: string) => void;
}

export function SignPage({ token, onNavigate }: SignPageProps) {
  const [view, setView] = useState<SignViewResponse | null>(null);
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdf | null>(null);
  const [fields, setFields] = useState<OverlayField[]>([]);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sigResult, setSigResult] = useState<SignatureResult | null>(null);
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [activeFieldForSig, setActiveFieldForSig] = useState<string | null>(null);

  const [textEditingId, setTextEditingId] = useState<string | null>(null);
  const [textValue, setTextValue] = useState('');

  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [doneState, setDoneState] = useState<{
    completed: boolean;
    signedPdfUrl: string | null;
    emailsDelivered: boolean;
  } | null>(null);

  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [declining, setDeclining] = useState(false);

  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchSignView(token)
      .then(async (data) => {
        if (!active) return;
        setView(data);
        setFields(
          data.fields.map((f) => ({
            id: f.id,
            signerRole: f.signerRole,
            type: f.type,
            page: f.page,
            x: f.x,
            y: f.y,
            width: f.width,
            height: f.height,
            label: f.label,
            value: f.value,
            required: f.required,
          }))
        );

        const pdfRes = await fetch(
          data.document.status === 'COMPLETED' && data.signedPdfUrl
            ? `${data.pdfUrl}?variant=signed`
            : data.pdfUrl
        );
        if (!pdfRes.ok) throw new Error('PDF-tiedoston lataus epäonnistui.');
        const bytes = new Uint8Array(await pdfRes.arrayBuffer());
        const loaded = await loadPdfFromBytes(bytes);
        if (active) setLoadedPdf(loaded);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Asiakirjan lataus epäonnistui.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-20 text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#DCE4E8] border-t-[#0F4C5C]" />
        <p className="mt-4 text-sm font-medium text-[#5A6E77]">Avataan asiakirjaa…</p>
      </div>
    );
  }

  if (error || !view || !loadedPdf) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-[#DCE4E8] bg-white p-8 shadow-sm">
          <AlertTriangle className="mx-auto h-12 w-12 text-amber-500" />
          <h1 className="mt-4 font-display text-xl font-bold text-[#082933]">Linkki ei ole käytettävissä</h1>
          <p className="mt-2 text-sm text-[#5A6E77]">{error ?? 'Asiakirjaa ei löytynyt.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="mt-6 rounded-xl bg-[#0F4C5C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#082933]"
          >
            Siirry etusivulle
          </button>
        </div>
      </div>
    );
  }

  const myRole = view.signer.role;
  const alreadySigned = view.signer.status === 'SIGNED';
  const isCompleted = view.document.status === 'COMPLETED' || Boolean(doneState?.completed);
  const isBlocked = view.document.status === 'DECLINED' || view.document.status === 'EXPIRED';

  const myUnsignedFields = fields.filter((f) => f.signerRole === myRole && !f.value);
  const hasAnyMySignature =
    Boolean(sigResult) ||
    fields.some((f) => f.signerRole === myRole && f.type === 'signature' && Boolean(f.value));

  const scrollToNextField = () => {
    const next = myUnsignedFields[0];
    if (!next) return;
    setSelectedFieldId(next.id);
    const el = pageRefs.current[next.page];
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSigConfirm = (res: SignatureResult) => {
    setSigResult(res);
    setSubmitError(null);

    if (activeFieldForSig) {
      setFields((prev) => prev.map((f) => (f.id === activeFieldForSig ? { ...f, value: res.dataUrl } : f)));
      setActiveFieldForSig(null);
      return;
    }

    // Fill any empty pre-placed signature boxes belonging to this signer
    const emptySigBoxes = fields.filter((f) => f.signerRole === myRole && f.type === 'signature' && !f.value);
    if (emptySigBoxes.length > 0) {
      const targetId = emptySigBoxes[0].id;
      setFields((prev) => prev.map((f) => (f.id === targetId ? { ...f, value: res.dataUrl } : f)));
      setSelectedFieldId(targetId);
      return;
    }

    // Otherwise place a new draggable signature freely onto the last page
    const id = crypto.randomUUID();
    const newField: OverlayField = {
      id,
      signerRole: myRole,
      type: 'signature',
      page: loadedPdf.pageCount,
      x: myRole === 'SENDER' ? 0.1 : 0.56,
      y: 0.74,
      width: 0.28,
      height: 0.085,
      value: res.dataUrl,
      isNew: true,
    };
    setFields((prev) => [...prev, newField]);
    setSelectedFieldId(id);
    pageRefs.current[loadedPdf.pageCount]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const addExtraField = (type: 'date' | 'text', value: string) => {
    const id = crypto.randomUUID();
    const newField: OverlayField = {
      id,
      signerRole: myRole,
      type,
      page: loadedPdf.pageCount,
      x: myRole === 'SENDER' ? 0.1 : 0.56,
      y: type === 'date' ? 0.67 : 0.61,
      width: type === 'date' ? 0.18 : 0.28,
      height: 0.044,
      value,
      isNew: true,
    };
    setFields((prev) => [...prev, newField]);
    setSelectedFieldId(id);
    if (type === 'text') {
      setTextEditingId(id);
      setTextValue(value);
    }
  };

  const handleFieldActivate = (field: OverlayField) => {
    if (alreadySigned || isBlocked || isCompleted) return;
    if (field.signerRole !== myRole && !field.isNew) return;

    if (field.type === 'signature' || field.type === 'initials') {
      if (sigResult && !field.value) {
        // One-click reuse if signer already drew/typed their signature
        setFields((prev) => prev.map((f) => (f.id === field.id ? { ...f, value: sigResult.dataUrl } : f)));
      } else {
        setActiveFieldForSig(field.id);
        setSigModalOpen(true);
      }
    } else if (field.type === 'date') {
      const today = field.value || formatTodayFi();
      setFields((prev) => prev.map((f) => (f.id === field.id ? { ...f, value: today } : f)));
      setTextEditingId(field.id);
      setTextValue(today);
    } else {
      setTextEditingId(field.id);
      setTextValue(field.value ?? '');
    }
  };

  const handleSubmit = async () => {
    setSubmitError(null);

    let effectiveSig = sigResult;
    if (!effectiveSig) {
      const fromField = fields.find((f) => f.signerRole === myRole && f.type === 'signature' && f.value);
      if (fromField?.value) {
        effectiveSig = { dataUrl: fromField.value, method: 'draw' };
      }
    }

    if (!effectiveSig) {
      setSubmitError('Lisää ensin allekirjoituksesi.');
      return;
    }

    if (!consent) {
      setSubmitError('Vahvista allekirjoituksesi ruksaamalla hyväksyntäruutu.');
      return;
    }

    setSubmitting(true);
    try {
      const existingValues = fields
        .filter((f) => !f.isNew && f.signerRole === myRole && f.value)
        .map((f) => ({ id: f.id, value: f.value! }));

      const extraFields = fields
        .filter((f) => f.isNew && f.value)
        .map((f) => ({
          type: f.type,
          page: f.page,
          x: f.x,
          y: f.y,
          width: f.width,
          height: f.height,
          value: f.value!,
          label: f.label ?? null,
        }));

      const res = await submitSignature(token, {
        signatureData: effectiveSig.dataUrl,
        signatureMethod: effectiveSig.method,
        consentAccepted: true,
        fieldValues: existingValues,
        extraFields,
      });

      setDoneState({
        completed: res.completed,
        signedPdfUrl: res.signedPdfUrl,
        emailsDelivered: res.emailResults.some((e) => e.delivered),
      });
      setView((prev) =>
        prev
          ? {
              ...prev,
              document: res.document,
              signer: res.signers.find((s) => s.id === prev.signer.id) ?? prev.signer,
              otherSigners: res.signers.filter((s) => s.id !== prev.signer.id),
              signedPdfUrl: res.signedPdfUrl,
            }
          : prev
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Allekirjoituksen tallennus epäonnistui.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecline = async () => {
    setDeclining(true);
    try {
      await declineDocument(token, declineReason.trim());
      setView((prev) =>
        prev
          ? {
              ...prev,
              document: { ...prev.document, status: 'DECLINED', declineReason: declineReason.trim() || null },
            }
          : prev
      );
      setDeclineOpen(false);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Hylkäys epäonnistui.');
    } finally {
      setDeclining(false);
    }
  };

  // Completion confirmation banner
  if (doneState || alreadySigned || isCompleted) {
    const finalUrl = doneState?.signedPdfUrl || view.signedPdfUrl;
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="rounded-3xl border border-[#DCE4E8] bg-white p-8 text-center shadow-sm sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E6F6F2] text-[#136F63]">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#082933] sm:text-3xl">
            {isCompleted ? 'Asiakirja on valmis!' : 'Kiitos — allekirjoituksesi on tallennettu'}
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#4E636D]">
            {isCompleted ? (
              <>
                Molemmat osapuolet ovat nyt allekirjoittaneet asiakirjan{' '}
                <strong>"{view.document.title}"</strong>. Valmis PDF ja sähköinen
                allekirjoitustodistus ovat ladattavissa alta.
              </>
            ) : (
              <>
                Olet allekirjoittanut asiakirjan <strong>"{view.document.title}"</strong>. Heti kun
                myös toinen osapuoli on allekirjoittanut, lopullinen PDF lähetetään automaattisesti
                molempien sähköpostiin.
              </>
            )}
          </p>

          {isCompleted && doneState?.emailsDelivered && (
            <div className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full bg-[#E6F6F2] px-4 py-1.5 text-xs font-semibold text-[#0F6155]">
              <Mail className="h-4 w-4" />
              Allekirjoitettu PDF lähetettiin molempien sähköpostiin!
            </div>
          )}

          <div className="mt-6 grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
            {[view.signer, ...view.otherSigners].map((s) => (
              <div key={s.id} className="rounded-xl border border-[#E1E7EA] bg-[#F8FAFB] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#082933]">{s.name}</span>
                  <SignerStatusBadge status={s.status} />
                </div>
                <p className="mt-0.5 text-xs text-[#5A6E77]">{s.email}</p>
                {s.signedAt && (
                  <p className="mt-2 text-[11px] text-[#6A7F88]">
                    Allekirjoitettu: {formatDateTimeFi(s.signedAt)}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            {finalUrl && (
              <a
                href={finalUrl}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C5C] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#082933]"
              >
                <Download className="h-4 w-4" />
                Lataa allekirjoitettu PDF
              </a>
            )}
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="rounded-xl border border-[#CBD6DC] px-5 py-3 text-sm font-semibold text-[#3A505A] hover:bg-[#F3F6F8]"
            >
              Etusivulle
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* Header banner */}
      <div className="mb-6 rounded-2xl border border-[#DCE4E8] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ECF3F5] text-[#0F4C5C]">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-[#082933] sm:text-2xl">
                {view.document.title}
              </h1>
              <p className="mt-0.5 text-xs text-[#5A6E77]">
                Allekirjoittaja: <strong>{view.signer.name}</strong> ({view.signer.email}) ·
                Voimassa {formatDateTimeFi(view.document.expiresAt)} asti
              </p>
            </div>
          </div>
          <DocumentStatusBadge status={view.document.status} />
        </div>

        {view.document.message && (
          <div className="mt-4 rounded-xl border-l-4 border-[#136F63] bg-[#F2FBF8] px-4 py-3 text-sm text-[#1D353C]">
            <span className="font-semibold">Viesti lähettäjältä: </span>
            {view.document.message}
          </div>
        )}

        {isBlocked && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {view.document.status === 'DECLINED'
              ? 'Tämä asiakirja on hylätty, eikä sitä voi enää allekirjoittaa.'
              : 'Tämän asiakirjan allekirjoitusaika on päättynyt.'}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Sidebar actions */}
        <aside className="space-y-4 lg:col-span-4 lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-2xl border border-[#DCE4E8] bg-white p-5 shadow-sm space-y-4">
            <h2 className="font-display text-base font-bold text-[#082933]">
              Allekirjoita asiakirja
            </h2>

            {myUnsignedFields.length > 0 && !isBlocked && (
              <button
                type="button"
                onClick={scrollToNextField}
                className="flex w-full items-center justify-between rounded-xl border border-[#136F63]/30 bg-[#E6F6F2] px-3.5 py-2.5 text-xs font-semibold text-[#0F6155] hover:bg-[#D7F0E9]"
              >
                <span>{myUnsignedFields.length} merkittyä kohtaa odottaa</span>
                <span className="inline-flex items-center gap-1">
                  Siirry <ArrowDownCircle className="h-4 w-4" />
                </span>
              </button>
            )}

            {!isBlocked && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveFieldForSig(null);
                    setSigModalOpen(true);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#0F4C5C]/30 bg-[#EFF5F7] px-4 py-2.5 text-sm font-semibold text-[#0F4C5C] hover:bg-[#DFECEF]"
                >
                  <PenTool className="h-4 w-4" />
                  {sigResult ? 'Vaihda allekirjoitusta' : 'Piirrä, kirjoita tai liitä'}
                </button>

                {sigResult && (
                  <div className="flex items-center justify-center rounded-xl border border-[#E2E8EB] bg-[#FCFDFE] p-3">
                    <img src={sigResult.dataUrl} alt="Oma allekirjoitus" className="max-h-14 object-contain" />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => addExtraField('date', formatTodayFi())}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-[#DCE4E8] px-2.5 py-2 text-xs font-medium text-[#3A505A] hover:bg-[#F3F6F8]"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    Lisää päivämäärä
                  </button>
                  <button
                    type="button"
                    onClick={() => addExtraField('text', view.signer.name)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-[#DCE4E8] px-2.5 py-2 text-xs font-medium text-[#3A505A] hover:bg-[#F3F6F8]"
                  >
                    <TypeIcon className="h-3.5 w-3.5" />
                    Lisää nimi/teksti
                  </button>
                </div>

                {textEditingId && (
                  <div className="rounded-xl border border-[#0F4C5C]/25 bg-[#F2F8FA] p-3">
                    <label className="mb-1 block text-xs font-semibold text-[#0F4C5C]">Muokkaa kenttää</label>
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

                <div className="border-t border-[#EDF1F3] pt-4 space-y-3">
                  <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#3A505A]">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 rounded accent-[#136F63]"
                    />
                    <span>
                      Vahvistan, että tämä on sähköinen allekirjoitukseni ja hyväksyn asiakirjan{' '}
                      <strong>"{view.document.title}"</strong> sisällön.
                    </span>
                  </label>

                  {submitError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {submitError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={submitting || !hasAnyMySignature || !consent}
                    onClick={() => void handleSubmit()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#136F63] px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#0E594F] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {submitting ? 'Tallennetaan…' : 'Allekirjoita ja vahvista'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeclineOpen(true)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium text-[#6A7F88] hover:bg-red-50 hover:text-red-700"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    En allekirjoita (hylkää asiakirja)
                  </button>
                </div>
              </>
            )}

            {/* Parties list */}
            <div className="border-t border-[#EDF1F3] pt-4 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A7F88]">
                Osapuolet
              </p>
              {[view.signer, ...view.otherSigners].map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-[#082933]">{s.name}</span>
                  <SignerStatusBadge status={s.status} />
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* PDF Viewer */}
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
              setFields((prev) => prev.filter((f) => !(f.id === id && f.isNew)));
              if (selectedFieldId === id) setSelectedFieldId(null);
            }}
            onFieldActivate={handleFieldActivate}
            editableRole={myRole}
            highlightRole={isBlocked ? undefined : myRole}
            pageRefs={pageRefs}
          />
        </div>
      </div>

      <SignatureModal
        open={sigModalOpen}
        onClose={() => {
          setSigModalOpen(false);
          setActiveFieldForSig(null);
        }}
        onConfirm={handleSigConfirm}
        defaultName={view.signer.name}
        title="Lisää allekirjoituksesi"
      />

      {declineOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#082933]/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE4E8] bg-white p-6 shadow-2xl">
            <h3 className="font-display text-lg font-bold text-[#082933]">Hylkää asiakirja</h3>
            <p className="mt-1 text-xs text-[#5A6E77]">
              Lähettäjälle ilmoitetaan hylkäyksestä. Voit kirjoittaa lyhyen perustelun halutessasi.
            </p>
            <textarea
              rows={3}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="Perustelu (valinnainen)"
              className="mt-3 w-full rounded-xl border border-[#CBD6DC] px-3.5 py-2.5 text-sm focus:border-red-500 focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeclineOpen(false)}
                className="rounded-xl px-4 py-2 text-sm font-semibold text-[#475D67] hover:bg-[#F2F6F7]"
              >
                Peruuta
              </button>
              <button
                type="button"
                disabled={declining}
                onClick={() => void handleDecline()}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {declining ? 'Hylätään…' : 'Hylkää asiakirja'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
