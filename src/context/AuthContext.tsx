import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type UserRole = 'OPERADOR' | 'ADMIN' | 'TECNICO';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isOwner: boolean;
  isActive: boolean;
  title: string;
}

export interface RolePermissions {
  canViewLiveBalance: boolean;
  canVoidMovements: boolean;
  canViewArqueoHistory: boolean;
  canEditCategories: boolean;
  canEditExchangeRate: boolean;
  canManageUsers: boolean;
  canManageAdminsAndTechs: boolean;
  isTecnico: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  role: UserRole | null;
  isOwner: boolean;
  isTecnico: boolean;
  permissions: RolePermissions;
  loading: boolean;
  isConfigured: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const NO_PERMISSIONS: RolePermissions = {
  canViewLiveBalance: false,
  canVoidMovements: false,
  canViewArqueoHistory: false,
  canEditCategories: false,
  canEditExchangeRate: false,
  canManageUsers: false,
  canManageAdminsAndTechs: false,
  isTecnico: false,
};

function getPermissionsForUser(user: AuthUser | null): RolePermissions {
  if (!user || !user.isActive) return NO_PERMISSIONS;
  if (user.role === 'ADMIN') {
    return {
      canViewLiveBalance: true,
      canVoidMovements: true,
      canViewArqueoHistory: true,
      canEditCategories: true,
      canEditExchangeRate: true,
      canManageUsers: true,
      canManageAdminsAndTechs: user.isOwner,
      isTecnico: false,
    };
  }
  if (user.role === 'TECNICO') {
    return {
      ...NO_PERMISSIONS,
      isTecnico: true,
    };
  }
  return NO_PERMISSIONS;
}

interface ProfileRow {
  id: string;
  nombre: string;
  email: string;
  rol: UserRole;
  es_propietario?: boolean | null;
  activo?: boolean | null;
}

function mapProfileToUser(profile: ProfileRow): AuthUser {
  const isOwner = Boolean(profile.es_propietario);
  const isActive = profile.activo !== false;

  const title = isOwner
    ? 'Administrador Principal'
    : profile.rol === 'ADMIN'
    ? 'Administrador de Tesorería'
    : profile.rol === 'TECNICO'
    ? 'Soporte Técnico (Aislado)'
    : 'Operador de Caja';

  return {
    id: profile.id,
    name: profile.nombre,
    email: profile.email,
    role: profile.rol,
    isOwner,
    isActive,
    title,
  };
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return null;

    const { data, error } = await supabase
      .from('profiles')
      .select('id, nombre, email, rol, es_propietario, activo')
      .eq('id', userId)
      .single<ProfileRow>();

    if (error || !data) {
      throw new Error(
        error?.message ||
          'No se encontró el perfil de usuario en Supabase. Verifica haber ejecutado migration_roles_v2.sql.'
      );
    }

    const mapped = mapProfileToUser(data);
    if (!mapped.isActive) {
      await supabase.auth.signOut();
      throw new Error(
        'Tu cuenta se encuentra desactivada. Contacta al Administrador Principal.'
      );
    }

    return mapped;
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) {
      setLoading(false);
      return;
    }

    let mounted = true;

    const bootstrap = async () => {
      try {
        const {
          data: { session },
          error,
        } = await client.auth.getSession();

        if (error) throw error;

        if (session?.user && mounted) {
          const profile = await loadProfile(session.user.id);
          if (mounted) {
            setUser(profile);
            setAuthError(null);
          }
        } else if (mounted) {
          setUser(null);
        }
      } catch (err) {
        if (mounted) {
          setUser(null);
          setAuthError(
            err instanceof Error
              ? err.message
              : 'Error al verificar la sesión.'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void bootstrap();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (!session?.user) {
        setUser(null);
        setLoading(false);
        return;
      }
      setTimeout(() => {
        if (!mounted) return;
        void loadProfile(session.user.id)
          .then((profile) => {
            if (mounted) {
              setUser(profile);
              setAuthError(null);
            }
          })
          .catch((err) => {
            if (mounted) {
              setUser(null);
              setAuthError(
                err instanceof Error ? err.message : 'Error al cargar el perfil.'
              );
            }
          })
          .finally(() => {
            if (mounted) setLoading(false);
          });
      }, 0);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!supabase) {
        throw new Error(
          'Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en tu archivo .env.'
        );
      }

      setAuthError(null);
      const trimmedEmail = email.trim().toLowerCase();
      if (!trimmedEmail || !password) {
        throw new Error('Ingresa tu correo y contraseña.');
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error || !data.user) {
        const message =
          error?.message === 'Invalid login credentials'
            ? 'Correo o contraseña incorrectos.'
            : error?.message || 'No se pudo iniciar sesión.';
        throw new Error(message);
      }

      const profile = await loadProfile(data.user.id);
      setUser(profile);
    },
    [loadProfile]
  );

  const signOut = useCallback(async () => {
    if (!supabase) {
      setUser(null);
      return;
    }
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(error.message || 'No se pudo cerrar sesión.');
    }
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role: user?.role ?? null,
      isOwner: Boolean(user?.isOwner),
      isTecnico: user?.role === 'TECNICO',
      permissions: getPermissionsForUser(user),
      loading,
      isConfigured: isSupabaseConfigured,
      authError,
      signIn,
      signOut,
    }),
    [user, loading, authError, signIn, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de <AuthProvider>.');
  }
  return ctx;
}
