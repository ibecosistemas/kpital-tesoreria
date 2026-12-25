import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Building2,
  Coins,
  EyeOff,
  Lock,
  Minus,
  Plus,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { CashMovement, CashSummary, MovementType, PaymentMethod } from '../../types/cash';
import { PAYMENT_METHOD_META, PAYMENT_METHODS_ORDER } from '../../types/cash';
import {
  formatByMethod,
  formatCurrency,
  formatExchangeRate,
  formatShortDate,
} from '../../utils/format';
import { MethodBadge, OriginBadge, StatusBadge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';

interface DashboardViewProps {
  summary: CashSummary;
  recentMovements: CashMovement[];
  canViewLiveBalance: boolean;
  onQuickCreate: (type: MovementType) => void;
  onOpenTransfer: () => void;
  onViewAllMovements: () => void;
  onSelectMovement: (movement: CashMovement) => void;
}

export function DashboardView({
  summary,
  recentMovements,
  canViewLiveBalance,
  onQuickCreate,
  onOpenTransfer,
  onViewAllMovements,
  onSelectMovement,
}: DashboardViewProps) {
  const methodIcon = (method: PaymentMethod) => {
    if (method === 'EFECTIVO_USD') return Banknote;
    if (method === 'EFECTIVO_VES') return Coins;
    return Building2;
  };

  const methodAccent = (method: PaymentMethod) => {
    if (method === 'EFECTIVO_USD') return 'bg-emerald-50 text-emerald-600';
    if (method === 'EFECTIVO_VES') return 'bg-sky-50 text-sky-600';
    return 'bg-violet-50 text-violet-600';
  };

  return (
    <div className="space-y-6">
      {/* Main Hero Balance + Direct Action Buttons */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          {/* Live balance (visible only to ADMIN) */}
          <div className="min-w-0">
            {canViewLiveBalance ? (
              <>
                <div className="inline-flex items-center gap-2 rounded-full bg-[#E6F7F5] px-3 py-1 text-xs font-semibold text-[#008575]">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#00B19D] opacity-60" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-[#00B19D]" />
                  </span>
                  Dinero Total Disponible en Tiempo Real
                </div>

                <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="text-4xl font-extrabold tracking-tight text-slate-900 tabular-nums sm:text-5xl">
                    {formatCurrency(summary.totalAvailableUsd, 'USD')}
                  </h2>
                  <span className="text-sm font-semibold text-slate-400">
                    USD eq.
                  </span>
                </div>

                <p className="mt-2 text-xs text-slate-500">
                  Consolidado a tasa ref.{' '}
                  <span className="font-semibold text-slate-700 tabular-nums">
                    1 USD = Bs. {formatExchangeRate(summary.exchangeRateVesPerUsd)}
                  </span>{' '}
                  · {summary.totalActiveMovements} movimientos activos
                  {summary.totalVoidedMovements > 0
                    ? ` (${summary.totalVoidedMovements} anulado${
                        summary.totalVoidedMovements > 1 ? 's' : ''
                      })`
                    : ''}
                </p>
              </>
            ) : (
              <>
                <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                  <EyeOff className="h-3.5 w-3.5" />
                  Vista Operador · Saldo protegido
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-extrabold tracking-tight text-slate-400 sm:text-3xl select-none">
                      $ ••••,••
                    </h2>
                    <p className="text-xs text-slate-500">
                      El saldo en tiempo real y el saldo esperado solo son visibles para el rol <strong>ADMIN</strong>.
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Direct action buttons: Entrada, Salida y Canje / Traslado */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap lg:shrink-0">
            <button
              type="button"
              onClick={() => onQuickCreate('ENTRADA')}
              className="group inline-flex items-center justify-center gap-2 rounded-2xl bg-[#00B19D] px-5 py-3.5 text-sm font-bold text-white shadow-md shadow-[#00B19D]/20 transition-all hover:bg-[#009B89] hover:shadow-lg hover:shadow-[#00B19D]/25 active:scale-[0.98]"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/20 transition-transform group-hover:scale-105">
                <Plus className="h-4 w-4 stroke-[2.5]" />
              </span>
              Registrar Entrada
            </button>

            <button
              type="button"
              onClick={() => onQuickCreate('SALIDA')}
              className="group inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-rose-200 bg-[#FFF1F2] px-5 py-3.5 text-sm font-bold text-[#E11D48] transition-all hover:border-rose-300 hover:bg-rose-100/80 active:scale-[0.98]"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-rose-200/60 transition-transform group-hover:scale-105">
                <Minus className="h-4 w-4 stroke-[2.5]" />
              </span>
              Registrar Salida
            </button>

            <button
              type="button"
              onClick={onOpenTransfer}
              className="group inline-flex items-center justify-center gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3.5 text-sm font-bold text-sky-700 transition-all hover:border-sky-300 hover:bg-sky-100 active:scale-[0.98]"
            >
              <ArrowLeftRight className="h-4 w-4" />
              Canje / Traslado
            </button>
          </div>
        </div>

        {/* Breakdown by method/currency right inside hero */}
        <div className="mt-7 grid grid-cols-1 gap-3 border-t border-[#E2E8F0] pt-6 sm:grid-cols-3">
          {PAYMENT_METHODS_ORDER.map((method) => {
            const meta = PAYMENT_METHOD_META[method];
            const bucket = summary.breakdown[method];
            const Icon = methodIcon(method);
            return (
              <div
                key={method}
                className="flex items-center gap-3.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3.5 transition-colors hover:border-slate-300"
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${methodAccent(
                    method
                  )}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-500">
                    {meta.label}
                  </p>
                  {canViewLiveBalance ? (
                    <>
                      <p
                        className={`truncate text-lg font-bold tracking-tight tabular-nums ${
                          bucket.nativeBalance < 0 ? 'text-[#E11D48]' : 'text-slate-900'
                        }`}
                      >
                        {formatByMethod(bucket.nativeBalance, method)}
                      </p>
                      {meta.currency === 'VES' && (
                        <p className="text-[11px] font-medium text-slate-400 tabular-nums">
                          ≈ {formatCurrency(bucket.balanceInUsd, 'USD')} ref.
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm font-semibold text-slate-400 select-none">
                      Oculto (arqueo ciego)
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Daily metrics: Entradas Hoy & Salidas Hoy (solo ADMIN) */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <TrendingUp className="h-4 w-4 text-[#059669]" />
              Total Entradas Hoy
            </div>
            {canViewLiveBalance ? (
              <>
                <p className="mt-2 text-3xl font-extrabold tracking-tight text-[#059669] tabular-nums">
                  +{formatCurrency(summary.todayInflowsUsd, 'USD')}
                </p>
                <p className="mt-1.5 text-xs text-slate-500">
                  Suma equivalente USD de ingresos activos del día
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-2xl font-extrabold text-slate-300 select-none">
                  $ ••••,••
                </p>
                <p className="mt-1.5 text-xs text-slate-400">
                  Visible únicamente para ADMIN
                </p>
              </>
            )}
          </div>
          <div className="hidden sm:flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#059669]">
            <ArrowDownLeft className="h-6 w-6" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <TrendingDown className="h-4 w-4 text-[#E11D48]" />
              Total Salidas Hoy
            </div>
            {canViewLiveBalance ? (
              <>
                <p className="mt-2 text-3xl font-extrabold tracking-tight text-[#E11D48] tabular-nums">
                  -{formatCurrency(summary.todayOutflowsUsd, 'USD')}
                </p>
                <p className="mt-1.5 text-xs text-slate-500">
                  Suma equivalente USD de egresos activos del día
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-2xl font-extrabold text-slate-300 select-none">
                  $ ••••,••
                </p>
                <p className="mt-1.5 text-xs text-slate-400">
                  Visible únicamente para ADMIN
                </p>
              </>
            )}
          </div>
          <div className="hidden sm:flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF1F2] text-[#E11D48]">
            <ArrowUpRight className="h-6 w-6" />
          </div>
        </div>
      </section>

      {/* Recent 10 movements */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white shadow-xs">
        <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] px-6 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Últimos 10 movimientos
            </h3>
            <p className="text-xs text-slate-500">
              Haz clic en cualquier registro para ver su detalle o anularlo con motivo
            </p>
          </div>

          <button
            type="button"
            onClick={onViewAllMovements}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[#99E0D7] hover:bg-[#E6F7F5] hover:text-[#008575] whitespace-nowrap"
          >
            Ver todos
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentMovements.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Wallet}
              title="Aún no hay movimientos registrados"
              description="Comienza registrando la primera entrada o salida de efectivo para ver el saldo en tiempo real."
              action={
                <button
                  type="button"
                  onClick={() => onQuickCreate('ENTRADA')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#00B19D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#009B89]"
                >
                  <Plus className="h-4 w-4" />
                  Registrar Entrada
                </button>
              }
            />
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {recentMovements.map((m) => {
              const isIn = m.type === 'ENTRADA';
              const isVoided = m.status === 'ANULADO';
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMovement(m)}
                  className={`flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[#F8FAFC] sm:gap-4 sm:px-6 ${
                    isVoided ? 'opacity-65' : ''
                  }`}
                >
                  {/* Direction icon */}
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      isVoided
                        ? 'bg-slate-100 text-slate-400'
                        : isIn
                        ? 'bg-[#ECFDF5] text-[#059669]'
                        : 'bg-[#FFF1F2] text-[#E11D48]'
                    }`}
                  >
                    {isIn ? (
                      <ArrowDownLeft className="h-5 w-5" />
                    ) : (
                      <ArrowUpRight className="h-5 w-5" />
                    )}
                  </div>

                  {/* Main info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p
                        className={`truncate text-sm font-semibold ${
                          isVoided
                            ? 'line-through text-slate-500'
                            : 'text-slate-900'
                        }`}
                      >
                        {m.thirdParty}
                      </p>
                      <span className="hidden rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 sm:inline-block">
                        {m.folio}
                      </span>
                      <OriginBadge origin={m.origin} arqueoFolio={m.arqueoFolio} />
                      {isVoided && <StatusBadge status={m.status} />}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-medium text-slate-600">
                        {m.categoryName}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>{formatShortDate(m.createdAt)}</span>
                      {m.reference && (
                        <>
                          <span className="hidden text-slate-300 sm:inline">·</span>
                          <span className="hidden truncate text-slate-400 sm:inline">
                            Ref: {m.reference}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Method pill (desktop) */}
                  <div className="hidden md:block shrink-0">
                    <MethodBadge method={m.method} />
                  </div>

                  {/* Amount */}
                  <div className="text-right shrink-0">
                    <p
                      className={`text-sm font-bold tabular-nums sm:text-[15px] ${
                        isVoided
                          ? 'line-through text-slate-400'
                          : isIn
                          ? 'text-[#059669]'
                          : 'text-[#E11D48]'
                      }`}
                    >
                      {isIn ? '+' : '-'}
                      {formatByMethod(m.amount, m.method)}
                    </p>
                    <p className="text-[11px] text-slate-400 md:hidden">
                      {PAYMENT_METHOD_META[m.method].shortLabel}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
