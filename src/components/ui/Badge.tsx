import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Building2,
  CheckCircle2,
  Coins,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  ArqueoDifferenceStatus,
  MovementOrigin,
  MovementStatus,
  MovementType,
  PaymentMethod,
} from '../../types/cash';
import { PAYMENT_METHOD_META } from '../../types/cash';

export function MethodBadge({ method }: { method: PaymentMethod }) {
  const meta = PAYMENT_METHOD_META[method];

  const styles: Record<PaymentMethod, string> = {
    EFECTIVO_USD: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    EFECTIVO_VES: 'bg-sky-50 text-sky-700 border-sky-200/70',
    DIGITAL: 'bg-violet-50 text-violet-700 border-violet-200/70',
  };

  const Icon =
    method === 'EFECTIVO_USD'
      ? Banknote
      : method === 'EFECTIVO_VES'
      ? Coins
      : Building2;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${styles[method]}`}
    >
      <Icon className="h-3.5 w-3.5 opacity-80" />
      {meta.shortLabel}
    </span>
  );
}

export function TypeBadge({ type }: { type: MovementType }) {
  const isIn = type === 'ENTRADA';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${
        isIn
          ? 'bg-[#ECFDF5] text-[#059669]'
          : 'bg-[#FFF1F2] text-[#E11D48]'
      }`}
    >
      {isIn ? (
        <ArrowDownLeft className="h-3.5 w-3.5" />
      ) : (
        <ArrowUpRight className="h-3.5 w-3.5" />
      )}
      {isIn ? 'Entrada' : 'Salida'}
    </span>
  );
}

export function StatusBadge({ status }: { status: MovementStatus }) {
  if (status === 'ANULADO') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 whitespace-nowrap">
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
        Anulado
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#99E0D7] bg-[#E6F7F5] px-2.5 py-0.5 text-xs font-medium text-[#008575] whitespace-nowrap">
      <span className="h-1.5 w-1.5 rounded-full bg-[#00B19D]" />
      Activo
    </span>
  );
}

export function OriginBadge({ origin, arqueoFolio }: { origin?: MovementOrigin; arqueoFolio?: string }) {
  if (origin === 'TRASLADO') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700 whitespace-nowrap"
        title="Canje / Traslado interno entre cajas (excluido de flujo de ingresos/egresos)"
      >
        <ArrowLeftRight className="h-3 w-3" />
        TRASLADO
      </span>
    );
  }
  if (origin !== 'AJUSTE_ARQUEO') return null;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 whitespace-nowrap"
      title={arqueoFolio ? `Generado automáticamente por ${arqueoFolio}` : 'Ajuste automático de arqueo'}
    >
      <Scale className="h-3 w-3" />
      AJUSTE_ARQUEO
    </span>
  );
}

export function ArqueoStatusBadge({ status }: { status: ArqueoDifferenceStatus }) {
  if (status === 'CUADRADO') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-semibold text-[#059669] whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Cuadrado
      </span>
    );
  }
  if (status === 'SOBRANTE') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-semibold text-[#059669] whitespace-nowrap">
        <TrendingUp className="h-3.5 w-3.5" />
        Sobrante
      </span>
    );
  }
  if (status === 'MIXTO') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
        Arqueo con Descuadres (Mixto)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-[#FFF1F2] px-2.5 py-0.5 text-xs font-semibold text-[#E11D48] whitespace-nowrap">
      <TrendingDown className="h-3.5 w-3.5" />
      Faltante
    </span>
  );
}
