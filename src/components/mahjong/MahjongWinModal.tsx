import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Wand2,
  X,
} from 'lucide-react';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import {
  ALL_TILES,
  ANIMAL_TILES,
  BAO_REASONS,
  MAHJONG_WINDS,
  WIND_BY_ID,
  buildChowTiles,
  computeWinDeltas,
  createEmptyWinSelection,
  detectSelectionFromComposition,
  evaluateMahjongHand,
  formatTileLabel,
  getMahjongCatalog,
  getScoreUnitLabel,
  getSeatWind,
  hasCompositionData,
} from '../../lib/mahjong';
import type {
  MahjongAnimalTile,
  MahjongBaoReason,
  MahjongBreakdownItem,
  MahjongConfig,
  MahjongHandComposition,
  MahjongMeld,
  MahjongSeat,
  MahjongSeatIndex,
  MahjongTileCode,
  MahjongWinMethod,
  MahjongWinSelection,
  MahjongWind,
} from '../../types';

function StepperRow({
  label,
  sublabel,
  value,
  max,
  onChange,
}: {
  label: string;
  sublabel: string;
  value: number;
  max: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800/70">
      <div className="min-w-0">
        <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
          {label}
        </div>
        <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
          {sublabel}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={value <= 0}
          onClick={() => onChange(Math.max(0, value - 1))}
          aria-label={`Decrease ${label}`}
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="w-5 text-center text-xs font-black tabular-nums text-slate-900 dark:text-slate-100">
          {value}
        </span>
        <button
          type="button"
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          aria-label={`Increase ${label}`}
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-35 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

function ToggleChip({
  label,
  sublabel,
  active,
  disabled = false,
  onClick,
}: {
  label: string;
  sublabel: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded-xl border px-2.5 py-2 text-left transition disabled:opacity-40 ${
        active
          ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800'
      }`}
    >
      <div className="truncate text-xs font-bold">{label}</div>
      <div
        className={`truncate text-[10px] ${
          active ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        {sublabel}
      </div>
    </button>
  );
}

export function MahjongWinModal({
  seats,
  roundNumber,
  tableWind,
  dealerSeat,
  config,
  onSave,
  onClose,
}: {
  seats: readonly MahjongSeat[];
  roundNumber: number;
  tableWind: MahjongWind;
  dealerSeat: MahjongSeatIndex;
  config: MahjongConfig;
  onSave: (payload: {
    winnerSeat: MahjongSeatIndex;
    winMethod: MahjongWinMethod;
    shooterSeat: MahjongSeatIndex | null;
    baoSeat: MahjongSeatIndex | null;
    baoReason: MahjongBaoReason | null;
    selection: MahjongWinSelection;
    composition: MahjongHandComposition | null;
    breakdown: MahjongBreakdownItem[];
    primaryHandName: string;
    calculatedScore: number;
    effectiveScore: number;
    overrideScore: number | null;
    overrideNote: string | null;
    basePoints: number;
    deltas: [number, number, number, number];
  }) => Promise<void>;
  onClose: () => void;
}) {
  const isSg = config.variant === 'singapore';
  const unit = getScoreUnitLabel(config.variant);
  const catalog = useMemo(() => getMahjongCatalog(config.variant), [config.variant]);
  const baseHands = useMemo(
    () => catalog.filter((p) => p.category === 'base'),
    [catalog]
  );
  const limitHands = useMemo(
    () => catalog.filter((p) => p.category === 'limit'),
    [catalog]
  );
  const halfFlushDef = catalog.find((p) => p.id === 'halfColour');
  const fullFlushDef = catalog.find((p) => p.id === 'fullColour');

  const orderedSeats = useMemo(
    () => [...seats].sort((a, b) => a.seatIndex - b.seatIndex),
    [seats]
  );

  const [winnerSeat, setWinnerSeat] = useState<MahjongSeatIndex>(dealerSeat);
  const [winMethod, setWinMethod] = useState<MahjongWinMethod>('discard');
  const [shooterSeat, setShooterSeat] = useState<MahjongSeatIndex>(
    ((dealerSeat + 1) % 4) as MahjongSeatIndex
  );
  const [baoReason, setBaoReason] = useState<MahjongBaoReason>('toCap');
  const [selection, setSelection] = useState<MahjongWinSelection>(() =>
    createEmptyWinSelection(config.variant)
  );

  // Optional Tile & Flower Composition state
  const [showComposition, setShowComposition] = useState(false);
  const [melds, setMelds] = useState<MahjongMeld[]>([]);
  const [pairTile, setPairTile] = useState<MahjongTileCode | null>(null);
  const [flowers, setFlowers] = useState<number[]>([]);
  const [seasons, setSeasons] = useState<number[]>([]);
  const [animals, setAnimals] = useState<MahjongAnimalTile[]>([]);
  const [builderAction, setBuilderAction] = useState<'chow' | 'pong' | 'kong' | 'pair'>('pong');
  const [tileGroupTab, setTileGroupTab] = useState<'m' | 'p' | 's' | 'honour'>('m');
  const [detectMsg, setDetectMsg] = useState<string | null>(null);

  // Optional Final Score Override
  const [useOverride, setUseOverride] = useState(false);
  const [overrideScore, setOverrideScore] = useState<number>(config.minScore || 1);
  const [overrideNote, setOverrideNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { ref: dialogRef, dialogProps } = useDialogA11y(onClose, {
    disableClose: saving,
  });

  const winnerSeatWind = getSeatWind(winnerSeat, dealerSeat);
  const winnerWindMeta = WIND_BY_ID[winnerSeatWind];
  const tableWindMeta = WIND_BY_ID[tableWind];
  const isDoubleWind = winnerSeatWind === tableWind;

  const evaluation = useMemo(
    () =>
      evaluateMahjongHand(selection, config, {
        winMethod,
        winnerSeatWind,
        tableWind,
      }),
    [selection, config, winMethod, winnerSeatWind, tableWind]
  );

  const finalEffectiveScore = useOverride
    ? Math.max(0, Math.min(config.maxCap, overrideScore))
    : evaluation.effectiveScore;

  const payoutPreview = useMemo(() => {
    try {
      return computeWinDeltas({
        winnerSeat,
        winMethod,
        shooterSeat: winMethod === 'discard' ? shooterSeat : null,
        baoSeat: winMethod === 'bao' ? shooterSeat : null,
        effectiveScore: finalEffectiveScore,
        config,
      });
    } catch {
      return null;
    }
  }, [winnerSeat, winMethod, shooterSeat, finalEffectiveScore, config]);

  const composition: MahjongHandComposition = useMemo(
    () => ({
      melds,
      pair: pairTile,
      flowers,
      seasons,
      ...(isSg ? { animals } : {}),
    }),
    [melds, pairTile, flowers, seasons, animals, isSg]
  );

  const filteredPickerTiles = useMemo(
    () =>
      ALL_TILES.filter((t) =>
        tileGroupTab === 'honour'
          ? t.suit === 'w' || t.suit === 'd'
          : t.suit === tileGroupTab
      ),
    [tileGroupTab]
  );

  function updateSel(patch: Partial<MahjongWinSelection>) {
    setSelection((prev) => ({ ...prev, ...patch }));
  }

  function handleSelectWinner(nextSeat: MahjongSeatIndex) {
    setWinnerSeat(nextSeat);
    if (shooterSeat === nextSeat) {
      setShooterSeat(((nextSeat + 1) % 4) as MahjongSeatIndex);
    }
  }

  function handleTapTile(code: MahjongTileCode) {
    setDetectMsg(null);
    if (builderAction === 'pair') {
      setPairTile(code);
      return;
    }
    if (melds.length >= 4) {
      setDetectMsg('Already have 4 melds — remove one to replace.');
      return;
    }
    if (builderAction === 'chow') {
      const chowTiles = buildChowTiles(code);
      if (!chowTiles) {
        setDetectMsg('Chows must start on numbered tiles 1–7.');
        return;
      }
      setMelds((prev) => [...prev, { kind: 'chow', tiles: chowTiles }]);
    } else if (builderAction === 'pong') {
      setMelds((prev) => [...prev, { kind: 'pong', tiles: [code, code, code] }]);
    } else {
      setMelds((prev) => [
        ...prev,
        { kind: 'kong', tiles: [code, code, code, code] },
      ]);
    }
  }

  function handleAutoDetect() {
    const res = detectSelectionFromComposition(composition, {
      variant: config.variant,
      winnerSeatWind,
      tableWind,
      selfDraw: winMethod === 'self_draw',
      concealedHand: selection.concealedHand,
    });
    if (res.problems.length > 0) {
      setDetectMsg(res.problems[0]);
      return;
    }
    setSelection((prev) => ({
      ...res.selection,
      kongWin: prev.kongWin,
      lastTile: prev.lastTile,
      robKong: prev.robKong,
    }));
    setDetectMsg(
      res.notes.length > 0
        ? `Auto-detected hand! ${res.notes[0]}`
        : 'Auto-detected hand and bonuses from your tiles & flowers.'
    );
  }

  async function handleSubmit() {
    setError(null);
    if (!useOverride && !evaluation.valid) {
      setError(evaluation.errors[0] || 'Hand does not meet minimum scoring rules.');
      return;
    }
    if (!payoutPreview) {
      setError('Select a valid discarder / responsible player.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        winnerSeat,
        winMethod,
        shooterSeat: winMethod === 'discard' ? shooterSeat : null,
        baoSeat: winMethod === 'bao' ? shooterSeat : null,
        baoReason: winMethod === 'bao' ? baoReason : null,
        selection,
        composition: hasCompositionData(composition) ? composition : null,
        breakdown: evaluation.breakdown,
        primaryHandName: evaluation.primaryHandName,
        calculatedScore: evaluation.calculatedScore,
        effectiveScore: finalEffectiveScore,
        overrideScore: useOverride ? finalEffectiveScore : null,
        overrideNote: useOverride && overrideNote.trim() ? overrideNote.trim() : null,
        basePoints: payoutPreview.basePoints,
        deltas: payoutPreview.deltas,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save win.');
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 px-0 pb-0 pt-[env(safe-area-inset-top)] sm:items-center sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))] dark:bg-black/75">
      <div
        aria-label="Record winning hand"
        ref={dialogRef}
        {...dialogProps}
        className="flex max-h-[94vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 className="flex items-center gap-1.5 text-base font-black text-slate-900 dark:text-slate-100">
              <Trophy className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Record Win (胡) · R{roundNumber}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Table Wind: {tableWindMeta.label} ({tableWindMeta.zh}) ·{' '}
              {isSg ? 'Singapore Tai' : 'Hong Kong Fan'} ·{' '}
              {config.minScore === 0
                ? 'Chicken Hand Allowed'
                : `Min ${config.minScore} ${unit}`}{' '}
              · Cap {config.maxCap}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close record win"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* 1. Winner & Win Method */}
          <div className="space-y-2.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              1. Winner &amp; Win Method
            </label>
            <div className="grid grid-cols-2 gap-2">
              {orderedSeats.map((s) => {
                const sw = WIND_BY_ID[getSeatWind(s.seatIndex, dealerSeat)];
                const active = winnerSeat === s.seatIndex;
                return (
                  <button
                    key={s.seatIndex}
                    type="button"
                    onClick={() => handleSelectWinner(s.seatIndex)}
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
                      {sw.zh} {sw.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'discard', label: isSg ? 'Discard (点炮)' : 'Discard (出銃)' },
                  { id: 'self_draw', label: 'Self-Draw (自摸)' },
                  { id: 'bao', label: 'Pay-All (包赔)' },
                ] as { id: MahjongWinMethod; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setWinMethod(m.id)}
                  className={`min-h-[36px] rounded-lg px-1.5 text-[11px] font-bold transition ${
                    winMethod === m.id
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {(winMethod === 'discard' || winMethod === 'bao') && (
              <div className="space-y-2 rounded-xl border border-rose-200/80 bg-rose-50/50 p-2.5 dark:border-rose-900/60 dark:bg-rose-950/25">
                <div className="text-[11px] font-bold text-rose-800 dark:text-rose-300">
                  {winMethod === 'discard'
                    ? 'Who discarded the winning tile?'
                    : 'Responsible player (pays all):'}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {orderedSeats
                    .filter((s) => s.seatIndex !== winnerSeat)
                    .map((s) => (
                      <button
                        key={s.seatIndex}
                        type="button"
                        onClick={() => setShooterSeat(s.seatIndex)}
                        className={`min-h-[36px] truncate rounded-lg border px-2 text-xs font-bold transition ${
                          shooterSeat === s.seatIndex
                            ? 'border-rose-600 bg-rose-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {s.displayName}
                      </button>
                    ))}
                </div>
                {winMethod === 'bao' && (
                  <select
                    aria-label="Pay-all reason"
                    value={baoReason}
                    onChange={(e) => setBaoReason(e.target.value as MahjongBaoReason)}
                    className="h-9 w-full rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {BAO_REASONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label} ({r.zh})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {/* 2. Winning Hand Dropdown & Suit */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <label
              htmlFor="mj-winning-hand-select"
              className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              2. Winning Hand
            </label>
            <select
              id="mj-winning-hand-select"
              value={selection.primaryHandId}
              onChange={(e) => {
                const nextId = e.target.value;
                const isLimit = limitHands.some((p) => p.id === nextId);
                updateSel({
                  primaryHandId: nextId,
                  ...(isLimit ? { suitId: 'none' } : {}),
                });
              }}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <optgroup label="Standard / Base Hands">
                {baseHands.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.zh}) — +{p.value}
                    {p.selfDrawValue ? ` / +${p.selfDrawValue} Zimo` : ''} {unit}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Limit / Special Hands">
                {limitHands.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.zh}) — {p.value} {unit}
                  </option>
                ))}
              </optgroup>
            </select>

            {/* Suit / Flush stacking */}
            {!evaluation.primaryIsLimit && (
              <div>
                <div className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Suit / Flush Bonus (Stacks with Base Hand)
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'none', label: 'Mixed', sub: '+0' },
                      {
                        id: 'halfColour',
                        label: 'Half Flush',
                        sub: `混一色 +${halfFlushDef?.value ?? 2}`,
                      },
                      {
                        id: 'fullColour',
                        label: 'Full Flush',
                        sub: `清一色 +${fullFlushDef?.value ?? 4}`,
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateSel({ suitId: opt.id })}
                      className={`rounded-xl border px-2 py-1.5 text-center transition ${
                        selection.suitId === opt.id
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div
                        className={`text-[10px] ${
                          selection.suitId === opt.id
                            ? 'text-emerald-100'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {opt.sub}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 3. Additional Bonuses (Dragons, Winds, Flowers, Circumstances) */}
          <div className="space-y-2.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              3. Additional Bonuses (Honors, Winds &amp; Flowers)
            </label>

            <div className="space-y-2">
              <StepperRow
                label="Dragon Pong / Kong (箭刻)"
                sublabel={`Red 中 / Green 發 / White 白 (+1 ${unit} each)`}
                value={selection.dragonPongs}
                max={3}
                onChange={(v) => updateSel({ dragonPongs: v })}
              />

              <div className="grid grid-cols-2 gap-2">
                <ToggleChip
                  label={`Seat Wind (${winnerWindMeta.label} ${winnerWindMeta.zh})`}
                  sublabel={`门风刻 · +1 ${unit}`}
                  active={selection.seatWindPong}
                  onClick={() =>
                    updateSel({ seatWindPong: !selection.seatWindPong })
                  }
                />
                <ToggleChip
                  label={`Table Wind (${tableWindMeta.label} ${tableWindMeta.zh})`}
                  sublabel={
                    isDoubleWind
                      ? `Double Wind · ${config.doubleWindMode === '2x' ? '+2' : '+1'} total`
                      : `圈风刻 · +1 ${unit}`
                  }
                  active={selection.roundWindPong}
                  onClick={() =>
                    updateSel({ roundWindPong: !selection.roundWindPong })
                  }
                />
                <ToggleChip
                  label={`Seat Flower (${winnerWindMeta.flowerZh} #${winnerWindMeta.flowerNum})`}
                  sublabel={`正花 · +1 ${unit}`}
                  active={selection.seatFlower}
                  onClick={() =>
                    updateSel({
                      seatFlower: !selection.seatFlower,
                      noFlowers: false,
                    })
                  }
                />
                <ToggleChip
                  label={`Seat Season (${winnerWindMeta.seasonZh} #${winnerWindMeta.flowerNum})`}
                  sublabel={`正季 · +1 ${unit}`}
                  active={selection.seatSeason}
                  onClick={() =>
                    updateSel({
                      seatSeason: !selection.seatSeason,
                      noFlowers: false,
                    })
                  }
                />
                <ToggleChip
                  label="Concealed Hand (门清)"
                  sublabel={`No claimed melds · +1 ${unit}`}
                  active={selection.concealedHand}
                  onClick={() =>
                    updateSel({ concealedHand: !selection.concealedHand })
                  }
                />
                {!isSg ? (
                  <ToggleChip
                    label="No Flowers (無花)"
                    sublabel="Zero flowers/seasons · +1 Fan"
                    active={selection.noFlowers}
                    onClick={() =>
                      updateSel({
                        noFlowers: !selection.noFlowers,
                        seatFlower: false,
                        seatSeason: false,
                        flowerSets: 0,
                      })
                    }
                  />
                ) : (
                  <ToggleChip
                    label="Pure Straight (一条龙)"
                    sublabel="1-2-3, 4-5-6, 7-8-9 · +2 Tai"
                    active={selection.pureStraight}
                    onClick={() =>
                      updateSel({ pureStraight: !selection.pureStraight })
                    }
                  />
                )}
              </div>

              <StepperRow
                label="Complete 4-Flower / Season Set (一堂花)"
                sublabel={isSg ? '+1 Tai per full set (max 2)' : '+2 Fan per full set (max 2)'}
                value={selection.flowerSets}
                max={2}
                onChange={(v) =>
                  updateSel({
                    flowerSets: v,
                    ...(v > 0 ? { noFlowers: false } : {}),
                  })
                }
              />

              {isSg && (
                <>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <StepperRow
                      label="Animal Bonus Tile"
                      sublabel="动物花牌 · +1 Tai each"
                      value={selection.animals}
                      max={4}
                      onChange={(v) => updateSel({ animals: v })}
                    />
                    <StepperRow
                      label="Matched Animal Pair"
                      sublabel="猫鼠 / 鸡蜈蚣 · +2 Tai"
                      value={selection.animalPairs}
                      max={2}
                      onChange={(v) => updateSel({ animalPairs: v })}
                    />
                  </div>
                  <StepperRow
                    label="Kong in Hand (杠牌)"
                    sublabel="+1 Tai per exposed/concealed kong"
                    value={selection.kongsInHand}
                    max={4}
                    onChange={(v) => updateSel({ kongsInHand: v })}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <ToggleChip
                      label="Small 3 Dragons (小三元)"
                      sublabel="+1 Tai on top of dragon pongs"
                      active={selection.smallDragons}
                      onClick={() =>
                        updateSel({ smallDragons: !selection.smallDragons })
                      }
                    />
                    <ToggleChip
                      label="Small 4 Winds (小四喜)"
                      sublabel="+2 Tai on top of wind pongs"
                      active={selection.smallWinds}
                      onClick={() =>
                        updateSel({ smallWinds: !selection.smallWinds })
                      }
                    />
                  </div>
                </>
              )}

              {/* Special Win Circumstances */}
              <div className="grid grid-cols-3 gap-1.5">
                <ToggleChip
                  label="Kong Win"
                  sublabel="杠上开花 +1"
                  active={selection.kongWin}
                  onClick={() => updateSel({ kongWin: !selection.kongWin })}
                />
                <ToggleChip
                  label="Last Tile"
                  sublabel="海底捞月 +1"
                  active={selection.lastTile}
                  onClick={() => updateSel({ lastTile: !selection.lastTile })}
                />
                <ToggleChip
                  label="Rob Kong"
                  sublabel="抢杠 +1"
                  active={selection.robKong}
                  onClick={() => updateSel({ robKong: !selection.robKong })}
                />
              </div>
            </div>
          </div>

          {/* 4. Optional Tile & Flower Composition Accordion */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <button
              type="button"
              onClick={() => setShowComposition((prev) => !prev)}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <div>
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Tile &amp; Flower Composition (Optional)
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {hasCompositionData(composition)
                    ? `${melds.length} melds${pairTile ? ' + pair' : ''} · ${
                        flowers.length + seasons.length
                      } flowers/seasons${
                        isSg && animals.length > 0 ? ` · ${animals.length} animals` : ''
                      }`
                    : 'Expand to record exact tiles & flowers or auto-detect hand'}
                </div>
              </div>
              {showComposition ? (
                <ChevronUp className="h-4 w-4 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" />
              )}
            </button>

            {showComposition && (
              <div className="mt-3 space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-700/80">
                {/* Current Built Hand */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    <span>Melds ({melds.length}/4) &amp; Pair</span>
                    {(melds.length > 0 || pairTile) && (
                      <button
                        type="button"
                        onClick={() => {
                          setMelds([]);
                          setPairTile(null);
                          setDetectMsg(null);
                        }}
                        className="text-[10px] font-semibold text-rose-600 hover:underline dark:text-rose-400"
                      >
                        Clear tiles
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {melds.map((m, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[11px] font-extrabold text-slate-900 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <span className="text-[9px] uppercase text-emerald-700 dark:text-emerald-400">
                          {m.kind}
                        </span>
                        <span>{m.tiles.map(formatTileLabel).join(' ')}</span>
                        <button
                          type="button"
                          aria-label="Remove meld"
                          onClick={() =>
                            setMelds((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="ml-0.5 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    {pairTile && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-extrabold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                        <span className="text-[9px] uppercase">Pair</span>
                        <span>
                          {formatTileLabel(pairTile)} {formatTileLabel(pairTile)}
                        </span>
                        <button
                          type="button"
                          aria-label="Remove pair"
                          onClick={() => setPairTile(null)}
                          className="ml-0.5 text-amber-600 hover:text-rose-600"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
                    {melds.length === 0 && !pairTile && (
                      <span className="text-[11px] italic text-slate-400">
                        Tap a meld type and tile below to add
                      </span>
                    )}
                  </div>
                </div>

                {/* Add Meld / Pair Controls */}
                <div className="space-y-2">
                  <div className="grid grid-cols-4 gap-1 rounded-xl bg-white p-1 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
                    {(
                      [
                        { id: 'chow', label: '+ Chow' },
                        { id: 'pong', label: '+ Pong' },
                        { id: 'kong', label: '+ Kong' },
                        { id: 'pair', label: 'Set Pair' },
                      ] as const
                    ).map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setBuilderAction(a.id)}
                        className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                          builderAction === a.id
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { id: 'm', label: '万 Wan' },
                        { id: 'p', label: '筒 Dot' },
                        { id: 's', label: '索 Bam' },
                        { id: 'honour', label: '风/箭' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTileGroupTab(tab.id)}
                        className={`rounded-lg border py-1 text-[11px] font-bold transition ${
                          tileGroupTab === tab.id
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                            : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-9">
                    {filteredPickerTiles.map((t) => {
                      const disabledChow =
                        builderAction === 'chow' && (t.isHonour || t.rank > 7);
                      return (
                        <button
                          key={t.code}
                          type="button"
                          disabled={disabledChow}
                          onClick={() => handleTapTile(t.code)}
                          className="flex min-h-[36px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-extrabold text-slate-900 hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-emerald-600"
                        >
                          <span>{t.zh}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Flowers, Seasons & Animals */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Flowers &amp; Seasons
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {MAHJONG_WINDS.map((w) => {
                      const activeF = flowers.includes(w.flowerNum);
                      return (
                        <button
                          key={`f-${w.flowerNum}`}
                          type="button"
                          onClick={() =>
                            setFlowers((prev) =>
                              prev.includes(w.flowerNum)
                                ? prev.filter((x) => x !== w.flowerNum)
                                : [...prev, w.flowerNum].sort()
                            )
                          }
                          className={`rounded-lg border py-1.5 text-[11px] font-bold transition ${
                            activeF
                              ? 'border-rose-500 bg-rose-500 text-white'
                              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          {w.flowerZh} #{w.flowerNum}
                        </button>
                      );
                    })}
                    {MAHJONG_WINDS.map((w) => {
                      const activeS = seasons.includes(w.flowerNum);
                      return (
                        <button
                          key={`s-${w.flowerNum}`}
                          type="button"
                          onClick={() =>
                            setSeasons((prev) =>
                              prev.includes(w.flowerNum)
                                ? prev.filter((x) => x !== w.flowerNum)
                                : [...prev, w.flowerNum].sort()
                            )
                          }
                          className={`rounded-lg border py-1.5 text-[11px] font-bold transition ${
                            activeS
                              ? 'border-sky-600 bg-sky-600 text-white'
                              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          {w.seasonZh} #{w.flowerNum}
                        </button>
                      );
                    })}
                  </div>

                  {isSg && (
                    <>
                      <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Animals (SG)
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {ANIMAL_TILES.map((a) => {
                          const active = animals.includes(a.id);
                          return (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() =>
                                setAnimals((prev) =>
                                  prev.includes(a.id)
                                    ? prev.filter((x) => x !== a.id)
                                    : [...prev, a.id]
                                )
                              }
                              className={`rounded-lg border py-1.5 text-[11px] font-bold transition ${
                                active
                                  ? 'border-amber-500 bg-amber-500 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                              }`}
                            >
                              {a.zh} {a.label}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!hasCompositionData(composition)}
                  onClick={handleAutoDetect}
                  className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Auto-Detect Hand &amp; Bonuses from Tiles
                </button>

                {detectMsg && (
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {detectMsg}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 5. Live Breakdown & Payout Preview */}
          <div className="space-y-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/35">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                Score Summary
              </span>
              <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-xs font-black text-white">
                {finalEffectiveScore} {unit}
                {evaluation.capped && !useOverride
                  ? ` (Capped from ${evaluation.calculatedScore})`
                  : ''}
                {useOverride ? ' (Override)' : ''}
              </span>
            </div>

            {evaluation.breakdown.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {evaluation.breakdown.map((b, idx) => (
                  <span
                    key={`${b.id}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-slate-800 ring-1 ring-emerald-200/80 dark:bg-slate-900 dark:text-slate-200 dark:ring-emerald-800/70"
                  >
                    <span>{b.label}</span>
                    <span className="text-emerald-700 dark:text-emerald-400">
                      +{b.value}
                    </span>
                  </span>
                ))}
              </div>
            )}

            {/* Final Score Override */}
            <div className="border-t border-emerald-200/70 pt-2 dark:border-emerald-800/60">
              <label className="flex items-center gap-2 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={useOverride}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseOverride(checked);
                    if (checked) {
                      setOverrideScore(
                        Math.max(config.minScore, evaluation.effectiveScore)
                      );
                    }
                  }}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                />
                Manual Final {unit} Override
              </label>
              {useOverride && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setOverrideScore((s) => Math.max(0, s - 1))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-12 text-center text-sm font-black text-slate-900 dark:text-slate-100">
                      {overrideScore} {unit}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setOverrideScore((s) => Math.min(config.maxCap, s + 1))
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Reason (optional)"
                    value={overrideNote}
                    onChange={(e) => setOverrideNote(e.target.value)}
                    className="h-8 min-w-[140px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>

            {!useOverride && evaluation.errors.length > 0 && (
              <div className="rounded-xl bg-rose-50 px-2.5 py-2 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                {evaluation.errors[0]}
              </div>
            )}

            {payoutPreview && (
              <div className="space-y-1.5 border-t border-emerald-200/70 pt-2 dark:border-emerald-800/60">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  <span>Base Unit: {payoutPreview.basePoints} pts</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    Zero-Sum ✓
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {orderedSeats.map((s) => {
                    const d = payoutPreview.deltas[s.seatIndex];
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
          </div>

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
              className="min-h-[48px] flex-1 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || (!useOverride && !evaluation.valid) || !payoutPreview}
              onClick={handleSubmit}
              className="flex min-h-[48px] flex-[2] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <Trophy className="h-4 w-4" />
              {saving ? 'Saving Win...' : 'Save Winning Hand'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
