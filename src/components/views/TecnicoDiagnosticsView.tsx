import {
  Activity,
  CheckCircle2,
  Database,
  HardDrive,
  Loader2,
  MessageCircle,
  Radio,
  RefreshCw,
  Tag,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  APP_VERSION,
  healthService,
  type DiagnosticCheckResult,
  type HealthLogEntry,
} from '../../services/healthService';
import { formatDateTime } from '../../utils/format';

interface TecnicoDiagnosticsViewProps {
  currentUser: { id: string; name: string };
}

export function TecnicoDiagnosticsView({ currentUser }: TecnicoDiagnosticsViewProps) {
  const [supabaseCheck, setSupabaseCheck] = useState<DiagnosticCheckResult | null>(null);
  const [storageCheck, setStorageCheck] = useState<DiagnosticCheckResult | null>(null);
  const [bcvCheck, setBcvCheck] = useState<DiagnosticCheckResult | null>(null);
  const [waCheck, setWaCheck] = useState<DiagnosticCheckResult | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<'CONNECTING' | 'SUBSCRIBED' | 'ERROR'>('CONNECTING');

  const [logs, setLogs] = useState<HealthLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const list = await healthService.listLogs(40);
      setLogs(list);
    } catch {
      // Silencio si aún no corrió migration_roles_v2.sql
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  const runCoreChecks = useCallback(async () => {
    setBusyAction('core');
    try {
      const [dbRes, stRes] = await Promise.all([
        healthService.pingSupabase(),
        healthService.checkStorageBucket(),
      ]);
      setSupabaseCheck(dbRes);
      setStorageCheck(stRes);
    } finally {
      setBusyAction(null);
    }
  }, []);

  useEffect(() => {
    void runCoreChecks();
    void loadLogs();

    if (!supabase) {
      setRealtimeStatus('ERROR');
      return;
    }

    const channel = supabase
      .channel(`diag-health-${Date.now()}`)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeStatus('SUBSCRIBED');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeStatus('ERROR');
        }
      });

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [runCoreChecks, loadLogs]);

  const handleTestBcv = async () => {
    setBusyAction('bcv');
    try {
      const res = await healthService.testBcvApi();
      setBcvCheck(res);
      await healthService.logEvent(
        'API_BCV',
        res.ok ? 'INFO' : 'ERROR',
        res.message,
        { latencyMs: res.latencyMs },
        currentUser
      );
      await loadLogs();
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestWhatsApp = async () => {
    setBusyAction('wa');
    try {
      const res = await healthService.testWhatsAppCallMeBot();
      setWaCheck(res);
      await healthService.logEvent(
        'CALLMEBOT_WHATSAPP',
        res.ok ? 'INFO' : 'ERROR',
        res.message,
        { latencyMs: res.latencyMs },
        currentUser
      );
      await loadLogs();
    } finally {
      setBusyAction(null);
    }
  };

  const statusChip = (ok?: boolean) => {
    if (ok === undefined) {
      return (
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
          Pendiente
        </span>
      );
    }
    return ok ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
        <CheckCircle2 className="h-3.5 w-3.5" />
        OK
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1F2] px-2.5 py-0.5 text-[11px] font-semibold text-[#E11D48]">
        <XCircle className="h-3.5 w-3.5" />
        Fallo
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Diagnóstico del Sistema
          </h2>
          <p className="text-xs text-slate-500">
            Entorno aislado de soporte técnico · Sin acceso a saldos ni movimientos financieros reales
          </p>
        </div>

        <button
          type="button"
          disabled={busyAction === 'core'}
          onClick={() => {
            void runCoreChecks();
            void loadLogs();
          }}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'core' ? 'animate-spin text-[#00B19D]' : ''}`} />
          Refrescar diagnóstico
        </button>
      </div>

      {/* Live metric cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6F7F5] text-[#00B19D]">
              <Database className="h-4 w-4" />
            </div>
            {statusChip(supabaseCheck?.ok)}
          </div>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Supabase DB
          </p>
          <p className="mt-1 text-lg font-extrabold text-slate-900 tabular-nums">
            {supabaseCheck ? `${supabaseCheck.latencyMs} ms` : '—'}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">
            {supabaseCheck?.message ?? 'Verificando...'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Radio className="h-4 w-4" />
            </div>
            {statusChip(realtimeStatus === 'SUBSCRIBED' ? true : realtimeStatus === 'ERROR' ? false : undefined)}
          </div>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Realtime
          </p>
          <p className="mt-1 text-lg font-extrabold text-slate-900">
            {realtimeStatus === 'SUBSCRIBED'
              ? 'Conectado'
              : realtimeStatus === 'ERROR'
              ? 'Desconectado'
              : 'Conectando...'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Canal WebSocket activo</p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
              <HardDrive className="h-4 w-4" />
            </div>
            {statusChip(storageCheck?.ok)}
          </div>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Storage Bucket
          </p>
          <p className="mt-1 text-lg font-extrabold text-slate-900">
            comprobantes
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">
            {storageCheck?.message ?? 'Verificando...'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <Tag className="h-4 w-4" />
            </div>
            <span className="rounded-full bg-[#E6F7F5] px-2.5 py-0.5 text-[11px] font-semibold text-[#008575]">
              Producción
            </span>
          </div>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Versión App
          </p>
          <p className="mt-1 text-base font-extrabold text-slate-900">
            {APP_VERSION}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">RLS estricto activo</p>
        </div>
      </div>

      {/* Interactive Probes */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6F7F5] text-[#00B19D]">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Probar API BCV</h3>
                <p className="text-xs text-slate-500">ve.dolarapi.com/v1/dolares/oficial</p>
              </div>
            </div>
            {statusChip(bcvCheck?.ok)}
          </div>

          {bcvCheck && (
            <p className={`rounded-xl px-3 py-2 text-xs font-medium ${bcvCheck.ok ? 'bg-[#ECFDF5] text-[#059669]' : 'bg-[#FFF1F2] text-[#E11D48]'}`}>
              {bcvCheck.message}
            </p>
          )}

          <button
            type="button"
            disabled={busyAction === 'bcv'}
            onClick={() => void handleTestBcv()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#00B19D] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#009B89] disabled:opacity-60"
          >
            {busyAction === 'bcv' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Probar API BCV
          </button>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Probar CallMeBot WhatsApp</h3>
                <p className="text-xs text-slate-500">Edge Function: whatsapp-arqueo-alert</p>
              </div>
            </div>
            {statusChip(waCheck?.ok)}
          </div>

          {waCheck && (
            <p className={`rounded-xl px-3 py-2 text-xs font-medium ${waCheck.ok ? 'bg-[#ECFDF5] text-[#059669]' : 'bg-[#FFF1F2] text-[#E11D48]'}`}>
              {waCheck.message}
            </p>
          )}

          <button
            type="button"
            disabled={busyAction === 'wa'}
            onClick={() => void handleTestWhatsApp()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
          >
            {busyAction === 'wa' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <MessageCircle className="h-4 w-4" />
            )}
            Enviar WhatsApp de prueba a CallMeBot
          </button>
        </div>
      </section>

      {/* system_health_logs viewer */}
      <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Registros técnicos (system_health_logs)
            </h3>
            <p className="text-xs text-slate-500">
              Últimos 40 eventos de diagnóstico y errores registrados
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
            {logs.length}
          </span>
        </div>

        {loadingLogs ? (
          <div className="flex items-center justify-center py-10 text-xs text-slate-500 gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#00B19D]" />
            Cargando logs...
          </div>
        ) : logs.length === 0 ? (
          <p className="px-6 py-10 text-center text-xs text-slate-500">
            No hay logs registrados todavía. Ejecuta alguna prueba arriba para generar el primero.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Fecha</th>
                  <th className="px-4 py-3">Nivel</th>
                  <th className="px-4 py-3">Origen</th>
                  <th className="px-4 py-3">Mensaje</th>
                  <th className="px-5 py-3">Usuario</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3 whitespace-nowrap text-slate-500">
                      {formatDateTime(log.fecha)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          log.nivel === 'ERROR'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : log.nivel === 'WARN'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-[#E6F7F5] text-[#008575] border border-[#99E0D7]'
                        }`}
                      >
                        {log.nivel}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                      {log.origen}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{log.mensaje}</td>
                    <td className="px-5 py-3 text-slate-500 whitespace-nowrap">
                      {log.usuario_nombre ?? 'Sistema'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
