-- =============================================================================
-- KPITAL · Migración Incremental Fase 4 (Canjes/Traslados, Comprobantes, BCV,
-- Alertas WhatsApp en Arqueos y Supabase Realtime)
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase.
-- =============================================================================

-- 1. ENUM: agregar tipo 'TRASLADO' (fuera de bloque DO para compatibilidad)
ALTER TYPE public.movement_type ADD VALUE IF NOT EXISTS 'TRASLADO';

-- 2. COLUMNAS NUEVAS EN movimientos
ALTER TABLE public.movimientos
  ADD COLUMN IF NOT EXISTS transfer_group_id uuid NULL,
  ADD COLUMN IF NOT EXISTS comprobante_url text NULL;

CREATE INDEX IF NOT EXISTS idx_movimientos_transfer_group
  ON public.movimientos (transfer_group_id)
  WHERE transfer_group_id IS NOT NULL;

-- Categoría del sistema para canjes y traslados internos
INSERT INTO public.categorias (id, nombre, tipo, activa) VALUES
  ('cat-traslado', 'Canje / Traslado', NULL, true)
ON CONFLICT (id) DO NOTHING;

-- Actualizar constraint chk_tipo_direccion para soportar TRASLADO
ALTER TABLE public.movimientos DROP CONSTRAINT IF EXISTS chk_tipo_direccion;
ALTER TABLE public.movimientos
  ADD CONSTRAINT chk_tipo_direccion CHECK (
    (tipo = 'ENTRADA' AND direccion = 'ENTRADA') OR
    (tipo = 'SALIDA' AND direccion = 'SALIDA') OR
    (tipo IN ('AJUSTE_ARQUEO', 'TRASLADO'))
  );

-- Actualizar trigger de inmutabilidad para proteger transfer_group_id y comprobante_url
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
     OR COALESCE(NEW.arqueo_folio, '') <> COALESCE(OLD.arqueo_folio, '')
     OR COALESCE(NEW.transfer_group_id::text, '') <> COALESCE(OLD.transfer_group_id::text, '')
     OR COALESCE(NEW.comprobante_url, '') <> COALESCE(OLD.comprobante_url, '') THEN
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

-- 3. ACTUALIZAR obtener_resumen_caja() para excluir TRASLADO de Entradas/Salidas del día
--    (pero SÍ mantener TRASLADO en el saldo real de cada caja/método)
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
    count(*) FILTER (WHERE estado = 'ACTIVO' AND fecha::date = CURRENT_DATE AND tipo <> 'TRASLADO')
  INTO v_active_count, v_voided_count, v_today_count
  FROM public.movimientos;

  FOREACH v_method IN ARRAY ARRAY['EFECTIVO_USD'::public.payment_method, 'EFECTIVO_VES'::public.payment_method, 'DIGITAL'::public.payment_method]
  LOOP
    v_currency := CASE WHEN v_method = 'EFECTIVO_VES' THEN 'VES'::public.currency_code ELSE 'USD'::public.currency_code END;

    SELECT
      COALESCE(SUM(CASE WHEN direccion = 'ENTRADA' THEN monto ELSE -monto END), 0),
      COALESCE(SUM(CASE WHEN fecha::date = CURRENT_DATE AND tipo <> 'TRASLADO' AND direccion = 'ENTRADA' THEN monto ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN fecha::date = CURRENT_DATE AND tipo <> 'TRASLADO' AND direccion = 'SALIDA' THEN monto ELSE 0 END), 0),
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

-- 4. RPC ACID: Canje / Traslado entre métodos (2 movimientos vinculados)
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
  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'Perfil de usuario no encontrado.' USING ERRCODE = '42501';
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

  -- Pata 1: SALIDA desde el método origen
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

  -- Pata 2: ENTRADA hacia el método destino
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

REVOKE ALL ON FUNCTION public.registrar_traslado(public.payment_method, numeric, public.payment_method, numeric, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_traslado(public.payment_method, numeric, public.payment_method, numeric, numeric, text) TO authenticated;

-- 5. SUPABASE STORAGE: Bucket privado 'comprobantes' con RLS
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'comprobantes',
  'comprobantes',
  false,
  5242880, -- 5 MB máximo
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "comprobantes_select_auth" ON storage.objects;
CREATE POLICY "comprobantes_select_auth"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'comprobantes');

DROP POLICY IF EXISTS "comprobantes_insert_auth" ON storage.objects;
CREATE POLICY "comprobantes_insert_auth"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'comprobantes');

-- 6. HISTORIAL DE TASA BCV
CREATE TABLE IF NOT EXISTS public.tasas_cambio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha timestamptz NOT NULL DEFAULT now(),
  tasa numeric(14, 4) NOT NULL CHECK (tasa > 0),
  fuente text NOT NULL DEFAULT 'MANUAL',
  usuario_id uuid REFERENCES public.profiles(id),
  usuario_nombre text
);

CREATE INDEX IF NOT EXISTS idx_tasas_cambio_fecha ON public.tasas_cambio (fecha DESC);

ALTER TABLE public.tasas_cambio ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tasas_cambio_select_auth" ON public.tasas_cambio;
CREATE POLICY "tasas_cambio_select_auth"
  ON public.tasas_cambio FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "tasas_cambio_insert_admin" ON public.tasas_cambio;
CREATE POLICY "tasas_cambio_insert_admin"
  ON public.tasas_cambio FOR INSERT
  TO authenticated
  WITH CHECK (public.es_admin());

GRANT SELECT, INSERT ON public.tasas_cambio TO authenticated;

-- 7. CONFIGURACIÓN DE ALERTAS WHATSAPP (Solo Arqueos)
CREATE TABLE IF NOT EXISTS public.configuracion_alertas (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  whatsapp_arqueos_activo boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.configuracion_alertas (id, whatsapp_arqueos_activo)
VALUES (1, true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.configuracion_alertas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "configuracion_alertas_select_auth" ON public.configuracion_alertas;
CREATE POLICY "configuracion_alertas_select_auth"
  ON public.configuracion_alertas FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "configuracion_alertas_update_admin" ON public.configuracion_alertas;
CREATE POLICY "configuracion_alertas_update_admin"
  ON public.configuracion_alertas FOR UPDATE
  TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

GRANT SELECT, UPDATE ON public.configuracion_alertas TO authenticated;

-- 8. SUPABASE REALTIME (movimientos y arqueos)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'movimientos'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.movimientos;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'arqueos'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.arqueos;
  END IF;
END
$$;
