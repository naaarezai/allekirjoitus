import { CheckCircle2, Clock, XCircle, AlertTriangle } from 'lucide-react';
import type { DocumentStatus, SignerStatus } from '../types';

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  switch (status) {
    case 'COMPLETED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F6F2] px-3 py-1 text-xs font-semibold text-[#0F6155] ring-1 ring-[#136F63]/20">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Valmis (molemmat allekirjoittaneet)
        </span>
      );
    case 'DECLINED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200">
          <XCircle className="h-3.5 w-3.5" />
          Hylätty
        </span>
      );
    case 'EXPIRED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
          <AlertTriangle className="h-3.5 w-3.5" />
          Vanhentunut
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF3F6] px-3 py-1 text-xs font-semibold text-[#0F4C5C] ring-1 ring-[#0F4C5C]/15">
          <Clock className="h-3.5 w-3.5" />
          Odottaa allekirjoitusta
        </span>
      );
  }
}

export function SignerStatusBadge({ status }: { status: SignerStatus }) {
  switch (status) {
    case 'SIGNED':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F6F2] px-2.5 py-0.5 text-[11px] font-semibold text-[#0F6155]">
          <CheckCircle2 className="h-3 w-3" />
          Allekirjoitettu
        </span>
      );
    case 'DECLINED':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
          <XCircle className="h-3 w-3" />
          Hylätty
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
          <Clock className="h-3 w-3" />
          Odottaa
        </span>
      );
  }
}
