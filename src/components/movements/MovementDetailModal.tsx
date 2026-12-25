import { Ban, Calendar, FileText, Hash, Paperclip, ShieldAlert, Tag, User, X } from 'lucide-react';
import type { CashMovement } from '../../types/cash';
import { PAYMENT_METHOD_META } from '../../types/cash';
import { formatByMethod, formatCurrency, formatDateTime, formatExchangeRate, toUsdEquivalent } from '../../utils/format';
import { parseReceiptPaths } from '../../utils/receiptPaths';
import { MethodBadge, OriginBadge, StatusBadge, TypeBadge } from '../ui/Badge';

interface MovementDetailModalProps {
  movement: CashMovement | null;
  canVoidMovements: boolean;
  onClose: () => void;
  onRequestVoid: (movement: CashMovement) => void;
  onPreviewReceipt: (receiptPath: string, folio: string) => void;
}

export function MovementDetailModal({
  movement,
  canVoidMovements,
  onClose,
  onRequestVoid,
  onPreviewReceipt,
}: MovementDetailModalProps) {
  if (!movement) return null;

  const isVoided = movement.status === 'ANULADO';
  const isIn = movement.type === 'ENTRADA';
  const meta = PAYMENT_METHOD_META[movement.method];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-modal-in w-full max-w-md overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold tracking-wide text-slate-700">
              {movement.folio}
            </span>
            <StatusBadge status={movement.status} />
            <OriginBadge origin={movement.origin} arqueoFolio={movement.arqueoFolio} />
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

        <div className="space-y-5 px-6 py-5">
          {/* Amount Hero */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-center">
            <div className="flex items-center justify-center gap-2 mb-2">
              <TypeBadge type={movement.type} />
              <MethodBadge method={movement.method} />
            </div>
            <p
              className={`text-3xl font-extrabold tracking-tight tabular-nums ${
                isVoided
                  ? 'line-through text-slate-400'
                  : isIn
                  ? 'text-[#059669]'
                  : 'text-[#E11D48]'
              }`}
            >
              {isIn ? '+' : '-'}
              {formatByMethod(movement.amount, movement.method)}
            </p>
            {meta.currency === 'VES' && (
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Equivalente al registro:{' '}
                {formatCurrency(
                  toUsdEquivalent(movement.amount, 'VES', movement.exchangeRateAtEntry),
                  'USD'
                )}{' '}
                (tasa Bs. {formatExchangeRate(movement.exchangeRateAtEntry)})
              </p>
            )}
          </div>

          {/* Audit details */}
          <dl className="space-y-3 text-sm">
            <div className="flex items-start gap-3">
              <User className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-slate-400">
                  {isIn ? 'Entregado por' : 'Recibido por'}
                </dt>
                <dd className="font-medium text-slate-900">{movement.thirdParty}</dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Tag className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-slate-400">Categoría</dt>
                <dd className="font-medium text-slate-900">{movement.categoryName}</dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Hash className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-slate-400">Referencia</dt>
                <dd className="font-medium text-slate-900">
                  {movement.reference || 'Sin referencia'}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-slate-400">Fecha y responsable</dt>
                <dd className="font-medium text-slate-900">
                  {formatDateTime(movement.createdAt)} · {movement.createdBy}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-slate-400">Nota / Motivo</dt>
                <dd className="text-slate-700">{movement.note}</dd>
              </div>
            </div>
          </dl>

          {movement.receiptPath && (() => {
            const count = parseReceiptPaths(movement.receiptPath).length;
            return (
              <button
                type="button"
                onClick={() => onPreviewReceipt(movement.receiptPath!, movement.folio)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#99E0D7] bg-[#E6F7F5]/60 px-4 py-2.5 text-xs font-semibold text-[#008575] transition-colors hover:bg-[#E6F7F5]"
              >
                <Paperclip className="h-4 w-4" />
                {count > 1 ? `Ver comprobantes adjuntos (${count})` : 'Ver comprobante adjunto'}
              </button>
            );
          })()}

          {/* Void Audit Trail */}
          {isVoided && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-rose-700">
                <ShieldAlert className="h-4 w-4" />
                Registro de Anulación (Auditoría)
              </div>
              <p className="mt-1.5 text-rose-900">{movement.voidReason}</p>
              <p className="mt-1.5 text-rose-600/90">
                Anulado por {movement.voidedBy || 'Sistema'} el{' '}
                {movement.voidedAt ? formatDateTime(movement.voidedAt) : '—'}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#E2E8F0] px-6 py-3.5">
          {!isVoided && canVoidMovements ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestVoid(movement);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#E11D48] transition-colors hover:bg-rose-50"
            >
              <Ban className="h-3.5 w-3.5" />
              Anular movimiento
            </button>
          ) : (
            <span className="text-xs text-slate-400">
              {isVoided ? 'Inmutable · Solo lectura' : 'Solo ADMIN puede anular'}
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
