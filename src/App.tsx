import { Loader2, Wallet } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { UsersManagerModal } from './components/admin/UsersManagerModal';
import { ArqueoReceiptModal } from './components/arqueo/ArqueoReceiptModal';
import { LoginView } from './components/auth/LoginView';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { CategoryManagerModal } from './components/movements/CategoryManagerModal';
import { MovementDetailModal } from './components/movements/MovementDetailModal';
import { MovementModal } from './components/movements/MovementModal';
import { ReceiptPreviewModal } from './components/movements/ReceiptPreviewModal';
import { TransferModal } from './components/movements/TransferModal';
import { VoidMovementModal } from './components/movements/VoidMovementModal';
import { ToastStack, type ToastItem, type ToastTone } from './components/ui/Toast';
import { ArqueoView } from './components/views/ArqueoView';
import { DashboardView } from './components/views/DashboardView';
import { MovementsView } from './components/views/MovementsView';
import { ReportsView } from './components/views/ReportsView';
import { TecnicoDiagnosticsView } from './components/views/TecnicoDiagnosticsView';
import { TecnicoSandboxView } from './components/views/TecnicoSandboxView';
import { useAuth } from './context/AuthContext';
import { supabase } from './lib/supabase';
import { cashService } from './services/cashService';
import type {
  AppRoute,
  ArqueoRecord,
  CashFlowFilters,
  CashMovement,
  CashSummary,
  Category,
  CreateArqueoInput,
  CreateMovementInput,
  CreateTransferInput,
  MovementFilters,
  MovementType,
  TreasurySettings,
} from './types/cash';
import { fetchOfficialBcvRate } from './utils/bcvRate';
import { formatByMethod, formatExchangeRate } from './utils/format';

const DEFAULT_FILTERS: MovementFilters = {
  search: '',
  type: 'TODOS',
  method: 'TODOS',
  categoryId: 'TODAS',
  status: 'TODOS',
  dateFrom: '',
  dateTo: '',
};

export function App() {
  const { user, permissions, isOwner, isTecnico, loading: authLoading, signOut } = useAuth();
  const [activeRoute, setActiveRoute] = useState<AppRoute>('inicio');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [summary, setSummary] = useState<CashSummary | null>(null);
  const [recentMovements, setRecentMovements] = useState<CashMovement[]>([]);
  const [filteredMovements, setFilteredMovements] = useState<CashMovement[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [arqueos, setArqueos] = useState<ArqueoRecord[]>([]);
  const [settings, setSettings] = useState<TreasurySettings | null>(null);
  const [whatsappAlertsEnabled, setWhatsappAlertsEnabled] = useState(true);
  const [filters, setFilters] = useState<MovementFilters>(DEFAULT_FILTERS);
  const [reportsInitialTab, setReportsInitialTab] = useState<'flujo' | 'arqueos'>('flujo');

  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  // Modals
  const [movementModal, setMovementModal] = useState<{
    open: boolean;
    type: MovementType;
  }>({ open: false, type: 'ENTRADA' });
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [usersModalOpen, setUsersModalOpen] = useState(false);
  const [selectedMovement, setSelectedMovement] = useState<CashMovement | null>(null);
  const [movementToVoid, setMovementToVoid] = useState<CashMovement | null>(null);
  const [selectedArqueo, setSelectedArqueo] = useState<ArqueoRecord | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<{
    path: string;
    folio: string;
  } | null>(null);

  // Ref para filtros actuales en suscripción Realtime
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastTone = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load treasury snapshot from Supabase via decoupled async cashService
  const refreshAll = useCallback(
    async (currentFilters: MovementFilters = filtersRef.current) => {
      if (!user) return;
      setIsSyncing(true);
      try {
        const [
          nextSummary,
          nextRecent,
          nextFiltered,
          nextCategories,
          nextArqueos,
          nextSettings,
          nextAlertSettings,
        ] = await Promise.all([
          cashService.getSummary(),
          cashService.getRecentMovements(10),
          cashService.getMovements(currentFilters),
          cashService.getCategories(),
          cashService.getArqueos(),
          cashService.getSettings(),
          cashService.getAlertSettings(),
        ]);

        setSummary(nextSummary);
        setRecentMovements(nextRecent);
        setFilteredMovements(nextFiltered);
        setCategories(nextCategories);
        setArqueos(nextArqueos);
        setSettings(nextSettings);
        setWhatsappAlertsEnabled(nextAlertSettings.whatsappArqueosEnabled);
      } catch (err) {
        pushToast(
          'Error de conexión con Supabase',
          err instanceof Error ? err.message : 'Verifica tu conexión y permisos RLS.',
          'error'
        );
      } finally {
        setLoading(false);
        setIsSyncing(false);
      }
    },
    [pushToast, user]
  );

  // Cargar datos al iniciar sesión o cambiar de usuario; limpiar al cerrar sesión
  useEffect(() => {
    if (!user) {
      setSummary(null);
      setRecentMovements([]);
      setFilteredMovements([]);
      setCategories([]);
      setArqueos([]);
      setSettings(null);
      setFilters(DEFAULT_FILTERS);
      setActiveRoute('inicio');
      setLoading(false);
      return;
    }

    // TECNICO nunca consulta tablas financieras reales
    if (isTecnico) {
      setActiveRoute('diagnostico');
      setLoading(false);
      return;
    }

    setLoading(true);
    void refreshAll(DEFAULT_FILTERS);
  }, [user?.id, isTecnico, refreshAll]);

  // Suscripción Supabase Realtime (solo ADMIN/OPERADOR)
  useEffect(() => {
    const client = supabase;
    if (!user || isTecnico || !client) return;

    let debounceTimer: number | undefined;
    const scheduleRefresh = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void refreshAll(filtersRef.current);
      }, 350);
    };

    const channel = client
      .channel(`kpital-realtime-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'movimientos' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'arqueos' },
        scheduleRefresh
      )
      .subscribe();

    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      void client.removeChannel(channel);
    };
  }, [user, refreshAll]);

  const handleChangeFilters = async (next: MovementFilters) => {
    setFilters(next);
    setIsSyncing(true);
    try {
      const list = await cashService.getMovements(next);
      setFilteredMovements(list);
    } catch (err) {
      pushToast(
        'Error al filtrar movimientos',
        err instanceof Error ? err.message : 'Intenta nuevamente.',
        'error'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleQuickCreate = (type: MovementType) => {
    setMovementModal({ open: true, type });
  };

  const handleCreateMovement = async (input: CreateMovementInput) => {
    if (!user) return;
    try {
      const created = await cashService.createMovement({
        ...input,
        createdBy: user.name,
      });
      await refreshAll(filters);
      pushToast(
        created.type === 'ENTRADA' ? 'Entrada registrada' : 'Salida registrada',
        `${created.folio} · ${formatByMethod(created.amount, created.method)} (${created.thirdParty})`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo registrar el movimiento.';
      pushToast('Error al guardar', msg, 'error');
      throw err;
    }
  };

  const handleCreateTransfer = async (input: CreateTransferInput) => {
    try {
      const result = await cashService.createTransfer(input);
      await refreshAll(filters);
      pushToast(
        `Canje / Traslado ${result.reference}`,
        `-${formatByMethod(result.outflow.amount, result.outflow.method)} → +${formatByMethod(
          result.inflow.amount,
          result.inflow.method
        )}`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo registrar el traslado.';
      pushToast('Error en traslado', msg, 'error');
      throw err;
    }
  };

  const handleVoidMovement = async (id: string, reason: string) => {
    if (!user || !permissions.canVoidMovements) {
      pushToast('Permiso denegado', 'Solo el rol ADMIN puede anular movimientos.', 'error');
      return;
    }
    try {
      const voided = await cashService.voidMovement(id, { reason, voidedBy: user.name });
      await refreshAll(filters);
      pushToast(
        `Movimiento ${voided.folio} anulado`,
        'El registro permanece en auditoría y ya no afecta el saldo.',
        'info'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo anular el movimiento.';
      pushToast('Error al anular', msg, 'error');
      throw err;
    }
  };

  const handleCreateCategory = async (name: string, suggestedType?: MovementType) => {
    if (!permissions.canEditCategories) return;
    try {
      await cashService.createCategory(name, suggestedType);
      const updated = await cashService.getCategories();
      setCategories(updated);
      pushToast('Categoría agregada', `"${name}" ya está disponible.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo crear la categoría.';
      pushToast('Error en categorías', msg, 'error');
      throw err;
    }
  };

  const handleUpdateCategory = async (
    id: string,
    patch: Partial<Pick<Category, 'name' | 'isActive' | 'suggestedType'>>
  ) => {
    if (!permissions.canEditCategories) return;
    try {
      await cashService.updateCategory(id, patch);
      const updated = await cashService.getCategories();
      setCategories(updated);
      pushToast('Catálogo actualizado', undefined, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar la categoría.';
      pushToast('Error en categorías', msg, 'error');
      throw err;
    }
  };

  const handleUpdateExchangeRate = async (rate: number, source: string = 'MANUAL') => {
    if (!permissions.canEditExchangeRate) return;
    try {
      await cashService.updateExchangeRate(rate, source);
      await refreshAll(filters);
      pushToast(
        'Tasa de referencia actualizada',
        `1 USD = Bs. ${formatExchangeRate(rate)} (${source})`,
        'success'
      );
    } catch (err) {
      pushToast(
        'Error al actualizar tasa',
        err instanceof Error ? err.message : 'Verifica tus permisos.',
        'error'
      );
    }
  };

  const handleSyncBcvRate = async () => {
    if (!permissions.canEditExchangeRate) return;
    try {
      const bcv = await fetchOfficialBcvRate();
      await cashService.updateExchangeRate(bcv.rate, bcv.source);
      await refreshAll(filters);
      pushToast(
        'Tasa BCV sincronizada',
        `1 USD = Bs. ${formatExchangeRate(bcv.rate)} · Guardada en historial`,
        'success'
      );
    } catch (err) {
      pushToast(
        'No se pudo consultar tasa BCV',
        err instanceof Error
          ? err.message
          : 'Puedes editarla manualmente haciendo clic en la tasa.',
        'error'
      );
    }
  };

  const handleToggleWhatsappAlerts = async () => {
    if (!permissions.canVoidMovements) return;
    const nextValue = !whatsappAlertsEnabled;
    try {
      const updated = await cashService.updateAlertSettings(nextValue);
      setWhatsappAlertsEnabled(updated.whatsappArqueosEnabled);
      pushToast(
        updated.whatsappArqueosEnabled
          ? 'Alertas WhatsApp activadas'
          : 'Alertas WhatsApp pausadas',
        'Aplica únicamente al cierre de Arqueos de Caja.',
        'info'
      );
    } catch (err) {
      pushToast(
        'Error al actualizar alertas',
        err instanceof Error ? err.message : 'Verifica la configuración de alertas en Supabase.',
        'error'
      );
    }
  };

  const handleSubmitArqueo = async (input: CreateArqueoInput): Promise<ArqueoRecord> => {
    try {
      const record = await cashService.createArqueo(input);
      await refreshAll(filters);

      // Alerta WhatsApp CallMeBot ÚNICAMENTE para arqueos (no bloqueante)
      void cashService.notifyArqueoWhatsApp(record);

      if (record.adjustmentsCount === 1) {
        pushToast(
          `Arqueo ${record.folio} cerrado con ajuste`,
          'Se generó automáticamente 1 movimiento AJUSTE_ARQUEO para cuadrar el saldo.',
          'info'
        );
      } else if (record.adjustmentsCount > 1) {
        pushToast(
          `Arqueo ${record.folio} cerrado con ajustes`,
          `Se generaron automáticamente ${record.adjustmentsCount} movimientos AJUSTE_ARQUEO para cuadrar el saldo.`,
          'info'
        );
      } else {
        pushToast(
          `Arqueo ${record.folio} cuadrado`,
          'El conteo físico coincidió exactamente con el sistema.',
          'success'
        );
      }
      return record;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo registrar el arqueo.';
      pushToast('Error en arqueo', msg, 'error');
      throw err;
    }
  };

  const handleLoadCashFlow = useCallback(
    async (cfFilters: CashFlowFilters) => {
      try {
        return await cashService.getCashFlowReport(cfFilters);
      } catch (err) {
        pushToast(
          'Error al cargar reporte',
          err instanceof Error ? err.message : 'Error de red en Supabase.',
          'error'
        );
        throw err;
      }
    },
    [pushToast]
  );

  const handleSignOut = async () => {
    try {
      await signOut();
      pushToast('Sesión cerrada', 'Hasta pronto.', 'info');
    } catch (err) {
      pushToast(
        'Error al cerrar sesión',
        err instanceof Error ? err.message : 'Intenta nuevamente.',
        'error'
      );
    }
  };

  // Loading auth session screen
  if (authLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#00B19D] text-white shadow-md shadow-[#00B19D]/20">
          <Wallet className="h-6 w-6" />
        </div>
        <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-[#00B19D]" />
          Verificando sesión segura...
        </div>
      </div>
    );
  }

  // Protected route gate: unauthenticated users see LoginView
  if (!user) {
    return (
      <>
        <LoginView />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const companyName = settings?.companyName ?? 'Mi Empresa, C.A.';
  const currentRate =
    summary?.exchangeRateVesPerUsd ?? settings?.exchangeRateVesPerUsd ?? 54.8;

  return (
    <div className="flex min-h-screen lg:h-screen lg:overflow-hidden bg-[#F8FAFC] text-slate-900">
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        companyName={companyName}
        cashRegisterName={settings?.cashRegisterName ?? 'Caja Única Principal'}
      />

      <div className="flex min-w-0 flex-1 flex-col lg:h-screen lg:overflow-hidden">
        <Header
          activeRoute={activeRoute}
          exchangeRate={currentRate}
          canEditExchangeRate={permissions.canEditExchangeRate}
          canManageUsers={permissions.canVoidMovements}
          whatsappAlertsEnabled={whatsappAlertsEnabled}
          onToggleWhatsappAlerts={handleToggleWhatsappAlerts}
          onUpdateExchangeRate={handleUpdateExchangeRate}
          onSyncBcvRate={handleSyncBcvRate}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenUsersModal={() => setUsersModalOpen(true)}
          onQuickCreate={handleQuickCreate}
          onSignOut={handleSignOut}
          isSyncing={isSyncing}
        />

        <main className="flex-1 lg:overflow-y-auto">
          <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
          {isTecnico ? (
            activeRoute === 'sandbox' ? (
              <TecnicoSandboxView onNotify={pushToast} />
            ) : (
              <TecnicoDiagnosticsView currentUser={{ id: user.id, name: user.name }} />
            )
          ) : loading || !summary ? (
            <div className="space-y-6 animate-pulse">
              <div className="h-64 rounded-2xl border border-[#E2E8F0] bg-white" />
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="h-28 rounded-2xl border border-[#E2E8F0] bg-white" />
                <div className="h-28 rounded-2xl border border-[#E2E8F0] bg-white" />
              </div>
              <div className="h-80 rounded-2xl border border-[#E2E8F0] bg-white" />
            </div>
          ) : (
            <>
              {activeRoute === 'inicio' && (
                <DashboardView
                  summary={summary}
                  recentMovements={recentMovements}
                  canViewLiveBalance={permissions.canViewLiveBalance}
                  onQuickCreate={handleQuickCreate}
                  onOpenTransfer={() => setTransferModalOpen(true)}
                  onViewAllMovements={() => setActiveRoute('movimientos')}
                  onSelectMovement={(m) => setSelectedMovement(m)}
                />
              )}

              {activeRoute === 'movimientos' && (
                <MovementsView
                  movements={filteredMovements}
                  categories={categories}
                  companyName={companyName}
                  exchangeRate={summary.exchangeRateVesPerUsd}
                  filters={filters}
                  canVoidMovements={permissions.canVoidMovements}
                  canEditCategories={permissions.canEditCategories}
                  onChangeFilters={handleChangeFilters}
                  onQuickCreate={handleQuickCreate}
                  onOpenTransfer={() => setTransferModalOpen(true)}
                  onSelectMovement={(m) => setSelectedMovement(m)}
                  onPreviewReceipt={(path, folio) =>
                    setPreviewReceipt({ path, folio })
                  }
                  onRequestVoid={(m) => setMovementToVoid(m)}
                  onOpenCategoryManager={() => setCategoryManagerOpen(true)}
                />
              )}

              {activeRoute === 'arqueo' && (
                <ArqueoView
                  exchangeRate={summary.exchangeRateVesPerUsd}
                  activeUserName={user.name}
                  canEditResponsible={permissions.canVoidMovements}
                  canViewArqueoHistory={permissions.canViewArqueoHistory}
                  onSubmitArqueo={handleSubmitArqueo}
                  onOpenReceipt={(record) => setSelectedArqueo(record)}
                  onGoToReports={() => {
                    setReportsInitialTab('arqueos');
                    setActiveRoute('reportes');
                  }}
                />
              )}

              {activeRoute === 'reportes' && (
                <ReportsView
                  initialTab={reportsInitialTab}
                  companyName={companyName}
                  categories={categories}
                  arqueos={arqueos}
                  canViewArqueoHistory={permissions.canViewArqueoHistory}
                  onLoadCashFlow={handleLoadCashFlow}
                  onSelectArqueo={(record) => setSelectedArqueo(record)}
                />
              )}
            </>
          )}
          </div>
        </main>
      </div>

      {/* Modals */}
      <MovementModal
        open={movementModal.open}
        initialType={movementModal.type}
        categories={categories}
        exchangeRate={currentRate}
        canEditCategories={permissions.canEditCategories}
        onClose={() => setMovementModal((prev) => ({ ...prev, open: false }))}
        onSubmit={handleCreateMovement}
        onOpenCategoryManager={() => setCategoryManagerOpen(true)}
      />

      <TransferModal
        open={transferModalOpen}
        exchangeRate={currentRate}
        onClose={() => setTransferModalOpen(false)}
        onSubmit={handleCreateTransfer}
      />

      <CategoryManagerModal
        open={categoryManagerOpen && permissions.canEditCategories}
        categories={categories}
        onClose={() => setCategoryManagerOpen(false)}
        onCreateCategory={handleCreateCategory}
        onUpdateCategory={handleUpdateCategory}
      />

      <MovementDetailModal
        movement={selectedMovement}
        canVoidMovements={permissions.canVoidMovements}
        onClose={() => setSelectedMovement(null)}
        onRequestVoid={(m) => setMovementToVoid(m)}
        onPreviewReceipt={(path, folio) => setPreviewReceipt({ path, folio })}
      />

      <ReceiptPreviewModal
        receiptPath={previewReceipt?.path ?? null}
        folio={previewReceipt?.folio}
        onClose={() => setPreviewReceipt(null)}
      />

      <VoidMovementModal
        movement={movementToVoid}
        onClose={() => setMovementToVoid(null)}
        onConfirmVoid={handleVoidMovement}
      />

      <ArqueoReceiptModal
        arqueo={selectedArqueo}
        companyName={companyName}
        cashRegisterName={settings?.cashRegisterName ?? 'Caja Única Principal'}
        onClose={() => setSelectedArqueo(null)}
      />

      <UsersManagerModal
        open={usersModalOpen && permissions.canManageUsers}
        currentUserId={user.id}
        currentUserIsOwner={isOwner}
        onClose={() => setUsersModalOpen(false)}
        onNotify={pushToast}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
