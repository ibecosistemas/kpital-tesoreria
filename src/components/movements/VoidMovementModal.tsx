import { AlertTriangle, Ban, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CashMovement } from '../../types/cash';
import { formatByMethod, formatDateTime } from '../../utils/format';

interface VoidMovementModalProps {
  movement: CashMovement | null;
  onClose: () => void;
  onConfirmVoid: (id: string, reason: string) => Promise<void>;
}

export function VoidMovementModal({
  movement,
  onClose,
  onConfirmVoid,
}: VoidMovementModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setReason('');
    setError(null);
  }, [movement?.id]);

  if (!movement) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (reason.trim().length < 5) {
      setError('Escribe un motivo claro de anulación (mínimo 5 caracteres).');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirmVoid(movement.id, reason.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo anular el movimiento.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="void-modal-title"
    >
      <div className="animate-modal-in w-full max-w-md overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#E11D48]">
              <Ban className="h-5 w-5" />
            </div>
            <div>
              <h2 id="void-modal-title" className="text-base font-bold text-slate-900">
                Anular movimiento {movement.folio}
              </h2>
              <p className="text-xs text-slate-500">
                Acción auditable e irreversible
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {/* Summary of movement being voided */}
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 truncate">
                {movement.thirdParty}
              </span>
              <span
                className={`font-bold tabular-nums whitespace-nowrap ${
                  movement.type === 'ENTRADA' ? 'text-[#059669]' : 'text-[#E11D48]'
                }`}
              >
                {movement.type === 'ENTRADA' ? '+' : '-'}
                {formatByMethod(movement.amount, movement.method)}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {movement.categoryName} · {formatDateTime(movement.createdAt)}
            </p>
          </div>

          {/* Immutability explanation */}
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              Por política de inmutabilidad, este registro{' '}
              <strong>no se eliminará</strong>. Pasará a estado{' '}
              <strong>ANULADO</strong>, dejará de afectar el saldo y quedará
              registrado en el historial de auditoría.
            </p>
          </div>

          <div>
            <label
              htmlFor="void-reason"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Motivo de anulación *
            </label>
            <textarea
              id="void-reason"
              rows={3}
              autoFocus
              placeholder="Ej. Error en el monto digitado; se registra nuevamente con el folio correcto."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full resize-none rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-rose-400 focus:outline-none focus:ring-4 focus:ring-rose-500/10"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#E11D48] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-rose-700 disabled:opacity-60"
            >
              {submitting ? 'Anulando...' : 'Confirmar Anulación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
