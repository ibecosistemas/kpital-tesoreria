/**
 * Serializa 1 o varias rutas de comprobantes dentro de la columna `TEXT` existente
 * (`comprobante_url`), sin requerir cambios de esquema SQL y manteniendo 100%
 * compatibilidad con movimientos anteriores de un solo archivo.
 */
export function serializeReceiptPaths(paths: string[]): string | undefined {
  const clean = paths.map((p) => p.trim()).filter(Boolean);
  if (clean.length === 0) return undefined;
  if (clean.length === 1) return clean[0];
  return JSON.stringify(clean);
}

export function parseReceiptPaths(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      }
    } catch {
      return [trimmed];
    }
  }
  return [trimmed];
}
