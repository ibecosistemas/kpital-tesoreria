import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { CashFlowReport, CashMovement } from '../types/cash';
import { PAYMENT_METHOD_META } from '../types/cash';
import { formatByMethod, formatCurrency, formatDateTime, round2 } from './format';

function dateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function exportMovementsToExcel(movements: CashMovement[], fileLabel = 'movimientos'): void {
  const rows = movements.map((m) => ({
    Folio: m.folio,
    Fecha: formatDateTime(m.createdAt),
    Origen: m.origin === 'TRASLADO' ? 'TRASLADO' : m.origin === 'AJUSTE_ARQUEO' ? 'AJUSTE_ARQUEO' : 'MANUAL',
    Dirección: m.type,
    Método: PAYMENT_METHOD_META[m.method].label,
    Moneda: m.currency,
    Monto: round2(m.type === 'ENTRADA' ? m.amount : -m.amount),
    Categoría: m.categoryName,
    Tercero: m.thirdParty,
    Referencia: m.reference ?? '',
    Nota: m.note,
    Estado: m.status,
    Usuario: m.createdBy,
    'Motivo Anulación': m.voidReason ?? '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Movimientos');
  XLSX.writeFile(workbook, `kpital-${fileLabel}-${dateStamp()}.xlsx`);
}

export function exportMovementsToPdf(
  movements: CashMovement[],
  companyName: string
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('KPITAL · Libro de Movimientos de Caja Única', 14, 15);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${companyName}  ·  Generado: ${formatDateTime(new Date().toISOString())}  ·  Registros: ${movements.length}`,
    14,
    21
  );

  autoTable(doc, {
    startY: 26,
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [0, 177, 157], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    head: [['Folio', 'Fecha', 'Tipo', 'Método', 'Categoría', 'Tercero', 'Referencia', 'Monto', 'Estado']],
    body: movements.map((m) => [
      m.folio,
      formatDateTime(m.createdAt),
      m.origin === 'TRASLADO' ? `TRASLADO (${m.type === 'ENTRADA' ? '+' : '-'})` : m.origin === 'AJUSTE_ARQUEO' ? 'AJUSTE' : m.type,
      PAYMENT_METHOD_META[m.method].shortLabel,
      m.categoryName,
      m.thirdParty,
      m.reference ?? '—',
      `${m.type === 'ENTRADA' ? '+' : '-'}${formatByMethod(m.amount, m.method)}`,
      m.status,
    ]),
  });

  doc.save(`kpital-movimientos-${dateStamp()}.pdf`);
}

export function exportCashFlowToExcel(report: CashFlowReport): void {
  const dayRows = report.days.map((d) => ({
    Fecha: d.dateKey,
    Etiqueta: d.label,
    Movimientos: d.count,
    'Entradas (USD eq.)': round2(d.inflowsUsd),
    'Salidas (USD eq.)': round2(d.outflowsUsd),
    'Flujo Neto (USD eq.)': round2(d.netUsd),
  }));

  const catRows = report.byCategory.map((c) => ({
    Categoría: c.categoryName,
    Movimientos: c.count,
    'Entradas (USD eq.)': round2(c.inflowsUsd),
    'Salidas (USD eq.)': round2(c.outflowsUsd),
    'Neto (USD eq.)': round2(c.netUsd),
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dayRows), 'Flujo por Día');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catRows), 'Por Categoría');
  XLSX.writeFile(wb, `kpital-flujo-caja-${report.dateFrom}_a_${report.dateTo}.xlsx`);
}

export function exportCashFlowToPdf(
  report: CashFlowReport,
  companyName: string
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('Reporte Contable de Flujo de Caja', 14, 16);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${companyName}  ·  Período: ${report.dateFrom} al ${report.dateTo}  ·  Tasa ref.: Bs. ${report.exchangeRateVesPerUsd.toFixed(2)}`,
    14,
    22
  );

  // KPI summary boxes
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 27, 58, 17, 2, 2, 'FD');
  doc.roundedRect(76, 27, 58, 17, 2, 2, 'FD');
  doc.roundedRect(138, 27, 58, 17, 2, 2, 'FD');

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('TOTAL ENTRADAS (USD eq.)', 18, 33);
  doc.text('TOTAL SALIDAS (USD eq.)', 80, 33);
  doc.text('FLUJO NETO (USD eq.)', 142, 33);

  doc.setFontSize(11);
  doc.setTextColor(5, 150, 105);
  doc.text(`+${formatCurrency(report.totalInflowsUsd, 'USD')}`, 18, 40);
  doc.setTextColor(225, 29, 72);
  doc.text(`-${formatCurrency(report.totalOutflowsUsd, 'USD')}`, 80, 40);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCurrency(report.netUsd, 'USD', true), 142, 40);

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Flujo Diario (excluye canjes / traslados internos)', 14, 52);

  autoTable(doc, {
    startY: 55,
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [0, 177, 157], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    head: [['Fecha', 'Movs.', 'Entradas (USD)', 'Salidas (USD)', 'Neto (USD)']],
    body: report.days.map((d) => [
      `${d.label} (${d.dateKey})`,
      String(d.count),
      `+${formatCurrency(d.inflowsUsd, 'USD')}`,
      `-${formatCurrency(d.outflowsUsd, 'USD')}`,
      formatCurrency(d.netUsd, 'USD', true),
    ]),
    foot: [[
      'Total Período',
      String(report.totalMovements),
      `+${formatCurrency(report.totalInflowsUsd, 'USD')}`,
      `-${formatCurrency(report.totalOutflowsUsd, 'USD')}`,
      formatCurrency(report.netUsd, 'USD', true),
    ]],
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
  });

  const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Resumen por Categoría', 14, lastY + 10);

  autoTable(doc, {
    startY: lastY + 13,
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    head: [['Categoría', 'Movs.', 'Entradas (USD)', 'Salidas (USD)', 'Neto (USD)']],
    body: report.byCategory.map((c) => [
      c.categoryName,
      String(c.count),
      `+${formatCurrency(c.inflowsUsd, 'USD')}`,
      `-${formatCurrency(c.outflowsUsd, 'USD')}`,
      formatCurrency(c.netUsd, 'USD', true),
    ]),
  });

  doc.save(`kpital-reporte-flujo-${report.dateFrom}_a_${report.dateTo}.pdf`);
}
