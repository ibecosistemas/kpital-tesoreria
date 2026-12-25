-- =============================================================================
-- KPITAL · Migración de Seguridad y Jerarquías v2 (3 Roles + Propietario Inviolable)
-- =============================================================================
-- ⚠️ IMPORTANTE (Regla 55P04 de PostgreSQL en Supabase SQL Editor):
-- PASO 1: Ejecuta PRIMERO SOLO esta línea:
--   ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'TECNICO';
--
-- PASO 2: Luego ejecuta TODO el resto de este script desde la sección 1 hacia abajo.
-- =============================================================================

-- =============================================================================
-- 1. NUEVAS COLUMNAS EN public.profiles
-- =============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS es_propietario boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS activo boolean NOT NULL DEFAULT true;

-- Garantiza que solo pueda existir un único Administrador Principal (Propietario)
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_single_owner
  ON public.profiles (es_propietario)
  WHERE es_propietario = true;

-- Constraint explícito de los 3 roles permitidos
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_rol_valido;
ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_rol_valido
  CHECK (rol::text IN ('OPERADOR', 'ADMIN', 'TECNICO'));

-- =============================================================================
-- 2. FUNCIONES AUXILIARES DE SEGURIDAD (SECURITY DEFINER)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.es_usuario_activo()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid() AND activo = true
  );
$$;

CREATE OR REPLACE FUNCTION public.es_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid() AND rol = 'ADMIN' AND activo = true
  );
$$;

CREATE OR REPLACE FUNCTION public.es_propietario()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid() AND rol = 'ADMIN' AND es_propietario = true AND activo = true
  );
$$;

CREATE OR REPLACE FUNCTION public.es_tecnico()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid() AND rol = 'TECNICO' AND activo = true
  );
$$;

-- =============================================================================
-- 3. TRIGGER DE PROTECCIÓN INVIOLABLE: proteger_propietario_y_jerarquia
-- =============================================================================
CREATE OR REPLACE FUNCTION public.proteger_propietario_y_jerarquia()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_caller_id uuid := auth.uid();
  v_caller_is_owner boolean := false;
BEGIN
  -- SQL Editor (sin auth.uid()) y service_role tienen bypass administrativo de bootstrap
  IF v_jwt_role = 'service_role' OR v_caller_id IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  -- Regla 1: Nadie puede modificar es_propietario desde la API/app
  IF TG_OP = 'UPDATE' AND (NEW.es_propietario IS DISTINCT FROM OLD.es_propietario) THEN
    RAISE EXCEPTION 'Operación prohibida: el campo es_propietario no puede modificarse desde la aplicación.'
      USING ERRCODE = '42501';
  END IF;

  -- Regla 2: El Propietario es intocable (no borrar, no cambiar rol, no desactivar)
  IF OLD.es_propietario = true THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Operación prohibida: el Administrador Principal (Propietario) no puede eliminarse.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.rol IS DISTINCT FROM OLD.rol OR NEW.activo = false THEN
      RAISE EXCEPTION 'Operación prohibida: el rol y estado del Administrador Principal (Propietario) son inviolables.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- Si alguien intenta borrar otra cuenta desde cliente (no permitido)
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Operación prohibida: desactiva la cuenta en lugar de eliminarla.'
      USING ERRCODE = '42501';
  END IF;

  -- Regla 4: Nadie puede cambiarse su propio rol ni desactivarse a sí mismo
  IF OLD.id = v_caller_id THEN
    IF NEW.rol IS DISTINCT FROM OLD.rol THEN
      RAISE EXCEPTION 'Operación prohibida: no puedes modificar tu propio rol.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.activo = false THEN
      RAISE EXCEPTION 'Operación prohibida: no puedes desactivar tu propia cuenta.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Regla 3: Jerarquía — solo el Propietario puede tocar ADMIN/TECNICO o promover a esos roles
  SELECT (rol = 'ADMIN' AND es_propietario = true AND activo = true)
  INTO v_caller_is_owner
  FROM public.profiles
  WHERE id = v_caller_id;

  v_caller_is_owner := COALESCE(v_caller_is_owner, false);

  IF NOT v_caller_is_owner THEN
    IF OLD.rol IN ('ADMIN', 'TECNICO') THEN
      RAISE EXCEPTION 'Solo el Administrador Principal (Propietario) puede modificar cuentas ADMIN o TECNICO.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.rol IN ('ADMIN', 'TECNICO') AND (NEW.rol IS DISTINCT FROM OLD.rol) THEN
      RAISE EXCEPTION 'Solo el Administrador Principal (Propietario) puede asignar los roles ADMIN o TECNICO.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_proteger_propietario_y_jerarquia ON public.profiles;
CREATE TRIGGER trg_proteger_propietario_y_jerarquia
  BEFORE UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.proteger_propietario_y_jerarquia();

-- =============================================================================
-- 4. TABLA DE DIAGNÓSTICO: system_health_logs (ADMIN y TECNICO)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.system_health_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha timestamptz NOT NULL DEFAULT now(),
  origen text NOT NULL,
  nivel text NOT NULL CHECK (nivel IN ('INFO', 'WARN', 'ERROR')),
  mensaje text NOT NULL,
  detalles jsonb NOT NULL DEFAULT '{}'::jsonb,
  usuario_id uuid REFERENCES public.profiles(id),
  usuario_nombre text
);

CREATE INDEX IF NOT EXISTS idx_health_logs_fecha
  ON public.system_health_logs (fecha DESC);

ALTER TABLE public.system_health_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "health_logs_select_admin_tecnico" ON public.system_health_logs;
CREATE POLICY "health_logs_select_admin_tecnico"
  ON public.system_health_logs FOR SELECT
  TO authenticated
  USING (public.es_admin() OR public.es_tecnico());

DROP POLICY IF EXISTS "health_logs_insert_admin_tecnico" ON public.system_health_logs;
CREATE POLICY "health_logs_insert_admin_tecnico"
  ON public.system_health_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.es_admin() OR public.es_tecnico());

GRANT SELECT, INSERT ON public.system_health_logs TO authenticated;

-- =============================================================================
-- 5. AISLAMIENTO RLS ESTRICTO PARA ROL TECNICO
-- =============================================================================

-- MOVIMIENTOS: TECNICO denegado (ni SELECT, ni INSERT, ni UPDATE)
DROP POLICY IF EXISTS "movimientos_select_role" ON public.movimientos;
CREATE POLICY "movimientos_select_role"
  ON public.movimientos FOR SELECT
  TO authenticated
  USING (
    public.es_admin()
    OR (
      public.es_usuario_activo()
      AND NOT public.es_tecnico()
      AND usuario_id = auth.uid()
      AND fecha::date = CURRENT_DATE
    )
  );

DROP POLICY IF EXISTS "movimientos_insert_auth" ON public.movimientos;
CREATE POLICY "movimientos_insert_auth"
  ON public.movimientos FOR INSERT
  TO authenticated
  WITH CHECK (
    public.es_usuario_activo()
    AND NOT public.es_tecnico()
    AND usuario_id = auth.uid()
    AND estado = 'ACTIVO'
    AND tipo IN ('ENTRADA', 'SALIDA')
  );

DROP POLICY IF EXISTS "movimientos_update_admin" ON public.movimientos;
CREATE POLICY "movimientos_update_admin"
  ON public.movimientos FOR UPDATE
  TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- ARQUEOS: Solo ADMIN (TECNICO denegado)
DROP POLICY IF EXISTS "arqueos_select_admin" ON public.arqueos;
CREATE POLICY "arqueos_select_admin"
  ON public.arqueos FOR SELECT
  TO authenticated
  USING (public.es_admin());

-- TASAS_CAMBIO: TECNICO denegado en lectura e inserción
DROP POLICY IF EXISTS "tasas_cambio_select_auth" ON public.tasas_cambio;
CREATE POLICY "tasas_cambio_select_auth"
  ON public.tasas_cambio FOR SELECT
  TO authenticated
  USING (public.es_usuario_activo() AND NOT public.es_tecnico());

DROP POLICY IF EXISTS "tasas_cambio_insert_admin" ON public.tasas_cambio;
CREATE POLICY "tasas_cambio_insert_admin"
  ON public.tasas_cambio FOR INSERT
  TO authenticated
  WITH CHECK (public.es_admin());

-- PENDIENTES (si existiera en el proyecto, bloquear también a TECNICO)
DO $$
BEGIN
  IF to_regclass('public.pendientes') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.pendientes ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "pendientes_deny_tecnico_select" ON public.pendientes';
    EXECUTE 'DROP POLICY IF EXISTS "pendientes_select_non_tecnico" ON public.pendientes';
    EXECUTE 'CREATE POLICY "pendientes_select_non_tecnico" ON public.pendientes FOR SELECT TO authenticated USING (public.es_usuario_activo() AND NOT public.es_tecnico())';
    EXECUTE 'DROP POLICY IF EXISTS "pendientes_insert_non_tecnico" ON public.pendientes';
    EXECUTE 'CREATE POLICY "pendientes_insert_non_tecnico" ON public.pendientes FOR INSERT TO authenticated WITH CHECK (public.es_usuario_activo() AND NOT public.es_tecnico())';
    EXECUTE 'DROP POLICY IF EXISTS "pendientes_update_non_tecnico" ON public.pendientes';
    EXECUTE 'CREATE POLICY "pendientes_update_non_tecnico" ON public.pendientes FOR UPDATE TO authenticated USING (public.es_usuario_activo() AND NOT public.es_tecnico()) WITH CHECK (public.es_usuario_activo() AND NOT public.es_tecnico())';
  END IF;
END
$$;

-- =============================================================================
-- 6. BLINDAJE ADICIONAL EN RPCs FINANCIERAS Y DE GESTIÓN DE USUARIOS
-- =============================================================================

-- Bloquear TECNICO y usuarios inactivos en registrar_arqueo
CREATE OR REPLACE FUNCTION public.registrar_arqueo(
  p_metodos jsonb,
  p_observaciones text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
  v_rate numeric(14, 2);
  v_folio text;
  v_now timestamptz := now();
  v_arqueo_id uuid;
  v_item jsonb;
  v_method public.payment_method;
  v_currency public.currency_code;
  v_counted numeric(14, 2);
  v_expected numeric(14, 2);
  v_diff numeric(14, 2);
  v_expected_usd numeric(14, 2);
  v_counted_usd numeric(14, 2);
  v_diff_usd numeric(14, 2);
  v_status text;
  v_has_faltante boolean := false;
  v_has_sobrante boolean := false;
  v_overall_status public.arqueo_status;
  v_total_expected_usd numeric(14, 2) := 0;
  v_total_counted_usd numeric(14, 2) := 0;
  v_total_diff_usd numeric(14, 2) := 0;
  v_expected_map jsonb := '{}'::jsonb;
  v_counted_map jsonb := '{}'::jsonb;
  v_diff_map jsonb := '{}'::jsonb;
  v_billetes_map jsonb := '{}'::jsonb;
  v_methods_result jsonb := '[]'::jsonb;
  v_adj_count integer := 0;
  v_adj_id uuid;
  v_adj_folio text;
  v_cat_nombre text;
  v_loose numeric(14, 2);
  v_ref text;
  v_denoms jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid();
  IF v_profile.id IS NULL OR v_profile.activo = false THEN
    RAISE EXCEPTION 'Cuenta desactivada o perfil no encontrado.' USING ERRCODE = '42501';
  END IF;

  IF v_profile.rol = 'TECNICO' THEN
    RAISE EXCEPTION 'Permiso denegado: el rol TECNICO no puede registrar arqueos reales.'
      USING ERRCODE = '42501';
  END IF;

  IF p_metodos IS NULL OR jsonb_typeof(p_metodos) <> 'array' OR jsonb_array_length(p_metodos) <> 3 THEN
    RAISE EXCEPTION 'Debes enviar el conteo para los 3 métodos (EFECTIVO_USD, EFECTIVO_VES, DIGITAL).';
  END IF;

  PERFORM pg_advisory_xact_lock(77202601);

  SELECT exchange_rate_ves_per_usd INTO v_rate FROM public.configuracion WHERE id = 1;
  v_rate := COALESCE(v_rate, 54.80);

  SELECT nombre INTO v_cat_nombre FROM public.categorias WHERE id = 'cat-ajuste-arqueo';
  v_cat_nombre := COALESCE(v_cat_nombre, 'Ajuste de Arqueo');

  v_folio := 'ARQ-' || lpad(nextval('public.arqueo_folio_seq')::text, 5, '0');

  FOR v_method IN SELECT unnest(ARRAY['EFECTIVO_USD'::public.payment_method, 'EFECTIVO_VES'::public.payment_method, 'DIGITAL'::public.payment_method])
  LOOP
    SELECT elem INTO v_item
    FROM jsonb_array_elements(p_metodos) AS elem
    WHERE elem ->> 'method' = v_method::text
    LIMIT 1;

    IF v_item IS NULL THEN
      RAISE EXCEPTION 'Falta el conteo para el método %.', v_method;
    END IF;

    v_currency := CASE WHEN v_method = 'EFECTIVO_VES' THEN 'VES'::public.currency_code ELSE 'USD'::public.currency_code END;
    v_counted := round(COALESCE((v_item ->> 'countedAmount')::numeric, 0), 2);
    IF v_counted < 0 THEN
      RAISE EXCEPTION 'El monto contado para % no puede ser negativo.', v_method;
    END IF;

    v_loose := round(COALESCE((v_item ->> 'looseAmount')::numeric, 0), 2);
    v_ref := NULLIF(trim(COALESCE(v_item ->> 'reference', '')), '');
    v_denoms := COALESCE(v_item -> 'denominations', '[]'::jsonb);

    SELECT round(COALESCE(SUM(CASE WHEN direccion = 'ENTRADA' THEN monto ELSE -monto END), 0), 2)
    INTO v_expected
    FROM public.movimientos
    WHERE estado = 'ACTIVO' AND metodo = v_method;

    v_diff := round(v_counted - v_expected, 2);
    IF abs(v_diff) < 0.01 THEN v_diff := 0; END IF;

    IF v_diff = 0 THEN
      v_status := 'CUADRADO';
    ELSIF v_diff > 0 THEN
      v_status := 'SOBRANTE';
      v_has_sobrante := true;
    ELSE
      v_status := 'FALTANTE';
      v_has_faltante := true;
    END IF;

    v_expected_usd := CASE WHEN v_currency = 'USD' THEN v_expected ELSE round(v_expected / v_rate, 2) END;
    v_counted_usd := CASE WHEN v_currency = 'USD' THEN v_counted ELSE round(v_counted / v_rate, 2) END;
    v_diff_usd := round(v_counted_usd - v_expected_usd, 2);
    IF abs(v_diff_usd) < 0.01 THEN v_diff_usd := 0; END IF;

    v_total_expected_usd := round(v_total_expected_usd + v_expected_usd, 2);
    v_total_counted_usd := round(v_total_counted_usd + v_counted_usd, 2);

    v_expected_map := jsonb_set(v_expected_map, ARRAY[v_method::text], to_jsonb(v_expected));
    v_counted_map := jsonb_set(v_counted_map, ARRAY[v_method::text], to_jsonb(v_counted));
    v_diff_map := jsonb_set(v_diff_map, ARRAY[v_method::text], to_jsonb(v_diff));
    v_billetes_map := jsonb_set(
      v_billetes_map,
      ARRAY[v_method::text],
      jsonb_build_object('denominations', v_denoms, 'looseAmount', v_loose, 'reference', v_ref)
    );

    v_adj_id := NULL;
    v_adj_folio := NULL;

    IF v_diff <> 0 THEN
      v_adj_count := v_adj_count + 1;
      INSERT INTO public.movimientos (
        fecha, tipo, direccion, metodo, moneda, tasa_cambio,
        categoria_id, categoria_nombre, monto, tercero, referencia, nota,
        estado, arqueo_folio, usuario_id, usuario_nombre
      )
      VALUES (
        v_now, 'AJUSTE_ARQUEO',
        CASE WHEN v_diff > 0 THEN 'ENTRADA'::public.movement_direction ELSE 'SALIDA'::public.movement_direction END,
        v_method, v_currency, v_rate, 'cat-ajuste-arqueo', v_cat_nombre, abs(v_diff),
        'Arqueo Ciego (' || v_profile.nombre || ')', v_folio,
        (CASE WHEN v_diff > 0 THEN 'Sobrante' ELSE 'Faltante' END) ||
          ' detectado en ' || v_folio || ' (' || v_method::text || ') · Sistema: ' ||
          v_expected::text || ' vs Contado: ' || v_counted::text,
        'ACTIVO', v_folio, v_profile.id, v_profile.nombre
      )
      RETURNING id, folio INTO v_adj_id, v_adj_folio;
    END IF;

    v_methods_result := v_methods_result || jsonb_build_array(
      jsonb_build_object(
        'method', v_method, 'currency', v_currency,
        'expectedAmount', v_expected, 'countedAmount', v_counted, 'difference', v_diff,
        'expectedUsd', v_expected_usd, 'countedUsd', v_counted_usd, 'differenceUsd', v_diff_usd,
        'status', v_status, 'denominations', v_denoms, 'looseAmount', v_loose,
        'reference', v_ref, 'adjustmentMovementId', v_adj_id, 'adjustmentMovementFolio', v_adj_folio
      )
    );
  END LOOP;

  v_total_diff_usd := round(v_total_counted_usd - v_total_expected_usd, 2);
  IF abs(v_total_diff_usd) < 0.01 THEN v_total_diff_usd := 0; END IF;

  IF v_has_faltante AND v_has_sobrante THEN v_overall_status := 'MIXTO';
  ELSIF v_has_faltante THEN v_overall_status := 'FALTANTE';
  ELSIF v_has_sobrante THEN v_overall_status := 'SOBRANTE';
  ELSE v_overall_status := 'CUADRADO';
  END IF;

  INSERT INTO public.arqueos (
    folio, fecha, usuario_id, usuario_nombre, tasa_cambio,
    total_esperado, total_contado, desglose_billetes, diferencias,
    total_esperado_usd, total_contado_usd, total_diferencia_usd,
    estado_general, ajustes_count, observaciones
  )
  VALUES (
    v_folio, v_now, v_profile.id, v_profile.nombre, v_rate,
    v_expected_map, v_counted_map, v_billetes_map, v_diff_map,
    v_total_expected_usd, v_total_counted_usd, v_total_diff_usd,
    v_overall_status, v_adj_count,
    COALESCE(NULLIF(trim(p_observaciones), ''), 'Arqueo ciego de caja única')
  )
  RETURNING id INTO v_arqueo_id;

  RETURN jsonb_build_object(
    'id', v_arqueo_id, 'folio', v_folio, 'createdAt', v_now, 'createdBy', v_profile.nombre,
    'exchangeRateVesPerUsd', v_rate, 'methods', v_methods_result,
    'totalExpectedUsd', v_total_expected_usd, 'totalCountedUsd', v_total_counted_usd,
    'totalDifferenceUsd', v_total_diff_usd, 'overallStatus', v_overall_status,
    'note', COALESCE(NULLIF(trim(p_observaciones), ''), 'Arqueo ciego de caja única'),
    'adjustmentsCount', v_adj_count
  );
END;
$$;

-- Bloquear TECNICO y usuarios inactivos en registrar_traslado
CREATE OR REPLACE FUNCTION public.registrar_traslado(
  p_metodo_origen public.payment_method,
  p_monto_origen numeric,
  p_metodo_destino public.payment_method,
  p_monto_destino numeric,
  p_tasa numeric,
  p_nota text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
  v_group_id uuid := gen_random_uuid();
  v_now timestamptz := now();
  v_moneda_origen public.currency_code;
  v_moneda_destino public.currency_code;
  v_monto_origen numeric(14, 2) := round(COALESCE(p_monto_origen, 0), 2);
  v_monto_destino numeric(14, 2) := round(COALESCE(p_monto_destino, 0), 2);
  v_tasa numeric(14, 2) := round(COALESCE(p_tasa, 0), 2);
  v_nota_base text;
  v_ref text;
  v_salida public.movimientos;
  v_entrada public.movimientos;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid();
  IF v_profile.id IS NULL OR v_profile.activo = false THEN
    RAISE EXCEPTION 'Cuenta desactivada o perfil no encontrado.' USING ERRCODE = '42501';
  END IF;

  IF v_profile.rol = 'TECNICO' THEN
    RAISE EXCEPTION 'Permiso denegado: el rol TECNICO no puede registrar traslados reales.'
      USING ERRCODE = '42501';
  END IF;

  IF p_metodo_origen = p_metodo_destino THEN
    RAISE EXCEPTION 'El método de origen y el de destino deben ser diferentes.';
  END IF;

  IF v_monto_origen <= 0 OR v_monto_destino <= 0 THEN
    RAISE EXCEPTION 'Los montos de origen y destino deben ser mayores a 0.';
  END IF;

  IF v_tasa <= 0 THEN
    RAISE EXCEPTION 'La tasa de cambio debe ser mayor a 0.';
  END IF;

  PERFORM pg_advisory_xact_lock(77202602);

  v_moneda_origen := CASE WHEN p_metodo_origen = 'EFECTIVO_VES' THEN 'VES'::public.currency_code ELSE 'USD'::public.currency_code END;
  v_moneda_destino := CASE WHEN p_metodo_destino = 'EFECTIVO_VES' THEN 'VES'::public.currency_code ELSE 'USD'::public.currency_code END;
  v_ref := 'TR-' || upper(substr(replace(v_group_id::text, '-', ''), 1, 8));
  v_nota_base := COALESCE(
    NULLIF(trim(p_nota), ''),
    'Canje / Traslado interno de ' || p_metodo_origen::text || ' a ' || p_metodo_destino::text
  );

  INSERT INTO public.movimientos (
    fecha, tipo, direccion, metodo, moneda, tasa_cambio,
    categoria_id, categoria_nombre, monto, tercero, referencia, nota,
    estado, transfer_group_id, usuario_id, usuario_nombre
  )
  VALUES (
    v_now, 'TRASLADO', 'SALIDA', p_metodo_origen, v_moneda_origen, v_tasa,
    'cat-traslado', 'Canje / Traslado', v_monto_origen,
    'Traslado interno → ' || p_metodo_destino::text,
    v_ref, v_nota_base, 'ACTIVO', v_group_id, v_profile.id, v_profile.nombre
  )
  RETURNING * INTO v_salida;

  INSERT INTO public.movimientos (
    fecha, tipo, direccion, metodo, moneda, tasa_cambio,
    categoria_id, categoria_nombre, monto, tercero, referencia, nota,
    estado, transfer_group_id, usuario_id, usuario_nombre
  )
  VALUES (
    v_now, 'TRASLADO', 'ENTRADA', p_metodo_destino, v_moneda_destino, v_tasa,
    'cat-traslado', 'Canje / Traslado', v_monto_destino,
    'Traslado interno ← ' || p_metodo_origen::text,
    v_ref, v_nota_base, 'ACTIVO', v_group_id, v_profile.id, v_profile.nombre
  )
  RETURNING * INTO v_entrada;

  RETURN jsonb_build_object(
    'transferGroupId', v_group_id,
    'reference', v_ref,
    'salida', to_jsonb(v_salida),
    'entrada', to_jsonb(v_entrada)
  );
END;
$$;

-- Actualizar crear_usuario_admin respetando jerarquía (ADMIN normal solo crea OPERADOR)
CREATE OR REPLACE FUNCTION public.crear_usuario_admin(
  p_nombre text,
  p_email text,
  p_password text,
  p_rol public.user_role DEFAULT 'OPERADOR'
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_user_id uuid := gen_random_uuid();
  v_email text := lower(trim(COALESCE(p_email, '')));
  v_nombre text := trim(COALESCE(p_nombre, ''));
  v_profile public.profiles;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: solo ADMIN puede crear usuarios.'
      USING ERRCODE = '42501';
  END IF;

  IF p_rol IN ('ADMIN', 'TECNICO') AND NOT public.es_propietario() THEN
    RAISE EXCEPTION 'Solo el Administrador Principal (Propietario) puede crear usuarios ADMIN o TECNICO.'
      USING ERRCODE = '42501';
  END IF;

  IF char_length(v_nombre) < 2 THEN
    RAISE EXCEPTION 'El nombre debe tener al menos 2 caracteres.';
  END IF;

  IF v_email = '' OR v_email NOT LIKE '%_@_%._%' THEN
    RAISE EXCEPTION 'Ingresa un correo electrónico válido.';
  END IF;

  IF p_password IS NULL OR char_length(p_password) < 6 THEN
    RAISE EXCEPTION 'La contraseña debe tener al menos 6 caracteres.';
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) THEN
    RAISE EXCEPTION 'Ya existe un usuario registrado con el correo %.', v_email;
  END IF;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, confirmation_token, recovery_token,
    email_change_token_new, email_change, raw_app_meta_data,
    raw_user_meta_data, created_at, updated_at
  )
  VALUES (
    '00000000-0000-0000-0000-000000000000', v_user_id, 'authenticated', 'authenticated',
    v_email, crypt(p_password, gen_salt('bf')), now(), '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('nombre', v_nombre), now(), now()
  );

  INSERT INTO auth.identities (
    id, user_id, identity_data, provider, provider_id,
    last_sign_in_at, created_at, updated_at
  )
  VALUES (
    gen_random_uuid(), v_user_id,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
    'email', v_user_id::text, now(), now(), now()
  );

  INSERT INTO public.profiles (id, nombre, email, rol, es_propietario, activo, created_at, updated_at)
  VALUES (v_user_id, v_nombre, v_email, p_rol, false, true, now(), now())
  ON CONFLICT (id) DO UPDATE
    SET nombre = EXCLUDED.nombre,
        email = EXCLUDED.email,
        rol = EXCLUDED.rol,
        activo = true,
        updated_at = now()
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

-- Actualizar estado activo/inactivo de un usuario (el trigger protege propietario y jerarquía)
CREATE OR REPLACE FUNCTION public.actualizar_estado_usuario(
  p_user_id uuid,
  p_activo boolean
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: solo ADMIN puede activar o desactivar usuarios.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
  SET activo = p_activo, updated_at = now()
  WHERE id = p_user_id
  RETURNING * INTO v_profile;

  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'No se encontró el usuario.';
  END IF;

  RETURN v_profile;
END;
$$;

-- Permisos de ejecución
REVOKE ALL ON FUNCTION public.es_usuario_activo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_usuario_activo() TO authenticated;

REVOKE ALL ON FUNCTION public.es_propietario() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_propietario() TO authenticated;

REVOKE ALL ON FUNCTION public.es_tecnico() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_tecnico() TO authenticated;

REVOKE ALL ON FUNCTION public.actualizar_estado_usuario(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.actualizar_estado_usuario(uuid, boolean) TO authenticated;
