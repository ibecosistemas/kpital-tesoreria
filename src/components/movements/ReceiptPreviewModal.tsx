import { AlertCircle, ExternalLink, FileText, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cashService } from '../../services/cashService';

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
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!receiptPath) {
      setSignedUrl(null);
      setError(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    void cashService
      .getReceiptSignedUrl(receiptPath)
      .then((url) => {
        if (active) setSignedUrl(url);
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
  }, [receiptPath]);

  if (!receiptPath) return null;

  const isPdf = receiptPath.toLowerCase().endsWith('.pdf');

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-modal-in flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E6F7F5] text-[#00B19D]">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Comprobante {folio ? `· ${folio}` : ''}
              </h2>
              <p className="text-[11px] text-slate-500">
                Archivo privado (URL firmada temporal de 10 min)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {signedUrl && (
              <a
                href={signedUrl}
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

          {!loading && !error && signedUrl && isPdf && (
            <iframe
              src={signedUrl}
              title={`Comprobante ${folio ?? ''}`}
              className="h-[68vh] w-full rounded-xl border border-[#E2E8F0] bg-white"
            />
          )}

          {!loading && !error && signedUrl && !isPdf && (
            <img
              src={signedUrl}
              alt={`Comprobante ${folio ?? ''}`}
              className="max-h-[70vh] w-auto rounded-xl border border-[#E2E8F0] bg-white object-contain shadow-xs"
            />
          )}
        </div>
      </div>
    </div>
  );
}
