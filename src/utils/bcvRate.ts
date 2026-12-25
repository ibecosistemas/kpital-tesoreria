import { round2 } from './format';

export interface BcvRateResponse {
  rate: number;
  source: string;
  updatedAt?: string;
}

/**
 * Consulta la tasa oficial BCV desde la API pública gratuita `ve.dolarapi.com`.
 * Si falla la red o el CORS, lanza un error limpio para que el usuario ingrese el valor manualmente.
 */
export async function fetchOfficialBcvRate(): Promise<BcvRateResponse> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', {
      method: 'GET',
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`No se pudo consultar la API BCV (HTTP ${res.status}).`);
    }

    const data = (await res.json()) as {
      promedio?: number;
      fechaActualizacion?: string;
      nombre?: string;
    };

    const rate = Number(data?.promedio);
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error('La API BCV devolvió una tasa inválida.');
    }

    return {
      rate: round2(rate),
      source: 'BCV (dolarapi.com)',
      updatedAt: data.fechaActualizacion,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Tiempo de espera agotado al consultar tasa BCV. Ingrésala manualmente.');
    }
    throw new Error(
      err instanceof Error
        ? err.message
        : 'No se pudo obtener la tasa BCV automáticamente. Ingrésala manualmente.'
    );
  } finally {
    window.clearTimeout(timeout);
  }
}
