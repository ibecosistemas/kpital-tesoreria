const MAX_WIDTH = 1200;
const TARGET_BYTES = 250 * 1024; // ~250 KB
const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB

export interface PreparedAttachment {
  blob: Blob;
  contentType: string;
  extension: string;
  originalSize: number;
  finalSize: number;
  wasCompressed: boolean;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, mimeType, quality));
}

/**
 * Prepara un comprobante (imagen o PDF) antes de subirlo a Supabase Storage.
 * - PDF: se valida <= 5 MB y se sube sin modificar.
 * - Imagen: se redimensiona a máximo 1200px de ancho y se comprime vía Canvas
 *   a WebP/JPEG apuntando a ~250 KB.
 */
export async function prepareReceiptAttachment(file: File): Promise<PreparedAttachment> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error('El PDF supera el límite máximo permitido de 5 MB.');
    }
    return {
      blob: file,
      contentType: 'application/pdf',
      extension: 'pdf',
      originalSize: file.size,
      finalSize: file.size,
      wasCompressed: false,
    };
  }

  if (!file.type.startsWith('image/')) {
    throw new Error('Formato no soportado. Adjunta una imagen (JPG, PNG, WebP) o un PDF.');
  }

  const img = await loadImage(file);
  const scale = img.width > MAX_WIDTH ? MAX_WIDTH / img.width : 1;
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no soporta compresión de imágenes por Canvas.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  // Intentar WebP primero; si no está disponible o pesa demasiado, ajustar calidad / usar JPEG
  let mimeType = 'image/webp';
  let extension = 'webp';
  let blob = await canvasToBlob(canvas, mimeType, 0.8);

  if (!blob || blob.type !== 'image/webp') {
    mimeType = 'image/jpeg';
    extension = 'jpg';
    blob = await canvasToBlob(canvas, mimeType, 0.8);
  }

  const qualities = [0.7, 0.58, 0.46, 0.35];
  for (const q of qualities) {
    if (blob && blob.size <= TARGET_BYTES) break;
    const attempt = await canvasToBlob(canvas, mimeType, q);
    if (attempt) blob = attempt;
  }

  if (!blob) {
    throw new Error('No se pudo comprimir la imagen.');
  }

  return {
    blob,
    contentType: mimeType,
    extension,
    originalSize: file.size,
    finalSize: blob.size,
    wasCompressed: true,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
