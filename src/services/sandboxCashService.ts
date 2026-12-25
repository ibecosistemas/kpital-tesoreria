import type {
  AlertSettings,
  ArqueoDifferenceStatus,
  ArqueoMethodResult,
  ArqueoRecord,
  CashFlowCategoryRow,
  CashFlowDayRow,
  CashFlowFilters,
  CashFlowReport,
  CashMovement,
  CashSummary,
  Category,
  CreateArqueoInput,
  CreateMovementInput,
  CreateTransferInput,
  ICashService,
  MethodBreakdown,
  MovementFilters,
  MovementType,
  PaymentMethod,
  TransferResult,
  TreasurySettings,
  VoidMovementInput,
} from '../types/cash';
import {
  ARQUEO_CATEGORY_ID,
  PAYMENT_METHOD_META,
  PAYMENT_METHODS_ORDER,
} from '../types/cash';
import { addMoney, isSameLocalDay, round2, subMoney, toUsdEquivalent } from '../utils/format';

const KEYS = {
  movements: 'kpital.sandbox.v1.movements',
  categories: 'kpital.sandbox.v1.categories',
  arqueos: 'kpital.sandbox.v1.arqueos',
  rate: 'kpital.sandbox.v1.rate',
  seq: 'kpital.sandbox.v1.seq',
  arqSeq: 'kpital.sandbox.v1.arqSeq',
} as const;

const SANDBOX_RATE = 55.0;

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write<T>(key: string, val: T): void {
  window.localStorage.setItem(key, JSON.stringify(val));
}

function seedCategories(): Category[] {
  const now = new Date().toISOString();
  return [
    { id: 'cat-ventas', name: 'Ventas (Demo)', suggestedType: 'ENTRADA', isActive: true, createdAt: now },
    { id: 'cat-proveedores', name: 'Proveedores (Demo)', suggestedType: 'SALIDA', isActive: true, createdAt: now },
    { id: 'cat-gastos-op', name: 'Gastos Operativos (Demo)', suggestedType: 'SALIDA', isActive: true, createdAt: now },
    { id: 'cat-traslado', name: 'Canje / Traslado', isActive: true, createdAt: now },
    { id: ARQUEO_CATEGORY_ID, name: 'Ajuste de Arqueo', isActive: true, createdAt: now },
  ];
}

function seedMovements(): CashMovement[] {
  const now = Date.now();
  const h = (hrsAgo: number) => new Date(now - hrsAgo * 60 * 60 * 1000).toISOString();
  return [
    {
      id: 'sbx-005',
      folio: 'SBX-00005',
      type: 'SALIDA',
      amount: 120,
      method: 'EFECTIVO_USD',
      currency: 'USD',
      exchangeRateAtEntry: SANDBOX_RATE,
      categoryId: 'cat-gastos-op',
      categoryName: 'Gastos Operativos (Demo)',
      thirdParty: 'Proveedor Ficticio Express',
      reference: 'DEMO-105',
      note: 'Compra ficticia de prueba',
      status: 'ACTIVO',
      origin: 'MANUAL',
      createdAt: h(1),
      createdBy: 'Técnico Sandbox',
    },
    {
      id: 'sbx-004',
      folio: 'SBX-00004',
      type: 'ENTRADA',
      amount: 8250,
      method: 'EFECTIVO_VES',
      currency: 'VES',
      exchangeRateAtEntry: SANDBOX_RATE,
      categoryId: 'cat-ventas',
      categoryName: 'Ventas (Demo)',
      thirdParty: 'Cliente Mostrador Demo',
      reference: 'DEMO-104',
      note: 'Venta ficticia en bolívares',
      status: 'ACTIVO',
      origin: 'MANUAL',
      createdAt: h(2),
      createdBy: 'Técnico Sandbox',
    },
    {
      id: 'sbx-003',
      folio: 'SBX-00003',
      type: 'ENTRADA',
      amount: 1200,
      method: 'DIGITAL',
      currency: 'USD',
      exchangeRateAtEntry: SANDBOX_RATE,
      categoryId: 'cat-ventas',
      categoryName: 'Ventas (Demo)',
      thirdParty: 'Banco Demo Zelle',
      reference: 'DEMO-103',
      note: 'Saldo ficticio digital inicial',
      status: 'ACTIVO',
      origin: 'MANUAL',
      createdAt: h(24),
      createdBy: 'Técnico Sandbox',
    },
    {
      id: 'sbx-002',
      folio: 'SBX-00002',
      type: 'ENTRADA',
      amount: 16500,
      method: 'EFECTIVO_VES',
      currency: 'VES',
      exchangeRateAtEntry: SANDBOX_RATE,
      categoryId: 'cat-ventas',
      categoryName: 'Ventas (Demo)',
      thirdParty: 'Base Ficticia VES',
      reference: 'DEMO-102',
      note: 'Fondo ficticio en Bs.',
      status: 'ACTIVO',
      origin: 'MANUAL',
      createdAt: h(48),
      createdBy: 'Técnico Sandbox',
    },
    {
      id: 'sbx-001',
      folio: 'SBX-00001',
      type: 'ENTRADA',
      amount: 500,
      method: 'EFECTIVO_USD',
      currency: 'USD',
      exchangeRateAtEntry: SANDBOX_RATE,
      categoryId: 'cat-ventas',
      categoryName: 'Ventas (Demo)',
      thirdParty: 'Base Ficticia USD',
      reference: 'DEMO-101',
      note: 'Fondo ficticio en dólares',
      status: 'ACTIVO',
      origin: 'MANUAL',
      createdAt: h(48),
      createdBy: 'Técnico Sandbox',
    },
  ];
}

function ensureSandbox(): void {
  if (!read<Category[]>(KEYS.categories)) write(KEYS.categories, seedCategories());
  if (!read<CashMovement[]>(KEYS.movements)) {
    const m = seedMovements();
    write(KEYS.movements, m);
    write(KEYS.seq, m.length);
  }
  if (!read<ArqueoRecord[]>(KEYS.arqueos)) {
    write(KEYS.arqueos, []);
    write(KEYS.arqSeq, 0);
  }
  if (!read<number>(KEYS.rate)) write(KEYS.rate, SANDBOX_RATE);
}

function nextSeq(key: string, prefix: string): string {
  const n = (read<number>(key) ?? 0) + 1;
  write(key, n);
  return `${prefix}-${String(n).padStart(5, '0')}`;
}

function resolveOverall(methods: ArqueoMethodResult[]): ArqueoDifferenceStatus {
  const hasF = methods.some((m) => m.status === 'FALTANTE');
  const hasS = methods.some((m) => m.status === 'SOBRANTE');
  if (hasF && hasS) return 'MIXTO';
  if (hasF) return 'FALTANTE';
  if (hasS) return 'SOBRANTE';
  return 'CUADRADO';
}

/**
 * Servicio completamente aislado en localStorage para el MODO SANDBOX TÉCNICO.
 * NUNCA realiza llamadas a Supabase ni afecta las cuentas reales de la empresa.
 */
class SandboxCashService implements ICashService {
  private listMovs(): CashMovement[] {
    ensureSandbox();
    return [...(read<CashMovement[]>(KEYS.movements) ?? [])].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async getMovements(filters?: MovementFilters): Promise<CashMovement[]> {
    let list = this.listMovs();
    if (!filters) return list;
    if (filters.type && filters.type !== 'TODOS') list = list.filter((m) => m.type === filters.type);
    if (filters.method && filters.method !== 'TODOS') list = list.filter((m) => m.method === filters.method);
    if (filters.categoryId && filters.categoryId !== 'TODAS') list = list.filter((m) => m.categoryId === filters.categoryId);
    if (filters.status && filters.status !== 'TODOS') list = list.filter((m) => m.status === filters.status);
    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      list = list.filter(
        (m) =>
          m.folio.toLowerCase().includes(q) ||
          m.thirdParty.toLowerCase().includes(q) ||
          m.note.toLowerCase().includes(q) ||
          m.categoryName.toLowerCase().includes(q)
      );
    }
    return list;
  }

  async getRecentMovements(limit = 10): Promise<CashMovement[]> {
    return this.listMovs().slice(0, limit);
  }

  async getMovementById(id: string): Promise<CashMovement | null> {
    return this.listMovs().find((m) => m.id === id) ?? null;
  }

  async createMovement(input: CreateMovementInput): Promise<CashMovement> {
    ensureSandbox();
    const cats = read<Category[]>(KEYS.categories) ?? [];
    const cat = cats.find((c) => c.id === input.categoryId) ?? cats[0];
    const rate = read<number>(KEYS.rate) ?? SANDBOX_RATE;

    const m: CashMovement = {
      id: `sbx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      folio: nextSeq(KEYS.seq, 'SBX'),
      type: input.type,
      amount: round2(input.amount),
      method: input.method,
      currency: PAYMENT_METHOD_META[input.method].currency,
      exchangeRateAtEntry: rate,
      categoryId: cat.id,
      categoryName: cat.name,
      thirdParty: input.thirdParty.trim(),
      reference: input.reference?.trim() || undefined,
      note: input.note.trim() || 'Registro de prueba en Sandbox',
      status: 'ACTIVO',
      origin: 'MANUAL',
      createdAt: new Date().toISOString(),
      createdBy: input.createdBy ?? 'Técnico Sandbox',
    };
    write(KEYS.movements, [m, ...this.listMovs()]);
    return m;
  }

  async voidMovement(id: string, input: VoidMovementInput): Promise<CashMovement> {
    const list = this.listMovs();
    const idx = list.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error('Movimiento sandbox no encontrado.');
    const updated: CashMovement = {
      ...list[idx],
      status: 'ANULADO',
      voidReason: input.reason.trim(),
      voidedAt: new Date().toISOString(),
      voidedBy: input.voidedBy ?? 'Técnico Sandbox',
    };
    list[idx] = updated;
    write(KEYS.movements, list);
    return updated;
  }

  async getSummary(): Promise<CashSummary> {
    ensureSandbox();
    const rate = read<number>(KEYS.rate) ?? SANDBOX_RATE;
    const movs = this.listMovs();
    const now = new Date();

    const breakdown = {} as Record<PaymentMethod, MethodBreakdown>;
    for (const method of PAYMENT_METHODS_ORDER) {
      breakdown[method] = {
        method,
        currency: PAYMENT_METHOD_META[method].currency,
        nativeBalance: 0,
        balanceInUsd: 0,
        todayInflowsNative: 0,
        todayOutflowsNative: 0,
        activeCount: 0,
      };
    }

    let todayInUsd = 0;
    let todayOutUsd = 0;
    let activeCount = 0;
    let voidedCount = 0;
    let todayCount = 0;

    for (const m of movs) {
      if (m.status === 'ANULADO') {
        voidedCount += 1;
        continue;
      }
      activeCount += 1;
      const b = breakdown[m.method];
      b.nativeBalance = m.type === 'ENTRADA' ? addMoney(b.nativeBalance, m.amount) : subMoney(b.nativeBalance, m.amount);
      b.activeCount += 1;

      if (m.origin !== 'TRASLADO' && isSameLocalDay(m.createdAt, now)) {
        todayCount += 1;
        const usd = toUsdEquivalent(m.amount, m.currency, rate);
        if (m.type === 'ENTRADA') {
          b.todayInflowsNative = addMoney(b.todayInflowsNative, m.amount);
          todayInUsd = addMoney(todayInUsd, usd);
        } else {
          b.todayOutflowsNative = addMoney(b.todayOutflowsNative, m.amount);
          todayOutUsd = addMoney(todayOutUsd, usd);
        }
      }
    }

    let totalAvailableUsd = 0;
    for (const method of PAYMENT_METHODS_ORDER) {
      const b = breakdown[method];
      b.balanceInUsd = toUsdEquivalent(b.nativeBalance, b.currency, rate);
      totalAvailableUsd = addMoney(totalAvailableUsd, b.balanceInUsd);
    }

    return {
      totalAvailableUsd,
      todayInflowsUsd: todayInUsd,
      todayOutflowsUsd: todayOutUsd,
      todayNetUsd: subMoney(todayInUsd, todayOutUsd),
      breakdown,
      exchangeRateVesPerUsd: rate,
      totalActiveMovements: activeCount,
      totalVoidedMovements: voidedCount,
      todayMovementsCount: todayCount,
      lastUpdatedAt: new Date().toISOString(),
    };
  }

  async getCategories(): Promise<Category[]> {
    ensureSandbox();
    return [...(read<Category[]>(KEYS.categories) ?? [])];
  }

  async createCategory(name: string, suggestedType?: MovementType): Promise<Category> {
    const list = await this.getCategories();
    const cat: Category = {
      id: `cat-sbx-${Date.now()}`,
      name: name.trim(),
      suggestedType,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    write(KEYS.categories, [...list, cat]);
    return cat;
  }

  async updateCategory(id: string, patch: Partial<Pick<Category, 'name' | 'isActive' | 'suggestedType'>>): Promise<Category> {
    const list = await this.getCategories();
    const idx = list.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Categoría no encontrada.');
    list[idx] = { ...list[idx], ...patch };
    write(KEYS.categories, list);
    return list[idx];
  }

  async getSettings(): Promise<TreasurySettings> {
    ensureSandbox();
    return {
      companyName: 'SANDBOX PRUEBAS (FICTICIO)',
      cashRegisterName: 'Caja Sandbox Aislada',
      exchangeRateVesPerUsd: read<number>(KEYS.rate) ?? SANDBOX_RATE,
      updatedAt: new Date().toISOString(),
    };
  }

  async updateExchangeRate(rateVesPerUsd: number): Promise<TreasurySettings> {
    write(KEYS.rate, round2(rateVesPerUsd));
    return this.getSettings();
  }

  async createTransfer(input: CreateTransferInput): Promise<TransferResult> {
    const now = new Date().toISOString();
    const groupId = `grp-${Date.now()}`;
    const ref = `SBX-TR-${String(Date.now()).slice(-4)}`;
    const outflow: CashMovement = {
      id: `sbx-${Date.now()}-out`,
      folio: nextSeq(KEYS.seq, 'SBX'),
      type: 'SALIDA',
      amount: round2(input.fromAmount),
      method: input.fromMethod,
      currency: PAYMENT_METHOD_META[input.fromMethod].currency,
      exchangeRateAtEntry: round2(input.exchangeRate),
      categoryId: 'cat-traslado',
      categoryName: 'Canje / Traslado',
      thirdParty: `Traslado interno → ${input.toMethod}`,
      reference: ref,
      note: input.note?.trim() || 'Traslado ficticio en Sandbox',
      status: 'ACTIVO',
      origin: 'TRASLADO',
      transferGroupId: groupId,
      createdAt: now,
      createdBy: 'Técnico Sandbox',
    };
    const inflow: CashMovement = {
      id: `sbx-${Date.now()}-in`,
      folio: nextSeq(KEYS.seq, 'SBX'),
      type: 'ENTRADA',
      amount: round2(input.toAmount),
      method: input.toMethod,
      currency: PAYMENT_METHOD_META[input.toMethod].currency,
      exchangeRateAtEntry: round2(input.exchangeRate),
      categoryId: 'cat-traslado',
      categoryName: 'Canje / Traslado',
      thirdParty: `Traslado interno ← ${input.fromMethod}`,
      reference: ref,
      note: input.note?.trim() || 'Traslado ficticio en Sandbox',
      status: 'ACTIVO',
      origin: 'TRASLADO',
      transferGroupId: groupId,
      createdAt: now,
      createdBy: 'Técnico Sandbox',
    };
    write(KEYS.movements, [inflow, outflow, ...this.listMovs()]);
    return { transferGroupId: groupId, reference: ref, outflow, inflow };
  }

  async uploadReceipt(): Promise<string> {
    throw new Error('En Modo Sandbox no se suben archivos al Storage real.');
  }

  async getReceiptSignedUrl(): Promise<string> {
    throw new Error('No hay archivos reales en Modo Sandbox.');
  }

  async getAlertSettings(): Promise<AlertSettings> {
    return { whatsappArqueosEnabled: false, updatedAt: new Date().toISOString() };
  }

  async updateAlertSettings(): Promise<AlertSettings> {
    return { whatsappArqueosEnabled: false, updatedAt: new Date().toISOString() };
  }

  async notifyArqueoWhatsApp(): Promise<void> {
    // Nunca enviar WhatsApp real desde Sandbox
  }

  async getArqueos(): Promise<ArqueoRecord[]> {
    ensureSandbox();
    return [...(read<ArqueoRecord[]>(KEYS.arqueos) ?? [])];
  }

  async getArqueoById(id: string): Promise<ArqueoRecord | null> {
    return (await this.getArqueos()).find((a) => a.id === id) ?? null;
  }

  async createArqueo(input: CreateArqueoInput): Promise<ArqueoRecord> {
    const summary = await this.getSummary();
    const rate = summary.exchangeRateVesPerUsd;
    const folio = nextSeq(KEYS.arqSeq, 'SBX-ARQ');
    const now = new Date().toISOString();

    const methods: ArqueoMethodResult[] = [];
    const adjustments: CashMovement[] = [];
    let totalExpectedUsd = 0;
    let totalCountedUsd = 0;

    for (const method of PAYMENT_METHODS_ORDER) {
      const submitted = input.methods.find((m) => m.method === method);
      const expectedAmount = summary.breakdown[method].nativeBalance;
      const countedAmount = round2(submitted?.countedAmount ?? 0);
      const rawDiff = subMoney(countedAmount, expectedAmount);
      const diff = Math.abs(rawDiff) < 0.01 ? 0 : rawDiff;
      const currency = PAYMENT_METHOD_META[method].currency;
      const expectedUsd = toUsdEquivalent(expectedAmount, currency, rate);
      const countedUsd = toUsdEquivalent(countedAmount, currency, rate);
      totalExpectedUsd = addMoney(totalExpectedUsd, expectedUsd);
      totalCountedUsd = addMoney(totalCountedUsd, countedUsd);

      let adjFolio: string | undefined;
      if (diff !== 0) {
        const adj: CashMovement = {
          id: `sbx-adj-${Date.now()}-${method}`,
          folio: nextSeq(KEYS.seq, 'SBX'),
          type: diff > 0 ? 'ENTRADA' : 'SALIDA',
          amount: round2(Math.abs(diff)),
          method,
          currency,
          exchangeRateAtEntry: rate,
          categoryId: ARQUEO_CATEGORY_ID,
          categoryName: 'Ajuste de Arqueo',
          thirdParty: 'Arqueo Sandbox',
          reference: folio,
          note: `Ajuste ficticio en ${folio}`,
          status: 'ACTIVO',
          origin: 'AJUSTE_ARQUEO',
          arqueoFolio: folio,
          createdAt: now,
          createdBy: input.createdBy ?? 'Técnico Sandbox',
        };
        adjFolio = adj.folio;
        adjustments.push(adj);
      }

      methods.push({
        method,
        currency,
        expectedAmount,
        countedAmount,
        difference: diff,
        expectedUsd,
        countedUsd,
        differenceUsd: subMoney(countedUsd, expectedUsd),
        status: diff === 0 ? 'CUADRADO' : diff > 0 ? 'SOBRANTE' : 'FALTANTE',
        denominations: submitted?.denominations,
        looseAmount: submitted?.looseAmount,
        reference: submitted?.reference,
        adjustmentMovementFolio: adjFolio,
      });
    }

    if (adjustments.length > 0) {
      write(KEYS.movements, [...adjustments, ...this.listMovs()]);
    }

    const totalDiffUsd = subMoney(totalCountedUsd, totalExpectedUsd);
    const record: ArqueoRecord = {
      id: `sbx-arq-${Date.now()}`,
      folio,
      createdAt: now,
      createdBy: input.createdBy ?? 'Técnico Sandbox',
      exchangeRateVesPerUsd: rate,
      methods,
      totalExpectedUsd,
      totalCountedUsd,
      totalDifferenceUsd: Math.abs(totalDiffUsd) < 0.01 ? 0 : totalDiffUsd,
      overallStatus: resolveOverall(methods),
      note: input.note?.trim() || 'Arqueo de prueba en Sandbox',
      adjustmentsCount: adjustments.length,
    };

    const existing = await this.getArqueos();
    write(KEYS.arqueos, [record, ...existing]);
    return record;
  }

  async getCashFlowReport(_filters: CashFlowFilters): Promise<CashFlowReport> {
    return {
      dateFrom: '',
      dateTo: '',
      exchangeRateVesPerUsd: SANDBOX_RATE,
      totalInflowsUsd: 0,
      totalOutflowsUsd: 0,
      netUsd: 0,
      totalMovements: 0,
      days: [] as CashFlowDayRow[],
      byCategory: [] as CashFlowCategoryRow[],
    };
  }

  async resetSeedData(): Promise<void> {
    const m = seedMovements();
    write(KEYS.categories, seedCategories());
    write(KEYS.movements, m);
    write(KEYS.seq, m.length);
    write(KEYS.arqueos, []);
    write(KEYS.arqSeq, 0);
    write(KEYS.rate, SANDBOX_RATE);
  }
}

export const sandboxCashService = new SandboxCashService();
