import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  ClipboardCheck,
  FlaskConical,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { AppRoute } from '../../types/cash';

interface NavItem {
  id: AppRoute;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'inicio',
    label: 'Inicio',
    shortLabel: 'Inicio',
    icon: LayoutDashboard,
  },
  {
    id: 'movimientos',
    label: 'Movimientos',
    shortLabel: 'Movimientos',
    icon: ArrowLeftRight,
  },
  {
    id: 'arqueo',
    label: 'Arqueo de Caja',
    shortLabel: 'Arqueo',
    icon: ClipboardCheck,
  },
  {
    id: 'reportes',
    label: 'Reportes',
    shortLabel: 'Reportes',
    icon: BarChart3,
  },
];

const TECNICO_NAV_ITEMS: NavItem[] = [
  {
    id: 'diagnostico',
    label: 'Diagnóstico del Sistema',
    shortLabel: 'Diagnóstico',
    icon: Activity,
  },
  {
    id: 'sandbox',
    label: 'Modo Sandbox',
    shortLabel: 'Sandbox',
    icon: FlaskConical,
    badge: 'Demo',
  },
];

interface SidebarProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  companyName: string;
  cashRegisterName: string;
}

export function Sidebar({
  activeRoute,
  onNavigate,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  companyName,
  cashRegisterName,
}: SidebarProps) {
  const { user, role, isTecnico } = useAuth();
  const visibleItems = isTecnico ? TECNICO_NAV_ITEMS : NAV_ITEMS;
  const handleSelect = (route: AppRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 backdrop-blur-[2px] lg:hidden animate-fade-in"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex h-screen flex-col border-r border-[#E2E8F0] bg-white transition-all duration-200 ease-out lg:sticky lg:top-0 lg:shrink-0 lg:translate-x-0 ${mobileOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'
          } ${collapsed ? 'w-[252px] lg:w-16' : 'w-[252px] lg:w-56'}`}
      >
        {/* Brand header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#E2E8F0] px-3.5 lg:h-16">
          <div className={`flex items-center gap-2.5 min-w-0 ${collapsed ? 'lg:justify-center lg:w-full' : ''}`}>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#00B19D] text-white shadow-sm shadow-[#00B19D]/25">
              <Wallet className="h-4 w-4" />
            </div>
            <div className={`min-w-0 ${collapsed ? 'lg:hidden' : ''}`}>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold tracking-tight text-slate-900">
                  KPITAL
                </span>
                <span className="rounded bg-[#E6F7F5] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#008575]">
                  Caja
                </span>
              </div>
              <p className="truncate text-[10px] text-slate-500">
                {cashRegisterName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 lg:hidden"
            aria-label="Cerrar menú"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 px-2.5 py-3 overflow-y-auto lg:overflow-visible" aria-label="Navegación principal">
          <p
            className={`px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 ${collapsed ? 'lg:hidden' : ''
              }`}
          >
            {isTecnico ? 'Soporte Técnico' : 'Tesorería'}
          </p>

          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                title={collapsed ? item.label : undefined}
                className={`group relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-all ${isActive
                  ? 'bg-[#E6F7F5] text-[#008575]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  } ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}
              >
                {isActive && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[#00B19D]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`h-[17px] w-[17px] shrink-0 transition-colors ${isActive
                    ? 'text-[#00B19D]'
                    : 'text-slate-400 group-hover:text-slate-600'
                    }`}
                />
                <span className={`truncate flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
                  {item.label}
                </span>
                {item.badge && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold whitespace-nowrap ${isActive
                      ? 'bg-white text-[#008575] border border-[#99E0D7]'
                      : 'bg-slate-100 text-slate-500'
                      } ${collapsed ? 'lg:hidden' : ''}`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer info + collapse toggle (anchored at bottom) */}
        <div className="mt-auto shrink-0 border-t border-[#E2E8F0] p-2.5 space-y-1.5">
          <div
            className={`flex items-center gap-2 rounded-lg bg-slate-50 border border-[#E2E8F0] px-2.5 py-2 ${collapsed ? 'lg:hidden' : ''
              }`}
          >
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#E6F7F5] text-[#00B19D]">
              <ShieldCheck className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <p className="truncate text-[11px] font-semibold text-slate-800">
                  {user?.name ?? 'Sin sesión'}
                </p>
                {role && (
                  <span
                    className={`shrink-0 rounded px-1 py-0.5 text-[8px] font-bold uppercase tracking-wide ${
                      user?.isOwner
                        ? 'bg-amber-100 text-amber-800'
                        : role === 'ADMIN'
                        ? 'bg-[#E6F7F5] text-[#008575]'
                        : role === 'TECNICO'
                        ? 'bg-purple-100 text-purple-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {user?.isOwner ? '👑 PROPIETARIO' : role}
                  </span>
                )}
              </div>
              <p className="truncate text-[10px] text-slate-500">
                {user?.email ?? companyName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            className={`hidden lg:flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 ${collapsed ? 'justify-center px-0' : ''
              }`}
            aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-3.5 w-3.5" />
                <span>Colapsar menú</span>
              </>
            )}
          </button>
        </div>
      </aside>
    </>
  );
}
