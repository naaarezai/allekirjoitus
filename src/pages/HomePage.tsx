import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSignature,
  MailCheck,
  PenLine,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Dropzone } from '../components/Dropzone';
import { getRecentDocs, removeRecentDoc } from '../lib/localDocs';
import { formatDateTimeFi } from '../lib/signatureUtils';
import type { LocalRecentDoc } from '../types';

interface HomePageProps {
  onNavigate: (path: string, initialFile?: File) => void;
  maxPdfMb: number;
}

export function HomePage({ onNavigate, maxPdfMb }: HomePageProps) {
  const [recentDocs, setRecentDocs] = useState<LocalRecentDoc[]>([]);

  useEffect(() => {
    setRecentDocs(getRecentDocs());
  }, []);

  const handleRemoveRecent = (manageToken: string) => {
    removeRecentDoc(manageToken);
    setRecentDocs(getRecentDocs());
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16">
      {/* Hero */}
      <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#E6F4F2] px-3.5 py-1 text-xs font-semibold text-[#0F6155] ring-1 ring-[#136F63]/15">
            <ShieldCheck className="h-3.5 w-3.5" />
            Helppo ja siisti PDF-allekirjoitus · allekirjoitus.sido.fi
          </div>

          <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-[#082933] sm:text-5xl sm:leading-[1.12]">
            Allekirjoita PDF heti tai lähetä toiselle osapuolelle
          </h1>

          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#475D67] sm:text-lg">
            Piirrä, kirjoita tai liitä allekirjoituksesi suoraan asiakirjaan. Voit ladata valmiin
            tiedoston heti itsellesi tai lähettää kutsun sähköpostilla — kun molemmat ovat
            allekirjoittaneet, lopullinen PDF lähetetään automaattisesti molemmille.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/laheta')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C5C] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#082933]"
            >
              <Send className="h-4 w-4" />
              Lähetä allekirjoitettavaksi
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/allekirjoita')}
              className="inline-flex items-center gap-2 rounded-xl border border-[#CBD6DC] bg-white px-6 py-3.5 text-sm font-semibold text-[#082933] transition-colors hover:border-[#0F4C5C] hover:bg-[#F7FAFB]"
            >
              <PenLine className="h-4 w-4 text-[#0F4C5C]" />
              Allekirjoita ja lataa itse
            </button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-3xl border border-[#DCE4E8] bg-white p-5 shadow-sm">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#5A6E77]">
              Aloita nopeasti
            </p>
            <Dropzone
              maxMb={maxPdfMb}
              title="Pudota PDF-tiedosto tähän"
              subtitle="Avaa heti allekirjoitettavaksi tai lähetettäväksi"
              onFileSelected={(file) => onNavigate('/laheta', file)}
            />
            <div className="mt-4 flex items-center justify-between text-xs text-[#5A6E77]">
              <span>Haluatko vain allekirjoittaa itse?</span>
              <button
                type="button"
                onClick={() => onNavigate('/allekirjoita')}
                className="font-semibold text-[#0F4C5C] hover:underline"
              >
                Pikavalinta →
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Two modes cards */}
      <section className="mt-14 grid grid-cols-1 gap-5 md:grid-cols-2">
        <div
          onClick={() => onNavigate('/allekirjoita')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && onNavigate('/allekirjoita')}
          className="group cursor-pointer rounded-2xl border border-[#DCE4E8] bg-white p-6 transition-all hover:border-[#0F4C5C] hover:shadow-md"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#ECF3F5] text-[#0F4C5C] transition-colors group-hover:bg-[#0F4C5C] group-hover:text-white">
            <PenLine className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-[#082933]">
            Allekirjoita ja lataa
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#4E636D]">
            Nopein tapa yksittäiseen allekirjoitukseen. Tiedosto käsitellään suoraan selaimessasi,
            eikä se lähde laitteeltasi mihinkään.
          </p>
          <ul className="mt-4 space-y-1.5 text-xs font-medium text-[#3A505A]">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#136F63]" />
              Piirrä, kirjoita tai liitä kuva-allekirjoitus
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#136F63]" />
              Lisää päivämäärä, nimikirjaimet tai tekstiä
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#136F63]" />
              Lataa valmis PDF heti ilman odottelua
            </li>
          </ul>
          <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F4C5C] group-hover:gap-2.5 transition-all">
            Avaa pikakirjoitus <ArrowRight className="h-4 w-4" />
          </span>
        </div>

        <div
          onClick={() => onNavigate('/laheta')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && onNavigate('/laheta')}
          className="group cursor-pointer rounded-2xl border border-[#DCE4E8] bg-white p-6 transition-all hover:border-[#136F63] hover:shadow-md"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E6F6F2] text-[#136F63] transition-colors group-hover:bg-[#136F63] group-hover:text-white">
            <MailCheck className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-[#082933]">
            Lähetä kutsu toiselle osapuolelle
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#4E636D]">
            Lataa PDF ja lähetä henkilökohtainen allekirjoituslinkki sähköpostitse. Kun molemmat
            ovat allekirjoittaneet, valmis PDF todistuksineen lähtee molemmille.
          </p>
          <ul className="mt-4 space-y-1.5 text-xs font-medium text-[#3A505A]">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#136F63]" />
              Voit allekirjoittaa itse heti tai myöhemmin
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#136F63]" />
              Merkitse vastaanottajalle allekirjoituskohdat valmiiksi
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#136F63]" />
              Automaattinen sähköposti ja allekirjoitustodistus
            </li>
          </ul>
          <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#136F63] group-hover:gap-2.5 transition-all">
            Lähetä asiakirja <ArrowRight className="h-4 w-4" />
          </span>
        </div>
      </section>

      {/* How it works */}
      <section className="mt-16 rounded-3xl border border-[#DCE4E8] bg-white p-6 sm:p-10">
        <div className="max-w-xl">
          <h2 className="font-display text-2xl font-bold text-[#082933]">
            Näin molempien osapuolten allekirjoitus toimii
          </h2>
          <p className="mt-2 text-sm text-[#5A6E77]">
            Ei tunnusten luomista eikä asennuksia — toimii tietokoneella ja puhelimella.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          {[
            {
              step: '1',
              title: 'Lataa PDF ja lähetä kutsu',
              desc: 'Syötä molempien sähköpostiosoitteet. Voit halutessasi allekirjoittaa oman osuutesi heti ja merkitä toisen osapuolen allekirjoituskohdan.',
            },
            {
              step: '2',
              title: 'Toinen osapuoli allekirjoittaa',
              desc: 'Vastaanottaja avaa saamansa linkin, lukee PDF:n sekä piirtää, kirjoittaa tai liittää allekirjoituksensa suoraan asiakirjaan.',
            },
            {
              step: '3',
              title: 'Valmis PDF molemmille',
              desc: 'Heti kun molemmat ovat allekirjoittaneet, järjestelmä liittää allekirjoitustodistuksen ja lähettää valmiin PDF:n molempien sähköpostiin.',
            },
          ].map((item) => (
            <div key={item.step} className="relative rounded-2xl bg-[#F6F9FA] p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F4C5C] text-sm font-bold text-white">
                {item.step}
              </span>
              <h3 className="mt-3 font-display text-base font-bold text-[#082933]">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4E636D]">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Local recent docs list (only stored in this browser) */}
      {recentDocs.length > 0 && (
        <section className="mt-12 rounded-2xl border border-[#DCE4E8] bg-white p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#0F4C5C]" />
              <h2 className="font-display text-base font-bold text-[#082933]">
                Omat viimeisimmät lähetykset (tällä selaimella)
              </h2>
            </div>
            <span className="text-[11px] text-[#6A7F88]">Näkyy vain sinun selaimessasi</span>
          </div>

          <div className="divide-y divide-[#EDF1F3]">
            {recentDocs.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <FileSignature className="h-5 w-5 shrink-0 text-[#0F4C5C]" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#082933]">{doc.title}</p>
                    <p className="truncate text-xs text-[#5A6E77]">
                      Vastaanottaja: {doc.recipientName} ({doc.recipientEmail}) ·{' '}
                      {formatDateTimeFi(doc.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/status/${doc.manageToken}`)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#EFF5F7] px-3 py-1.5 text-xs font-semibold text-[#0F4C5C] hover:bg-[#DFECEF]"
                  >
                    Avaa seuranta
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveRecent(doc.manageToken)}
                    title="Poista pikavalinnasta"
                    className="rounded-lg p-1.5 text-[#7A8F98] hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
