import {
  ArrowLeftRight,
  Ban,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  Minus,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Settings2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  CashMovement,
  Category,
  MovementFilters,
  MovementStatus,
  MovementType,
  PaymentMethod,
} from '../../types/cash';
import {
  PAYMENT_METHOD_META,
  PAYMENT_METHODS_ORDER,
} from '../../types/cash';
import {
  formatByMethod,
  formatCurrency,
  formatShortDate,
  getLocalDateInputValue,
  toUsdEquivalent,
} from '../../utils/format';
import { exportMovementsToExcel, exportMovementsToPdf } from '../../utils/export';
import { parseReceiptPaths } from '../../utils/receiptPaths';
import { MethodBadge, OriginBadge, StatusBadge, TypeBadge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';

interface MovementsViewProps {
  movements: CashMovement[];
  categories: Category[];
  companyName: string;
  exchangeRate: number;
  filters: MovementFilters;
  canVoidMovements: boolean;
  canEditCategories: boolean;
  onChangeFilters: (next: MovementFilters) => void;
  onQuickCreate: (type: MovementType) => void;
  onOpenTransfer: () => void;
  onSelectMovement: (movement: CashMovement) => void;
  onPreviewReceipt: (receiptPath: string, folio: string) => void;
  onRequestVoid: (movement: CashMovement) => void;
  onOpenCategoryManager: () => void;
}

export function MovementsView({
  movements,
  categories,
  companyName,
  exchangeRate,
  filters,
  canVoidMovements,
  canEditCategories,
  onChangeFilters,
  onQuickCreate,
  onOpenTransfer,
  onSelectMovement,
  onPreviewReceipt,
  onRequestVoid,
  onOpenCategoryManager,
}: MovementsViewProps) {
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  const hasActiveFilters = Boolean(
    filters.search?.trim() ||
      (filters.type && filters.type !== 'TODOS') ||
      (filters.method && filters.method !== 'TODOS') ||
      (filters.categoryId && filters.categoryId !== 'TODAS') ||
      (filters.status && filters.status !== 'TODOS') ||
      filters.dateFrom ||
      filters.dateTo
  );

  const clearFilters = () => {
    onChangeFilters({
      search: '',
      type: 'TODOS',
      method: 'TODOS',
      categoryId: 'TODAS',
      status: 'TODOS',
      dateFrom: '',
      dateTo: '',
    });
  };

  const applyDatePreset = (preset: 'HOY' | '7D' | 'TODO') => {
    const today = new Date();
    if (preset === 'HOY') {
      const val = getLocalDateInputValue(today);
      onChangeFilters({ ...filters, dateFrom: val, dateTo: val });
    } else if (preset === '7D') {
      const from = new Date();
      from.setDate(today.getDate() - 6);
      onChangeFilters({
        ...filters,
        dateFrom: getLocalDateInputValue(from),
        dateTo: getLocalDateInputValue(today),
      });
    } else {
      onChangeFilters({ ...filters, dateFrom: '', dateTo: '' });
    }
  };

  const totals = useMemo(() => {
    let inflowsUsd = 0;
    let outflowsUsd = 0;
    let activeCount = 0;
    let voidedCount = 0;
    for (const m of movements) {
      if (m.status === 'ANULADO') {
        voidedCount += 1;
        continue;
      }
      activeCount += 1;
      const usd = toUsdEquivalent(m.amount, m.currency, exchangeRate);
      if (m.type === 'ENTRADA') inflowsUsd += usd;
      else outflowsUsd += usd;
    }
    return { inflowsUsd, outflowsUsd, activeCount, voidedCount };
  }, [movements, exchangeRate]);

  return (
    <div className="space-y-5">
      {/* Top action bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Libro de Movimientos
          </h2>
          <p className="text-xs text-slate-500">
            Registro inmutable con trazabilidad completa. Nada se borra; solo se anula con motivo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditCategories && (
            <button
              type="button"
              onClick={onOpenCategoryManager}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#99E0D7] hover:bg-[#E6F7F5] hover:text-[#008575]"
            >
              <Settings2 className="h-4 w-4" />
              Categorías
            </button>
          )}

          <button
            type="button"
            onClick={() => onQuickCreate('ENTRADA')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#00B19D] px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-[#00B19D]/20 transition-colors hover:bg-[#009B89]"
          >
            <Plus className="h-4 w-4" />
            Registrar Entrada
          </button>

          <button
            type="button"
            onClick={() => onQuickCreate('SALIDA')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-[#FFF1F2] px-4 py-2.5 text-xs font-bold text-[#E11D48] transition-colors hover:bg-rose-100"
          >
            <Minus className="h-4 w-4" />
            Registrar Salida
          </button>

          <button
            type="button"
            onClick={onOpenTransfer}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-bold text-sky-700 transition-colors hover:bg-sky-100"
          >
            <ArrowLeftRight className="h-4 w-4" />
            Canje / Traslado
          </button>

          <button
            type="button"
            disabled={movements.length === 0}
            onClick={() => exportMovementsToExcel(movements)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            title="Exportar a Excel (.xlsx)"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Excel
          </button>

          <button
            type="button"
            disabled={movements.length === 0}
            onClick={() => exportMovementsToPdf(movements, companyName)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            title="Exportar a PDF"
          >
            <Download className="h-4 w-4 text-rose-500" />
            PDF
          </button>
        </div>
      </div>

      {/* Filters card */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xs sm:p-5 space-y-4">
        {/* Search + quick date presets + mobile filter toggle */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por tercero, folio, referencia, categoría o nota..."
              value={filters.search ?? ''}
              onChange={(e) =>
                onChangeFilters({ ...filters, search: e.target.value })
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#00B19D] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => applyDatePreset('HOY')}
                className="rounded-lg px-2.5 py-1 text-slate-600 transition-colors hover:bg-white hover:text-[#008575]"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('7D')}
                className="rounded-lg px-2.5 py-1 text-slate-600 transition-colors hover:bg-white hover:text-[#008575]"
              >
                7 días
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('TODO')}
                className="rounded-lg px-2.5 py-1 text-slate-600 transition-colors hover:bg-white hover:text-[#008575]"
              >
                Todo
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowFiltersMobile((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-slate-700 md:hidden"
            >
              <Filter className="h-3.5 w-3.5" />
              Filtros
            </button>
          </div>
        </div>

        {/* Filter dropdowns */}
        <div
          className={`grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 ${
            showFiltersMobile ? 'grid' : 'hidden md:grid'
          }`}
        >
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Desde
            </label>
            <input
              type="date"
              value={filters.dateFrom ?? ''}
              onChange={(e) =>
                onChangeFilters({ ...filters, dateFrom: e.target.value })
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Hasta
            </label>
            <input
              type="date"
              value={filters.dateTo ?? ''}
              onChange={(e) =>
                onChangeFilters({ ...filters, dateTo: e.target.value })
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Tipo
            </label>
            <select
              value={filters.type ?? 'TODOS'}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  type: e.target.value as MovementType | 'TODOS',
                })
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
            >
              <option value="TODOS">Todos</option>
              <option value="ENTRADA">Entradas</option>
              <option value="SALIDA">Salidas</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Método
            </label>
            <select
              value={filters.method ?? 'TODOS'}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  method: e.target.value as PaymentMethod | 'TODOS',
                })
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
            >
              <option value="TODOS">Todos</option>
              {PAYMENT_METHODS_ORDER.map((code) => (
                <option key={code} value={code}>
                  {PAYMENT_METHOD_META[code].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Categoría
            </label>
            <select
              value={filters.categoryId ?? 'TODAS'}
              onChange={(e) =>
                onChangeFilters({ ...filters, categoryId: e.target.value })
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
            >
              <option value="TODAS">Todas</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name} {!cat.isActive ? '(inactiva)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Estado
            </label>
            <select
              value={filters.status ?? 'TODOS'}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  status: e.target.value as MovementStatus | 'TODOS',
                })
              }
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
            >
              <option value="TODOS">Todos</option>
              <option value="ACTIVO">Activos</option>
              <option value="ANULADO">Anulados</option>
            </select>
          </div>
        </div>

        {/* Filter result summary strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-500">
            <span>
              <strong className="text-slate-800">{movements.length}</strong>{' '}
              resultado{movements.length === 1 ? '' : 's'} ({totals.activeCount}{' '}
              activos, {totals.voidedCount} anulados)
            </span>
            <span className="tabular-nums">
              Entradas:{' '}
              <strong className="text-[#059669]">
                +{formatCurrency(totals.inflowsUsd, 'USD')}
              </strong>
            </span>
            <span className="tabular-nums">
              Salidas:{' '}
              <strong className="text-[#E11D48]">
                -{formatCurrency(totals.outflowsUsd, 'USD')}
              </strong>
            </span>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 font-semibold text-[#00B19D] hover:text-[#008575]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Limpiar filtros
            </button>
          )}
        </div>
      </section>

      {/* Complete table */}
      <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xs">
        {movements.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Search}
              title="No se encontraron movimientos"
              description="Ajusta los filtros o el texto de búsqueda para ver otros registros del historial."
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Limpiar filtros
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">Folio / Fecha</th>
                  <th className="px-4 py-3.5">Tipo</th>
                  <th className="px-4 py-3.5">Tercero / Nota</th>
                  <th className="px-4 py-3.5">Categoría</th>
                  <th className="px-4 py-3.5">Método</th>
                  <th className="px-4 py-3.5 text-right">Monto</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-5 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {movements.map((m) => {
                  const isIn = m.type === 'ENTRADA';
                  const isVoided = m.status === 'ANULADO';
                  return (
                    <tr
                      key={m.id}
                      className={`transition-colors hover:bg-[#F8FAFC] ${
                        isVoided ? 'bg-slate-50/40' : ''
                      }`}
                    >
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="text-xs font-bold text-slate-800">{m.folio}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatShortDate(m.createdAt)}
                        </p>
                      </td>

                      <td className="px-4 py-3.5">
                        <TypeBadge type={m.type} />
                      </td>

                      <td className="max-w-[260px] px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p
                            className={`truncate font-semibold ${
                              isVoided
                                ? 'line-through text-slate-400'
                                : 'text-slate-900'
                            }`}
                          >
                            {m.thirdParty}
                          </p>
                          <OriginBadge origin={m.origin} arqueoFolio={m.arqueoFolio} />
                        </div>
                        <p className="truncate text-xs text-slate-500">
                          {m.reference ? `${m.reference} · ` : ''}
                          {isVoided && m.voidReason
                            ? `Anulado: ${m.voidReason}`
                            : m.note}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                          {m.categoryName}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <MethodBadge method={m.method} />
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <span
                          className={`text-sm font-bold tabular-nums ${
                            isVoided
                              ? 'line-through text-slate-400'
                              : isIn
                              ? 'text-[#059669]'
                              : 'text-[#E11D48]'
                          }`}
                        >
                          {isIn ? '+' : '-'}
                          {formatByMethod(m.amount, m.method)}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <StatusBadge status={m.status} />
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {m.receiptPath && (() => {
                            const count = parseReceiptPaths(m.receiptPath).length;
                            return (
                              <button
                                type="button"
                                onClick={() => onPreviewReceipt(m.receiptPath!, m.folio)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#99E0D7] bg-[#E6F7F5] px-2 py-1.5 text-xs font-semibold text-[#008575] transition-colors hover:bg-[#d1f2ee]"
                                title={count > 1 ? `Ver ${count} comprobantes` : 'Ver comprobante adjunto'}
                              >
                                <Paperclip className="h-3.5 w-3.5" />
                                {count > 1 && <span className="text-[10px]">{count}</span>}
                              </button>
                            );
                          })()}

                          <button
                            type="button"
                            onClick={() => onSelectMovement(m)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                            title="Ver detalle y auditoría"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Ver
                          </button>

                          {!isVoided && canVoidMovements && (
                            <button
                              type="button"
                              onClick={() => onRequestVoid(m)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-xs font-semibold text-[#E11D48] transition-colors hover:bg-rose-100"
                              title="Anular con motivo obligatorio"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Anular
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
