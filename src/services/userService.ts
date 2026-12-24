import type { UserRole } from '../context/AuthContext';
import { requireSupabase } from '../lib/supabase';

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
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
  created_at: string;
}

function mapRow(row: ProfileRow): ManagedUser {
  return {
    id: row.id,
    name: row.nombre,
    email: row.email,
    role: row.rol,
    createdAt: row.created_at,
  };
}

export const userService = {
  async listUsers(): Promise<ManagedUser[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('profiles')
      .select('id, nombre, email, rol, created_at')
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
          'No se pudo crear el usuario. Verifica haber ejecutado la función crear_usuario_admin en Supabase.'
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
};
