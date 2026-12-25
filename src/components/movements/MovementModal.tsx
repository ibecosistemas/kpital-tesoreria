import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Building2,
  Camera,
  Coins,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Plus,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cashService } from '../../services/cashService';
import type {
  Category,
  CreateMovementInput,
  MovementType,
  PaymentMethod,
} from '../../types/cash';
import {
  PAYMENT_METHOD_META,
  PAYMENT_METHODS_ORDER,
} from '../../types/cash';
import { formatCurrency, toUsdEquivalent } from '../../utils/format';
import {
  formatFileSize,
  prepareReceiptAttachment,
  type PreparedAttachment,
} from '../../utils/imageCompression';

interface MovementModalProps {
  open: boolean;
  initialType: MovementType;
  categories: Category[];
  exchangeRate: number;
  canEditCategories: boolean;
  onClose: () => void;
  onSubmit: (input: CreateMovementInput) => Promise<void>;
  onOpenCategoryManager: () => void;
}

export function MovementModal({
  open,
  initialType,
  categories,
  exchangeRate,
  canEditCategories,
  onClose,
  onSubmit,
  onOpenCategoryManager,
}: MovementModalProps) {
  const [type, setType] = useState<MovementType>(initialType);
  const [amountRaw, setAmountRaw] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('EFECTIVO_USD');
  const [categoryId, setCategoryId] = useState('');
  const [thirdParty, setThirdParty] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [attachment, setAttachment] = useState<PreparedAttachment | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [preparingFile, setPreparingFile] = useState(false);

  const resetFileInputs = () => {
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  };

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive),
    [categories]
  );

  // Reset form cleanly when opened
  useEffect(() => {
    if (!open) return;
    setType(initialType);
    setAmountRaw('');
    setMethod('EFECTIVO_USD');
    setThirdParty('');
    setReference('');
    setNote('');
    setAttachment(null);
    setAttachmentName(null);
    setError(null);
    resetFileInputs();
    const suggested = activeCategories.find((c) => c.suggestedType === initialType);
    setCategoryId(suggested?.id ?? activeCategories[0]?.id ?? '');
  }, [open, initialType]);

  // Keep categoryId valid if categories are edited while modal is open
  useEffect(() => {
    if (!open) return;
    const exists = activeCategories.some((c) => c.id === categoryId);
    if (!exists) {
      setCategoryId(activeCategories[0]?.id ?? '');
    }
  }, [activeCategories, categoryId, open]);

  if (!open) return null;

  const isIn = type === 'ENTRADA';
  const methodMeta = PAYMENT_METHOD_META[method];
  const parsedAmount = Number(amountRaw.replace(',', '.'));
  const showUsdHint =
    methodMeta.currency === 'VES' &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0;

  const handleTypeSwitch = (nextType: MovementType) => {
    setType(nextType);
    setError(null);
    // Suggest natural default category only if current category doesn't match
    const current = activeCategories.find((c) => c.id === categoryId);
    if (!current || (current.suggestedType && current.suggestedType !== nextType)) {
      const suggested = activeCategories.find((c) => c.suggestedType === nextType);
      if (suggested) setCategoryId(suggested.id);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setPreparingFile(true);
    try {
      const prepared = await prepareReceiptAttachment(file);
      setAttachment(prepared);
      setAttachmentName(file.name);
    } catch (err) {
      setAttachment(null);
      setAttachmentName(null);
      setError(err instanceof Error ? err.message : 'No se pudo procesar el archivo.');
      resetFileInputs();
    } finally {
      setPreparingFile(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Ingresa un monto válido mayor a 0.');
      return;
    }
    if (!categoryId) {
      setError('Selecciona una categoría.');
      return;
    }
    if (!thirdParty.trim()) {
      setError(
        isIn
          ? 'Indica quién entrega el dinero (tercero).'
          : 'Indica quién recibe el dinero (tercero).'
      );
      return;
    }

    setSubmitting(true);
    try {
      let receiptPath: string | undefined;
      if (attachment) {
        receiptPath = await cashService.uploadReceipt(
          attachment.blob,
          attachment.contentType,
          attachment.extension
        );
      }

      await onSubmit({
        type,
        amount: parsedAmount,
        method,
        categoryId,
        thirdParty: thirdParty.trim(),
        reference: reference.trim() || undefined,
        note: note.trim(),
        receiptPath,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo guardar el movimiento.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="movement-modal-title"
    >
      <div className="animate-modal-in flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl shadow-slate-900/15">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div>
            <h2
              id="movement-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {isIn ? 'Registrar Entrada de Caja' : 'Registrar Salida de Caja'}
            </h2>
            <p className="text-xs text-slate-500">
              Impacto inmediato en el saldo disponible · Registro inmutable
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {/* Segmented Tipo */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleTypeSwitch('ENTRADA')}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition-all ${
                isIn
                  ? 'bg-white text-[#059669] shadow-sm ring-1 ring-emerald-200'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <ArrowDownLeft className="h-4 w-4" />
              Entrada (+)
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('SALIDA')}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition-all ${
                !isIn
                  ? 'bg-white text-[#E11D48] shadow-sm ring-1 ring-rose-200'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <ArrowUpRight className="h-4 w-4" />
              Salida (−)
            </button>
          </div>

          {/* Method / Currency selector */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Método y Moneda
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PAYMENT_METHODS_ORDER.map((code) => {
                const meta = PAYMENT_METHOD_META[code];
                const selected = method === code;
                const Icon =
                  code === 'EFECTIVO_USD'
                    ? Banknote
                    : code === 'EFECTIVO_VES'
                    ? Coins
                    : Building2;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setMethod(code)}
                    className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-center transition-all ${
                      selected
                        ? 'border-[#00B19D] bg-[#E6F7F5] text-[#008575] ring-2 ring-[#00B19D]/15'
                        : 'border-[#E2E8F0] bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${selected ? 'text-[#00B19D]' : 'text-slate-400'}`} />
                    <span className="text-xs font-semibold leading-tight">
                      {meta.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Amount */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="mov-amount"
                className="text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Monto ({methodMeta.currency})
              </label>
              {showUsdHint && (
                <span className="text-xs font-medium text-[#008575] tabular-nums">
                  ≈ {formatCurrency(toUsdEquivalent(parsedAmount, 'VES', exchangeRate), 'USD')} ref.
                </span>
              )}
            </div>
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg font-bold text-slate-400">
                {methodMeta.symbol}
              </span>
              <input
                id="mov-amount"
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={amountRaw}
                onChange={(e) => {
                  const val = e.target.value;
                  if (/^[0-9]*[.,]?[0-9]{0,2}$/.test(val)) {
                    setAmountRaw(val);
                  }
                }}
                autoFocus
                className={`w-full rounded-xl border border-[#E2E8F0] bg-white py-3.5 pr-4 text-2xl font-bold tracking-tight text-slate-900 tabular-nums transition-colors placeholder:text-slate-300 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10 ${
                  methodMeta.currency === 'VES' ? 'pl-13' : 'pl-10'
                }`}
              />
            </div>
          </div>

          {/* Category + manage trigger */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="mov-category"
                className="text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Categoría
              </label>
              {canEditCategories && (
                <button
                  type="button"
                  onClick={onOpenCategoryManager}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#00B19D] hover:text-[#008575]"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  Editar catálogo
                </button>
              )}
            </div>
            <select
              id="mov-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 transition-colors focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
            >
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Third party & Reference */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="mov-third-party"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                {isIn ? 'Tercero (Entrega)' : 'Tercero (Recibe)'} *
              </label>
              <input
                id="mov-third-party"
                type="text"
                placeholder={isIn ? 'Ej. Cliente Mostrador' : 'Ej. Distribuidora Andina'}
                value={thirdParty}
                onChange={(e) => setThirdParty(e.target.value)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
              />
            </div>

            <div>
              <label
                htmlFor="mov-reference"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Referencia <span className="font-normal text-slate-400">(opcional)</span>
              </label>
              <input
                id="mov-reference"
                type="text"
                placeholder="FAC-1104, Zelle..."
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
              />
            </div>
          </div>

          {/* Note */}
          <div>
            <label
              htmlFor="mov-note"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Nota / Motivo
            </label>
            <textarea
              id="mov-note"
              rows={2}
              placeholder="Detalle breve del concepto para auditoría..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full resize-none rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
            />
          </div>

          {/* Receipt attachment: Cámara, Galería nativa (Photo Picker) o PDF */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Comprobante <span className="font-normal text-slate-400">(opcional · imagen o PDF)</span>
            </label>

            {/* Inputs separados para que móvil abra Fotos/Cámara nativos en lugar del explorador de archivos */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />

            {attachment && attachmentName ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#99E0D7] bg-[#E6F7F5]/60 px-3.5 py-2.5 text-xs">
                <div className="min-w-0 flex items-center gap-2">
                  <Paperclip className="h-4 w-4 shrink-0 text-[#00B19D]" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">{attachmentName}</p>
                    <p className="text-[11px] text-[#008575]">
                      {attachment.wasCompressed
                        ? `Comprimida: ${formatFileSize(attachment.originalSize)} → ${formatFileSize(attachment.finalSize)}`
                        : `PDF listo: ${formatFileSize(attachment.finalSize)}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttachment(null);
                    setAttachmentName(null);
                    resetFileInputs();
                  }}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-rose-600"
                  aria-label="Quitar comprobante"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : preparingFile ? (
              <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#99E0D7] bg-[#E6F7F5]/40 px-4 py-3 text-xs font-semibold text-[#008575]">
                <Loader2 className="h-4 w-4 animate-spin text-[#00B19D]" />
                Comprimiendo imagen...
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-2 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#00B19D] hover:bg-[#E6F7F5]/50 hover:text-[#008575]"
                >
                  <Camera className="h-4 w-4 text-[#00B19D]" />
                  Cámara
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-2 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#00B19D] hover:bg-[#E6F7F5]/50 hover:text-[#008575]"
                >
                  <ImageIcon className="h-4 w-4 text-[#00B19D]" />
                  Fotos
                </button>

                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-2 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#00B19D] hover:bg-[#E6F7F5]/50 hover:text-[#008575]"
                >
                  <FileText className="h-4 w-4 text-rose-500" />
                  PDF
                </button>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all disabled:opacity-60 ${
                isIn
                  ? 'bg-[#00B19D] shadow-[#00B19D]/25 hover:bg-[#009B89]'
                  : 'bg-[#E11D48] shadow-rose-500/20 hover:bg-rose-700'
              }`}
            >
              <Plus className={`h-4 w-4 ${!isIn ? 'hidden' : ''}`} />
              {submitting
                ? 'Guardando...'
                : isIn
                ? 'Guardar Entrada'
                : 'Guardar Salida'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
