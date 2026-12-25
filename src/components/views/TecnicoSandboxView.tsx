import {
  ArrowLeftRight,
  ClipboardCheck,
  FlaskConical,
  LayoutDashboard,
  RotateCcw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { sandboxCashService } from '../../services/sandboxCashService';
import type {
  ArqueoRecord,
  CashMovement,
  CashSummary,
  Category,
  CreateArqueoInput,
  CreateMovementInput,
  CreateTransferInput,
  MovementFilters,
  MovementType,
} from '../../types/cash';
import { ArqueoReceiptModal } from '../arqueo/ArqueoReceiptModal';
import { MovementDetailModal } from '../movements/MovementDetailModal';
import { MovementModal } from '../movements/MovementModal';
import { TransferModal } from '../movements/TransferModal';
import { VoidMovementModal } from '../movements/VoidMovementModal';
import { ArqueoView } from './ArqueoView';
import { DashboardView } from './DashboardView';
import { MovementsView } from './MovementsView';

type SandboxTab = 'inicio' | 'movimientos' | 'arqueo';

const DEFAULT_FILTERS: MovementFilters = {
  search: '',
  type: 'TODOS',
  method: 'TODOS',
  categoryId: 'TODAS',
  status: 'TODOS',
};

interface TecnicoSandboxViewProps {
  onNotify: (title: string, description?: string, tone?: 'success' | 'error' | 'info') => void;
}

export function TecnicoSandboxView({ onNotify }: TecnicoSandboxViewProps) {
  const [tab, setTab] = useState<SandboxTab>('inicio');
  const [summary, setSummary] = useState<CashSummary | null>(null);
  const [recent, setRecent] = useState<CashMovement[]>([]);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [filters, setFilters] = useState<MovementFilters>(DEFAULT_FILTERS);

  const [movementModal, setMovementModal] = useState<{ open: boolean; type: MovementType }>({
    open: false,
    type: 'ENTRADA',
  });
  const [transferOpen, setTransferOpen] = useState(false);
  const [selectedMovement, setSelectedMovement] = useState<CashMovement | null>(null);
  const [movementToVoid, setMovementToVoid] = useState<CashMovement | null>(null);
  const [selectedArqueo, setSelectedArqueo] = useState<ArqueoRecord | null>(null);

  const refresh = useCallback(async (currentFilters: MovementFilters = filters) => {
    const [nextSummary, nextRecent, nextMovs, nextCats] = await Promise.all([
      sandboxCashService.getSummary(),
      sandboxCashService.getRecentMovements(10),
      sandboxCashService.getMovements(currentFilters),
      sandboxCashService.getCategories(),
    ]);
    setSummary(nextSummary);
    setRecent(nextRecent);
    setMovements(nextMovs);
    setCategories(nextCats);
  }, [filters]);

  useEffect(() => {
    void refresh(DEFAULT_FILTERS);
  }, []);

  const handleReset = async () => {
    await sandboxCashService.resetSeedData();
    setFilters(DEFAULT_FILTERS);
    await refresh(DEFAULT_FILTERS);
    onNotify('Sandbox reiniciado', 'Se restauraron los datos ficticios de prueba.', 'info');
  };

  const handleCreateMovement = async (input: CreateMovementInput) => {
    await sandboxCashService.createMovement({ ...input, createdBy: 'Técnico Sandbox' });
    await refresh(filters);
    onNotify('Prueba registrada en Sandbox', 'No afectó las cuentas reales.', 'success');
  };

  const handleCreateTransfer = async (input: CreateTransferInput) => {
    await sandboxCashService.createTransfer(input);
    await refresh(filters);
    onNotify('Traslado de prueba registrado', 'Solo existe en tu navegador.', 'success');
  };

  const handleVoid = async (id: string, reason: string) => {
    await sandboxCashService.voidMovement(id, { reason, voidedBy: 'Técnico Sandbox' });
    await refresh(filters);
    onNotify('Movimiento sandbox anulado', undefined, 'info');
  };

  const handleArqueo = async (input: CreateArqueoInput): Promise<ArqueoRecord> => {
    const rec = await sandboxCashService.createArqueo(input);
    await refresh(filters);
    onNotify(`Arqueo sandbox ${rec.folio}`, 'Prueba completada sin tocar Supabase.', 'info');
    return rec;
  };

  if (!summary) return null;

  return (
    <div className="space-y-5">
      {/* Fixed Amber/Purple Warning Banner */}
      <div className="sticky top-16 z-10 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-purple-50 to-amber-50 px-5 py-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-600 text-white">
            <FlaskConical className="h-4 w-4" />
          </div>
          <p className="text-xs font-extrabold tracking-wide text-purple-900 sm:text-sm">
            MODO SANDBOX TÉCNICO — Ninguna acción aquí afecta las cuentas reales
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleReset()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-purple-200 bg-white px-3.5 py-2 text-xs font-bold text-purple-700 transition-colors hover:bg-purple-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reiniciar datos de prueba
        </button>
      </div>

      {/* Internal Sandbox tabs */}
      <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-xs">
        {(
          [
            { id: 'inicio', label: 'Inicio (Demo)', icon: LayoutDashboard },
            { id: 'movimientos', label: 'Movimientos (Demo)', icon: ArrowLeftRight },
            { id: 'arqueo', label: 'Arqueo Ciego (Demo)', icon: ClipboardCheck },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
                active
                  ? 'bg-purple-100 text-purple-800'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'inicio' && (
        <DashboardView
          summary={summary}
          recentMovements={recent}
          canViewLiveBalance={true}
          onQuickCreate={(type) => setMovementModal({ open: true, type })}
          onOpenTransfer={() => setTransferOpen(true)}
          onViewAllMovements={() => setTab('movimientos')}
          onSelectMovement={setSelectedMovement}
        />
      )}

      {tab === 'movimientos' && (
        <MovementsView
          movements={movements}
          categories={categories}
          companyName="SANDBOX PRUEBAS (FICTICIO)"
          exchangeRate={summary.exchangeRateVesPerUsd}
          filters={filters}
          canVoidMovements={true}
          canEditCategories={false}
          onChangeFilters={async (next) => {
            setFilters(next);
            const list = await sandboxCashService.getMovements(next);
            setMovements(list);
          }}
          onQuickCreate={(type) => setMovementModal({ open: true, type })}
          onOpenTransfer={() => setTransferOpen(true)}
          onSelectMovement={setSelectedMovement}
          onPreviewReceipt={() => onNotify('Sandbox', 'No se suben archivos reales al Storage.', 'info')}
          onRequestVoid={setMovementToVoid}
          onOpenCategoryManager={() => undefined}
        />
      )}

      {tab === 'arqueo' && (
        <ArqueoView
          exchangeRate={summary.exchangeRateVesPerUsd}
          activeUserName="Técnico Sandbox"
          canEditResponsible={true}
          canViewArqueoHistory={false}
          onSubmitArqueo={handleArqueo}
          onOpenReceipt={setSelectedArqueo}
          onGoToReports={() => undefined}
        />
      )}

      {/* Reused real modals wired exclusively to sandboxCashService */}
      <MovementModal
        open={movementModal.open}
        initialType={movementModal.type}
        categories={categories}
        exchangeRate={summary.exchangeRateVesPerUsd}
        canEditCategories={false}
        onClose={() => setMovementModal((prev) => ({ ...prev, open: false }))}
        onSubmit={handleCreateMovement}
        onOpenCategoryManager={() => undefined}
      />

      <TransferModal
        open={transferOpen}
        exchangeRate={summary.exchangeRateVesPerUsd}
        onClose={() => setTransferOpen(false)}
        onSubmit={handleCreateTransfer}
      />

      <MovementDetailModal
        movement={selectedMovement}
        canVoidMovements={true}
        onClose={() => setSelectedMovement(null)}
        onRequestVoid={setMovementToVoid}
        onPreviewReceipt={() => onNotify('Sandbox', 'No hay archivos reales en Sandbox.', 'info')}
      />

      <VoidMovementModal
        movement={movementToVoid}
        onClose={() => setMovementToVoid(null)}
        onConfirmVoid={handleVoid}
      />

      <ArqueoReceiptModal
        arqueo={selectedArqueo}
        companyName="SANDBOX PRUEBAS (FICTICIO)"
        cashRegisterName="Caja Sandbox Aislada"
        onClose={() => setSelectedArqueo(null)}
      />
    </div>
  );
}
