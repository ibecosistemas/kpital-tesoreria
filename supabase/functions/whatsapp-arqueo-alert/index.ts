// Supabase Edge Function: whatsapp-arqueo-alert
// Envía alerta por WhatsApp vía CallMeBot ÚNICAMENTE al cerrar un Arqueo de Caja.
// Secretos requeridos (configurados con `supabase secrets set`):
//   - CALLMEBOT_PHONE
//   - CALLMEBOT_APIKEY

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface MethodSummary {
  method: string;
  currency: 'USD' | 'VES';
  expected: number;
  counted: number;
  difference: number;
  status: string;
}

interface ArqueoAlertPayload {
  codigo_arqueo: string;
  responsable: string;
  estado: 'CUADRADO' | 'SOBRANTE' | 'FALTANTE' | 'MIXTO';
  total_esperado_usd: number;
  total_contado_usd: number;
  diferencia_usd: number;
  resumen_metodos?: MethodSummary[];
}

function fmt(amount: number, currency: 'USD' | 'VES'): string {
  const num = Number(amount || 0).toFixed(2);
  return currency === 'VES' ? `Bs. ${num}` : `$${num}`;
}

function statusLabel(estado: ArqueoAlertPayload['estado']): string {
  switch (estado) {
    case 'CUADRADO':
      return '✅ CUADRADO';
    case 'SOBRANTE':
      return '🟢 SOBRANTE';
    case 'FALTANTE':
      return '🔴 FALTANTE';
    case 'MIXTO':
      return '⚠️ DESCUADRE MIXTO';
    default:
      return String(estado);
  }
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ ok: false, error: 'Método no permitido' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const phone = Deno.env.get('CALLMEBOT_PHONE');
    const apikey = Deno.env.get('CALLMEBOT_APIKEY');

    if (!phone || !apikey) {
      console.warn('Faltan secretos CALLMEBOT_PHONE o CALLMEBOT_APIKEY en Edge Function.');
      return new Response(
        JSON.stringify({ ok: false, error: 'Secretos de CallMeBot no configurados' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const body = (await req.json()) as ArqueoAlertPayload;
    const diffSign = Number(body.diferencia_usd) > 0 ? '+' : '';

    const lines: string[] = [
      `*KPITAL · Cierre de Arqueo ${body.codigo_arqueo}*`,
      `Estado: ${statusLabel(body.estado)}`,
      `Responsable: ${body.responsable}`,
      `Esperado (USD eq.): $${Number(body.total_esperado_usd).toFixed(2)}`,
      `Contado (USD eq.): $${Number(body.total_contado_usd).toFixed(2)}`,
      `Diferencia neta: ${diffSign}$${Number(body.diferencia_usd).toFixed(2)}`,
    ];

    if (Array.isArray(body.resumen_metodos) && body.resumen_metodos.length > 0) {
      lines.push('');
      lines.push('*Desglose por método:*');
      for (const m of body.resumen_metodos) {
        const s = m.difference > 0 ? '+' : '';
        lines.push(
          `• ${m.method}: ${fmt(m.counted, m.currency)} (Dif: ${s}${fmt(m.difference, m.currency)})`
        );
      }
    }

    const text = encodeURIComponent(lines.join('\n'));
    const cleanPhone = encodeURIComponent(phone.replace(/[^\d+]/g, ''));
    const url = `https://api.callmebot.com/whatsapp.php?phone=${cleanPhone}&text=${text}&apikey=${encodeURIComponent(apikey)}`;

    const res = await fetch(url, { method: 'GET' });
    const responseText = await res.text();

    if (!res.ok) {
      console.error('CallMeBot devolvió error:', res.status, responseText);
      return new Response(
        JSON.stringify({ ok: false, status: res.status, error: 'Error al enviar WhatsApp' }),
        {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Error en whatsapp-arqueo-alert:', err);
    return new Response(
      JSON.stringify({ ok: false, error: 'Error interno al procesar alerta' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
