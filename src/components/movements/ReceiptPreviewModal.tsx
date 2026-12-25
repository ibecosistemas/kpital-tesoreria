import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { cashService } from '../../services/cashService';
import { parseReceiptPaths } from '../../utils/receiptPaths';

interface ReceiptPreviewModalProps {
  receiptPath: string | null;
  folio?: string;
  onClose: () => void;
}

export function ReceiptPreviewModal({
  receiptPath,
  folio,
  onClose,
}: ReceiptPreviewModalProps) {
  const paths = useMemo(() => parseReceiptPaths(receiptPath), [receiptPath]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveIndex(0);
    setSignedUrls({});
    setError(null);
  }, [receiptPath]);

  const currentPath = paths[activeIndex] ?? null;
  const currentUrl = currentPath ? signedUrls[currentPath] ?? null : null;

  useEffect(() => {
    if (!currentPath || signedUrls[currentPath]) return;

    let active = true;
    setLoading(true);
    setError(null);

    void cashService
      .getReceiptSignedUrl(currentPath)
      .then((url) => {
        if (active) {
          setSignedUrls((prev) => ({ ...prev, [currentPath]: url }));
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar la vista previa del comprobante.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentPath, signedUrls]);

  if (!receiptPath || paths.length === 0) return null;

  const isPdf = currentPath?.toLowerCase().endsWith('.pdf') ?? false;
  const hasMultiple = paths.length > 1;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-modal-in flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E6F7F5] text-[#00B19D]">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-slate-900">
                {hasMultiple ? `Comprobantes (${activeIndex + 1} de ${paths.length})` : 'Comprobante'}{' '}
                {folio ? `· ${folio}` : ''}
              </h2>
              <p className="text-[11px] text-slate-500">
                Archivo privado (URL firmada temporal de 10 min)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {currentUrl && (
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Cerrar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Multi-file selector tabs */}
        {hasMultiple && (
          <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Anterior
            </button>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {paths.map((p, idx) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    idx === activeIndex
                      ? 'bg-[#00B19D] text-white'
                      : 'border border-[#E2E8F0] bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  #{idx + 1} {p.toLowerCase().endsWith('.pdf') ? 'PDF' : 'Foto'}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={activeIndex === paths.length - 1}
              onClick={() => setActiveIndex((i) => Math.min(paths.length - 1, i + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Siguiente
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex min-h-[320px] flex-1 items-center justify-center overflow-auto bg-[#F8FAFC] p-4">
          {loading && (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-[#00B19D]" />
              Generando enlace seguro...
            </div>
          )}

          {error && (
            <div className="flex max-w-sm items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!loading && !error && currentUrl && isPdf && (
            <iframe
              src={currentUrl}
              title={`Comprobante ${activeIndex + 1} ${folio ?? ''}`}
              className="h-[68vh] w-full rounded-xl border border-[#E2E8F0] bg-white"
            />
          )}

          {!loading && !error && currentUrl && !isPdf && (
            <img
              src={currentUrl}
              alt={`Comprobante ${activeIndex + 1} ${folio ?? ''}`}
              className="max-h-[70vh] w-auto rounded-xl border border-[#E2E8F0] bg-white object-contain shadow-xs"
            />
          )}
        </div>
      </div>
    </div>
  );
}
