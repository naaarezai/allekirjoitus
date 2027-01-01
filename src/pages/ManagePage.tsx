import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { DocumentStatusBadge, SignerStatusBadge } from '../components/StatusBadge';
import { deleteManagedDocument, fetchManageView, sendReminder } from '../lib/api';
import { removeRecentDoc } from '../lib/localDocs';
import { formatDateTimeFi, formatFileSize } from '../lib/signatureUtils';
import type { ManageViewResponse } from '../types';

interface ManagePageProps {
  manageToken: string;
  onNavigate: (path: string) => void;
}

export function ManagePage({ manageToken, onNavigate }: ManagePageProps) {
  const [data, setData] = useState<ManageViewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [reminding, setReminding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchManageView(manageToken);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Asiakirjan tietojen haku epäonnistui.');
    } finally {
      setLoading(false);
    }
  }, [manageToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleRemind = async (email?: string) => {
    setReminding(true);
    setNotice(null);
    try {
      const res = await sendReminder(manageToken, email);
      setNotice(
        res.emailResult.delivered
          ? `Muistutus lähetettiin osoitteeseen ${res.emailResult.to}.`
          : 'SMTP ei ole käytössä. Voit kopioida vastaanottajan allekirjoituslinkin alta.'
      );
      await load();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Muistutuksen lähetys epäonnistui.');
    } finally {
      setReminding(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteManagedDocument(manageToken);
      removeRecentDoc(manageToken);
      onNavigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Poisto epäonnistui.');
      setDeleting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-20 text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#DCE4E8] border-t-[#0F4C5C]" />
        <p className="mt-4 text-sm text-[#5A6E77]">Ladataan asiakirjan tilaa…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-[#DCE4E8] bg-white p-8 shadow-sm">
          <AlertTriangle className="mx-auto h-12 w-12 text-amber-500" />
          <h1 className="mt-4 font-display text-xl font-bold text-[#082933]">Asiakirjaa ei löytynyt</h1>
          <p className="mt-2 text-sm text-[#5A6E77]">{error ?? 'Seurantalinkki ei ole enää voimassa.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="mt-6 rounded-xl bg-[#0F4C5C] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Takaisin etusivulle
          </button>
        </div>
      </div>
    );
  }

  const { document: doc, signers, events } = data;
  const isCompleted = doc.status === 'COMPLETED';
  const hasPending = signers.some((s) => s.status === 'PENDING') && doc.status === 'PENDING';

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#5A6E77] hover:text-[#082933]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Takaisin etusivulle
          </button>
          <h1 className="font-display text-2xl font-bold text-[#082933] sm:text-3xl">{doc.title}</h1>
          <p className="mt-1 text-xs text-[#5A6E77]">
            {doc.originalFilename} · {doc.pageCount} sivua · {formatFileSize(doc.fileSize)} · Luotu{' '}
            {formatDateTimeFi(doc.createdAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DocumentStatusBadge status={doc.status} />
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD6DC] bg-white px-3 py-1.5 text-xs font-semibold text-[#3A505A] hover:bg-[#F3F6F8]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Päivitä
          </button>
        </div>
      </div>

      {/* Primary actions */}
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-[#DCE4E8] bg-white p-5 shadow-sm">
        {isCompleted && data.signedPdfUrl ? (
          <a
            href={data.signedPdfUrl}
            className="inline-flex items-center gap-2 rounded-xl bg-[#136F63] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#0E594F]"
          >
            <Download className="h-4 w-4" />
            Lataa allekirjoitettu PDF
          </a>
        ) : (
          <a
            href={data.originalPdfUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C5C] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#082933]"
          >
            <FileText className="h-4 w-4" />
            Avaa alkuperäinen PDF
          </a>
        )}

        {hasPending && (
          <button
            type="button"
            disabled={reminding}
            onClick={() => void handleRemind()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#CBD6DC] bg-white px-4 py-2.5 text-sm font-semibold text-[#082933] hover:bg-[#F3F6F8] disabled:opacity-50"
          >
            <BellRing className="h-4 w-4 text-[#0F4C5C]" />
            {reminding ? 'Lähetetään…' : 'Lähetä muistutus'}
          </button>
        )}

        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-50"
        >
          <Trash2 className="h-4 w-4" />
          Poista pysyvästi
        </button>
      </div>

      {notice && (
        <div className="mb-6 rounded-xl border border-[#0F4C5C]/20 bg-[#EFF5F7] px-4 py-3 text-xs font-medium text-[#082933]">
          {notice}
        </div>
      )}

      {!data.smtpConfigured && (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            SMTP-sähköpostiasetuksia ei ole vielä määritetty. Jaa allekirjoituslinkit alla olevilla
            kopiointipainikkeilla tai määritä SMTP palvelimen <code>.env</code>-tiedostossa.
          </span>
        </div>
      )}

      {/* Signers cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {signers.map((signer) => (
          <div key={signer.id} className="rounded-2xl border border-[#DCE4E8] bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6A7F88]">
                  {signer.role === 'SENDER' ? 'Osapuoli 1 · Lähettäjä' : 'Osapuoli 2 · Vastaanottaja'}
                </p>
                <h2 className="mt-1 font-display text-lg font-bold text-[#082933]">{signer.name}</h2>
                <p className="text-xs text-[#5A6E77]">{signer.email}</p>
              </div>
              <SignerStatusBadge status={signer.status} />
            </div>

            {signer.signedAt && (
              <p className="mt-3 text-xs text-[#0F6155]">
                Allekirjoitettu: <strong>{formatDateTimeFi(signer.signedAt)}</strong>
              </p>
            )}

            {signer.declinedAt && (
              <p className="mt-3 text-xs text-red-700">
                Hylätty: {formatDateTimeFi(signer.declinedAt)}
                {signer.declineReason ? ` — "${signer.declineReason}"` : ''}
              </p>
            )}

            {signer.signUrl && signer.status === 'PENDING' && doc.status === 'PENDING' && (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy(signer.id, signer.signUrl!)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD6DC] bg-white px-3 py-1.5 text-xs font-semibold text-[#082933] hover:bg-[#F3F6F8]"
                >
                  {copiedId === signer.id ? (
                    <Check className="h-3.5 w-3.5 text-[#136F63]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedId === signer.id ? 'Linkki kopioitu' : 'Kopioi linkki'}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(new URL(signer.signUrl!).pathname)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0F4C5C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#082933]"
                >
                  Avaa allekirjoitusnäkymä
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Integrity + Audit log */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#DCE4E8] bg-white p-5 shadow-sm lg:col-span-7">
          <h3 className="mb-4 font-display text-base font-bold text-[#082933]">Tapahtumaloki</h3>
          <ol className="space-y-3 border-l-2 border-[#E1E7EA] pl-4">
            {events.map((ev) => (
              <li key={ev.id} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#0F4C5C] ring-4 ring-white" />
                <p className="text-xs font-semibold text-[#082933]">{ev.details ?? ev.eventType}</p>
                <p className="text-[11px] text-[#6A7F88]">
                  {formatDateTimeFi(ev.createdAt)}
                  {ev.actorName ? ` · ${ev.actorName}` : ''}
                </p>
              </li>
            ))}
          </ol>
        </div>

        <div className="rounded-2xl border border-[#DCE4E8] bg-white p-5 shadow-sm lg:col-span-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#136F63]" />
            <h3 className="font-display text-base font-bold text-[#082933]">Eheystiedot (SHA-256)</h3>
          </div>
          <div className="text-xs">
            <p className="font-semibold text-[#475D67]">Alkuperäinen PDF</p>
            <code className="mt-1 block break-all rounded-lg bg-[#F4F7F8] p-2 font-mono text-[10px] text-[#102027]">
              {doc.originalSha256}
            </code>
          </div>
          {doc.finalSha256 && (
            <div className="text-xs">
              <p className="font-semibold text-[#475D67]">Allekirjoitettu PDF + todistus</p>
              <code className="mt-1 block break-all rounded-lg bg-[#EBF7F4] p-2 font-mono text-[10px] text-[#0F6155]">
                {doc.finalSha256}
              </code>
            </div>
          )}
          <div className="text-[11px] text-[#6A7F88]">
            Voimassaolo päättyy: {formatDateTimeFi(doc.expiresAt)}
          </div>
        </div>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#082933]/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE4E8] bg-white p-6 shadow-2xl">
            <h3 className="font-display text-lg font-bold text-[#082933]">Poistetaanko asiakirja?</h3>
            <p className="mt-2 text-sm text-[#4E636D]">
              Asiakirja, PDF-tiedostot ja kaikki allekirjoituslinkit poistetaan palvelimelta
              pysyvästi. Tätä ei voi perua.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-xl px-4 py-2 text-sm font-semibold text-[#475D67] hover:bg-[#F2F6F7]"
              >
                Peruuta
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? 'Poistetaan…' : 'Poista pysyvästi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
