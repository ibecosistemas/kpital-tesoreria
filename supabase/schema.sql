-- =============================================================================
-- KPITAL · Sistema de Tesorería de Caja Única — Fase 3 (Supabase / PostgreSQL)
-- Ejecuta este script completo en el SQL Editor de tu proyecto Supabase.
-- =============================================================================

-- Extensión para UUIDs aleatorios
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =============================================================================
-- 1. TIPOS / ENUMERACIONES
-- =============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('ADMIN', 'OPERADOR');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'movement_type') THEN
    CREATE TYPE public.movement_type AS ENUM ('ENTRADA', 'SALIDA', 'AJUSTE_ARQUEO');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'movement_direction') THEN
    CREATE TYPE public.movement_direction AS ENUM ('ENTRADA', 'SALIDA');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'category_type') THEN
    CREATE TYPE public.category_type AS ENUM ('ENTRADA', 'SALIDA');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_method') THEN
    CREATE TYPE public.payment_method AS ENUM ('EFECTIVO_USD', 'EFECTIVO_VES', 'DIGITAL');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'currency_code') THEN
    CREATE TYPE public.currency_code AS ENUM ('USD', 'VES');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'movement_status') THEN
    CREATE TYPE public.movement_status AS ENUM ('ACTIVO', 'ANULADO');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'arqueo_status') THEN
    CREATE TYPE public.arqueo_status AS ENUM ('CUADRADO', 'SOBRANTE', 'FALTANTE', 'MIXTO');
  END IF;
END
$$;

-- Secuencias para folios consecutivos legibles
CREATE SEQUENCE IF NOT EXISTS public.movimiento_folio_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.arqueo_folio_seq START 1;

-- =============================================================================
-- 2. TABLAS NORMALIZADAS (Montos estrictamente en NUMERIC(14, 2))
-- =============================================================================

-- Perfiles de usuario vinculados a auth.users
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nombre text NOT NULL CHECK (char_length(trim(nombre)) >= 2),
  email text NOT NULL UNIQUE,
  rol public.user_role NOT NULL DEFAULT 'OPERADOR',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Configuración global de caja (singleton id = 1)
CREATE TABLE IF NOT EXISTS public.configuracion (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  company_name text NOT NULL DEFAULT 'IBECO Comercial, C.A.',
  cash_register_name text NOT NULL DEFAULT 'Caja Única Principal',
  exchange_rate_ves_per_usd numeric(14, 2) NOT NULL DEFAULT 54.80 CHECK (exchange_rate_ves_per_usd > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.configuracion (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Catálogo plano editable de categorías
CREATE TABLE IF NOT EXISTS public.categorias (
  id text PRIMARY KEY,
  nombre text NOT NULL UNIQUE CHECK (char_length(trim(nombre)) >= 2),
  tipo public.category_type,
  activa boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Semilla inicial de categorías (idempotente)
INSERT INTO public.categorias (id, nombre, tipo, activa) VALUES
  ('cat-ventas',        'Ventas',            'ENTRADA', true),
  ('cat-proveedores',   'Proveedores',       'SALIDA',  true),
  ('cat-servicios',     'Servicios',         'SALIDA',  true),
  ('cat-nomina',        'Nómina',            'SALIDA',  true),
  ('cat-gastos-op',     'Gastos Operativos', 'SALIDA',  true),
  ('cat-otros',         'Otros',             NULL,      true),
  ('cat-ajuste-arqueo', 'Ajuste de Arqueo',  NULL,      true)
ON CONFLICT (id) DO NOTHING;

-- Libro inmutable de movimientos
CREATE TABLE IF NOT EXISTS public.movimientos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  folio text NOT NULL UNIQUE DEFAULT ('MOV-' || lpad(nextval('public.movimiento_folio_seq')::text, 5, '0')),
  fecha timestamptz NOT NULL DEFAULT now(),
  tipo public.movement_type NOT NULL,
  -- Dirección explícita del flujo (permite que AJUSTE_ARQUEO sume en sobrante y reste en faltante)
  direccion public.movement_direction NOT NULL,
  metodo public.payment_method NOT NULL,
  moneda public.currency_code NOT NULL,
  tasa_cambio numeric(14, 2) NOT NULL CHECK (tasa_cambio > 0),
  categoria_id text NOT NULL REFERENCES public.categorias(id),
  categoria_nombre text NOT NULL,
  monto numeric(14, 2) NOT NULL CHECK (monto > 0),
  tercero text NOT NULL CHECK (char_length(trim(tercero)) >= 1),
  referencia text,
  nota text NOT NULL DEFAULT '',
  estado public.movement_status NOT NULL DEFAULT 'ACTIVO',
  motivo_anulacion text,
  anulado_en timestamptz,
  anulado_por uuid REFERENCES public.profiles(id),
  anulado_por_nombre text,
  arqueo_folio text,
  usuario_id uuid NOT NULL REFERENCES public.profiles(id),
  usuario_nombre text NOT NULL,
  CONSTRAINT chk_tipo_direccion CHECK (
    (tipo = 'ENTRADA' AND direccion = 'ENTRADA') OR
    (tipo = 'SALIDA' AND direccion = 'SALIDA') OR
    (tipo = 'AJUSTE_ARQUEO')
  ),
  CONSTRAINT chk_metodo_moneda CHECK (
    (metodo = 'EFECTIVO_VES' AND moneda = 'VES') OR
    (metodo IN ('EFECTIVO_USD', 'DIGITAL') AND moneda = 'USD')
  ),
  CONSTRAINT chk_anulacion_motivo CHECK (
    estado = 'ACTIVO' OR (motivo_anulacion IS NOT NULL AND char_length(trim(motivo_anulacion)) >= 5)
  )
);

CREATE INDEX IF NOT EXISTS idx_movimientos_fecha ON public.movimientos (fecha DESC);
CREATE INDEX IF NOT EXISTS idx_movimientos_estado_metodo ON public.movimientos (estado, metodo);
CREATE INDEX IF NOT EXISTS idx_movimientos_categoria ON public.movimientos (categoria_id);
CREATE INDEX IF NOT EXISTS idx_movimientos_usuario ON public.movimientos (usuario_id);

-- Historial inmutable de arqueos ciegos
CREATE TABLE IF NOT EXISTS public.arqueos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  folio text NOT NULL UNIQUE DEFAULT ('ARQ-' || lpad(nextval('public.arqueo_folio_seq')::text, 5, '0')),
  fecha timestamptz NOT NULL DEFAULT now(),
  usuario_id uuid NOT NULL REFERENCES public.profiles(id),
  usuario_nombre text NOT NULL,
  tasa_cambio numeric(14, 2) NOT NULL CHECK (tasa_cambio > 0),
  total_esperado jsonb NOT NULL,
  total_contado jsonb NOT NULL,
  desglose_billetes jsonb NOT NULL DEFAULT '{}'::jsonb,
  diferencias jsonb NOT NULL,
  total_esperado_usd numeric(14, 2) NOT NULL,
  total_contado_usd numeric(14, 2) NOT NULL,
  total_diferencia_usd numeric(14, 2) NOT NULL,
  estado_general public.arqueo_status NOT NULL,
  ajustes_count integer NOT NULL DEFAULT 0 CHECK (ajustes_count >= 0),
  observaciones text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_arqueos_fecha ON public.arqueos (fecha DESC);
CREATE INDEX IF NOT EXISTS idx_arqueos_usuario ON public.arqueos (usuario_id);

-- =============================================================================
-- 3. FUNCIONES AUXILIARES Y TRIGGERS DE INMUTABILIDAD
-- =============================================================================

-- Helper para verificar si el usuario autenticado es ADMIN (evita recursión en RLS)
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
    WHERE id = auth.uid() AND rol = 'ADMIN'
  );
$$;

-- Trigger: crear perfil automáticamente al registrarse un usuario en auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nombre text;
BEGIN
  v_nombre := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'nombre'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    split_part(COALESCE(NEW.email, 'usuario@kpital.local'), '@', 1)
  );

  INSERT INTO public.profiles (id, nombre, email, rol)
  VALUES (NEW.id, v_nombre, COALESCE(NEW.email, ''), 'OPERADOR')
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Trigger: bloquear DELETE físico en movimientos, arqueos y categorías
CREATE OR REPLACE FUNCTION public.prevent_physical_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Operación prohibida por inmutabilidad contable: no se permite DELETE en la tabla "%".', TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_no_delete_movimientos ON public.movimientos;
CREATE TRIGGER trg_no_delete_movimientos
  BEFORE DELETE ON public.movimientos
  FOR EACH ROW EXECUTE FUNCTION public.prevent_physical_delete();

DROP TRIGGER IF EXISTS trg_no_delete_arqueos ON public.arqueos;
CREATE TRIGGER trg_no_delete_arqueos
  BEFORE DELETE ON public.arqueos
  FOR EACH ROW EXECUTE FUNCTION public.prevent_physical_delete();

DROP TRIGGER IF EXISTS trg_no_delete_categorias ON public.categorias;
CREATE TRIGGER trg_no_delete_categorias
  BEFORE DELETE ON public.categorias
  FOR EACH ROW EXECUTE FUNCTION public.prevent_physical_delete();

-- Trigger: proteger integridad de UPDATE en movimientos (solo permite anular ACTIVO -> ANULADO)
CREATE OR REPLACE FUNCTION public.enforce_movimiento_immutability()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.estado = 'ANULADO' THEN
    RAISE EXCEPTION 'El movimiento % ya está ANULADO y no puede modificarse.', OLD.folio;
  END IF;

  IF NEW.id <> OLD.id
     OR NEW.folio <> OLD.folio
     OR NEW.fecha <> OLD.fecha
     OR NEW.tipo <> OLD.tipo
     OR NEW.direccion <> OLD.direccion
     OR NEW.metodo <> OLD.metodo
     OR NEW.moneda <> OLD.moneda
     OR NEW.tasa_cambio <> OLD.tasa_cambio
     OR NEW.categoria_id <> OLD.categoria_id
     OR NEW.categoria_nombre <> OLD.categoria_nombre
     OR NEW.monto <> OLD.monto
     OR NEW.tercero <> OLD.tercero
     OR COALESCE(NEW.referencia, '') <> COALESCE(OLD.referencia, '')
     OR NEW.nota <> OLD.nota
     OR NEW.usuario_id <> OLD.usuario_id
     OR COALESCE(NEW.arqueo_folio, '') <> COALESCE(OLD.arqueo_folio, '') THEN
    RAISE EXCEPTION 'Los datos contables de un movimiento son inmutables. Solo se permite anularlo cambiando estado a ANULADO.';
  END IF;

  IF NEW.estado <> 'ANULADO' THEN
    RAISE EXCEPTION 'Transición de estado inválida.';
  END IF;

  IF NEW.motivo_anulacion IS NULL OR char_length(trim(NEW.motivo_anulacion)) < 5 THEN
    RAISE EXCEPTION 'El motivo de anulación es obligatorio (mínimo 5 caracteres).';
  END IF;

  NEW.anulado_en := COALESCE(NEW.anulado_en, now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_update_movimientos ON public.movimientos;
CREATE TRIGGER trg_immutable_update_movimientos
  BEFORE UPDATE ON public.movimientos
  FOR EACH ROW EXECUTE FUNCTION public.enforce_movimiento_immutability();

-- Trigger: bloquear UPDATE en arqueos (los cierres son 100% inmutables)
CREATE OR REPLACE FUNCTION public.prevent_arqueo_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Los registros de arqueo son inmutables y no pueden modificarse.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_no_update_arqueos ON public.arqueos;
CREATE TRIGGER trg_no_update_arqueos
  BEFORE UPDATE ON public.arqueos
  FOR EACH ROW EXECUTE FUNCTION public.prevent_arqueo_update();

-- =============================================================================
-- 4. FUNCIONES RPC (Transacciones ACID + Seguridad en Servidor)
-- =============================================================================

-- RPC: Resumen en tiempo real (SOLO ADMIN)
CREATE OR REPLACE FUNCTION public.obtener_resumen_caja()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rate numeric(14, 2);
  v_today_in_usd numeric(14, 2) := 0;
  v_today_out_usd numeric(14, 2) := 0;
  v_total_usd numeric(14, 2) := 0;
  v_active_count integer := 0;
  v_voided_count integer := 0;
  v_today_count integer := 0;
  v_breakdown jsonb := '{}'::jsonb;
  v_method public.payment_method;
  v_currency public.currency_code;
  v_native_bal numeric(14, 2);
  v_bal_usd numeric(14, 2);
  v_today_in_native numeric(14, 2);
  v_today_out_native numeric(14, 2);
  v_method_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Permiso denegado: solo ADMIN puede consultar el saldo en tiempo real.'
      USING ERRCODE = '42501';
  END IF;

  SELECT exchange_rate_ves_per_usd INTO v_rate FROM public.configuracion WHERE id = 1;
  v_rate := COALESCE(v_rate, 54.80);

  SELECT
    count(*) FILTER (WHERE estado = 'ACTIVO'),
    count(*) FILTER (WHERE estado = 'ANULADO'),
    count(*) FILTER (WHERE estado = 'ACTIVO' AND fecha::date = CURRENT_DATE)
  INTO v_active_count, v_voided_count, v_today_count
  FROM public.movimientos;

  FOREACH v_method IN ARRAY ARRAY['EFECTIVO_USD'::public.payment_method, 'EFECTIVO_VES'::public.payment_method, 'DIGITAL'::public.payment_method]
  LOOP
    v_currency := CASE WHEN v_method = 'EFECTIVO_VES' THEN 'VES'::public.currency_code ELSE 'USD'::public.currency_code END;

    SELECT
      COALESCE(SUM(CASE WHEN direccion = 'ENTRADA' THEN monto ELSE -monto END), 0),
      COALESCE(SUM(CASE WHEN fecha::date = CURRENT_DATE AND direccion = 'ENTRADA' THEN monto ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN fecha::date = CURRENT_DATE AND direccion = 'SALIDA' THEN monto ELSE 0 END), 0),
      count(*)
    INTO v_native_bal, v_today_in_native, v_today_out_native, v_method_count
    FROM public.movimientos
    WHERE estado = 'ACTIVO' AND metodo = v_method;

    v_native_bal := round(v_native_bal, 2);
    v_today_in_native := round(v_today_in_native, 2);
    v_today_out_native := round(v_today_out_native, 2);

    v_bal_usd := CASE
      WHEN v_currency = 'USD' THEN v_native_bal
      ELSE round(v_native_bal / v_rate, 2)
    END;

    v_total_usd := round(v_total_usd + v_bal_usd, 2);

    IF v_currency = 'USD' THEN
      v_today_in_usd := round(v_today_in_usd + v_today_in_native, 2);
      v_today_out_usd := round(v_today_out_usd + v_today_out_native, 2);
    ELSE
      v_today_in_usd := round(v_today_in_usd + round(v_today_in_native / v_rate, 2), 2);
      v_today_out_usd := round(v_today_out_usd + round(v_today_out_native / v_rate, 2), 2);
    END IF;

    v_breakdown := jsonb_set(
      v_breakdown,
      ARRAY[v_method::text],
      jsonb_build_object(
        'method', v_method,
        'currency', v_currency,
        'nativeBalance', v_native_bal,
        'balanceInUsd', v_bal_usd,
        'todayInflowsNative', v_today_in_native,
        'todayOutflowsNative', v_today_out_native,
        'activeCount', v_method_count
      )
    );
  END LOOP;

  RETURN jsonb_build_object(
    'totalAvailableUsd', v_total_usd,
    'todayInflowsUsd', v_today_in_usd,
    'todayOutflowsUsd', v_today_out_usd,
    'todayNetUsd', round(v_today_in_usd - v_today_out_usd, 2),
    'breakdown', v_breakdown,
    'exchangeRateVesPerUsd', v_rate,
    'totalActiveMovements', v_active_count,
    'totalVoidedMovements', v_voided_count,
    'todayMovementsCount', v_today_count,
    'lastUpdatedAt', now()
  );
END;
$$;

-- RPC: Anular movimiento de forma segura (SOLO ADMIN)
CREATE OR REPLACE FUNCTION public.anular_movimiento(
  p_movimiento_id uuid,
  p_motivo text
)
RETURNS public.movimientos
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
  v_updated public.movimientos;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid();
  IF v_profile.id IS NULL OR v_profile.rol <> 'ADMIN' THEN
    RAISE EXCEPTION 'Permiso denegado: solo ADMIN puede anular movimientos.'
      USING ERRCODE = '42501';
  END IF;

  IF p_motivo IS NULL OR char_length(trim(p_motivo)) < 5 THEN
    RAISE EXCEPTION 'El motivo de anulación es obligatorio (mínimo 5 caracteres).';
  END IF;

  UPDATE public.movimientos
  SET
    estado = 'ANULADO',
    motivo_anulacion = trim(p_motivo),
    anulado_en = now(),
    anulado_por = v_profile.id,
    anulado_por_nombre = v_profile.nombre
  WHERE id = p_movimiento_id
  RETURNING * INTO v_updated;

  IF v_updated.id IS NULL THEN
    RAISE EXCEPTION 'No se encontró el movimiento solicitado.';
  END IF;

  RETURN v_updated;
END;
$$;

-- RPC ACID: Registrar Arqueo Ciego y generar AJUSTE_ARQUEO automáticamente
-- p_metodos: JSON array con objetos:
-- [{ "method": "EFECTIVO_USD", "countedAmount": 1200, "denominations": [...], "looseAmount": 0, "reference": null }, ...]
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
  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'Perfil de usuario no encontrado.' USING ERRCODE = '42501';
  END IF;

  IF p_metodos IS NULL OR jsonb_typeof(p_metodos) <> 'array' OR jsonb_array_length(p_metodos) <> 3 THEN
    RAISE EXCEPTION 'Debes enviar el conteo para los 3 métodos (EFECTIVO_USD, EFECTIVO_VES, DIGITAL).';
  END IF;

  -- Lock transaccional para evitar condiciones de carrera entre dos arqueos simultáneos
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

    -- Calcular saldo esperado REAL en servidor (exact NUMERIC(14,2))
    SELECT round(COALESCE(SUM(CASE WHEN direccion = 'ENTRADA' THEN monto ELSE -monto END), 0), 2)
    INTO v_expected
    FROM public.movimientos
    WHERE estado = 'ACTIVO' AND metodo = v_method;

    v_diff := round(v_counted - v_expected, 2);
    IF abs(v_diff) < 0.01 THEN
      v_diff := 0;
    END IF;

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
    IF abs(v_diff_usd) < 0.01 THEN
      v_diff_usd := 0;
    END IF;

    v_total_expected_usd := round(v_total_expected_usd + v_expected_usd, 2);
    v_total_counted_usd := round(v_total_counted_usd + v_counted_usd, 2);

    v_expected_map := jsonb_set(v_expected_map, ARRAY[v_method::text], to_jsonb(v_expected));
    v_counted_map := jsonb_set(v_counted_map, ARRAY[v_method::text], to_jsonb(v_counted));
    v_diff_map := jsonb_set(v_diff_map, ARRAY[v_method::text], to_jsonb(v_diff));
    v_billetes_map := jsonb_set(
      v_billetes_map,
      ARRAY[v_method::text],
      jsonb_build_object(
        'denominations', v_denoms,
        'looseAmount', v_loose,
        'reference', v_ref
      )
    );

    v_adj_id := NULL;
    v_adj_folio := NULL;

    -- Insertar automáticamente AJUSTE_ARQUEO si hay diferencia
    IF v_diff <> 0 THEN
      v_adj_count := v_adj_count + 1;
      INSERT INTO public.movimientos (
        fecha,
        tipo,
        direccion,
        metodo,
        moneda,
        tasa_cambio,
        categoria_id,
        categoria_nombre,
        monto,
        tercero,
        referencia,
        nota,
        estado,
        arqueo_folio,
        usuario_id,
        usuario_nombre
      )
      VALUES (
        v_now,
        'AJUSTE_ARQUEO',
        CASE WHEN v_diff > 0 THEN 'ENTRADA'::public.movement_direction ELSE 'SALIDA'::public.movement_direction END,
        v_method,
        v_currency,
        v_rate,
        'cat-ajuste-arqueo',
        v_cat_nombre,
        abs(v_diff),
        'Arqueo Ciego (' || v_profile.nombre || ')',
        v_folio,
        (CASE WHEN v_diff > 0 THEN 'Sobrante' ELSE 'Faltante' END) ||
          ' detectado en ' || v_folio || ' (' || v_method::text || ') · Sistema: ' ||
          v_expected::text || ' vs Contado: ' || v_counted::text,
        'ACTIVO',
        v_folio,
        v_profile.id,
        v_profile.nombre
      )
      RETURNING id, folio INTO v_adj_id, v_adj_folio;
    END IF;

    v_methods_result := v_methods_result || jsonb_build_array(
      jsonb_build_object(
        'method', v_method,
        'currency', v_currency,
        'expectedAmount', v_expected,
        'countedAmount', v_counted,
        'difference', v_diff,
        'expectedUsd', v_expected_usd,
        'countedUsd', v_counted_usd,
        'differenceUsd', v_diff_usd,
        'status', v_status,
        'denominations', v_denoms,
        'looseAmount', v_loose,
        'reference', v_ref,
        'adjustmentMovementId', v_adj_id,
        'adjustmentMovementFolio', v_adj_folio
      )
    );
  END LOOP;

  v_total_diff_usd := round(v_total_counted_usd - v_total_expected_usd, 2);
  IF abs(v_total_diff_usd) < 0.01 THEN
    v_total_diff_usd := 0;
  END IF;

  IF v_has_faltante AND v_has_sobrante THEN
    v_overall_status := 'MIXTO';
  ELSIF v_has_faltante THEN
    v_overall_status := 'FALTANTE';
  ELSIF v_has_sobrante THEN
    v_overall_status := 'SOBRANTE';
  ELSE
    v_overall_status := 'CUADRADO';
  END IF;

  INSERT INTO public.arqueos (
    folio,
    fecha,
    usuario_id,
    usuario_nombre,
    tasa_cambio,
    total_esperado,
    total_contado,
    desglose_billetes,
    diferencias,
    total_esperado_usd,
    total_contado_usd,
    total_diferencia_usd,
    estado_general,
    ajustes_count,
    observaciones
  )
  VALUES (
    v_folio,
    v_now,
    v_profile.id,
    v_profile.nombre,
    v_rate,
    v_expected_map,
    v_counted_map,
    v_billetes_map,
    v_diff_map,
    v_total_expected_usd,
    v_total_counted_usd,
    v_total_diff_usd,
    v_overall_status,
    v_adj_count,
    COALESCE(NULLIF(trim(p_observaciones), ''), 'Arqueo ciego de caja única')
  )
  RETURNING id INTO v_arqueo_id;

  RETURN jsonb_build_object(
    'id', v_arqueo_id,
    'folio', v_folio,
    'createdAt', v_now,
    'createdBy', v_profile.nombre,
    'exchangeRateVesPerUsd', v_rate,
    'methods', v_methods_result,
    'totalExpectedUsd', v_total_expected_usd,
    'totalCountedUsd', v_total_counted_usd,
    'totalDifferenceUsd', v_total_diff_usd,
    'overallStatus', v_overall_status,
    'note', COALESCE(NULLIF(trim(p_observaciones), ''), 'Arqueo ciego de caja única'),
    'adjustmentsCount', v_adj_count
  );
END;
$$;

-- =============================================================================
-- 5. ROW LEVEL SECURITY (RLS) — MÍNIMO PRIVILEGIO
-- =============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movimientos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arqueos ENABLE ROW LEVEL SECURITY;

-- PROFILES
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.es_admin());

DROP POLICY IF EXISTS "profiles_update_admin" ON public.profiles;
CREATE POLICY "profiles_update_admin"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- CONFIGURACION
DROP POLICY IF EXISTS "configuracion_select_auth" ON public.configuracion;
CREATE POLICY "configuracion_select_auth"
  ON public.configuracion FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "configuracion_update_admin" ON public.configuracion;
CREATE POLICY "configuracion_update_admin"
  ON public.configuracion FOR UPDATE
  TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- CATEGORIAS
DROP POLICY IF EXISTS "categorias_select_auth" ON public.categorias;
CREATE POLICY "categorias_select_auth"
  ON public.categorias FOR SELECT
  TO authenticated
  USING (activa = true OR public.es_admin());

DROP POLICY IF EXISTS "categorias_insert_admin" ON public.categorias;
CREATE POLICY "categorias_insert_admin"
  ON public.categorias FOR INSERT
  TO authenticated
  WITH CHECK (public.es_admin());

DROP POLICY IF EXISTS "categorias_update_admin" ON public.categorias;
CREATE POLICY "categorias_update_admin"
  ON public.categorias FOR UPDATE
  TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- MOVIMIENTOS
-- ADMIN ve todo; OPERADOR solo sus propios registros del día (impide sumar saldo histórico antes de arquear)
DROP POLICY IF EXISTS "movimientos_select_role" ON public.movimientos;
CREATE POLICY "movimientos_select_role"
  ON public.movimientos FOR SELECT
  TO authenticated
  USING (
    public.es_admin()
    OR (usuario_id = auth.uid() AND fecha::date = CURRENT_DATE)
  );

-- Autenticados pueden insertar solo ENTRADA o SALIDA propias (AJUSTE_ARQUEO solo se crea vía RPC)
DROP POLICY IF EXISTS "movimientos_insert_auth" ON public.movimientos;
CREATE POLICY "movimientos_insert_auth"
  ON public.movimientos FOR INSERT
  TO authenticated
  WITH CHECK (
    usuario_id = auth.uid()
    AND estado = 'ACTIVO'
    AND tipo IN ('ENTRADA', 'SALIDA')
  );

-- Solo ADMIN puede actualizar (trigger garantiza que únicamente sea anulación ACTIVO -> ANULADO)
DROP POLICY IF EXISTS "movimientos_update_admin" ON public.movimientos;
CREATE POLICY "movimientos_update_admin"
  ON public.movimientos FOR UPDATE
  TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- ARQUEOS
-- Solo ADMIN puede leer el historial completo de descuadres
-- La inserción se realiza exclusivamente mediante la función RPC SECURITY DEFINER `registrar_arqueo`
DROP POLICY IF EXISTS "arqueos_select_admin" ON public.arqueos;
CREATE POLICY "arqueos_select_admin"
  ON public.arqueos FOR SELECT
  TO authenticated
  USING (public.es_admin());

-- =============================================================================
-- 6. PERMISOS DE TABLAS, SECUENCIAS Y RPCs (Rol authenticated)
-- =============================================================================
GRANT USAGE ON SCHEMA public TO authenticated;

-- Sin permiso DELETE en ninguna tabla (inmutabilidad contable)
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, UPDATE ON public.configuracion TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.categorias TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.movimientos TO authenticated;
GRANT SELECT ON public.arqueos TO authenticated;

GRANT USAGE, SELECT ON SEQUENCE public.movimiento_folio_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.arqueo_folio_seq TO authenticated;

REVOKE ALL ON FUNCTION public.obtener_resumen_caja() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obtener_resumen_caja() TO authenticated;

REVOKE ALL ON FUNCTION public.anular_movimiento(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.anular_movimiento(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.registrar_arqueo(jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_arqueo(jsonb, text) TO authenticated;

REVOKE ALL ON FUNCTION public.es_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_admin() TO authenticated;

-- RPC: Crear usuario con correo, contraseña y rol directamente (SOLO ADMIN)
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
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  )
  VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_user_id,
    'authenticated',
    'authenticated',
    v_email,
    crypt(p_password, gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('nombre', v_nombre),
    now(),
    now()
  );

  INSERT INTO auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
  )
  VALUES (
    gen_random_uuid(),
    v_user_id,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
    'email',
    v_user_id::text,
    now(),
    now(),
    now()
  );

  INSERT INTO public.profiles (id, nombre, email, rol, created_at, updated_at)
  VALUES (v_user_id, v_nombre, v_email, p_rol, now(), now())
  ON CONFLICT (id) DO UPDATE
    SET nombre = EXCLUDED.nombre,
        email = EXCLUDED.email,
        rol = EXCLUDED.rol,
        updated_at = now()
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

-- RPC: Cambiar rol de un usuario existente (SOLO ADMIN; impide quitarse ADMIN a sí mismo)
CREATE OR REPLACE FUNCTION public.actualizar_rol_usuario(
  p_user_id uuid,
  p_rol public.user_role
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
    RAISE EXCEPTION 'Permiso denegado: solo ADMIN puede cambiar roles.'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id = auth.uid() AND p_rol <> 'ADMIN' THEN
    RAISE EXCEPTION 'No puedes quitarte el rol ADMIN a tu propia cuenta.';
  END IF;

  UPDATE public.profiles
  SET rol = p_rol, updated_at = now()
  WHERE id = p_user_id
  RETURNING * INTO v_profile;

  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'No se encontró el usuario.';
  END IF;

  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.crear_usuario_admin(text, text, text, public.user_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crear_usuario_admin(text, text, text, public.user_role) TO authenticated;

REVOKE ALL ON FUNCTION public.actualizar_rol_usuario(uuid, public.user_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.actualizar_rol_usuario(uuid, public.user_role) TO authenticated;

-- =============================================================================
-- FIN DEL SCRIPT
-- Para promover tu primer usuario a ADMIN después de crearlo en Authentication:
-- UPDATE public.profiles SET rol = 'ADMIN' WHERE email = 'tu-correo@empresa.com';
-- =============================================================================
