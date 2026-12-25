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
        className={`no-print fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#E2E8F0] bg-white transition-all duration-200 ease-out lg:static lg:translate-x-0 ${mobileOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'
          } ${collapsed ? 'lg:w-[76px] w-[264px]' : 'w-[264px]'}`}
      >
        {/* Brand header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#E2E8F0] px-4">
          <div className={`flex items-center gap-3 min-w-0 ${collapsed ? 'lg:justify-center lg:w-full' : ''}`}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#00B19D] text-white shadow-sm shadow-[#00B19D]/25">
              <Wallet className="h-5 w-5" />
            </div>
            <div className={`min-w-0 ${collapsed ? 'lg:hidden' : ''}`}>
              <div className="flex items-center gap-1.5">
                <span className="text-[15px] font-bold tracking-tight text-slate-900">
                  KPITAL
                </span>
                <span className="rounded bg-[#E6F7F5] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#008575]">
                  Caja
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-500">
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

        {/* Navigation (4 secciones estrictas) */}
        <nav className="flex-1 space-y-1.5 px-3 py-5" aria-label="Navegación principal">
          <p
            className={`px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${collapsed ? 'lg:hidden' : ''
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
                className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-all ${isActive
                  ? 'bg-[#E6F7F5] text-[#008575]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  } ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}
              >
                {isActive && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#00B19D]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`h-[19px] w-[19px] shrink-0 transition-colors ${isActive
                    ? 'text-[#00B19D]'
                    : 'text-slate-400 group-hover:text-slate-600'
                    }`}
                />
                <span className={`truncate flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
                  {item.label}
                </span>
                {item.badge && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${isActive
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

        {/* Footer info + collapse toggle */}
        <div className="border-t border-[#E2E8F0] p-3 space-y-2">
          <div
            className={`flex items-center gap-2.5 rounded-xl bg-slate-50 border border-[#E2E8F0] px-3 py-2.5 ${collapsed ? 'lg:hidden' : ''
              }`}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E6F7F5] text-[#00B19D]">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <p className="truncate text-xs font-semibold text-slate-800">
                  {user?.name ?? 'Sin sesión'}
                </p>
                {role && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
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
              <p className="truncate text-[11px] text-slate-500">
                {user?.email ?? companyName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            className={`hidden lg:flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 ${collapsed ? 'justify-center px-0' : ''
              }`}
            aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" />
                <span>Colapsar menú</span>
              </>
            )}
          </button>
        </div>
      </aside>
    </>
  );
}
