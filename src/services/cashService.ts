import { requireSupabase } from '../lib/supabase';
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
  CurrencyCode,
  DenominationLine,
  ICashService,
  MethodBreakdown,
  MovementFilters,
  MovementOrigin,
  MovementStatus,
  MovementType,
  PaymentMethod,
  TransferResult,
  TreasurySettings,
  VoidMovementInput,
} from '../types/cash';
import { PAYMENT_METHODS_ORDER } from '../types/cash';
import {
  addMoney,
  round2,
  subMoney,
  toUsdEquivalent,
} from '../utils/format';

export type {
  ArqueoDifferenceStatus,
  ArqueoMethodInput,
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
  DenominationLine,
  ICashService,
  MethodBreakdown,
  MovementFilters,
  MovementOrigin,
  MovementStatus,
  MovementType,
  PaymentMethod,
  TreasurySettings,
  VoidMovementInput,
} from '../types/cash';

// -------------------- DB Row Types --------------------
interface DbMovementRow {
  id: string;
  folio: string;
  fecha: string;
  tipo: 'ENTRADA' | 'SALIDA' | 'AJUSTE_ARQUEO' | 'TRASLADO';
  direccion: 'ENTRADA' | 'SALIDA';
  metodo: PaymentMethod;
  moneda: CurrencyCode;
  tasa_cambio: number | string;
  categoria_id: string;
  categoria_nombre: string;
  monto: number | string;
  tercero: string;
  referencia: string | null;
  nota: string;
  estado: MovementStatus;
  motivo_anulacion: string | null;
  anulado_en: string | null;
  anulado_por_nombre: string | null;
  arqueo_folio: string | null;
  transfer_group_id: string | null;
  comprobante_url: string | null;
  usuario_id: string;
  usuario_nombre: string;
}

interface DbCategoryRow {
  id: string;
  nombre: string;
  tipo: MovementType | null;
  activa: boolean;
  created_at: string;
}

interface DbSettingsRow {
  company_name: string;
  cash_register_name: string;
  exchange_rate_ves_per_usd: number | string;
  updated_at: string;
}

interface DbArqueoRow {
  id: string;
  folio: string;
  fecha: string;
  usuario_nombre: string;
  tasa_cambio: number | string;
  total_esperado: Record<PaymentMethod, number | string>;
  total_contado: Record<PaymentMethod, number | string>;
  desglose_billetes: Record<
    PaymentMethod,
    {
      denominations?: DenominationLine[];
      looseAmount?: number;
      reference?: string | null;
    }
  >;
  diferencias: Record<PaymentMethod, number | string>;
  total_esperado_usd: number | string;
  total_contado_usd: number | string;
  total_diferencia_usd: number | string;
  estado_general: ArqueoDifferenceStatus;
  ajustes_count: number;
  observaciones: string;
}

// -------------------- Mappers --------------------
function toNum(value: number | string | null | undefined): number {
  const n = typeof value === 'string' ? Number(value) : (value ?? 0);
  return round2(Number.isFinite(n) ? n : 0);
}

function mapMovement(row: DbMovementRow): CashMovement {
  const origin: MovementOrigin =
    row.tipo === 'AJUSTE_ARQUEO'
      ? 'AJUSTE_ARQUEO'
      : row.tipo === 'TRASLADO'
      ? 'TRASLADO'
      : 'MANUAL';

  return {
    id: row.id,
    folio: row.folio,
    type: row.direccion,
    amount: toNum(row.monto),
    method: row.metodo,
    currency: row.moneda,
    exchangeRateAtEntry: toNum(row.tasa_cambio),
    categoryId: row.categoria_id,
    categoryName: row.categoria_nombre,
    thirdParty: row.tercero,
    reference: row.referencia ?? undefined,
    note: row.nota,
    status: row.estado,
    origin,
    arqueoFolio: row.arqueo_folio ?? undefined,
    transferGroupId: row.transfer_group_id ?? undefined,
    receiptPath: row.comprobante_url ?? undefined,
    createdAt: row.fecha,
    createdBy: row.usuario_nombre,
    voidReason: row.motivo_anulacion ?? undefined,
    voidedAt: row.anulado_en ?? undefined,
    voidedBy: row.anulado_por_nombre ?? undefined,
  };
}

function mapCategory(row: DbCategoryRow): Category {
  return {
    id: row.id,
    name: row.nombre,
    suggestedType: row.tipo ?? undefined,
    isActive: row.activa,
    createdAt: row.created_at,
  };
}

function mapSettings(row: DbSettingsRow): TreasurySettings {
  return {
    companyName: row.company_name,
    cashRegisterName: row.cash_register_name,
    exchangeRateVesPerUsd: toNum(row.exchange_rate_ves_per_usd),
    updatedAt: row.updated_at,
  };
}

function resolveOverallArqueoStatus(
  methods: ArqueoMethodResult[]
): ArqueoDifferenceStatus {
  const hasFaltante = methods.some((m) => m.status === 'FALTANTE');
  const hasSobrante = methods.some((m) => m.status === 'SOBRANTE');
  if (hasFaltante && hasSobrante) return 'MIXTO';
  if (hasFaltante) return 'FALTANTE';
  if (hasSobrante) return 'SOBRANTE';
  return 'CUADRADO';
}

function mapArqueo(row: DbArqueoRow): ArqueoRecord {
  const rate = toNum(row.tasa_cambio);
  const methods: ArqueoMethodResult[] = PAYMENT_METHODS_ORDER.map((method) => {
    const currency: CurrencyCode = method === 'EFECTIVO_VES' ? 'VES' : 'USD';
    const expectedAmount = toNum(row.total_esperado?.[method]);
    const countedAmount = toNum(row.total_contado?.[method]);
    const rawDiff = toNum(row.diferencias?.[method]);
    const difference = Math.abs(rawDiff) < 0.01 ? 0 : rawDiff;
    const detail = row.desglose_billetes?.[method];

    const expectedUsd = toUsdEquivalent(expectedAmount, currency, rate);
    const countedUsd = toUsdEquivalent(countedAmount, currency, rate);
    const diffUsd = subMoney(countedUsd, expectedUsd);

    return {
      method,
      currency,
      expectedAmount,
      countedAmount,
      difference,
      expectedUsd,
      countedUsd,
      differenceUsd: Math.abs(diffUsd) < 0.01 ? 0 : diffUsd,
      status:
        difference === 0
          ? 'CUADRADO'
          : difference > 0
          ? 'SOBRANTE'
          : 'FALTANTE',
      denominations: detail?.denominations?.map((d) => ({
        denomination: d.denomination,
        count: d.count,
        subtotal: toNum(d.subtotal),
      })),
      looseAmount: detail?.looseAmount ? toNum(detail.looseAmount) : undefined,
      reference: detail?.reference ?? undefined,
    };
  });

  return {
    id: row.id,
    folio: row.folio,
    createdAt: row.fecha,
    createdBy: row.usuario_nombre,
    exchangeRateVesPerUsd: rate,
    methods,
    totalExpectedUsd: toNum(row.total_esperado_usd),
    totalCountedUsd: toNum(row.total_contado_usd),
    totalDifferenceUsd: toNum(row.total_diferencia_usd),
    overallStatus: resolveOverallArqueoStatus(methods),
    note: row.observaciones,
    adjustmentsCount: row.ajustes_count,
  };
}

function toLocalDateKey(isoDate: string): string {
  const d = new Date(isoDate);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
  }).format(dt);
}

function buildMaskedSummary(rate: number): CashSummary {
  const breakdown = {} as Record<PaymentMethod, MethodBreakdown>;
  for (const method of PAYMENT_METHODS_ORDER) {
    breakdown[method] = {
      method,
      currency: method === 'EFECTIVO_VES' ? 'VES' : 'USD',
      nativeBalance: 0,
      balanceInUsd: 0,
      todayInflowsNative: 0,
      todayOutflowsNative: 0,
      activeCount: 0,
    };
  }
  return {
    totalAvailableUsd: 0,
    todayInflowsUsd: 0,
    todayOutflowsUsd: 0,
    todayNetUsd: 0,
    breakdown,
    exchangeRateVesPerUsd: rate,
    totalActiveMovements: 0,
    totalVoidedMovements: 0,
    todayMovementsCount: 0,
    lastUpdatedAt: new Date().toISOString(),
  };
}

function generateCategorySlug(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const suffix = Math.random().toString(36).slice(2, 6);
  return `cat-${clean || 'custom'}-${suffix}`;
}

function formatSupabaseError(error: { message?: string; code?: string }, fallback: string): Error {
  if (error.code === '42501') {
    return new Error(error.message || 'No tienes permisos para realizar esta acción.');
  }
  return new Error(error.message || fallback);
}

/**
 * Implementación Supabase / PostgreSQL de ICashService (Fase 3).
 *
 * - Todos los montos se almacenan como NUMERIC(14, 2) en PostgreSQL.
 * - La seguridad real se aplica con Row Level Security (RLS).
 * - Los arqueos se ejecutan en una sola transacción ACID mediante la RPC `registrar_arqueo`.
 * - NO existe ningún método DELETE (bloqueado también por trigger en BD).
 */
class SupabaseCashService implements ICashService {
  private async getCurrentProfile() {
    const client = requireSupabase();
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser();
    if (authError || !user) {
      throw new Error('Sesión no válida. Inicia sesión nuevamente.');
    }
    const { data: profile, error } = await client
      .from('profiles')
      .select('id, nombre, rol')
      .eq('id', user.id)
      .single<{ id: string; nombre: string; rol: 'ADMIN' | 'OPERADOR' }>();

    if (error || !profile) {
      throw new Error('No se encontró el perfil del usuario autenticado.');
    }
    return profile;
  }

  async getMovements(filters?: MovementFilters): Promise<CashMovement[]> {
    const client = requireSupabase();
    let query = client
      .from('movimientos')
      .select('*')
      .order('fecha', { ascending: false });

    if (filters?.type && filters.type !== 'TODOS') {
      query = query.eq('direccion', filters.type);
    }

    if (filters?.method && filters.method !== 'TODOS') {
      query = query.eq('metodo', filters.method);
    }

    if (filters?.categoryId && filters.categoryId !== 'TODAS') {
      query = query.eq('categoria_id', filters.categoryId);
    }

    if (filters?.status && filters.status !== 'TODOS') {
      query = query.eq('estado', filters.status);
    }

    if (filters?.dateFrom) {
      query = query.gte('fecha', `${filters.dateFrom}T00:00:00`);
    }

    if (filters?.dateTo) {
      query = query.lte('fecha', `${filters.dateTo}T23:59:59.999`);
    }

    const { data, error } = await query.returns<DbMovementRow[]>();
    if (error) throw formatSupabaseError(error, 'Error al cargar los movimientos.');

    let mapped = (data ?? []).map(mapMovement);

    if (filters?.search && filters.search.trim().length > 0) {
      const q = filters.search.trim().toLowerCase();
      mapped = mapped.filter(
        (m) =>
          m.folio.toLowerCase().includes(q) ||
          m.thirdParty.toLowerCase().includes(q) ||
          m.categoryName.toLowerCase().includes(q) ||
          m.note.toLowerCase().includes(q) ||
          (m.reference?.toLowerCase().includes(q) ?? false) ||
          (m.voidReason?.toLowerCase().includes(q) ?? false)
      );
    }

    return mapped;
  }

  async getRecentMovements(limit: number = 10): Promise<CashMovement[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('movimientos')
      .select('*')
      .order('fecha', { ascending: false })
      .limit(limit)
      .returns<DbMovementRow[]>();

    if (error) throw formatSupabaseError(error, 'Error al cargar movimientos recientes.');
    return (data ?? []).map(mapMovement);
  }

  async getMovementById(id: string): Promise<CashMovement | null> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('movimientos')
      .select('*')
      .eq('id', id)
      .maybeSingle<DbMovementRow>();

    if (error) throw formatSupabaseError(error, 'Error al consultar el movimiento.');
    return data ? mapMovement(data) : null;
  }

  async createMovement(input: CreateMovementInput): Promise<CashMovement> {
    const client = requireSupabase();

    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error('El monto debe ser un número mayor a 0.');
    }

    const thirdParty = input.thirdParty.trim();
    if (!thirdParty) {
      throw new Error('Indica el tercero (quién entrega o recibe el dinero).');
    }

    const [profile, settings, categoryRes] = await Promise.all([
      this.getCurrentProfile(),
      this.getSettings(),
      client
        .from('categorias')
        .select('id, nombre')
        .eq('id', input.categoryId)
        .single<{ id: string; nombre: string }>(),
    ]);

    if (categoryRes.error || !categoryRes.data) {
      throw new Error('La categoría seleccionada no existe o está inactiva.');
    }

    const currency: CurrencyCode = input.method === 'EFECTIVO_VES' ? 'VES' : 'USD';

    const { data, error } = await client
      .from('movimientos')
      .insert({
        fecha: input.createdAt ?? new Date().toISOString(),
        tipo: input.type,
        direccion: input.type,
        metodo: input.method,
        moneda: currency,
        tasa_cambio: round2(settings.exchangeRateVesPerUsd),
        categoria_id: categoryRes.data.id,
        categoria_nombre: categoryRes.data.nombre,
        monto: round2(input.amount),
        tercero: thirdParty,
        referencia: input.reference?.trim() || null,
        nota:
          input.note.trim() ||
          `${input.type === 'ENTRADA' ? 'Ingreso' : 'Egreso'} registrado en caja`,
        estado: 'ACTIVO',
        comprobante_url: input.receiptPath ?? null,
        usuario_id: profile.id,
        usuario_nombre: profile.nombre,
      })
      .select('*')
      .single<DbMovementRow>();

    if (error || !data) {
      throw formatSupabaseError(error ?? {}, 'No se pudo registrar el movimiento.');
    }

    return mapMovement(data);
  }

  async voidMovement(id: string, input: VoidMovementInput): Promise<CashMovement> {
    const client = requireSupabase();
    const reason = input.reason.trim();
    if (reason.length < 5) {
      throw new Error('El motivo de anulación es obligatorio (mínimo 5 caracteres).');
    }

    const { data, error } = await client.rpc('anular_movimiento', {
      p_movimiento_id: id,
      p_motivo: reason,
    });

    if (error || !data) {
      throw formatSupabaseError(error ?? {}, 'No se pudo anular el movimiento.');
    }

    return mapMovement(data as DbMovementRow);
  }

  async getSummary(): Promise<CashSummary> {
    const client = requireSupabase();
    const [profile, settings] = await Promise.all([
      this.getCurrentProfile(),
      this.getSettings(),
    ]);

    // OPERADOR nunca consulta el saldo total antes de arquear (también bloqueado en RPC)
    if (profile.rol !== 'ADMIN') {
      return buildMaskedSummary(settings.exchangeRateVesPerUsd);
    }

    const { data, error } = await client.rpc('obtener_resumen_caja');
    if (error || !data) {
      throw formatSupabaseError(error ?? {}, 'Error al calcular el saldo en tiempo real.');
    }

    const raw = data as CashSummary;
    const breakdown = {} as Record<PaymentMethod, MethodBreakdown>;
    for (const method of PAYMENT_METHODS_ORDER) {
      const b = raw.breakdown[method];
      breakdown[method] = {
        method,
        currency: b.currency,
        nativeBalance: toNum(b.nativeBalance),
        balanceInUsd: toNum(b.balanceInUsd),
        todayInflowsNative: toNum(b.todayInflowsNative),
        todayOutflowsNative: toNum(b.todayOutflowsNative),
        activeCount: Number(b.activeCount ?? 0),
      };
    }

    return {
      totalAvailableUsd: toNum(raw.totalAvailableUsd),
      todayInflowsUsd: toNum(raw.todayInflowsUsd),
      todayOutflowsUsd: toNum(raw.todayOutflowsUsd),
      todayNetUsd: toNum(raw.todayNetUsd),
      breakdown,
      exchangeRateVesPerUsd: toNum(raw.exchangeRateVesPerUsd),
      totalActiveMovements: Number(raw.totalActiveMovements ?? 0),
      totalVoidedMovements: Number(raw.totalVoidedMovements ?? 0),
      todayMovementsCount: Number(raw.todayMovementsCount ?? 0),
      lastUpdatedAt: raw.lastUpdatedAt,
    };
  }

  async getCategories(): Promise<Category[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('categorias')
      .select('*')
      .order('created_at', { ascending: true })
      .returns<DbCategoryRow[]>();

    if (error) throw formatSupabaseError(error, 'Error al cargar las categorías.');
    return (data ?? []).map(mapCategory);
  }

  async createCategory(name: string, suggestedType?: MovementType): Promise<Category> {
    const client = requireSupabase();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      throw new Error('El nombre de la categoría debe tener al menos 2 caracteres.');
    }

    const { data, error } = await client
      .from('categorias')
      .insert({
        id: generateCategorySlug(trimmed),
        nombre: trimmed,
        tipo: suggestedType ?? null,
        activa: true,
      })
      .select('*')
      .single<DbCategoryRow>();

    if (error || !data) {
      throw formatSupabaseError(error ?? {}, 'No se pudo crear la categoría.');
    }

    return mapCategory(data);
  }

  async updateCategory(
    id: string,
    patch: Partial<Pick<Category, 'name' | 'isActive' | 'suggestedType'>>
  ): Promise<Category> {
    const client = requireSupabase();
    const payload: Record<string, unknown> = {};
    if (patch.name !== undefined) payload.nombre = patch.name.trim();
    if (patch.isActive !== undefined) payload.activa = patch.isActive;
    if (patch.suggestedType !== undefined) payload.tipo = patch.suggestedType;

    const { data, error } = await client
      .from('categorias')
      .update(payload)
      .eq('id', id)
      .select('*')
      .single<DbCategoryRow>();

    if (error || !data) {
      throw formatSupabaseError(error ?? {}, 'No se pudo actualizar la categoría.');
    }

    return mapCategory(data);
  }

  async getSettings(): Promise<TreasurySettings> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('configuracion')
      .select('company_name, cash_register_name, exchange_rate_ves_per_usd, updated_at')
      .eq('id', 1)
      .single<DbSettingsRow>();

    if (error || !data) {
      throw formatSupabaseError(error ?? {}, 'Error al cargar la configuración.');
    }

    return mapSettings(data);
  }

  async updateExchangeRate(rateVesPerUsd: number, source: string = 'MANUAL'): Promise<TreasurySettings> {
    const client = requireSupabase();
    if (!Number.isFinite(rateVesPerUsd) || rateVesPerUsd <= 0) {
      throw new Error('La tasa de cambio debe ser un valor mayor a 0.');
    }

    const rounded = round2(rateVesPerUsd);
    const { data, error } = await client
      .from('configuracion')
      .update({
        exchange_rate_ves_per_usd: rounded,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1)
      .select('company_name, cash_register_name, exchange_rate_ves_per_usd, updated_at')
      .single<DbSettingsRow>();

    if (error || !data) {
      throw formatSupabaseError(error ?? {}, 'No se pudo actualizar la tasa de cambio.');
    }

    // Registrar historial en tasas_cambio (no bloquea si la tabla aún no fue migrada)
    try {
      const profile = await this.getCurrentProfile();
      await client.from('tasas_cambio').insert({
        tasa: rateVesPerUsd,
        fuente: source,
        usuario_id: profile.id,
        usuario_nombre: profile.nombre,
      });
    } catch (histErr) {
      console.warn('No se pudo guardar el historial en tasas_cambio:', histErr);
    }

    return mapSettings(data);
  }

  async createTransfer(input: CreateTransferInput): Promise<TransferResult> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('registrar_traslado', {
      p_metodo_origen: input.fromMethod,
      p_monto_origen: round2(input.fromAmount),
      p_metodo_destino: input.toMethod,
      p_monto_destino: round2(input.toAmount),
      p_tasa: round2(input.exchangeRate),
      p_nota: input.note?.trim() || '',
    });

    if (error || !data) {
      throw formatSupabaseError(error ?? {}, 'No se pudo registrar el canje / traslado.');
    }

    const raw = data as {
      transferGroupId: string;
      reference: string;
      salida: DbMovementRow;
      entrada: DbMovementRow;
    };

    return {
      transferGroupId: raw.transferGroupId,
      reference: raw.reference,
      outflow: mapMovement(raw.salida),
      inflow: mapMovement(raw.entrada),
    };
  }

  async uploadReceipt(blob: Blob, contentType: string, extension: string): Promise<string> {
    const client = requireSupabase();
    const now = new Date();
    const folder = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const unique =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const path = `${folder}/${unique}.${extension}`;

    const { error } = await client.storage
      .from('comprobantes')
      .upload(path, blob, {
        contentType,
        upsert: false,
      });

    if (error) {
      throw formatSupabaseError(error, 'No se pudo subir el comprobante a Supabase Storage.');
    }

    return path;
  }

  async getReceiptSignedUrl(path: string): Promise<string> {
    const client = requireSupabase();
    const { data, error } = await client.storage
      .from('comprobantes')
      .createSignedUrl(path, 60 * 10); // URL firmada válida por 10 minutos

    if (error || !data?.signedUrl) {
      throw formatSupabaseError(error ?? {}, 'No se pudo obtener la vista previa del comprobante.');
    }

    return data.signedUrl;
  }

  async getAlertSettings(): Promise<AlertSettings> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('configuracion_alertas')
      .select('whatsapp_arqueos_activo, updated_at')
      .eq('id', 1)
      .maybeSingle<{ whatsapp_arqueos_activo: boolean; updated_at: string }>();

    if (error || !data) {
      return { whatsappArqueosEnabled: true, updatedAt: new Date().toISOString() };
    }
    return {
      whatsappArqueosEnabled: Boolean(data.whatsapp_arqueos_activo),
      updatedAt: data.updated_at,
    };
  }

  async updateAlertSettings(whatsappArqueosEnabled: boolean): Promise<AlertSettings> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('configuracion_alertas')
      .update({
        whatsapp_arqueos_activo: whatsappArqueosEnabled,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1)
      .select('whatsapp_arqueos_activo, updated_at')
      .single<{ whatsapp_arqueos_activo: boolean; updated_at: string }>();

    if (error || !data) {
      throw formatSupabaseError(error ?? {}, 'No se pudo actualizar la configuración de alertas.');
    }

    return {
      whatsappArqueosEnabled: Boolean(data.whatsapp_arqueos_activo),
      updatedAt: data.updated_at,
    };
  }

  /**
   * Invoca la Edge Function `whatsapp-arqueo-alert` ÚNICAMENTE al cerrar un arqueo.
   * Nunca lanza error hacia el flujo principal para no bloquear ni revertir el cierre.
   */
  async notifyArqueoWhatsApp(record: ArqueoRecord): Promise<void> {
    try {
      const alertSettings = await this.getAlertSettings();
      if (!alertSettings.whatsappArqueosEnabled) return;

      const client = requireSupabase();
      const { error } = await client.functions.invoke('whatsapp-arqueo-alert', {
        body: {
          codigo_arqueo: record.folio,
          responsable: record.createdBy,
          estado: record.overallStatus,
          total_esperado_usd: round2(record.totalExpectedUsd),
          total_contado_usd: round2(record.totalCountedUsd),
          diferencia_usd: round2(record.totalDifferenceUsd),
          resumen_metodos: record.methods.map((m) => ({
            method: m.method,
            currency: m.currency,
            expected: round2(m.expectedAmount),
            counted: round2(m.countedAmount),
            difference: round2(m.difference),
            status: m.status,
          })),
        },
      });

      if (error) {
        console.error('Error al invocar alerta WhatsApp de arqueo:', error);
      }
    } catch (err) {
      console.error('Fallo silencioso al enviar alerta WhatsApp de arqueo:', err);
    }
  }

  async getArqueos(): Promise<ArqueoRecord[]> {
    const client = requireSupabase();
    const profile = await this.getCurrentProfile();
    if (profile.rol !== 'ADMIN') {
      return [];
    }

    const { data, error } = await client
      .from('arqueos')
      .select('*')
      .order('fecha', { ascending: false })
      .returns<DbArqueoRow[]>();

    if (error) throw formatSupabaseError(error, 'Error al cargar el historial de arqueos.');
    return (data ?? []).map(mapArqueo);
  }

  async getArqueoById(id: string): Promise<ArqueoRecord | null> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('arqueos')
      .select('*')
      .eq('id', id)
      .maybeSingle<DbArqueoRow>();

    if (error) throw formatSupabaseError(error, 'Error al consultar el arqueo.');
    return data ? mapArqueo(data) : null;
  }

  async createArqueo(input: CreateArqueoInput): Promise<ArqueoRecord> {
    const client = requireSupabase();

    const { data, error } = await client.rpc('registrar_arqueo', {
      p_metodos: input.methods.map((m) => ({
        method: m.method,
        countedAmount: round2(m.countedAmount),
        denominations: (m.denominations ?? [])
          .filter((d) => d.count > 0)
          .map((d) => ({
            denomination: d.denomination,
            count: Math.max(0, Math.floor(d.count)),
            subtotal: round2(d.count * d.denomination),
          })),
        looseAmount: round2(m.looseAmount ?? 0),
        reference: m.reference?.trim() || null,
      })),
      p_observaciones: input.note?.trim() || '',
    });

    if (error || !data) {
      throw formatSupabaseError(error ?? {}, 'No se pudo registrar el arqueo.');
    }

    const raw = data as ArqueoRecord;
    return {
      ...raw,
      exchangeRateVesPerUsd: toNum(raw.exchangeRateVesPerUsd),
      totalExpectedUsd: toNum(raw.totalExpectedUsd),
      totalCountedUsd: toNum(raw.totalCountedUsd),
      totalDifferenceUsd: toNum(raw.totalDifferenceUsd),
      methods: raw.methods.map((m) => ({
        ...m,
        expectedAmount: toNum(m.expectedAmount),
        countedAmount: toNum(m.countedAmount),
        difference: toNum(m.difference),
        expectedUsd: toNum(m.expectedUsd),
        countedUsd: toNum(m.countedUsd),
        differenceUsd: toNum(m.differenceUsd),
      })),
    };
  }

  async getCashFlowReport(filters: CashFlowFilters): Promise<CashFlowReport> {
    const [settings, rawMovements] = await Promise.all([
      this.getSettings(),
      this.getMovements({
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
        categoryId: filters.categoryId,
        method: filters.method,
        status: 'ACTIVO',
      }),
    ]);

    // Excluir estrictamente TRASLADO de los gráficos y totales de Entradas/Salidas
    const movements = rawMovements.filter((m) => m.origin !== 'TRASLADO');

    const rate = round2(settings.exchangeRateVesPerUsd);
    const dayMap = new Map<string, CashFlowDayRow>();
    const catMap = new Map<string, CashFlowCategoryRow>();

    let totalInflowsUsd = 0;
    let totalOutflowsUsd = 0;
    let totalInflowsNative = 0;
    let totalOutflowsNative = 0;

    for (const m of movements) {
      const dateKey = toLocalDateKey(m.createdAt);
      const usdVal = toUsdEquivalent(m.amount, m.currency, rate);

      if (m.type === 'ENTRADA') {
        totalInflowsUsd = addMoney(totalInflowsUsd, usdVal);
        totalInflowsNative = addMoney(totalInflowsNative, m.amount);
      } else {
        totalOutflowsUsd = addMoney(totalOutflowsUsd, usdVal);
        totalOutflowsNative = addMoney(totalOutflowsNative, m.amount);
      }

      const dayRow = dayMap.get(dateKey) ?? {
        dateKey,
        label: formatDayLabel(dateKey),
        inflowsUsd: 0,
        outflowsUsd: 0,
        netUsd: 0,
        count: 0,
      };
      if (m.type === 'ENTRADA') dayRow.inflowsUsd = addMoney(dayRow.inflowsUsd, usdVal);
      else dayRow.outflowsUsd = addMoney(dayRow.outflowsUsd, usdVal);
      dayRow.netUsd = subMoney(dayRow.inflowsUsd, dayRow.outflowsUsd);
      dayRow.count += 1;
      dayMap.set(dateKey, dayRow);

      const catRow = catMap.get(m.categoryId) ?? {
        categoryId: m.categoryId,
        categoryName: m.categoryName,
        inflowsUsd: 0,
        outflowsUsd: 0,
        netUsd: 0,
        count: 0,
      };
      if (m.type === 'ENTRADA') catRow.inflowsUsd = addMoney(catRow.inflowsUsd, usdVal);
      else catRow.outflowsUsd = addMoney(catRow.outflowsUsd, usdVal);
      catRow.netUsd = subMoney(catRow.inflowsUsd, catRow.outflowsUsd);
      catRow.count += 1;
      catMap.set(m.categoryId, catRow);
    }

    const days = [...dayMap.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    const byCategory = [...catMap.values()].sort(
      (a, b) =>
        addMoney(b.inflowsUsd, b.outflowsUsd) - addMoney(a.inflowsUsd, a.outflowsUsd)
    );

    const hasSingleMethod = Boolean(filters.method && filters.method !== 'TODOS');

    return {
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      exchangeRateVesPerUsd: rate,
      totalInflowsUsd: round2(totalInflowsUsd),
      totalOutflowsUsd: round2(totalOutflowsUsd),
      netUsd: subMoney(totalInflowsUsd, totalOutflowsUsd),
      filteredMethod: hasSingleMethod ? (filters.method as PaymentMethod) : undefined,
      totalInflowsNative: hasSingleMethod ? round2(totalInflowsNative) : undefined,
      totalOutflowsNative: hasSingleMethod ? round2(totalOutflowsNative) : undefined,
      netNative: hasSingleMethod ? subMoney(totalInflowsNative, totalOutflowsNative) : undefined,
      totalMovements: movements.length,
      days,
      byCategory,
    };
  }

  async resetSeedData(): Promise<void> {
    throw new Error(
      'Operación deshabilitada en Supabase: los datos contables en la nube son inmutables.'
    );
  }
}

export const cashService: ICashService = new SupabaseCashService();
