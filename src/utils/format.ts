import type { CurrencyCode, PaymentMethod } from '../types/cash';
import { PAYMENT_METHOD_META } from '../types/cash';

/** Redondeo financiero estricto a 2 decimales evitando errores de punto flotante y -0. */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round((value + Number.EPSILON * Math.sign(value || 1)) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Suma exacta usando centavos enteros. */
export function addMoney(a: number, b: number): number {
  return (Math.round(round2(a) * 100) + Math.round(round2(b) * 100)) / 100;
}

/** Resta exacta usando centavos enteros. */
export function subMoney(a: number, b: number): number {
  return (Math.round(round2(a) * 100) - Math.round(round2(b) * 100)) / 100;
}

/** Multiplicación exacta (cantidad × valor unitario) redondeada a 2 decimales. */
export function mulMoney(qty: number, unit: number): number {
  return round2(qty * Math.round(unit * 100) / 100);
}

/** Parsea texto numérico con coma o punto a número redondeado a 2 decimales. */
export function parseMoneyInput(raw: string): number {
  if (!raw || !raw.trim()) return 0;
  const normalized = raw.replace(',', '.');
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return round2(parsed);
}

export function formatCurrency(amount: number, currency: CurrencyCode = 'USD', showSign = false): string {
  const safe = round2(amount);
  const abs = Math.abs(safe);
  const formattedNumber = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);

  const prefix = currency === 'VES' ? 'Bs.' : '$';
  const sign = safe < 0 ? '-' : showSign && safe > 0 ? '+' : '';
  return currency === 'VES' ? `${sign}${prefix} ${formattedNumber}` : `${sign}${prefix}${formattedNumber}`;
}

export function formatByMethod(amount: number, method: PaymentMethod, showSign = false): string {
  const meta = PAYMENT_METHOD_META[method];
  return formatCurrency(amount, meta.currency, showSign);
}

export function formatExchangeRate(rate: number): string {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round2(rate));
}

/** Convierte un monto nativo de un método a su equivalente en USD redondeado a 2 decimales. */
export function toUsdEquivalent(amount: number, currency: CurrencyCode, exchangeRateVesPerUsd: number): number {
  const safe = round2(amount);
  if (currency === 'USD') return safe;
  if (!exchangeRateVesPerUsd || exchangeRateVesPerUsd <= 0) return 0;
  return round2(safe / exchangeRateVesPerUsd);
}

export function isSameLocalDay(isoDate: string, reference: Date = new Date()): boolean {
  const d = new Date(isoDate);
  return (
    d.getFullYear() === reference.getFullYear() &&
    d.getMonth() === reference.getMonth() &&
    d.getDate() === reference.getDate()
  );
}

export function getLocalDateInputValue(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateTime(isoDate: string): string {
  const d = new Date(isoDate);
  const datePart = new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
  const timePart = new Intl.DateTimeFormat('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${datePart} · ${timePart}`;
}

export function formatShortDate(isoDate: string): string {
  const d = new Date(isoDate);
  if (isSameLocalDay(isoDate)) {
    const time = new Intl.DateTimeFormat('es-VE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
    return `Hoy, ${time}`;
  }
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (isSameLocalDay(isoDate, yesterday)) {
    const time = new Intl.DateTimeFormat('es-VE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
    return `Ayer, ${time}`;
  }
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatDateOnly(isoDate: string): string {
  const d = new Date(isoDate);
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}
