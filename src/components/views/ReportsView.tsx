import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Calendar,
  ClipboardCheck,
  Download,
  Eye,
  FileSpreadsheet,
  Lock,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  ArqueoRecord,
  CashFlowFilters,
  CashFlowReport,
  Category,
  PaymentMethod,
  ReportDatePreset,
} from '../../types/cash';
import { PAYMENT_METHOD_META, PAYMENT_METHODS_ORDER } from '../../types/cash';
import {
  formatCurrency,
  formatDateTime,
  formatExchangeRate,
  getLocalDateInputValue,
  round2,
} from '../../utils/format';
import { exportCashFlowToExcel, exportCashFlowToPdf } from '../../utils/export';
import { ArqueoStatusBadge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';

type ReportTab = 'flujo' | 'arqueos';

interface ReportsViewProps {
  initialTab?: ReportTab;
  companyName: string;
  categories: Category[];
  arqueos: ArqueoRecord[];
  canViewArqueoHistory: boolean;
  onLoadCashFlow: (filters: CashFlowFilters) => Promise<CashFlowReport>;
  onSelectArqueo: (record: ArqueoRecord) => void;
}

function getPresetRange(preset: Exclude<ReportDatePreset, 'PERSONALIZADO'>): {
  dateFrom: string;
  dateTo: string;
} {
  const now = new Date();
  const today = getLocalDateInputValue(now);

  if (preset === 'HOY') {
    return { dateFrom: today, dateTo: today };
  }

  if (preset === 'SEMANA') {
    const start = new Date(now);
    const day = start.getDay();
    // Semana iniciando lunes (ISO)
    const diffToMonday = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - diffToMonday);
    return { dateFrom: getLocalDateInputValue(start), dateTo: today };
  }

  // MES
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  return { dateFrom: getLocalDateInputValue(firstDay), dateTo: today };
}

function CashFlowSvgChart({ report }: { report: CashFlowReport }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const days = report.days;
  if (days.length === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Sin datos en este período"
        description="Ajusta el rango de fechas, la categoría o el método para visualizar el flujo de caja."
      />
    );
  }

  const maxVal = Math.max(
    ...days.flatMap((d) => [d.inflowsUsd, d.outflowsUsd]),
    10
  );
  const niceMax = round2(Math.ceil((maxVal * 1.15) / 10) * 10);

  const chartHeight = 230;
  const topPad = 18;
  const bottomPad = 34;
  const leftPad = 58;
  const rightPad = 18;
  const innerHeight = chartHeight - topPad - bottomPad;
  const slotWidth = Math.max(58, Math.min(110, 680 / Math.max(days.length, 1)));
  const svgWidth = Math.max(640, leftPad + rightPad + days.length * slotWidth);
  const barWidth = Math.min(26, Math.max(12, slotWidth * 0.28));

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const hoveredDay = hoveredIdx !== null ? days[hoveredIdx] : null;

  return (
    <div className="relative">
      {/* Legend + fixed-height hover summary (zero layout shift) */}
      <div className="mb-3 flex min-h-[40px] flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex shrink-0 items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#059669]" />
            Entradas (USD eq.)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#E11D48]" />
            Salidas (USD eq.)
          </span>
        </div>

        <div className="flex min-h-[30px] items-center">
          {hoveredDay ? (
            <div className="inline-flex items-center gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-[11px] font-semibold tabular-nums whitespace-nowrap">
              <span className="text-slate-700">{hoveredDay.label}</span>
              <span className="text-[#059669]">
                +{formatCurrency(hoveredDay.inflowsUsd, 'USD')}
              </span>
              <span className="text-[#E11D48]">
                -{formatCurrency(hoveredDay.outflowsUsd, 'USD')}
              </span>
              <span className="text-slate-600">
                Neto: {formatCurrency(hoveredDay.netUsd, 'USD', true)}
              </span>
            </div>
          ) : (
            <span className="px-2 py-1 text-[11px] text-slate-400 select-none whitespace-nowrap">
              Pasa el cursor sobre un día para ver el detalle
            </span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${svgWidth} ${chartHeight}`}
          className="h-[230px] w-full min-w-[540px]"
          role="img"
          aria-label="Gráfico de barras de entradas vs salidas"
        >
          {/* Horizontal gridlines + Y labels */}
          {ticks.map((t) => {
            const val = round2(niceMax * t);
            const y = topPad + innerHeight * (1 - t);
            return (
              <g key={t} className="pointer-events-none">
                <line
                  x1={leftPad}
                  x2={svgWidth - rightPad}
                  y1={y}
                  y2={y}
                  stroke={t === 0 ? '#CBD5E1' : '#E2E8F0'}
                  strokeDasharray={t === 0 ? undefined : '4 4'}
                />
                <text
                  x={leftPad - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#64748B"
                  fontSize="10"
                  fontWeight="500"
                >
                  ${val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Grouped bars */}
          {days.map((day, idx) => {
            const centerX = leftPad + idx * slotWidth + slotWidth / 2;
            const inHeight = Math.max(0, (day.inflowsUsd / niceMax) * innerHeight);
            const outHeight = Math.max(0, (day.outflowsUsd / niceMax) * innerHeight);
            const inY = topPad + innerHeight - inHeight;
            const outY = topPad + innerHeight - outHeight;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={day.dateKey}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                {/* Hover highlight background (decorative, smooth transition) */}
                <rect
                  x={leftPad + idx * slotWidth + 4}
                  y={topPad}
                  width={slotWidth - 8}
                  height={innerHeight}
                  rx={8}
                  fill="rgba(148, 163, 184, 0.16)"
                  className={`pointer-events-none transition-opacity duration-150 ${
                    isHovered ? 'opacity-100' : 'opacity-0'
                  }`}
                />

                {/* Entradas bar */}
                <rect
                  x={centerX - barWidth - 2}
                  y={inY}
                  width={barWidth}
                  height={Math.max(inHeight, day.inflowsUsd > 0 ? 3 : 0)}
                  rx={4}
                  fill={isHovered ? '#047857' : '#059669'}
                  className="pointer-events-none transition-colors duration-150"
                />

                {/* Salidas bar */}
                <rect
                  x={centerX + 2}
                  y={outY}
                  width={barWidth}
                  height={Math.max(outHeight, day.outflowsUsd > 0 ? 3 : 0)}
                  rx={4}
                  fill={isHovered ? '#BE123C' : '#E11D48'}
                  className="pointer-events-none transition-colors duration-150"
                />

                {/* X label (fixed fontWeight prevents horizontal/vertical jitter) */}
                <text
                  x={centerX}
                  y={chartHeight - 12}
                  textAnchor="middle"
                  fill={isHovered ? '#00B19D' : '#64748B'}
                  fontSize="11"
                  fontWeight="500"
                  className="pointer-events-none transition-colors duration-150"
                >
                  {day.label}
                </text>

                {/* Stable full-column hit target */}
                <rect
                  x={leftPad + idx * slotWidth}
                  y={topPad}
                  width={slotWidth}
                  height={innerHeight + bottomPad}
                  fill="transparent"
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function ReportsView({
  initialTab = 'flujo',
  companyName,
  categories,
  arqueos,
  canViewArqueoHistory,
  onLoadCashFlow,
  onSelectArqueo,
}: ReportsViewProps) {
  const [activeTab, setActiveTab] = useState<ReportTab>(initialTab);
  const [preset, setPreset] = useState<ReportDatePreset>('MES');
  const [filters, setFilters] = useState<CashFlowFilters>(() => ({
    ...getPresetRange('MES'),
    categoryId: 'TODAS',
    method: 'TODOS',
  }));
  const [report, setReport] = useState<CashFlowReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(true);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let active = true;
    setLoadingReport(true);
    void onLoadCashFlow(filters)
      .then((res) => {
        if (active) setReport(res);
      })
      .finally(() => {
        if (active) setLoadingReport(false);
      });
    return () => {
      active = false;
    };
  }, [filters, onLoadCashFlow]);

  const handleSelectPreset = (nextPreset: ReportDatePreset) => {
    setPreset(nextPreset);
    if (nextPreset === 'PERSONALIZADO') return;
    const range = getPresetRange(nextPreset);
    setFilters((prev) => ({ ...prev, ...range }));
  };

  const singleMethodMeta = useMemo(() => {
    if (!filters.method || filters.method === 'TODOS') return null;
    return PAYMENT_METHOD_META[filters.method];
  }, [filters.method]);

  const arqueoStats = useMemo(() => {
    let balanced = 0;
    let totalDiffUsd = 0;
    for (const a of arqueos) {
      if (a.overallStatus === 'CUADRADO') balanced += 1;
      totalDiffUsd = round2(totalDiffUsd + a.totalDifferenceUsd);
    }
    return { total: arqueos.length, balanced, totalDiffUsd };
  }, [arqueos]);

  return (
    <div className="space-y-6">
      {/* Segmented header tabs */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Reportes y Auditoría
          </h2>
          <p className="text-xs text-slate-500">
            Analítica de flujo de caja y registro cronológico de arqueos cerrados
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-xs self-start">
          <button
            type="button"
            onClick={() => setActiveTab('flujo')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
              activeTab === 'flujo'
                ? 'bg-[#E6F7F5] text-[#008575]'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            Flujo de Caja
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('arqueos')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
              activeTab === 'arqueos'
                ? 'bg-[#E6F7F5] text-[#008575]'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            Historial de Arqueos
            {canViewArqueoHistory ? (
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                {arqueos.length}
              </span>
            ) : (
              <Lock className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>
        </div>
      </div>

      {/* ================= TAB 1: FLUJO DE CAJA ================= */}
      {activeTab === 'flujo' && (
        <div className="space-y-5">
          {/* Filters */}
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xs sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1 text-xs font-semibold">
                {(
                  [
                    { id: 'HOY', label: 'Hoy' },
                    { id: 'SEMANA', label: 'Esta Semana' },
                    { id: 'MES', label: 'Este Mes' },
                    { id: 'PERSONALIZADO', label: 'Personalizado' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPreset(item.id)}
                    className={`rounded-lg px-3 py-1.5 transition-all ${
                      preset === item.id
                        ? 'bg-white text-[#008575] shadow-xs ring-1 ring-[#99E0D7]'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {report && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">
                    Tasa ref.:{' '}
                    <strong className="text-slate-700 tabular-nums">
                      $1 = Bs. {formatExchangeRate(report.exchangeRateVesPerUsd)}
                    </strong>{' '}
                    · {report.totalMovements} mov. <span className="text-slate-400">(sin traslados)</span>
                  </span>

                  <button
                    type="button"
                    disabled={report.totalMovements === 0}
                    onClick={() => exportCashFlowToExcel(report)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                    Excel
                  </button>

                  <button
                    type="button"
                    disabled={report.totalMovements === 0}
                    onClick={() => exportCashFlowToPdf(report, companyName)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5 text-rose-500" />
                    PDF
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <Calendar className="h-3 w-3" />
                  Desde
                </label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => {
                    setPreset('PERSONALIZADO');
                    setFilters((prev) => ({ ...prev, dateFrom: e.target.value }));
                  }}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <Calendar className="h-3 w-3" />
                  Hasta
                </label>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => {
                    setPreset('PERSONALIZADO');
                    setFilters((prev) => ({ ...prev, dateTo: e.target.value }));
                  }}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Categoría
                </label>
                <select
                  value={filters.categoryId ?? 'TODAS'}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, categoryId: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
                >
                  <option value="TODAS">Todas las categorías</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Método / Moneda
                </label>
                <select
                  value={filters.method ?? 'TODOS'}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      method: e.target.value as PaymentMethod | 'TODOS',
                    }))
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
                >
                  <option value="TODOS">Todos los métodos</option>
                  {PAYMENT_METHODS_ORDER.map((code) => (
                    <option key={code} value={code}>
                      {PAYMENT_METHOD_META[code].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* KPI Cards */}
          {loadingReport || !report ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 animate-pulse">
              <div className="h-28 rounded-2xl border border-[#E2E8F0] bg-white" />
              <div className="h-28 rounded-2xl border border-[#E2E8F0] bg-white" />
              <div className="h-28 rounded-2xl border border-[#E2E8F0] bg-white" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Total Entradas
                    </p>
                    <p className="mt-1.5 text-2xl font-extrabold text-[#059669] tabular-nums">
                      +{formatCurrency(report.totalInflowsUsd, 'USD')}
                    </p>
                    {singleMethodMeta?.currency === 'VES' &&
                      report.totalInflowsNative !== undefined && (
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {formatCurrency(report.totalInflowsNative, 'VES', true)}
                        </p>
                      )}
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#059669]">
                    <ArrowDownLeft className="h-5 w-5" />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Total Salidas
                    </p>
                    <p className="mt-1.5 text-2xl font-extrabold text-[#E11D48] tabular-nums">
                      -{formatCurrency(report.totalOutflowsUsd, 'USD')}
                    </p>
                    {singleMethodMeta?.currency === 'VES' &&
                      report.totalOutflowsNative !== undefined && (
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {formatCurrency(-report.totalOutflowsNative, 'VES')}
                        </p>
                      )}
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFF1F2] text-[#E11D48]">
                    <ArrowUpRight className="h-5 w-5" />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Flujo Neto
                    </p>
                    <p
                      className={`mt-1.5 text-2xl font-extrabold tabular-nums ${
                        report.netUsd < 0 ? 'text-[#E11D48]' : 'text-slate-900'
                      }`}
                    >
                      {formatCurrency(report.netUsd, 'USD', true)}
                    </p>
                    {singleMethodMeta?.currency === 'VES' &&
                      report.netNative !== undefined && (
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {formatCurrency(report.netNative, 'VES', true)}
                        </p>
                      )}
                  </div>
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                      report.netUsd < 0
                        ? 'bg-[#FFF1F2] text-[#E11D48]'
                        : 'bg-[#E6F7F5] text-[#00B19D]'
                    }`}
                  >
                    {report.netUsd < 0 ? (
                      <TrendingDown className="h-5 w-5" />
                    ) : (
                      <TrendingUp className="h-5 w-5" />
                    )}
                  </div>
                </div>
              </div>

              {/* SVG Bar Chart */}
              <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
                <h3 className="mb-4 text-sm font-bold text-slate-900">
                  Comparativo Diario: Entradas vs Salidas
                </h3>
                <CashFlowSvgChart report={report} />
              </section>

              {/* Tables: By Day & By Category */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {/* Daily table */}
                <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xs lg:col-span-2">
                  <div className="border-b border-[#E2E8F0] px-5 py-3.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      Detalle de Flujo por Día
                    </h3>
                  </div>

                  {report.days.length === 0 ? (
                    <p className="px-5 py-8 text-center text-xs text-slate-500">
                      No hay movimientos activos en el rango seleccionado.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            <th className="px-5 py-3">Fecha</th>
                            <th className="px-3 py-3 text-center">Movs.</th>
                            <th className="px-3 py-3 text-right">Entradas</th>
                            <th className="px-3 py-3 text-right">Salidas</th>
                            <th className="px-5 py-3 text-right">Neto</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {report.days.map((d) => (
                            <tr key={d.dateKey} className="hover:bg-[#F8FAFC]">
                              <td className="px-5 py-3 font-semibold text-slate-800 whitespace-nowrap">
                                {d.label}
                                <span className="ml-2 text-[10px] font-normal text-slate-400">
                                  {d.dateKey}
                                </span>
                              </td>
                              <td className="px-3 py-3 text-center text-slate-500 tabular-nums">
                                {d.count}
                              </td>
                              <td className="px-3 py-3 text-right font-semibold text-[#059669] tabular-nums">
                                +{formatCurrency(d.inflowsUsd, 'USD')}
                              </td>
                              <td className="px-3 py-3 text-right font-semibold text-[#E11D48] tabular-nums">
                                -{formatCurrency(d.outflowsUsd, 'USD')}
                              </td>
                              <td
                                className={`px-5 py-3 text-right font-bold tabular-nums ${
                                  d.netUsd < 0 ? 'text-[#E11D48]' : 'text-slate-900'
                                }`}
                              >
                                {formatCurrency(d.netUsd, 'USD', true)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 border-[#E2E8F0] bg-[#F8FAFC] font-bold">
                            <td className="px-5 py-3 text-slate-900">Total Período</td>
                            <td className="px-3 py-3 text-center text-slate-700 tabular-nums">
                              {report.totalMovements}
                            </td>
                            <td className="px-3 py-3 text-right text-[#059669] tabular-nums">
                              +{formatCurrency(report.totalInflowsUsd, 'USD')}
                            </td>
                            <td className="px-3 py-3 text-right text-[#E11D48] tabular-nums">
                              -{formatCurrency(report.totalOutflowsUsd, 'USD')}
                            </td>
                            <td
                              className={`px-5 py-3 text-right tabular-nums ${
                                report.netUsd < 0 ? 'text-[#E11D48]' : 'text-slate-900'
                              }`}
                            >
                              {formatCurrency(report.netUsd, 'USD', true)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </section>

                {/* Category summary */}
                <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xs">
                  <div className="border-b border-[#E2E8F0] px-5 py-3.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      Por Categoría
                    </h3>
                  </div>

                  {report.byCategory.length === 0 ? (
                    <p className="px-5 py-8 text-center text-xs text-slate-500">
                      Sin movimientos.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E2E8F0]">
                      {report.byCategory.map((c) => (
                        <li key={c.categoryId} className="px-5 py-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800 truncate">
                              {c.categoryName}
                            </span>
                            <span
                              className={`font-bold tabular-nums ${
                                c.netUsd < 0 ? 'text-[#E11D48]' : 'text-[#059669]'
                              }`}
                            >
                              {formatCurrency(c.netUsd, 'USD', true)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                            <span>{c.count} mov.</span>
                            <span>
                              +{formatCurrency(c.inflowsUsd, 'USD')} / -
                              {formatCurrency(c.outflowsUsd, 'USD')}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================= TAB 2: HISTORIAL DE ARQUEOS ================= */}
      {activeTab === 'arqueos' && !canViewArqueoHistory && (
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center shadow-xs">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <Lock className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-bold text-slate-900">
            Historial de descuadres restringido
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500">
            La vista de rol <strong>OPERADOR</strong> no tiene permisos para consultar el historial completo de arqueos ni las diferencias acumuladas. Cambia a <strong>ADMIN</strong> en la barra superior para auditar los cierres.
          </p>
        </section>
      )}

      {activeTab === 'arqueos' && canViewArqueoHistory && (
        <div className="space-y-5">
          {/* Quick stats */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Arqueos Realizados
              </p>
              <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums">
                {arqueoStats.total}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Cierres Cuadrados
              </p>
              <p className="mt-1.5 text-2xl font-extrabold text-[#059669] tabular-nums">
                {arqueoStats.balanced}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Diferencia Acumulada (USD eq.)
              </p>
              <p
                className={`mt-1.5 text-2xl font-extrabold tabular-nums ${
                  arqueoStats.totalDiffUsd < 0 ? 'text-[#E11D48]' : 'text-[#059669]'
                }`}
              >
                {formatCurrency(arqueoStats.totalDiffUsd, 'USD', true)}
              </p>
            </div>
          </div>

          <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xs">
            <div className="border-b border-[#E2E8F0] px-6 py-4">
              <h3 className="text-sm font-bold text-slate-900">
                Historial Cronológico de Cierres
              </h3>
              <p className="text-xs text-slate-500">
                Consulta el detalle de billetes contado y reimprime cualquier comprobante de arqueo.
              </p>
            </div>

            {arqueos.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={ClipboardCheck}
                  title="Aún no hay arqueos registrados"
                  description="Ve al módulo Arqueo de Caja para realizar tu primer cierre ciego y auditar el efectivo."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-5 py-3.5">Folio / Fecha</th>
                      <th className="px-4 py-3.5">Usuario</th>
                      <th className="px-4 py-3.5 text-right">Saldo Esperado</th>
                      <th className="px-4 py-3.5 text-right">Saldo Contado</th>
                      <th className="px-4 py-3.5 text-right">Diferencia</th>
                      <th className="px-4 py-3.5">Estado</th>
                      <th className="px-5 py-3.5 text-right">Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {arqueos.map((arq) => {
                      const isMixed = arq.overallStatus === 'MIXTO';
                      const isShort = arq.overallStatus === 'FALTANTE' || arq.totalDifferenceUsd < 0;
                      return (
                        <tr key={arq.id} className="transition-colors hover:bg-[#F8FAFC]">
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <p className="text-xs font-bold text-slate-900">{arq.folio}</p>
                            <p className="text-[11px] text-slate-500">
                              {formatDateTime(arq.createdAt)}
                            </p>
                          </td>

                          <td className="px-4 py-3.5">
                            <p className="font-medium text-slate-800">{arq.createdBy}</p>
                            {arq.adjustmentsCount > 0 && (
                              <span className="mt-0.5 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
                                <Scale className="h-2.5 w-2.5" />
                                {arq.adjustmentsCount} ajuste{arq.adjustmentsCount > 1 ? 's' : ''}
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                            {formatCurrency(arq.totalExpectedUsd, 'USD')}
                          </td>

                          <td className="px-4 py-3.5 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatCurrency(arq.totalCountedUsd, 'USD')}
                          </td>

                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${
                                isMixed
                                  ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                                  : isShort
                                  ? 'bg-[#FFF1F2] text-[#E11D48]'
                                  : 'bg-[#ECFDF5] text-[#059669]'
                              }`}
                            >
                              {formatCurrency(arq.totalDifferenceUsd, 'USD', true)}
                            </span>
                          </td>

                          <td className="px-4 py-3.5">
                            <ArqueoStatusBadge status={arq.overallStatus} />
                          </td>

                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onSelectArqueo(arq)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#99E0D7] hover:bg-[#E6F7F5] hover:text-[#008575]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Ver billetes
                            </button>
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
      )}
    </div>
  );
}
