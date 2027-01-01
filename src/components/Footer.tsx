import { Lock, ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-[#E1E7EA] bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-xs text-[#5A6E77] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-semibold text-[#082933]">
            <span>Sido Allekirjoitus</span>
            <span className="text-[#9AB0B8]">·</span>
            <span className="font-normal text-[#5A6E77]">allekirjoitus.sido.fi</span>
          </div>
          <p className="max-w-xl leading-relaxed">
            Kevyt sähköinen allekirjoitus (SES) arjen sopimuksiin ja asiakirjoihin. Jokainen lähetetty
            asiakirja saa yksilölliset linkit ja lopullisen PDF-allekirjoitustodistuksen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[#475D67]">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-[#136F63]" />
            Yksityiset kertakäyttölinkit
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#136F63]" />
            SHA-256 eheystarkistus
          </span>
        </div>
      </div>
    </footer>
  );
}
