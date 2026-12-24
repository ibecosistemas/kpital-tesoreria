import { Check, Pencil, Plus, Tag, X } from 'lucide-react';
import { useState } from 'react';
import type { Category, MovementType } from '../../types/cash';

interface CategoryManagerModalProps {
  open: boolean;
  categories: Category[];
  onClose: () => void;
  onCreateCategory: (name: string, suggestedType?: MovementType) => Promise<void>;
  onUpdateCategory: (
    id: string,
    patch: Partial<Pick<Category, 'name' | 'isActive' | 'suggestedType'>>
  ) => Promise<void>;
}

export function CategoryManagerModal({
  open,
  categories,
  onClose,
  onCreateCategory,
  onUpdateCategory,
}: CategoryManagerModalProps) {
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<MovementType | ''>('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newName.trim().length < 2) {
      setError('Escribe un nombre de al menos 2 caracteres.');
      return;
    }
    setBusy(true);
    try {
      await onCreateCategory(newName.trim(), newType || undefined);
      setNewName('');
      setNewType('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear categoría.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRename = async (id: string) => {
    setError(null);
    if (editDraft.trim().length < 2) {
      setError('El nombre debe tener al menos 2 caracteres.');
      return;
    }
    setBusy(true);
    try {
      await onUpdateCategory(id, { name: editDraft.trim() });
      setEditingId(null);
      setEditDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al actualizar.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (category: Category) => {
    setError(null);
    setBusy(true);
    try {
      const activeCount = categories.filter((c) => c.isActive).length;
      if (category.isActive && activeCount <= 1) {
        setError('Debe permanecer al menos una categoría activa.');
        return;
      }
      await onUpdateCategory(category.id, { isActive: !category.isActive });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cambiar estado.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cat-manager-title"
    >
      <div className="animate-modal-in flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E6F7F5] text-[#00B19D]">
              <Tag className="h-4 w-4" />
            </div>
            <div>
              <h2 id="cat-manager-title" className="text-base font-bold text-slate-900">
                Catálogo de Categorías
              </h2>
              <p className="text-xs text-slate-500">
                Lista plana editable (no se borran para proteger historial)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-4 space-y-4">
          <form onSubmit={handleAdd} className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Nueva categoría (ej. Comisiones)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="flex-1 rounded-xl border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#00B19D] focus:outline-none focus:ring-4 focus:ring-[#00B19D]/10"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-xl bg-[#00B19D] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#009B89] disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                Agregar
              </button>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Sugerida para:</span>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as MovementType | '')}
                className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:border-[#00B19D] focus:outline-none"
              >
                <option value="">Ambas</option>
                <option value="ENTRADA">Entradas</option>
                <option value="SALIDA">Salidas</option>
              </select>
            </div>
          </form>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <ul className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
            {categories.map((cat) => {
              const isEditing = editingId === cat.id;
              return (
                <li
                  key={cat.id}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${
                    !cat.isActive ? 'bg-slate-50/70 opacity-65' : ''
                  }`}
                >
                  {isEditing ? (
                    <div className="flex flex-1 items-center gap-1.5">
                      <input
                        type="text"
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveRename(cat.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        className="flex-1 rounded-lg border border-[#00B19D] px-2.5 py-1 text-sm focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRename(cat.id)}
                        className="rounded-lg bg-[#00B19D] p-1.5 text-white hover:bg-[#009B89]"
                        aria-label="Guardar nombre"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                        aria-label="Cancelar"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">
                          {cat.name}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {cat.suggestedType === 'ENTRADA'
                            ? 'Sugerida: Entradas'
                            : cat.suggestedType === 'SALIDA'
                            ? 'Sugerida: Salidas'
                            : 'Entradas y Salidas'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(cat.id);
                            setEditDraft(cat.name);
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title="Renombrar"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggle(cat)}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                            cat.isActive
                              ? 'bg-[#E6F7F5] text-[#008575] hover:bg-[#d1f2ee]'
                              : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                          }`}
                        >
                          {cat.isActive ? 'Activa' : 'Inactiva'}
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex justify-end border-t border-[#E2E8F0] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
