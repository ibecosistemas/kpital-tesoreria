import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  Calculator,
  CheckCircle2,
  Coins,
  EyeOff,
  Lock,
  Printer,
  RotateCcw,
  Scale,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  ArqueoMethodInput,
  ArqueoRecord,
  CreateArqueoInput,
  DenominationLine,
  PaymentMethod,
} from '../../types/cash';
import {
  PAYMENT_METHOD_META,
  USD_DENOMINATIONS,
  VES_DENOMINATIONS,
} from '../../types/cash';
import {
  addMoney,
  formatByMethod,
  formatCurrency,
  formatExchangeRate,
  mulMoney,
  parseMoneyInput,
  round2,
  toUsdEquivalent,
} from '../../utils/format';
import { ArqueoStatusBadge } from '../ui/Badge';

interface ArqueoViewProps {
  /** Solo la tasa de referencia — NUNCA se pasa el saldo esperado del sistema (Arqueo Ciego). */
  exchangeRate: number;
  activeUserName: string;
  canEditResponsible: boolean;
  canViewArqueoHistory: boolean;
  onSubmitArqueo: (input: CreateArqueoInput) => Promise<ArqueoRecord>;
  onOpenReceipt: (record: ArqueoRecord) => void;
  onGoToReports: () => void;
}

type CountsMap = Record<number, string>;

function buildEmptyCounts(denoms: readonly number[]): CountsMap {
  const map: CountsMap = {};
  for (const d of denoms) map[d] = '';
  return map;
}

function computeCashLines(
  denoms: readonly number[],
  counts: CountsMap,
  looseRaw: string
): { lines: DenominationLine[]; billsTotal: number; loose: number; total: number } {
  let billsTotal = 0;
  const lines: DenominationLine[] = denoms.map((denom) => {
    const qty = Math.max(0, Math.floor(Number(counts[denom]) || 0));
    const subtotal = mulMoney(qty, denom);
    billsTotal = addMoney(billsTotal, subtotal);
    return { denomination: denom, count: qty, subtotal };
  });
  const loose = parseMoneyInput(looseRaw);
  const total = addMoney(billsTotal, loose);
  return { lines, billsTotal, loose, total };
}

export function ArqueoView({
  exchangeRate,
  activeUserName,
  canEditResponsible,
  canViewArqueoHistory,
  onSubmitArqueo,
  onOpenReceipt,
  onGoToReports,
}: ArqueoViewProps) {
  // Blind count state
  const [usdCounts, setUsdCounts] = useState<CountsMap>(() => buildEmptyCounts(USD_DENOMINATIONS));
  const [usdLoose, setUsdLoose] = useState('');
  const [vesCounts, setVesCounts] = useState<CountsMap>(() => buildEmptyCounts(VES_DENOMINATIONS));
  const [vesLoose, setVesLoose] = useState('');
  const [digitalAmountRaw, setDigitalAmountRaw] = useState('');
  const [digitalRef, setDigitalRef] = useState('');

  const [responsible, setResponsible] = useState(activeUserName);
  const [note, setNote] = useState('');

  useEffect(() => {
    setResponsible(activeUserName);
  }, [activeUserName]);
  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Result revealed ONLY after closing the arqueo
  const [closedRecord, setClosedRecord] = useState<ArqueoRecord | null>(null);

  const usdCalc = useMemo(
    () => computeCashLines(USD_DENOMINATIONS, usdCounts, usdLoose),
    [usdCounts, usdLoose]
  );

  const vesCalc = useMemo(
    () => computeCashLines(VES_DENOMINATIONS, vesCounts, vesLoose),
    [vesCounts, vesLoose]
  );

  const digitalTotal = useMemo(
    () => parseMoneyInput(digitalAmountRaw),
    [digitalAmountRaw]
  );

  const blindTotalUsd = useMemo(() => {
    const vesAsUsd = toUsdEquivalent(vesCalc.total, 'VES', exchangeRate);
    return addMoney(addMoney(usdCalc.total, vesAsUsd), digitalTotal);
  }, [usdCalc.total, vesCalc.total, digitalTotal, exchangeRate]);

  const handleCountChange = (
    setter: React.Dispatch<React.SetStateAction<CountsMap>>,
    denom: number,
    raw: string
  ) => {
    if (!/^[0-9]*$/.test(raw)) return;
    setter((prev) => ({ ...prev, [denom]: raw }));
  };

  const handleDecimalChange = (
    setter: React.Dispatch<React.SetStateAction<string>>,
    raw: string
  ) => {
    if (!/^[0-9]*[.,]?[0-9]{0,2}$/.test(raw)) return;
    setter(raw);
  };

  const handleReset = () => {
    setUsdCounts(buildEmptyCounts(USD_DENOMINATIONS));
    setUsdLoose('');
    setVesCounts(buildEmptyCounts(VES_DENOMINATIONS));
    setVesLoose('');
    setDigitalAmountRaw('');
    setDigitalRef('');
    setNote('');
    setConfirmStep(false);
    setError(null);
    setClosedRecord(null);
  };

  const handleConfirmClose = async () => {
    setError(null);
    const effectiveResponsible = canEditResponsible
      ? responsible.trim()
      : activeUserName;

    if (!effectiveResponsible) {
      setError('Indica el nombre del responsable del conteo.');
      setConfirmStep(false);
      return;
    }

    const methods: ArqueoMethodInput[] = [
      {
        method: 'EFECTIVO_USD',
        countedAmount: round2(usdCalc.total),
        denominations: usdCalc.lines,
        looseAmount: usdCalc.loose,
      },
      {
        method: 'EFECTIVO_VES',
        countedAmount: round2(vesCalc.total),
        denominations: vesCalc.lines,
        looseAmount: vesCalc.loose,
      },
      {
        method: 'DIGITAL',
        countedAmount: round2(digitalTotal),
        reference: digitalRef.trim() || undefined,
      },
    ];

    setSubmitting(true);
    try {
      const record = await onSubmitArqueo({
        createdBy: effectiveResponsible,
        note: note.trim() || 'Arqueo ciego de caja única',
        methods,
      });
      setClosedRecord(record);
      setConfirmStep(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cerrar el arqueo.');
      setConfirmStep(false);
    } finally {
      setSubmitting(false);
    }
  };

  // ---------------- REVEALED RESULT VIEW (ONLY AFTER CONFIRMATION) ----------------
  if (closedRecord) {
    const isBalanced = closedRecord.overallStatus === 'CUADRADO';
    const isMixed = closedRecord.overallStatus === 'MIXTO';
    const isShort = closedRecord.overallStatus === 'FALTANTE' || closedRecord.totalDifferenceUsd < 0;

    return (
      <div className="space-y-6 animate-fade-in">
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                  isMixed
                    ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                    : isBalanced || !isShort
                    ? 'bg-[#ECFDF5] text-[#059669]'
                    : 'bg-[#FFF1F2] text-[#E11D48]'
                }`}
              >
                {isBalanced ? (
                  <CheckCircle2 className="h-6 w-6" />
                ) : isMixed ? (
                  <AlertTriangle className="h-6 w-6" />
                ) : (
                  <Scale className="h-6 w-6" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                    {closedRecord.folio}
                  </span>
                  <ArqueoStatusBadge status={closedRecord.overallStatus} />
                </div>
                <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
                  {isBalanced
                    ? 'Caja Cuadrada — Sin Diferencias'
                    : isMixed
                    ? 'Arqueo con Descuadres (Mixto)'
                    : isShort
                    ? 'Arqueo Cerrado con Faltante'
                    : 'Arqueo Cerrado con Sobrante'}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {closedRecord.adjustmentsCount === 1
                    ? 'Se generó automáticamente 1 movimiento de tipo AJUSTE_ARQUEO para sincronizar el saldo en tiempo real con el conteo físico.'
                    : closedRecord.adjustmentsCount > 1
                    ? `Se generaron automáticamente ${closedRecord.adjustmentsCount} movimientos de tipo AJUSTE_ARQUEO para sincronizar el saldo en tiempo real con el conteo físico.`
                    : 'El conteo físico coincidió exactamente con el saldo esperado por el sistema. No se requirió ajuste.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenReceipt(closedRecord)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#00B19D] px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#00B19D]/20 transition-colors hover:bg-[#009B89]"
              >
                <Printer className="h-4 w-4" />
                Imprimir Comprobante
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-4 w-4" />
                Nuevo Arqueo
              </button>
            </div>
          </div>

          {/* Consolidated Reveal Cards */}
          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Saldo en Sistema
              </p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {formatCurrency(closedRecord.totalExpectedUsd, 'USD')}
              </p>
              <p className="mt-1 text-xs text-slate-400">USD eq. al instante del cierre</p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Saldo Contado
              </p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {formatCurrency(closedRecord.totalCountedUsd, 'USD')}
              </p>
              <p className="mt-1 text-xs text-slate-400">USD eq. contado físicamente</p>
            </div>

            <div
              className={`rounded-xl border p-5 ${
                isMixed
                  ? 'border-amber-200 bg-amber-50'
                  : isShort
                  ? 'border-rose-200 bg-[#FFF1F2]'
                  : 'border-emerald-200 bg-[#ECFDF5]'
              }`}
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Diferencia neta (USD eq.)
              </p>
              <p
                className={`mt-2 text-2xl font-extrabold tabular-nums ${
                  isMixed
                    ? 'text-amber-800'
                    : isShort
                    ? 'text-[#E11D48]'
                    : 'text-[#059669]'
                }`}
              >
                {formatCurrency(closedRecord.totalDifferenceUsd, 'USD', true)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {isBalanced
                  ? 'Exacto ($0.00)'
                  : isMixed
                  ? 'Hay faltantes y sobrantes por moneda'
                  : isShort
                  ? 'Ajustado como Salida'
                  : 'Ajustado como Entrada'}
              </p>
            </div>
          </div>

          {/* Per-method comparison table */}
          <div className="mt-6 overflow-x-auto rounded-xl border border-[#E2E8F0]">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Método</th>
                  <th className="px-4 py-3 text-right">Saldo en Sistema</th>
                  <th className="px-4 py-3 text-right">Saldo Contado</th>
                  <th className="px-4 py-3 text-right">Diferencia</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-5 py-3">Ajuste Automático</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {closedRecord.methods.map((item) => {
                  const meta = PAYMENT_METHOD_META[item.method];
                  const short = item.difference < 0;
                  return (
                    <tr key={item.method}>
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        {meta.label}
                      </td>
                      <td className="px-4 py-3.5 text-right text-slate-700 tabular-nums">
                        {formatByMethod(item.expectedAmount, item.method)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-slate-900 tabular-nums">
                        {formatByMethod(item.countedAmount, item.method)}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right font-bold tabular-nums ${
                          short ? 'text-[#E11D48]' : 'text-[#059669]'
                        }`}
                      >
                        {formatByMethod(item.difference, item.method, true)}
                      </td>
                      <td className="px-4 py-3.5">
                        <ArqueoStatusBadge status={item.status} />
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        {item.adjustmentMovementFolio ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-bold text-amber-800">
                            AJUSTE_ARQUEO · {item.adjustmentMovementFolio}
                          </span>
                        ) : (
                          <span className="text-slate-400">Sin ajuste</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-5">
            <p className="text-xs text-slate-500">
              Responsable: <strong className="text-slate-700">{closedRecord.createdBy}</strong> · Tasa ref.{' '}
              <strong className="text-slate-700 tabular-nums">
                1 USD = Bs. {formatExchangeRate(closedRecord.exchangeRateVesPerUsd)}
              </strong>
            </p>
            {canViewArqueoHistory && (
              <button
                type="button"
                onClick={onGoToReports}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00B19D] hover:text-[#008575]"
              >
                Ver en Historial de Arqueos
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  // ---------------- BLIND COUNTING VIEW (NO SYSTEM BALANCE SHOWN!) ----------------
  const methodTotalIcon = (method: PaymentMethod) =>
    method === 'EFECTIVO_USD' ? Banknote : method === 'EFECTIVO_VES' ? Coins : Building2;

  return (
    <div className="space-y-6">
      {/* Blind security banner */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[#99E0D7] bg-[#E6F7F5]/65 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00B19D] text-white shadow-sm shadow-[#00B19D]/20">
            <EyeOff className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Arqueo Ciego Activo
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#008575] border border-[#99E0D7]">
                <ShieldCheck className="h-3 w-3" />
                Saldos ocultos
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Por seguridad, el sistema <strong>no muestra cuánto dinero espera</strong>. Cuenta tus billetes y verifica el saldo digital; la comparación se revelará únicamente al confirmar el cierre.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-[#99E0D7] bg-white px-3 py-2 text-xs font-semibold text-[#008575] transition-colors hover:bg-[#E6F7F5] sm:self-center shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Limpiar conteo
        </button>
      </section>

      {/* Cash calculators side by side */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* EFECTIVO USD */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
          <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Banknote className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Efectivo USD</h3>
                <p className="text-xs text-slate-500">Calculadora de billetes</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-medium text-slate-400">Total contado</p>
              <p className="text-xl font-extrabold text-slate-900 tabular-nums">
                {formatCurrency(usdCalc.total, 'USD')}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {USD_DENOMINATIONS.map((denom) => {
              const qty = Math.max(0, Math.floor(Number(usdCounts[denom]) || 0));
              const subtotal = mulMoney(qty, denom);
              return (
                <div
                  key={denom}
                  className="grid grid-cols-[84px_1fr_110px] items-center gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/70 px-3 py-2"
                >
                  <span className="text-sm font-bold text-slate-800 tabular-nums">
                    ${denom}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">×</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="0"
                      value={usdCounts[denom]}
                      onChange={(e) => handleCountChange(setUsdCounts, denom, e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-center text-sm font-semibold text-slate-900 tabular-nums focus:border-[#00B19D] focus:outline-none focus:ring-2 focus:ring-[#00B19D]/15"
                    />
                  </div>
                  <span className="text-right text-sm font-semibold text-slate-700 tabular-nums">
                    {formatCurrency(subtotal, 'USD')}
                  </span>
                </div>
              );
            })}

            {/* Monedas / otros USD */}
            <div className="grid grid-cols-[84px_1fr_110px] items-center gap-3 rounded-xl border border-dashed border-[#CBD5E1] bg-white px-3 py-2">
              <span className="text-xs font-semibold text-slate-500">Monedas</span>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={usdLoose}
                onChange={(e) => handleDecimalChange(setUsdLoose, e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-center text-sm font-semibold text-slate-900 tabular-nums focus:border-[#00B19D] focus:outline-none focus:ring-2 focus:ring-[#00B19D]/15"
              />
              <span className="text-right text-sm font-semibold text-slate-700 tabular-nums">
                {formatCurrency(usdCalc.loose, 'USD')}
              </span>
            </div>
          </div>
        </section>

        {/* EFECTIVO VES */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
          <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                <Coins className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Efectivo VES</h3>
                <p className="text-xs text-slate-500">Calculadora de billetes Bs.</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-medium text-slate-400">Total contado</p>
              <p className="text-xl font-extrabold text-slate-900 tabular-nums">
                {formatCurrency(vesCalc.total, 'VES')}
              </p>
              <p className="text-[11px] text-slate-400 tabular-nums">
                ≈ {formatCurrency(toUsdEquivalent(vesCalc.total, 'VES', exchangeRate), 'USD')} ref.
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {VES_DENOMINATIONS.map((denom) => {
              const qty = Math.max(0, Math.floor(Number(vesCounts[denom]) || 0));
              const subtotal = mulMoney(qty, denom);
              return (
                <div
                  key={denom}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/70 px-3 py-2"
                >
                  <span className="w-16 shrink-0 text-xs font-bold text-slate-800 tabular-nums">
                    Bs. {denom}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={vesCounts[denom]}
                    onChange={(e) => handleCountChange(setVesCounts, denom, e.target.value)}
                    className="w-16 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-center text-xs font-semibold text-slate-900 tabular-nums focus:border-[#00B19D] focus:outline-none focus:ring-2 focus:ring-[#00B19D]/15"
                  />
                  <span className="flex-1 text-right text-xs font-semibold text-slate-700 tabular-nums">
                    {formatCurrency(subtotal, 'VES').replace('Bs. ', '')}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-dashed border-[#CBD5E1] bg-white px-3 py-2">
            <span className="text-xs font-semibold text-slate-500">
              Otros / Monedas (Bs.)
            </span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              value={vesLoose}
              onChange={(e) => handleDecimalChange(setVesLoose, e.target.value)}
              className="w-32 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-right text-sm font-semibold text-slate-900 tabular-nums focus:border-[#00B19D] focus:outline-none focus:ring-2 focus:ring-[#00B19D]/15"
            />
          </div>
        </section>
      </div>

      {/* DIGITAL / BANCO + Responsable + Notes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
          <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Digital / Banco</h3>
              <p className="text-xs text-slate-500">Saldo verificado en banco/Zelle</p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Monto verificado (USD)
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-slate-400">
                  $
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={digitalAmountRaw}
                  onChange={(e) => handleDecimalChange(setDigitalAmountRaw, e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white py-3 pl-9 pr-4 text-xl font-bold text-slate-900 tabular-nums focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Referencia de verificación <span className="font-normal text-slate-400">(opcional)</span>
              </label>
              <input
                type="text"
                placeholder="Ej. Extracto bancario 14:20"
                value={digitalRef}
                onChange={(e) => setDigitalRef(e.target.value)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6 lg:col-span-2 flex flex-col justify-between gap-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5" />
                  Responsable del conteo *
                </span>
                {!canEditResponsible && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold normal-case text-slate-400">
                    <Lock className="h-3 w-3" />
                    Fijado por cuenta
                  </span>
                )}
              </label>
              <input
                type="text"
                value={canEditResponsible ? responsible : activeUserName}
                readOnly={!canEditResponsible}
                disabled={!canEditResponsible}
                onChange={(e) => {
                  if (canEditResponsible) setResponsible(e.target.value);
                }}
                placeholder="Nombre del cajero o auditor"
                className={`w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-sm ${
                  canEditResponsible
                    ? 'bg-white text-slate-900 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10'
                    : 'cursor-not-allowed bg-[#F8FAFC] font-medium text-slate-600'
                }`}
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Calculator className="h-3.5 w-3.5" />
                Total contado (USD eq. ciego)
              </label>
              <div className="flex h-[42px] items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5">
                <span className="text-lg font-extrabold text-slate-900 tabular-nums">
                  {formatCurrency(blindTotalUsd, 'USD')}
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  Sin comparar aún
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Observaciones del turno / cierre
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Cierre vespertino de caja única, billetes en buen estado..."
              className="w-full resize-none rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
            />
          </div>

          {/* Blind subtotal chips */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(['EFECTIVO_USD', 'EFECTIVO_VES', 'DIGITAL'] as PaymentMethod[]).map((m) => {
                const Icon = methodTotalIcon(m);
                const val =
                  m === 'EFECTIVO_USD'
                    ? usdCalc.total
                    : m === 'EFECTIVO_VES'
                    ? vesCalc.total
                    : digitalTotal;
                return (
                  <span
                    key={m}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 font-semibold text-slate-700 tabular-nums"
                  >
                    <Icon className="h-3.5 w-3.5 text-slate-400" />
                    {formatByMethod(val, m)}
                  </span>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setError(null);
                setConfirmStep(true);
              }}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#00B19D] px-6 py-3 text-sm font-bold text-white shadow-md shadow-[#00B19D]/20 transition-all hover:bg-[#009B89] active:scale-[0.98]"
            >
              <ShieldCheck className="h-4 w-4" />
              Confirmar y Cerrar Arqueo
            </button>
          </div>
        </section>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Confirmation modal before revealing system balances & posting auto-adjustments */}
      {confirmStep && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px] animate-fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-in w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  ¿Confirmar conteo ciego?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Al confirmar se revelará el saldo esperado por el sistema. Si existe faltante o sobrante, se creará automáticamente un movimiento{' '}
                  <strong className="text-slate-700">AJUSTE_ARQUEO</strong> inmutable para dejar la caja cuadrada.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Efectivo USD contado</span>
                <strong className="text-slate-900 tabular-nums">
                  {formatCurrency(usdCalc.total, 'USD')}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Efectivo VES contado</span>
                <strong className="text-slate-900 tabular-nums">
                  {formatCurrency(vesCalc.total, 'VES')}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Digital / Banco verificado</span>
                <strong className="text-slate-900 tabular-nums">
                  {formatCurrency(digitalTotal, 'USD')}
                </strong>
              </div>
              <div className="flex justify-between border-t border-[#E2E8F0] pt-2 text-sm">
                <span className="font-semibold text-slate-700">Total contado (USD eq.)</span>
                <strong className="text-[#008575] tabular-nums">
                  {formatCurrency(blindTotalUsd, 'USD')}
                </strong>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmStep(false)}
                disabled={submitting}
                className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Revisar conteo
              </button>
              <button
                type="button"
                onClick={handleConfirmClose}
                disabled={submitting}
                className="rounded-xl bg-[#00B19D] px-4 py-2 text-sm font-bold text-white hover:bg-[#009B89] disabled:opacity-60"
              >
                {submitting ? 'Procesando...' : 'Sí, revelar y cerrar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
