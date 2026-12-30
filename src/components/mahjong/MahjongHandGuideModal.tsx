import { useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import type { MahjongVariant } from '../../types';
import { MahjongHandGuidePanel } from './MahjongHandGuidePanel';

const GUIDE_TABS: readonly {
  id: MahjongVariant;
  label: string;
  shortLabel: string;
  unit: string;
}[] = [
  { id: 'singapore', label: 'Singapore (Tai)', shortLabel: 'SG · Tai', unit: 'Tai' },
  { id: 'hongkong', label: 'Hong Kong (Fan)', shortLabel: 'HK · Fan', unit: 'Fan' },
  { id: 'mcr', label: 'MCR (Pts)', shortLabel: 'MCR · Pts', unit: 'Pts' },
];

function MahjongHandGuideDialog({
  initialVariant,
  defaultShowIndex,
  onClose,
}: {
  initialVariant: MahjongVariant;
  defaultShowIndex: boolean;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<MahjongVariant>(initialVariant);
  const { ref: dialogRef, dialogProps } = useDialogA11y(onClose);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/75 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        {...dialogProps}
        aria-label="Mahjong Winning Hands Guide"
        className="mj-modal-in flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-emerald-400/30 bg-slate-900/98 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="shrink-0 border-b border-white/10 bg-slate-900/95 px-4 pt-4 pb-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                <BookOpen className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-black tracking-tight">
                  Mahjong Winning Hands Guide
                </h2>
                <p className="truncate text-[11px] text-slate-300">
                  Singapore, Hong Kong &amp; Chinese Official MCR reference
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close winning hands guide"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 3-Tab Bar */}
          <div
            role="tablist"
            aria-label="Mahjong variant tabs"
            className="mt-3 grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-black/35 p-1"
          >
            {GUIDE_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  id={`mj-guide-tab-${tab.id}`}
                  aria-controls={`mj-guide-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-center rounded-xl px-2 py-2 text-[11px] font-extrabold transition sm:text-xs ${
                    selected
                      ? 'bg-emerald-500 text-slate-950 shadow-xs'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="truncate sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden truncate sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          role="tabpanel"
          id={`mj-guide-panel-${activeTab}`}
          aria-labelledby={`mj-guide-tab-${activeTab}`}
          className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5"
        >
          <MahjongHandGuidePanel
            variant={activeTab}
            defaultShowIndex={defaultShowIndex}
          />
        </div>
      </div>
    </div>
  );
}

export function MahjongHandGuideModal({
  open,
  initialVariant = 'singapore',
  defaultShowIndex = false,
  onClose,
}: {
  open: boolean;
  initialVariant?: MahjongVariant;
  defaultShowIndex?: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <MahjongHandGuideDialog
      initialVariant={initialVariant}
      defaultShowIndex={defaultShowIndex}
      onClose={onClose}
    />
  );
}
