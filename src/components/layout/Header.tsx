import {
  Bell,
  BellOff,
  Check,
  Loader2,
  LogOut,
  Menu,
  Minus,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import type { AppRoute, MovementType } from '../../types/cash';
import { formatExchangeRate } from '../../utils/format';

const ROUTE_TITLES: Record<AppRoute, { title: string; subtitle: string }> = {
  inicio: {
    title: 'Inicio',
    subtitle: 'Saldo de caja única en tiempo real',
  },
  movimientos: {
    title: 'Movimientos',
    subtitle: 'Historial inmutable y registro de entradas y salidas',
  },
  arqueo: {
    title: 'Arqueo de Caja',
    subtitle: 'Arqueo ciego, conteo por denominaciones y cierre automático',
  },
  reportes: {
    title: 'Reportes',
    subtitle: 'Flujo de caja e historial auditable de arqueos',
  },
  diagnostico: {
    title: 'Diagnóstico del Sistema',
    subtitle: 'Monitoreo técnico aislado (sin acceso a datos financieros)',
  },
  sandbox: {
    title: 'Modo Sandbox Técnico',
    subtitle: 'Entorno de pruebas seguras con datos ficticios',
  },
};

interface HeaderProps {
  activeRoute: AppRoute;
  exchangeRate: number;
  canEditExchangeRate: boolean;
  canManageUsers: boolean;
  whatsappAlertsEnabled: boolean;
  onToggleWhatsappAlerts: () => Promise<void>;
  onUpdateExchangeRate: (rate: number, source?: string) => Promise<void>;
  onSyncBcvRate: () => Promise<void>;
  onOpenMobileMenu: () => void;
  onOpenUsersModal: () => void;
  onQuickCreate: (type: MovementType) => void;
  onSignOut: () => Promise<void>;
  isSyncing: boolean;
}

export function Header({
  activeRoute,
  exchangeRate,
  canEditExchangeRate,
  canManageUsers,
  whatsappAlertsEnabled,
  onToggleWhatsappAlerts,
  onUpdateExchangeRate,
  onSyncBcvRate,
  onOpenMobileMenu,
  onOpenUsersModal,
  onQuickCreate,
  onSignOut,
  isSyncing,
}: HeaderProps) {
  const { user, role, isTecnico } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [editingRate, setEditingRate] = useState(false);
  const [rateDraft, setRateDraft] = useState(String(exchangeRate));
  const [savingRate, setSavingRate] = useState(false);
  const [syncingBcv, setSyncingBcv] = useState(false);
  const [togglingAlert, setTogglingAlert] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setRateDraft(String(exchangeRate));
  }, [exchangeRate]);

  const info = ROUTE_TITLES[activeRoute];

  const handleSaveRate = async () => {
    const normalized = rateDraft.replace(',', '.');
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setSavingRate(true);
    try {
      await onUpdateExchangeRate(parsed, 'MANUAL');
      setEditingRate(false);
    } finally {
      setSavingRate(false);
    }
  };

  const handleBcvClick = async () => {
    setSyncingBcv(true);
    try {
      await onSyncBcvRate();
    } finally {
      setSyncingBcv(false);
    }
  };

  const handleAlertToggle = async () => {
    setTogglingAlert(true);
    try {
      await onToggleWhatsappAlerts();
    } finally {
      setTogglingAlert(false);
    }
  };

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <header className="no-print sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-xl border border-[#E2E8F0] p-2 text-slate-600 transition-colors hover:bg-slate-50 lg:hidden"
          aria-label="Abrir menú"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
              {info.title}
            </h1>
            {isSyncing && (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#00B19D]" />
            )}
          </div>
          <p className="hidden truncate text-xs text-slate-500 sm:block">
            {info.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {/* Theme toggle (Light / Dark) */}
        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 transition-colors hover:border-[#99E0D7] hover:bg-[#E6F7F5] hover:text-[#008575]"
          title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        >
          {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Editable reference exchange rate pill (hidden for TECNICO) */}
        {isTecnico ? null : editingRate && canEditExchangeRate ? (
          <div className="flex items-center gap-1.5 rounded-xl border border-[#00B19D] bg-[#E6F7F5]/60 px-2.5 py-1.5">
            <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
              1 USD = Bs.
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={rateDraft}
              onChange={(e) => setRateDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSaveRate();
                if (e.key === 'Escape') {
                  setRateDraft(String(exchangeRate));
                  setEditingRate(false);
                }
              }}
              autoFocus
              className="w-20 rounded-md border border-[#99E0D7] bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-900 tabular-nums focus:border-[#00B19D] focus:outline-none"
            />
            <button
              type="button"
              disabled={savingRate}
              onClick={() => void handleSaveRate()}
              className="rounded-md bg-[#00B19D] p-1 text-white hover:bg-[#009B89] disabled:opacity-60"
              aria-label="Guardar tasa"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setRateDraft(String(exchangeRate));
                setEditingRate(false);
              }}
              className="rounded-md p-1 text-slate-500 hover:bg-white"
              aria-label="Cancelar edición"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="hidden md:inline-flex items-center gap-1">
            <button
              type="button"
              disabled={!canEditExchangeRate}
              onClick={() => canEditExchangeRate && setEditingRate(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors ${
                canEditExchangeRate
                  ? 'hover:border-[#99E0D7] hover:bg-[#E6F7F5]/50 hover:text-[#008575]'
                  : 'cursor-default'
              }`}
              title={
                canEditExchangeRate
                  ? 'Editar tasa de referencia VES/USD manualmente'
                  : 'Tasa de referencia VES/USD (solo lectura)'
              }
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#00B19D]" />
              <span className="tabular-nums">
                Ref. $1 = Bs. {formatExchangeRate(exchangeRate)}
              </span>
              {canEditExchangeRate && <Pencil className="h-3 w-3 opacity-60" />}
            </button>

            {canEditExchangeRate && (
              <button
                type="button"
                disabled={syncingBcv}
                onClick={() => void handleBcvClick()}
                className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition-colors hover:border-[#99E0D7] hover:bg-[#E6F7F5] hover:text-[#008575] disabled:opacity-60"
                title="Consultar tasa oficial BCV del día y guardarla"
              >
                {syncingBcv ? (
                  <Loader2 className="h-3 w-3 animate-spin text-[#00B19D]" />
                ) : (
                  <RefreshCw className="h-3 w-3 text-[#00B19D]" />
                )}
                BCV
              </button>
            )}
          </div>
        )}

        {/* Quick actions visible on non-dashboard routes (hidden for TECNICO) */}
        {!isTecnico && activeRoute !== 'inicio' && (
          <div className="hidden lg:flex items-center gap-2">
            <button
              type="button"
              onClick={() => onQuickCreate('ENTRADA')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#00B19D] px-3 py-2 text-xs font-semibold text-white shadow-sm shadow-[#00B19D]/20 transition-colors hover:bg-[#009B89]"
            >
              <Plus className="h-3.5 w-3.5" />
              Entrada
            </button>
            <button
              type="button"
              onClick={() => onQuickCreate('SALIDA')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-[#E11D48] transition-colors hover:bg-rose-100"
            >
              <Minus className="h-3.5 w-3.5" />
              Salida
            </button>
          </div>
        )}

        {/* Real authenticated user indicator + Admin Users + Logout */}
        {user && (
          <div className="flex items-center gap-2 border-l border-[#E2E8F0] pl-2.5">
            {canManageUsers && (
              <>
                <button
                  type="button"
                  disabled={togglingAlert}
                  onClick={() => void handleAlertToggle()}
                  className={`inline-flex items-center justify-center rounded-xl border p-2 text-xs transition-colors disabled:opacity-50 ${
                    whatsappAlertsEnabled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : 'border-[#E2E8F0] bg-white text-slate-400 hover:bg-slate-50'
                  }`}
                  title={
                    whatsappAlertsEnabled
                      ? 'Alertas WhatsApp de arqueos: ACTIVADAS (clic para pausar)'
                      : 'Alertas WhatsApp de arqueos: DESACTIVADAS (clic para activar)'
                  }
                >
                  {whatsappAlertsEnabled ? (
                    <Bell className="h-3.5 w-3.5" />
                  ) : (
                    <BellOff className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onOpenUsersModal}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#99E0D7] bg-[#E6F7F5] px-2.5 py-2 text-xs font-semibold text-[#008575] transition-colors hover:bg-[#d2f2ee]"
                  title="Crear y gestionar usuarios"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Usuarios</span>
                </button>
              </>
            )}

            <div className="hidden sm:flex flex-col items-end leading-tight">
              <span className="max-w-[140px] truncate text-xs font-semibold text-slate-800">
                {user.name}
              </span>
              <span
                className={`mt-0.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                  user.isOwner
                    ? 'bg-amber-100 text-amber-800'
                    : role === 'ADMIN'
                    ? 'bg-[#E6F7F5] text-[#008575]'
                    : role === 'TECNICO'
                    ? 'bg-purple-100 text-purple-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {user.isOwner ? (
                  <>👑 Propietario</>
                ) : (
                  <>
                    {role === 'ADMIN' ? (
                      <Shield className="h-2.5 w-2.5" />
                    ) : (
                      <UserCheck className="h-2.5 w-2.5" />
                    )}
                    {role}
                  </>
                )}
              </span>
            </div>

            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-[#E11D48] disabled:opacity-60"
              title="Cerrar sesión"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {signingOut ? 'Saliendo...' : 'Cerrar sesión'}
              </span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
