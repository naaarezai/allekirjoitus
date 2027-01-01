import { PenLine, Send } from 'lucide-react';

interface HeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

export function Header({ currentPath, onNavigate }: HeaderProps) {
  const isSolo = currentPath === '/allekirjoita';
  const isInvite = currentPath === '/laheta';

  return (
    <header className="sticky top-0 z-30 border-b border-[#E1E7EA] bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="group flex items-center gap-2.5 text-left focus:outline-none"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F4C5C] shadow-sm transition-transform group-hover:scale-105">
            <svg viewBox="0 0 64 64" className="h-6 w-6" fill="none" aria-hidden="true">
              <path
                d="M16 44C21 37 26.5 21 31 17C34.5 14 36 18 33.5 23C30 29.5 23.5 36 24.5 39C25.5 42 33 35.5 38 30.5C40 28.5 42 31.5 39.5 35.5C37.5 38.5 39 41 46 36.5"
                stroke="#FFFFFF"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M16 49H48" stroke="#7AD7C7" strokeWidth="3.5" strokeLinecap="round" />
            </svg>
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-display text-[15px] font-bold tracking-tight text-[#082933]">
              Sido Allekirjoitus
            </span>
            <span className="text-[11px] font-medium text-[#5A6E77]">allekirjoitus.sido.fi</span>
          </span>
        </button>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onNavigate('/allekirjoita')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isSolo
                ? 'bg-[#0F4C5C]/10 text-[#0F4C5C]'
                : 'text-[#3A505A] hover:bg-[#F0F4F6] hover:text-[#082933]'
            }`}
          >
            <PenLine className="h-4 w-4" />
            <span className="hidden sm:inline">Allekirjoita ja lataa</span>
            <span className="sm:hidden">Lataa</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/laheta')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all ${
              isInvite
                ? 'bg-[#082933] text-white shadow-sm'
                : 'bg-[#0F4C5C] text-white shadow-sm hover:bg-[#082933]'
            }`}
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">Lähetä allekirjoitettavaksi</span>
            <span className="sm:hidden">Lähetä</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
