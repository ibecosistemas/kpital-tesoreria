export type MovementType = 'ENTRADA' | 'SALIDA';

export type PaymentMethod = 'EFECTIVO_USD' | 'EFECTIVO_VES' | 'DIGITAL';

export type MovementStatus = 'ACTIVO' | 'ANULADO';

export type MovementOrigin = 'MANUAL' | 'AJUSTE_ARQUEO' | 'TRASLADO';

export type CurrencyCode = 'USD' | 'VES';

export type AppRoute = 'inicio' | 'movimientos' | 'arqueo' | 'reportes' | 'diagnostico' | 'sandbox';

export const ARQUEO_CATEGORY_ID = 'cat-ajuste-arqueo';

export const USD_DENOMINATIONS = [100, 50, 20, 10, 5, 1] as const;
export const VES_DENOMINATIONS = [500, 200, 100, 50, 20, 10, 5, 1] as const;

export interface DenominationLine {
  denomination: number;
  count: number;
  subtotal: number;
}

export interface Category {
  id: string;
  name: string;
  /** Default/suggested movement type, still selectable on both */
  suggestedType?: MovementType;
  isActive: boolean;
  createdAt: string;
}

/**
 * Registro contable inmutable de Caja Única.
 * Por reglas de auditoría, ningún movimiento puede eliminarse;
 * solo puede pasar a estado `ANULADO` con motivo obligatorio.
 */
export interface CashMovement {
  id: string;
  /** Folio consecutivo legible, ej. MOV-00012 */
  folio: string;
  type: MovementType;
  /** Monto siempre positivo (> 0) en la moneda del método */
  amount: number;
  method: PaymentMethod;
  currency: CurrencyCode;
  /** Tasa VES/USD vigente al momento de registrar el movimiento */
  exchangeRateAtEntry: number;
  /** Referencia de la categoría al catálogo plano editable */
  categoryId: string;
  /** Snapshot del nombre de categoría para integridad histórica */
  categoryName: string;
  /** Persona o empresa que entrega o recibe el dinero */
  thirdParty: string;
  /** Comprobante, factura, número de transferencia o referencia opcional */
  reference?: string;
  /** Nota o motivo descriptivo */
  note: string;
  status: MovementStatus;
  /** Origen del registro: manual o ajuste automático generado por arqueo */
  origin?: MovementOrigin;
  /** Folio del arqueo vinculado cuando origin === 'AJUSTE_ARQUEO' */
  arqueoFolio?: string;
  /** ID compartido por las 2 patas cuando origin === 'TRASLADO' */
  transferGroupId?: string;
  /** Ruta del archivo en el bucket privado `comprobantes` */
  receiptPath?: string;
  /** Fecha y hora ISO del movimiento */
  createdAt: string;
  /** Usuario responsable del registro (preparado para auth en Fase 3) */
  createdBy: string;
  /** Campos de auditoría de anulación (obligatorios cuando status === 'ANULADO') */
  voidReason?: string;
  voidedAt?: string;
  voidedBy?: string;
}

export interface CreateMovementInput {
  type: MovementType;
  amount: number;
  method: PaymentMethod;
  categoryId: string;
  thirdParty: string;
  reference?: string;
  note: string;
  /** Opcional para registrar movimientos históricos; por defecto now() */
  createdAt?: string;
  createdBy?: string;
  origin?: MovementOrigin;
  arqueoFolio?: string;
  /** Ruta del archivo subido al bucket privado `comprobantes` */
  receiptPath?: string;
}

export interface CreateTransferInput {
  fromMethod: PaymentMethod;
  fromAmount: number;
  toMethod: PaymentMethod;
  toAmount: number;
  exchangeRate: number;
  note?: string;
}

export interface TransferResult {
  transferGroupId: string;
  reference: string;
  outflow: CashMovement;
  inflow: CashMovement;
}

export interface AlertSettings {
  whatsappArqueosEnabled: boolean;
  updatedAt: string;
}

export interface VoidMovementInput {
  reason: string;
  voidedBy?: string;
}

export interface MovementFilters {
  search?: string;
  type?: MovementType | 'TODOS';
  method?: PaymentMethod | 'TODOS';
  categoryId?: string | 'TODAS';
  status?: MovementStatus | 'TODOS';
  /** Fecha ISO yyyy-MM-dd inclusive */
  dateFrom?: string;
  /** Fecha ISO yyyy-MM-dd inclusive */
  dateTo?: string;
}

export interface MethodBreakdown {
  method: PaymentMethod;
  currency: CurrencyCode;
  nativeBalance: number;
  /** Saldo equivalente en USD usando la tasa de referencia actual */
  balanceInUsd: number;
  todayInflowsNative: number;
  todayOutflowsNative: number;
  activeCount: number;
}

export interface CashSummary {
  /** Dinero total disponible consolidado en USD equivalente */
  totalAvailableUsd: number;
  /** Entradas del día consolidado en USD equivalente (solo movimientos ACTIVOS) */
  todayInflowsUsd: number;
  /** Salidas del día consolidado en USD equivalente (solo movimientos ACTIVOS) */
  todayOutflowsUsd: number;
  /** Flujo neto del día en USD equivalente */
  todayNetUsd: number;
  /** Desglose exacto por método/moneda */
  breakdown: Record<PaymentMethod, MethodBreakdown>;
  /** Tasa de referencia usada para consolidación (VES por 1 USD) */
  exchangeRateVesPerUsd: number;
  /** Conteos útiles para indicadores */
  totalActiveMovements: number;
  totalVoidedMovements: number;
  todayMovementsCount: number;
  lastUpdatedAt: string;
}

export interface TreasurySettings {
  companyName: string;
  cashRegisterName: string;
  exchangeRateVesPerUsd: number;
  updatedAt: string;
}

export type ArqueoDifferenceStatus = 'CUADRADO' | 'SOBRANTE' | 'FALTANTE' | 'MIXTO';

export interface ArqueoMethodInput {
  method: PaymentMethod;
  /** Monto total físico/verificado contado en la moneda nativa del método */
  countedAmount: number;
  /** Desglose de billetes (aplica a EFECTIVO_USD y EFECTIVO_VES) */
  denominations?: DenominationLine[];
  /** Monedas o centavos adicionales no cubiertos por billetes */
  looseAmount?: number;
  /** Referencia opcional (ej. cierre bancario / captura Zelle) */
  reference?: string;
}

export interface ArqueoMethodResult extends ArqueoMethodInput {
  currency: CurrencyCode;
  /** Saldo que esperaba el sistema en el instante exacto del cierre */
  expectedAmount: number;
  /** Diferencia en moneda nativa: contado - esperado (negativo = faltante, positivo = sobrante) */
  difference: number;
  /** Equivalentes en USD calculados con la tasa vigente del arqueo */
  expectedUsd: number;
  countedUsd: number;
  differenceUsd: number;
  status: ArqueoDifferenceStatus;
  /** Folio del movimiento AJUSTE_ARQUEO generado automáticamente si difference !== 0 */
  adjustmentMovementFolio?: string;
  adjustmentMovementId?: string;
}

export interface ArqueoRecord {
  id: string;
  folio: string;
  createdAt: string;
  createdBy: string;
  exchangeRateVesPerUsd: number;
  methods: ArqueoMethodResult[];
  totalExpectedUsd: number;
  totalCountedUsd: number;
  totalDifferenceUsd: number;
  overallStatus: ArqueoDifferenceStatus;
  note: string;
  /** Cantidad de movimientos AJUSTE_ARQUEO generados en este cierre */
  adjustmentsCount: number;
}

export interface CreateArqueoInput {
  createdBy?: string;
  note?: string;
  methods: ArqueoMethodInput[];
}

export type ReportDatePreset = 'HOY' | 'SEMANA' | 'MES' | 'PERSONALIZADO';

export interface CashFlowFilters {
  dateFrom: string;
  dateTo: string;
  categoryId?: string | 'TODAS';
  method?: PaymentMethod | 'TODOS';
}

export interface CashFlowDayRow {
  /** Clave yyyy-MM-dd */
  dateKey: string;
  label: string;
  inflowsUsd: number;
  outflowsUsd: number;
  netUsd: number;
  count: number;
}

export interface CashFlowCategoryRow {
  categoryId: string;
  categoryName: string;
  inflowsUsd: number;
  outflowsUsd: number;
  netUsd: number;
  count: number;
}

export interface CashFlowReport {
  dateFrom: string;
  dateTo: string;
  exchangeRateVesPerUsd: number;
  totalInflowsUsd: number;
  totalOutflowsUsd: number;
  netUsd: number;
  /** Totales en moneda nativa cuando se filtra un solo método */
  filteredMethod?: PaymentMethod;
  totalInflowsNative?: number;
  totalOutflowsNative?: number;
  netNative?: number;
  totalMovements: number;
  days: CashFlowDayRow[];
  byCategory: CashFlowCategoryRow[];
}

export interface PaymentMethodMeta {
  code: PaymentMethod;
  label: string;
  shortLabel: string;
  currency: CurrencyCode;
  symbol: string;
  description: string;
}

export const PAYMENT_METHOD_META: Record<PaymentMethod, PaymentMethodMeta> = {
  EFECTIVO_USD: {
    code: 'EFECTIVO_USD',
    label: 'Efectivo USD',
    shortLabel: 'Efectivo $',
    currency: 'USD',
    symbol: '$',
    description: 'Billetes en dólares en caja física',
  },
  EFECTIVO_VES: {
    code: 'EFECTIVO_VES',
    label: 'Efectivo VES',
    shortLabel: 'Efectivo Bs.',
    currency: 'VES',
    symbol: 'Bs.',
    description: 'Billetes en bolívares en caja física',
  },
  DIGITAL: {
    code: 'DIGITAL',
    label: 'Digital / Banco',
    shortLabel: 'Digital / Banco',
    currency: 'USD',
    symbol: '$',
    description: 'Transferencias, Zelle y cuentas bancarias USD',
  },
};

export const PAYMENT_METHODS_ORDER: PaymentMethod[] = [
  'EFECTIVO_USD',
  'EFECTIVO_VES',
  'DIGITAL',
];

/**
 * Contrato desacoplado para capa de persistencia.
 * En Fase 1 se implementa sobre localStorage.
 * En Fase 3 se reemplazará por Supabase/PostgreSQL implementando exactamente esta interfaz.
 *
 * IMPORTANTE (Inmutabilidad): Esta interfaz NO expone ningún método de borrado (DELETE).
 */
export interface ICashService {
  getMovements(filters?: MovementFilters): Promise<CashMovement[]>;
  getRecentMovements(limit?: number): Promise<CashMovement[]>;
  getMovementById(id: string): Promise<CashMovement | null>;
  createMovement(input: CreateMovementInput): Promise<CashMovement>;
  voidMovement(id: string, input: VoidMovementInput): Promise<CashMovement>;

  getSummary(): Promise<CashSummary>;

  getCategories(): Promise<Category[]>;
  createCategory(name: string, suggestedType?: MovementType): Promise<Category>;
  updateCategory(id: string, patch: Partial<Pick<Category, 'name' | 'isActive' | 'suggestedType'>>): Promise<Category>;

  getSettings(): Promise<TreasurySettings>;
  updateExchangeRate(rateVesPerUsd: number, source?: string): Promise<TreasurySettings>;

  // Canjes / Traslados internos (Fase 4)
  createTransfer(input: CreateTransferInput): Promise<TransferResult>;

  // Comprobantes privados en Supabase Storage (Fase 4)
  uploadReceipt(blob: Blob, contentType: string, extension: string): Promise<string>;
  getReceiptSignedUrl(path: string): Promise<string>;

  // Alertas WhatsApp solo para arqueos (Fase 4)
  getAlertSettings(): Promise<AlertSettings>;
  updateAlertSettings(whatsappArqueosEnabled: boolean): Promise<AlertSettings>;
  notifyArqueoWhatsApp(record: ArqueoRecord): Promise<void>;

  // Arqueo de Caja Ciego (Fase 2)
  getArqueos(): Promise<ArqueoRecord[]>;
  getArqueoById(id: string): Promise<ArqueoRecord | null>;
  createArqueo(input: CreateArqueoInput): Promise<ArqueoRecord>;

  // Reportes de Flujo de Caja (Fase 2)
  getCashFlowReport(filters: CashFlowFilters): Promise<CashFlowReport>;

  resetSeedData(): Promise<void>;
}
