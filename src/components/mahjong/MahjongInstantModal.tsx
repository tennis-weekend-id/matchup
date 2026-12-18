import { useMemo, useState } from 'react';
import { X, Zap } from 'lucide-react';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import {
  INSTANT_KIND_META,
  WIND_BY_ID,
  computeInstantDeltas,
  getSeatWind,
} from '../../lib/mahjong';
import type {
  MahjongConfig,
  MahjongInstantKind,
  MahjongSeat,
  MahjongSeatIndex,
} from '../../types';

export function MahjongInstantModal({
  seats,
  dealerSeat,
  config,
  onSave,
  onClose,
}: {
  seats: readonly MahjongSeat[];
  dealerSeat: MahjongSeatIndex;
  config: MahjongConfig;
  onSave: (payload: {
    instantKind: MahjongInstantKind;
    receiverSeat: MahjongSeatIndex;
    payerSeat: MahjongSeatIndex | null;
    fromDeal: boolean;
    unitAmount: number;
    deltas: [number, number, number, number];
  }) => Promise<void>;
  onClose: () => void;
}) {
  const [receiverSeat, setReceiverSeat] = useState<MahjongSeatIndex>(dealerSeat);
  const [kind, setKind] = useState<MahjongInstantKind>('exposedKong');
  const [fromDeal, setFromDeal] = useState(false);
  const [singlePayer, setSinglePayer] = useState(false);
  const [payerSeat, setPayerSeat] = useState<MahjongSeatIndex>(
    ((dealerSeat + 1) % 4) as MahjongSeatIndex
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { ref: dialogRef, dialogProps } = useDialogA11y(onClose, {
    disableClose: saving,
  });

  const orderedSeats = useMemo(
    () => [...seats].sort((a, b) => a.seatIndex - b.seatIndex),
    [seats]
  );

  const availableKinds = useMemo(
    () =>
      (Object.keys(INSTANT_KIND_META) as MahjongInstantKind[]).filter(
        (k) => config.variant === 'singapore' || !INSTANT_KIND_META[k].sgOnly
      ),
    [config.variant]
  );

  const kindMeta = INSTANT_KIND_META[kind];

  const effectivePayerSeat =
    kindMeta.supportsSinglePayer && singlePayer && payerSeat !== receiverSeat
      ? payerSeat
      : null;

  const preview = useMemo(() => {
    try {
      return computeInstantDeltas({
        kind,
        receiverSeat,
        payerSeat: effectivePayerSeat,
        fromDeal: kindMeta.supportsFromDeal && fromDeal,
        config,
      });
    } catch {
      return null;
    }
  }, [kind, receiverSeat, effectivePayerSeat, kindMeta.supportsFromDeal, fromDeal, config]);

  function handleSelectReceiver(nextSeat: MahjongSeatIndex) {
    setReceiverSeat(nextSeat);
    if (payerSeat === nextSeat) {
      setPayerSeat(((nextSeat + 1) % 4) as MahjongSeatIndex);
    }
  }

  async function handleSubmit() {
    if (!preview) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({
        instantKind: kind,
        receiverSeat,
        payerSeat: effectivePayerSeat,
        fromDeal: kindMeta.supportsFromDeal && fromDeal,
        unitAmount: preview.unitAmount,
        deltas: preview.deltas,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to record instant payout.'
      );
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 px-0 pb-0 pt-[env(safe-area-inset-top)] sm:items-center sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))] dark:bg-black/75">
      <div
        aria-label="Record instant payout"
        ref={dialogRef}
        {...dialogProps}
        className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="flex items-center gap-1.5 text-base font-black text-slate-900 dark:text-slate-100">
              <Zap className="h-4 w-4 text-amber-500" />
              Instant Payout (杠 / 花)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Settles immediately without changing the round or dealer
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close instant payout"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Receiver */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Player Receiving Payout
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {orderedSeats.map((s) => {
                const sw = WIND_BY_ID[getSeatWind(s.seatIndex, dealerSeat)];
                const active = receiverSeat === s.seatIndex;
                return (
                  <button
                    key={s.seatIndex}
                    type="button"
                    onClick={() => handleSelectReceiver(s.seatIndex)}
                    className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                      active
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <span className="truncate">{s.displayName}</span>
                    <span
                      className={`ml-1.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                        active
                          ? 'bg-emerald-700 text-emerald-100'
                          : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-400'
                      }`}
                    >
                      {sw.zh}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payout Type */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Payout Kind
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {availableKinds.map((k) => {
                const m = INSTANT_KIND_META[k];
                const active = kind === k;
                const unit =
                  (config.instantPayouts[k] || 2) * (config.pointMultiplier || 1);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setKind(k);
                      if (!m.supportsFromDeal) setFromDeal(false);
                      if (!m.supportsSinglePayer) setSinglePayer(false);
                    }}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'border-amber-500 bg-amber-50/90 ring-1 ring-amber-500 dark:bg-amber-950/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                        {m.label}
                      </span>
                      <span className="shrink-0 text-[11px] font-black text-amber-700 dark:text-amber-400">
                        +{unit * 3}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                      {m.zh} · {unit}/opp
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Held from deal (x2) */}
          {kindMeta.supportsFromDeal && (
            <label className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5 text-xs font-bold text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              <input
                type="checkbox"
                checked={fromDeal}
                onChange={(e) => setFromDeal(e.target.checked)}
                className="h-4 w-4 rounded border-amber-400 text-amber-600"
              />
              Held from initial deal (起手) — Double payout (×2)
            </label>
          )}

          {/* Optional single-payer for Exposed Kong */}
          {kindMeta.supportsSinglePayer && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={singlePayer}
                  onChange={(e) => setSinglePayer(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                />
                Discarder pays full Kong alone (包杠)
              </label>
              {singlePayer && (
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  {orderedSeats
                    .filter((s) => s.seatIndex !== receiverSeat)
                    .map((s) => (
                      <button
                        key={s.seatIndex}
                        type="button"
                        onClick={() => setPayerSeat(s.seatIndex)}
                        className={`min-h-[36px] truncate rounded-lg border px-2 text-xs font-bold transition ${
                          payerSeat === s.seatIndex
                            ? 'border-rose-600 bg-rose-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {s.displayName}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Live Zero-Sum Preview */}
          {preview && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <span>Settlement Preview</span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  Zero-Sum ✓
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {orderedSeats.map((s) => {
                  const d = preview.deltas[s.seatIndex];
                  return (
                    <div
                      key={s.seatIndex}
                      className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs dark:bg-slate-900"
                    >
                      <span className="truncate font-semibold text-slate-700 dark:text-slate-300">
                        {s.displayName}
                      </span>
                      <span
                        className={`font-black tabular-nums ${
                          d > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : d < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {d > 0 ? `+${d}` : d}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex gap-2 pb-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[46px] flex-1 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !preview}
              onClick={handleSubmit}
              className="flex min-h-[46px] flex-[2] items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-amber-600 disabled:opacity-50"
            >
              <Zap className="h-4 w-4" />
              {saving ? 'Recording...' : 'Record Payout'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
