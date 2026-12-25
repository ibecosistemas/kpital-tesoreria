import type { UserRole } from '../context/AuthContext';
import { requireSupabase } from '../lib/supabase';

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isOwner: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface CreateManagedUserInput {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

interface ProfileRow {
  id: string;
  nombre: string;
  email: string;
  rol: UserRole;
  es_propietario?: boolean | null;
  activo?: boolean | null;
  created_at: string;
}

function mapRow(row: ProfileRow): ManagedUser {
  return {
    id: row.id,
    name: row.nombre,
    email: row.email,
    role: row.rol,
    isOwner: Boolean(row.es_propietario),
    isActive: row.activo !== false,
    createdAt: row.created_at,
  };
}

export const userService = {
  async listUsers(): Promise<ManagedUser[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('profiles')
      .select('id, nombre, email, rol, es_propietario, activo, created_at')
      .order('es_propietario', { ascending: false })
      .order('created_at', { ascending: true })
      .returns<ProfileRow[]>();

    if (error) {
      throw new Error(error.message || 'No se pudo cargar la lista de usuarios.');
    }

    return (data ?? []).map(mapRow);
  },

  async createUser(input: CreateManagedUserInput): Promise<ManagedUser> {
    const client = requireSupabase();
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();

    if (name.length < 2) {
      throw new Error('El nombre debe tener al menos 2 caracteres.');
    }
    if (!email || !email.includes('@')) {
      throw new Error('Ingresa un correo electrónico válido.');
    }
    if (input.password.length < 6) {
      throw new Error('La contraseña debe tener al menos 6 caracteres.');
    }

    const { data, error } = await client.rpc('crear_usuario_admin', {
      p_nombre: name,
      p_email: email,
      p_password: input.password,
      p_rol: input.role,
    });

    if (error || !data) {
      throw new Error(
        error?.message ||
          'No se pudo crear el usuario. Verifica tus permisos.'
      );
    }

    return mapRow(data as ProfileRow);
  },

  async updateUserRole(userId: string, role: UserRole): Promise<ManagedUser> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('actualizar_rol_usuario', {
      p_user_id: userId,
      p_rol: role,
    });

    if (error || !data) {
      throw new Error(error?.message || 'No se pudo actualizar el rol del usuario.');
    }

    return mapRow(data as ProfileRow);
  },

  async toggleUserActive(userId: string, isActive: boolean): Promise<ManagedUser> {
    const client = requireSupabase();
    const { data, error } = await client.rpc('actualizar_estado_usuario', {
      p_user_id: userId,
      p_activo: isActive,
    });

    if (error || !data) {
      throw new Error(
        error?.message || 'No se pudo actualizar el estado del usuario.'
      );
    }

    return mapRow(data as ProfileRow);
  },
};
