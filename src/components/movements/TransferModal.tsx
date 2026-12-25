import { ArrowLeftRight, ArrowRight, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CreateTransferInput, PaymentMethod } from '../../types/cash';
import { PAYMENT_METHOD_META, PAYMENT_METHODS_ORDER } from '../../types/cash';
import { formatByMethod, parseMoneyInput, round2 } from '../../utils/format';

interface TransferModalProps {
  open: boolean;
  exchangeRate: number;
  onClose: () => void;
  onSubmit: (input: CreateTransferInput) => Promise<void>;
}

function calcEquivalent(
  from: PaymentMethod,
  to: PaymentMethod,
  fromAmount: number,
  rate: number
): number {
  if (fromAmount <= 0 || rate <= 0) return 0;
  const fromCur = PAYMENT_METHOD_META[from].currency;
  const toCur = PAYMENT_METHOD_META[to].currency;
  if (fromCur === toCur) return round2(fromAmount);
  if (fromCur === 'USD' && toCur === 'VES') return round2(fromAmount * rate);
  return round2(fromAmount / rate);
}

export function TransferModal({
  open,
  exchangeRate,
  onClose,
  onSubmit,
}: TransferModalProps) {
  const [fromMethod, setFromMethod] = useState<PaymentMethod>('EFECTIVO_USD');
  const [toMethod, setToMethod] = useState<PaymentMethod>('EFECTIVO_VES');
  const [fromAmountRaw, setFromAmountRaw] = useState('');
  const [rateRaw, setRateRaw] = useState(String(exchangeRate));
  const [toAmountRaw, setToAmountRaw] = useState('');
  const [manualOverride, setManualOverride] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFromMethod('EFECTIVO_USD');
    setToMethod('EFECTIVO_VES');
    setFromAmountRaw('');
    setRateRaw(String(exchangeRate));
    setToAmountRaw('');
    setManualOverride(false);
    setNote('');
    setError(null);
  }, [open, exchangeRate]);

  // Recalcular automáticamente monto destino si el usuario no lo sobreescribió manualmente
  useEffect(() => {
    if (manualOverride) return;
    const amt = parseMoneyInput(fromAmountRaw);
    const rate = parseMoneyInput(rateRaw);
    const eq = calcEquivalent(fromMethod, toMethod, amt, rate);
    setToAmountRaw(eq > 0 ? String(eq) : '');
  }, [fromMethod, toMethod, fromAmountRaw, rateRaw, manualOverride]);

  if (!open) return null;

  const fromMeta = PAYMENT_METHOD_META[fromMethod];
  const toMeta = PAYMENT_METHOD_META[toMethod];
  const crossCurrency = fromMeta.currency !== toMeta.currency;

  const handleDecimal = (setter: (v: string) => void, val: string, isManualTo = false) => {
    if (!/^[0-9]*[.,]?[0-9]{0,2}$/.test(val)) return;
    if (isManualTo) setManualOverride(true);
    setter(val);
  };

  const handleSwap = () => {
    const prevFrom = fromMethod;
    setFromMethod(toMethod);
    setToMethod(prevFrom);
    setManualOverride(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fromMethod === toMethod) {
      setError('El método de origen y destino deben ser diferentes.');
      return;
    }

    const fromAmount = parseMoneyInput(fromAmountRaw);
    const toAmount = parseMoneyInput(toAmountRaw);
    const rate = parseMoneyInput(rateRaw);

    if (fromAmount <= 0 || toAmount <= 0) {
      setError('Ingresa montos válidos mayores a 0.');
      return;
    }
    if (rate <= 0) {
      setError('La tasa de cambio debe ser mayor a 0.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        fromMethod,
        fromAmount,
        toMethod,
        toAmount,
        exchangeRate: rate,
        note: note.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo registrar el traslado.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const previewFrom = parseMoneyInput(fromAmountRaw);
  const previewTo = parseMoneyInput(toAmountRaw);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transfer-modal-title"
    >
      <div className="animate-modal-in flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <ArrowLeftRight className="h-5 w-5" />
            </div>
            <div>
              <h2 id="transfer-modal-title" className="text-base font-bold text-slate-900">
                Canje / Traslado Interno
              </h2>
              <p className="text-xs text-slate-500">
                Mueve dinero entre cajas en una sola transacción (excluido de Reportes de flujo)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {/* Origin & Destination selectors with swap button */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Sale de (Origen)
              </label>
              <select
                value={fromMethod}
                onChange={(e) => {
                  const next = e.target.value as PaymentMethod;
                  setFromMethod(next);
                  setManualOverride(false);
                  if (next === toMethod) {
                    const fallback = PAYMENT_METHODS_ORDER.find((m) => m !== next);
                    if (fallback) setToMethod(fallback);
                  }
                }}
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-[#00B19D] focus:outline-none"
              >
                {PAYMENT_METHODS_ORDER.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_META[m].label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleSwap}
              className="mb-0.5 flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 transition-colors hover:border-[#99E0D7] hover:bg-[#E6F7F5] hover:text-[#008575]"
              title="Invertir origen y destino"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Entra a (Destino)
              </label>
              <select
                value={toMethod}
                onChange={(e) => {
                  setToMethod(e.target.value as PaymentMethod);
                  setManualOverride(false);
                }}
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-[#00B19D] focus:outline-none"
              >
                {PAYMENT_METHODS_ORDER.filter((m) => m !== fromMethod).map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_META[m].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Exchange rate (highlighted when currencies differ) */}
          {crossCurrency && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#99E0D7] bg-[#E6F7F5]/60 px-4 py-2.5">
              <span className="text-xs font-semibold text-[#008575]">
                Tasa de cambio (Bs. por 1 USD)
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={rateRaw}
                onChange={(e) => {
                  setManualOverride(false);
                  handleDecimal(setRateRaw, e.target.value);
                }}
                className="w-28 rounded-lg border border-[#99E0D7] bg-white px-2.5 py-1 text-right text-sm font-bold text-slate-900 tabular-nums focus:border-[#00B19D] focus:outline-none"
              />
            </div>
          )}

          {/* Amounts */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Monto origen ({fromMeta.currency})
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                  {fromMeta.symbol}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  autoFocus
                  value={fromAmountRaw}
                  onChange={(e) => handleDecimal(setFromAmountRaw, e.target.value)}
                  className={`w-full rounded-xl border border-[#E2E8F0] bg-white py-3 pr-3 text-lg font-bold text-slate-900 tabular-nums focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10 ${
                    fromMeta.currency === 'VES' ? 'pl-11' : 'pl-8'
                  }`}
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Monto destino ({toMeta.currency})
                </label>
                {manualOverride && (
                  <button
                    type="button"
                    onClick={() => setManualOverride(false)}
                    className="text-[10px] font-semibold text-[#00B19D] hover:underline"
                  >
                    Auto
                  </button>
                )}
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                  {toMeta.symbol}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={toAmountRaw}
                  onChange={(e) => handleDecimal(setToAmountRaw, e.target.value, true)}
                  className={`w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-3 pr-3 text-lg font-bold text-slate-900 tabular-nums focus:border-[#00B19D] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10 ${
                    toMeta.currency === 'VES' ? 'pl-11' : 'pl-8'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Live visual summary */}
          {previewFrom > 0 && previewTo > 0 && (
            <div className="flex items-center justify-center gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-xs font-bold tabular-nums">
              <span className="text-[#E11D48]">
                -{formatByMethod(previewFrom, fromMethod)}
              </span>
              <ArrowRight className="h-4 w-4 text-slate-400" />
              <span className="text-[#059669]">
                +{formatByMethod(previewTo, toMethod)}
              </span>
            </div>
          )}

          {/* Note */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Nota / Motivo <span className="font-normal text-slate-400">(opcional)</span>
            </label>
            <textarea
              rows={2}
              placeholder="Ej. Cambio de efectivo USD a Bs. para vuelto de mostrador..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full resize-none rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-[#E2E8F0] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E2E8F0] px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-sky-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Procesando...
                </>
              ) : (
                <>
                  <ArrowLeftRight className="h-4 w-4" />
                  Registrar Traslado
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
