import { useRef, useState } from 'react';
import { FileUp, FileText, AlertCircle } from 'lucide-react';

interface DropzoneProps {
  onFileSelected: (file: File) => void;
  maxMb?: number;
  title?: string;
  subtitle?: string;
}

export function Dropzone({
  onFileSelected,
  maxMb = 25,
  title = 'Pudota PDF-tiedosto tähän',
  subtitle = 'tai klikkaa valitaksesi tiedoston laitteeltasi',
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validateAndEmit = (file: File | undefined | null) => {
    setError(null);
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setError('Valitse PDF-tiedosto (.pdf).');
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      setError(`Tiedosto on liian suuri. Enimmäiskoko on ${maxMb} Mt.`);
      return;
    }
    onFileSelected(file);
  };

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          validateAndEmit(e.dataTransfer.files?.[0]);
        }}
        className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-all duration-200 ${
          isDragging
            ? 'border-[#136F63] bg-[#E8F6F3] scale-[1.01]'
            : 'border-[#C7D4DA] bg-white hover:border-[#0F4C5C] hover:bg-[#F7FAFB]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            validateAndEmit(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <div
          className={`mb-4 flex h-14 w-14 items-center justify-center rounded-2xl transition-colors ${
            isDragging
              ? 'bg-[#136F63] text-white'
              : 'bg-[#ECF3F5] text-[#0F4C5C] group-hover:bg-[#0F4C5C] group-hover:text-white'
          }`}
        >
          {isDragging ? <FileText className="h-7 w-7" /> : <FileUp className="h-7 w-7" />}
        </div>

        <p className="font-display text-lg font-bold text-[#082933]">{title}</p>
        <p className="mt-1 text-sm text-[#5A6E77]">{subtitle}</p>
        <span className="mt-4 inline-flex items-center rounded-full bg-[#F2F6F7] px-3 py-1 text-xs font-medium text-[#475D67]">
          PDF · enintään {maxMb} Mt
        </span>
      </div>

      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
