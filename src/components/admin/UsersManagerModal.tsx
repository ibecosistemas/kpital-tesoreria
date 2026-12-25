import {
  AlertCircle,
  Crown,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Power,
  Shield,
  UserCheck,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { UserRole } from '../../context/AuthContext';
import { userService, type ManagedUser } from '../../services/userService';
import { formatDateOnly } from '../../utils/format';

interface UsersManagerModalProps {
  open: boolean;
  currentUserId: string;
  currentUserIsOwner: boolean;
  onClose: () => void;
  onNotify: (title: string, description?: string, tone?: 'success' | 'error' | 'info') => void;
}

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  OPERADOR: 'Registra entradas, salidas y arqueo ciego. No ve saldo esperado ni anula.',
  ADMIN: 'Ve saldos reales, reportes, anula movimientos y gestiona operadores.',
  TECNICO: 'Solo diagnóstico del sistema y Sandbox ficticio. Cero acceso a dinero real.',
};

export function UsersManagerModal({
  open,
  currentUserId,
  currentUserIsOwner,
  onClose,
  onNotify,
}: UsersManagerModalProps) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('OPERADOR');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = async () => {
    setLoadingList(true);
    setError(null);
    try {
      const list = await userService.listUsers();
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar usuarios.');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setName('');
    setEmail('');
    setPassword('');
    setRole('OPERADOR');
    setShowPassword(false);
    setError(null);
    void loadUsers();
  }, [open]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await userService.createUser({
        name,
        email,
        password,
        role: currentUserIsOwner ? role : 'OPERADOR',
      });
      setUsers((prev) => [...prev, created]);
      setName('');
      setEmail('');
      setPassword('');
      setRole('OPERADOR');
      setShowPassword(false);
      onNotify(
        'Usuario creado en Supabase',
        `${created.name} (${created.email}) · Rol ${created.role}`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo crear el usuario.';
      setError(msg);
      onNotify('Error al crear usuario', msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeRole = async (target: ManagedUser, nextRole: UserRole) => {
    if (target.isOwner || target.id === currentUserId || target.role === nextRole) return;
    setUpdatingId(target.id);
    setError(null);
    try {
      const updated = await userService.updateUserRole(target.id, nextRole);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      onNotify('Rol actualizado', `${updated.name} ahora es ${updated.role}.`, 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar el rol.';
      setError(msg);
      onNotify('Permiso denegado', msg, 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleActive = async (target: ManagedUser) => {
    if (target.isOwner || target.id === currentUserId) return;
    setUpdatingId(target.id);
    setError(null);
    try {
      const updated = await userService.toggleUserActive(target.id, !target.isActive);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      onNotify(
        updated.isActive ? 'Usuario reactivado' : 'Usuario desactivado',
        `${updated.name} (${updated.email})`,
        'info'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo cambiar el estado.';
      setError(msg);
      onNotify('Permiso denegado', msg, 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const roleBadge = (u: ManagedUser) => {
    if (u.isOwner) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 whitespace-nowrap">
          <Crown className="h-3 w-3 text-amber-600" />
          👑 Propietario
        </span>
      );
    }
    if (u.role === 'ADMIN') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#99E0D7] bg-[#E6F7F5] px-2.5 py-0.5 text-[11px] font-bold text-[#008575] whitespace-nowrap">
          <Shield className="h-3 w-3" />
          ADMIN
        </span>
      );
    }
    if (u.role === 'TECNICO') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[11px] font-bold text-purple-800 whitespace-nowrap">
          <Wrench className="h-3 w-3" />
          TECNICO
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 whitespace-nowrap">
        <UserCheck className="h-3 w-3" />
        OPERADOR
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="users-manager-title"
    >
      <div className="animate-modal-in flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6F7F5] text-[#00B19D]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 id="users-manager-title" className="text-base font-bold text-slate-900">
                Gestión de Usuarios y Jerarquías
              </h2>
              <p className="text-xs text-slate-500">
                {currentUserIsOwner
                  ? 'Administrador Principal: puedes gestionar OPERADOR, ADMIN y TECNICO.'
                  : 'Admin ascendido: solo puedes gestionar cuentas OPERADOR.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto px-6 py-5 space-y-6">
          {/* Create form */}
          <form
            onSubmit={handleCreate}
            className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
              <UserPlus className="h-4 w-4 text-[#00B19D]" />
              Nuevo Usuario
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nombre completo *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Ana Lucía Torres"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Rol asignado *
                </label>
                <select
                  value={currentUserIsOwner ? role : 'OPERADOR'}
                  disabled={!currentUserIsOwner}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-[#00B19D] focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                >
                  <option value="OPERADOR">OPERADOR — Caja y Arqueo Ciego</option>
                  {currentUserIsOwner && (
                    <>
                      <option value="ADMIN">ADMIN — Acceso Total (sin tocar Propietario)</option>
                      <option value="TECNICO">TECNICO — Diagnóstico y Sandbox</option>
                    </>
                  )}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  {ROLE_DESCRIPTIONS[currentUserIsOwner ? role : 'OPERADOR']}
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Correo electrónico *
                </label>
                <input
                  type="email"
                  required
                  placeholder="usuario@empresa.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Contraseña (mín. 6 caracteres) *
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white py-2 pl-3 pr-10 text-sm text-slate-900 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-slate-500">
                Confirmación automática en Supabase Auth · Protegido por triggers SQL.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#00B19D] px-4 py-2 text-xs font-bold text-white shadow-sm shadow-[#00B19D]/20 transition-colors hover:bg-[#009B89] disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Creando...
                  </>
                ) : (
                  <>
                    <UserPlus className="h-3.5 w-3.5" />
                    Crear Usuario
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Users list */}
          <div>
            <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              Usuarios Registrados ({users.length})
            </h3>

            {loadingList ? (
              <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] py-8 text-xs text-slate-500 gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-[#00B19D]" />
                Cargando usuarios desde Supabase...
              </div>
            ) : (
              <ul className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
                {users.map((u) => {
                  const isSelf = u.id === currentUserId;
                  const canManageTarget =
                    !u.isOwner &&
                    !isSelf &&
                    (currentUserIsOwner || u.role === 'OPERADOR');
                  const lockedByHierarchy =
                    !u.isOwner && !isSelf && !currentUserIsOwner && u.role !== 'OPERADOR';

                  return (
                    <li
                      key={u.id}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${
                        !u.isActive ? 'bg-slate-50/80 opacity-65' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {u.name}
                          </p>
                          {isSelf && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                              Tú
                            </span>
                          )}
                          {!u.isActive && (
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                              Desactivado
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-500">
                          {u.email} · {formatDateOnly(u.createdAt)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {roleBadge(u)}

                        {/* Controles protegidos según jerarquía */}
                        {canManageTarget && (
                          <>
                            {currentUserIsOwner && (
                              <select
                                aria-label={`Cambiar rol de ${u.name}`}
                                disabled={updatingId === u.id}
                                value={u.role}
                                onChange={(e) =>
                                  void handleChangeRole(u, e.target.value as UserRole)
                                }
                                className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 focus:border-[#00B19D] focus:outline-none disabled:opacity-50"
                              >
                                <option value="OPERADOR">OPERADOR</option>
                                <option value="ADMIN">ADMIN</option>
                                <option value="TECNICO">TECNICO</option>
                              </select>
                            )}

                            <button
                              type="button"
                              disabled={updatingId === u.id}
                              onClick={() => void handleToggleActive(u)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                                u.isActive
                                  ? 'border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              }`}
                              title={u.isActive ? 'Desactivar acceso' : 'Reactivar acceso'}
                            >
                              <Power className="h-3 w-3" />
                              {u.isActive ? 'Desactivar' : 'Activar'}
                            </button>
                          </>
                        )}

                        {lockedByHierarchy && (
                          <span
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500 cursor-not-allowed"
                            title="Solo el Administrador Principal puede modificar este rol"
                          >
                            <Lock className="h-3 w-3" />
                            Bloqueado
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-[#E2E8F0] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
