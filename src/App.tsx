import { Loader2, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { UsersManagerModal } from './components/admin/UsersManagerModal';
import { ArqueoReceiptModal } from './components/arqueo/ArqueoReceiptModal';
import { LoginView } from './components/auth/LoginView';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { CategoryManagerModal } from './components/movements/CategoryManagerModal';
import { MovementDetailModal } from './components/movements/MovementDetailModal';
import { MovementModal } from './components/movements/MovementModal';
import { VoidMovementModal } from './components/movements/VoidMovementModal';
import { ToastStack, type ToastItem, type ToastTone } from './components/ui/Toast';
import { ArqueoView } from './components/views/ArqueoView';
import { DashboardView } from './components/views/DashboardView';
import { MovementsView } from './components/views/MovementsView';
import { ReportsView } from './components/views/ReportsView';
import { useAuth } from './context/AuthContext';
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
  MovementFilters,
  MovementType,
  TreasurySettings,
} from './types/cash';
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
  const { user, permissions, loading: authLoading, signOut } = useAuth();
  const [activeRoute, setActiveRoute] = useState<AppRoute>('inicio');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [summary, setSummary] = useState<CashSummary | null>(null);
  const [recentMovements, setRecentMovements] = useState<CashMovement[]>([]);
  const [filteredMovements, setFilteredMovements] = useState<CashMovement[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [arqueos, setArqueos] = useState<ArqueoRecord[]>([]);
  const [settings, setSettings] = useState<TreasurySettings | null>(null);
  const [filters, setFilters] = useState<MovementFilters>(DEFAULT_FILTERS);
  const [reportsInitialTab, setReportsInitialTab] = useState<'flujo' | 'arqueos'>('flujo');

  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  // Modals
  const [movementModal, setMovementModal] = useState<{
    open: boolean;
    type: MovementType;
  }>({ open: false, type: 'ENTRADA' });
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [usersModalOpen, setUsersModalOpen] = useState(false);
  const [selectedMovement, setSelectedMovement] = useState<CashMovement | null>(null);
  const [movementToVoid, setMovementToVoid] = useState<CashMovement | null>(null);
  const [selectedArqueo, setSelectedArqueo] = useState<ArqueoRecord | null>(null);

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
    async (currentFilters: MovementFilters = filters) => {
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
        ] = await Promise.all([
          cashService.getSummary(),
          cashService.getRecentMovements(10),
          cashService.getMovements(currentFilters),
          cashService.getCategories(),
          cashService.getArqueos(),
          cashService.getSettings(),
        ]);

        setSummary(nextSummary);
        setRecentMovements(nextRecent);
        setFilteredMovements(nextFiltered);
        setCategories(nextCategories);
        setArqueos(nextArqueos);
        setSettings(nextSettings);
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
    [filters, pushToast, user]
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

    setLoading(true);
    void refreshAll(DEFAULT_FILTERS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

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

  const handleUpdateExchangeRate = async (rate: number) => {
    if (!permissions.canEditExchangeRate) return;
    try {
      await cashService.updateExchangeRate(rate);
      await refreshAll(filters);
      pushToast(
        'Tasa de referencia actualizada',
        `1 USD = Bs. ${formatExchangeRate(rate)}`,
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

  const handleSubmitArqueo = async (input: CreateArqueoInput): Promise<ArqueoRecord> => {
    try {
      const record = await cashService.createArqueo(input);
      await refreshAll(filters);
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

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        companyName={settings?.companyName ?? 'IBECO Comercial, C.A.'}
        cashRegisterName={settings?.cashRegisterName ?? 'Caja Única Principal'}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          activeRoute={activeRoute}
          exchangeRate={summary?.exchangeRateVesPerUsd ?? settings?.exchangeRateVesPerUsd ?? 54.8}
          canEditExchangeRate={permissions.canEditExchangeRate}
          canManageUsers={permissions.canVoidMovements}
          onUpdateExchangeRate={handleUpdateExchangeRate}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenUsersModal={() => setUsersModalOpen(true)}
          onQuickCreate={handleQuickCreate}
          onSignOut={handleSignOut}
          isSyncing={isSyncing}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {loading || !summary ? (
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
                  onViewAllMovements={() => setActiveRoute('movimientos')}
                  onSelectMovement={(m) => setSelectedMovement(m)}
                />
              )}

              {activeRoute === 'movimientos' && (
                <MovementsView
                  movements={filteredMovements}
                  categories={categories}
                  exchangeRate={summary.exchangeRateVesPerUsd}
                  filters={filters}
                  canVoidMovements={permissions.canVoidMovements}
                  canEditCategories={permissions.canEditCategories}
                  onChangeFilters={handleChangeFilters}
                  onQuickCreate={handleQuickCreate}
                  onSelectMovement={(m) => setSelectedMovement(m)}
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
                  categories={categories}
                  arqueos={arqueos}
                  canViewArqueoHistory={permissions.canViewArqueoHistory}
                  onLoadCashFlow={handleLoadCashFlow}
                  onSelectArqueo={(record) => setSelectedArqueo(record)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <MovementModal
        open={movementModal.open}
        initialType={movementModal.type}
        categories={categories}
        exchangeRate={summary?.exchangeRateVesPerUsd ?? 54.8}
        canEditCategories={permissions.canEditCategories}
        onClose={() => setMovementModal((prev) => ({ ...prev, open: false }))}
        onSubmit={handleCreateMovement}
        onOpenCategoryManager={() => setCategoryManagerOpen(true)}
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
      />

      <VoidMovementModal
        movement={movementToVoid}
        onClose={() => setMovementToVoid(null)}
        onConfirmVoid={handleVoidMovement}
      />

      <ArqueoReceiptModal
        arqueo={selectedArqueo}
        companyName={settings?.companyName ?? 'IBECO Comercial, C.A.'}
        cashRegisterName={settings?.cashRegisterName ?? 'Caja Única Principal'}
        onClose={() => setSelectedArqueo(null)}
      />

      <UsersManagerModal
        open={usersModalOpen && permissions.canVoidMovements}
        currentUserId={user.id}
        onClose={() => setUsersModalOpen(false)}
        onNotify={pushToast}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
