import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Info,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  MAHJONG_VARIANT_GUIDES,
  getMahjongHandGuideSections,
  type MahjongGuideBadgeTile,
  type MahjongGuideSectionId,
  type MahjongHandGuideEntry,
} from '../../lib/mahjong/handGuide';
import type { MahjongVariant } from '../../types';
import { MahjongTile } from './virtual/MahjongTile';

const BADGE_TONE_CLASSES: Record<MahjongGuideBadgeTile['tone'], string> = {
  amber:
    'border-amber-400/50 bg-amber-500/18 text-amber-100',
  rose:
    'border-rose-400/50 bg-rose-500/18 text-rose-100',
  emerald:
    'border-emerald-400/50 bg-emerald-500/18 text-emerald-100',
};

function ValuePill({ entry }: { entry: MahjongHandGuideEntry }) {
  const isLimit = entry.section === 'limit';
  const isSuit = entry.section === 'suit';
  const isHighBase = entry.section === 'base' && entry.value >= 12;

  const cls = isLimit
    ? 'border-amber-400/55 bg-amber-400/20 text-amber-200'
    : isSuit || isHighBase
    ? 'border-sky-400/45 bg-sky-500/20 text-sky-200'
    : entry.value === 0
    ? 'border-white/20 bg-white/10 text-slate-200'
    : 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200';

  return (
    <span
      className={`shrink-0 rounded-lg border px-2 py-0.5 text-[11px] font-black tabular-nums leading-tight ${cls}`}
    >
      {entry.valueLabel}
    </span>
  );
}

function HandGuideCard({
  entry,
  showIndex,
}: {
  entry: MahjongHandGuideEntry;
  showIndex: boolean;
}) {
  const hasVisuals =
    (entry.tileGroups && entry.tileGroups.length > 0) ||
    (entry.badgeTiles && entry.badgeTiles.length > 0);

  return (
    <article
      className={`rounded-2xl border p-3 transition ${
        entry.section === 'limit'
          ? 'border-amber-400/25 bg-gradient-to-br from-amber-500/[0.08] via-black/30 to-black/30'
          : 'border-white/10 bg-black/25'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h4 className="text-[13px] font-extrabold leading-snug text-white">
              {entry.name}
            </h4>
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
              {entry.zh}
            </span>
          </div>
        </div>
        <ValuePill entry={entry} />
      </div>

      <p className="mt-1.5 text-xs leading-relaxed text-slate-200/90">
        {entry.explanation}
      </p>

      {entry.tip && (
        <p className="mt-1.5 inline-flex items-start gap-1.5 rounded-xl border border-amber-400/20 bg-amber-500/10 px-2.5 py-1 text-[11px] leading-snug text-amber-100/95">
          <Info className="mt-[1px] h-3 w-3 shrink-0 text-amber-300" />
          <span>{entry.tip}</span>
        </p>
      )}

      {hasVisuals && (
        <div className="mt-2.5 rounded-xl border border-white/10 bg-slate-950/50 p-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {entry.tileGroups?.map((group, gIdx) => (
              <div
                key={gIdx}
                className="inline-flex flex-wrap items-center gap-0.5"
              >
                {group.map((code, tIdx) => (
                  <MahjongTile
                    key={`${gIdx}-${tIdx}-${code}`}
                    code={code}
                    size="xs"
                    showIndex={showIndex}
                  />
                ))}
              </div>
            ))}
            {entry.badgeTiles?.map((tile) => (
              <div
                key={tile.zh}
                className={`inline-flex flex-col items-center justify-center rounded-md border px-2 py-1 text-center ${BADGE_TONE_CLASSES[tile.tone]}`}
              >
                <span className="text-sm font-black leading-none">{tile.zh}</span>
                <span className="mt-0.5 text-[9px] font-bold leading-none opacity-85">
                  {tile.label}
                </span>
              </div>
            ))}
          </div>
          {entry.exampleNote && (
            <p className="mt-1.5 text-[10px] font-medium text-slate-400">
              {entry.exampleNote}
            </p>
          )}
        </div>
      )}
    </article>
  );
}

export function MahjongHandGuidePanel({
  variant,
  defaultShowIndex = false,
}: {
  variant: MahjongVariant;
  defaultShowIndex?: boolean;
}) {
  const overview = MAHJONG_VARIANT_GUIDES[variant];
  const allSections = useMemo(
    () => getMahjongHandGuideSections(variant),
    [variant]
  );

  const [query, setQuery] = useState('');
  const [selectedSection, setSelectedSection] = useState<
    'all' | MahjongGuideSectionId
  >('all');
  const [showIndex, setShowIndex] = useState(defaultShowIndex);
  const [showBasicShape, setShowBasicShape] = useState(false);

  useEffect(() => {
    setShowIndex(defaultShowIndex);
  }, [defaultShowIndex]);

  useEffect(() => {
    setSelectedSection('all');
    setQuery('');
  }, [variant]);

  const normalizedQuery = query.trim().toLowerCase();

  const searchFilteredSections = useMemo(() => {
    if (!normalizedQuery) return allSections;
    return allSections
      .map((sec) => ({
        ...sec,
        entries: sec.entries.filter((entry) => {
          return (
            entry.name.toLowerCase().includes(normalizedQuery) ||
            entry.zh.toLowerCase().includes(normalizedQuery) ||
            entry.summary.toLowerCase().includes(normalizedQuery) ||
            entry.explanation.toLowerCase().includes(normalizedQuery) ||
            (entry.tip?.toLowerCase().includes(normalizedQuery) ?? false) ||
            entry.valueLabel.toLowerCase().includes(normalizedQuery) ||
            String(entry.value) === normalizedQuery
          );
        }),
      }))
      .filter((sec) => sec.entries.length > 0);
  }, [allSections, normalizedQuery]);

  const totalMatching = useMemo(
    () =>
      searchFilteredSections.reduce((sum, s) => sum + s.entries.length, 0),
    [searchFilteredSections]
  );

  const visibleSections = useMemo(() => {
    if (selectedSection === 'all') return searchFilteredSections;
    return searchFilteredSections.filter((s) => s.id === selectedSection);
  }, [searchFilteredSections, selectedSection]);

  const countBySection = useMemo(() => {
    const map = new Map<MahjongGuideSectionId, number>();
    for (const s of searchFilteredSections) {
      map.set(s.id, s.entries.length);
    }
    return map;
  }, [searchFilteredSections]);

  function clearFilters() {
    setQuery('');
    setSelectedSection('all');
  }

  return (
    <div className="space-y-3">
      {/* Variant Overview Card */}
      <section className="rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-950/60 via-slate-900/70 to-black/30 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{overview.label} Rules Summary</span>
          </div>
          <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-slate-300">
            Dead Wall: {overview.deadWallLabel}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              Min / Cap
            </div>
            <div className="mt-0.5 text-[11px] font-black text-amber-200">
              {overview.defaultMinLabel}
            </div>
            <div className="text-[10px] text-slate-300">
              Cap: {overview.defaultCapLabel}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              Payout Formula
            </div>
            <div className="mt-0.5 text-[10px] leading-snug text-slate-200">
              {overview.payoutSummary}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              Flowers &amp; Bonus
            </div>
            <div className="mt-0.5 text-[10px] leading-snug text-slate-200">
              {overview.flowerSummary}
            </div>
          </div>
        </div>

        <ul className="mt-2.5 space-y-1 text-[11px] leading-snug text-slate-300">
          {overview.quickTips.map((tip, idx) => (
            <li key={idx} className="flex items-start gap-1.5">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>

        {/* Collapsible Basic Hand Shape Legend */}
        <div className="mt-2.5 border-t border-white/10 pt-2">
          <button
            type="button"
            onClick={() => setShowBasicShape((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-2.5 py-1.5 text-left text-[11px] font-bold text-emerald-200 transition hover:bg-white/[0.08]"
          >
            <span>{overview.basicHandExample.label}</span>
            {showBasicShape ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            )}
          </button>

          {showBasicShape && (
            <div className="mt-2 flex flex-wrap items-start gap-2.5 rounded-xl border border-white/10 bg-slate-950/50 p-2.5">
              {overview.basicHandExample.groups.map((grp, i) => (
                <div key={i} className="flex flex-col items-center gap-1">
                  <div className="inline-flex items-center gap-0.5">
                    {grp.tiles.map((code, ti) => (
                      <MahjongTile
                        key={`${i}-${ti}-${code}`}
                        code={code}
                        size="xs"
                        showIndex={showIndex}
                      />
                    ))}
                  </div>
                  <span className="text-[9px] font-bold text-slate-400">
                    {grp.caption}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Search, Section Filter Chips & Tile Label Toggle */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${overview.shortLabel} hands (e.g. flush, 清一色, dragon)…`}
              aria-label={`Search ${overview.label} winning hands`}
              className="w-full rounded-xl border border-white/15 bg-black/35 py-2 pl-8 pr-8 text-xs text-white placeholder:text-slate-400 focus:border-emerald-400/60 focus:outline-none focus:ring-1 focus:ring-emerald-400/40"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowIndex((prev) => !prev)}
            title="Toggle short labels (1W, 5D, 8B, E) on example tiles"
            className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition ${
              showIndex
                ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                : 'border-white/15 bg-white/[0.06] text-slate-300 hover:bg-white/10'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Labels</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedSection('all')}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
              selectedSection === 'all'
                ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                : 'border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10'
            }`}
          >
            All ({totalMatching})
          </button>
          {allSections.map((sec) => {
            const count = countBySection.get(sec.id) ?? 0;
            const active = selectedSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                disabled={count === 0 && !active}
                onClick={() => setSelectedSection(sec.id)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-35 ${
                  active
                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                    : 'border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10'
                }`}
              >
                {sec.shortLabel} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Hand Guide Sections */}
      {visibleSections.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-black/25 px-4 py-8 text-center">
          <p className="text-xs font-bold text-slate-300">
            No winning hands match &ldquo;{query.trim()}&rdquo;.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-2.5 inline-flex items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-extrabold text-emerald-200 hover:bg-emerald-500/25"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleSections.map((sec) => (
            <section key={sec.id} className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-1 border-b border-white/10 pb-1.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-emerald-300">
                  {sec.label}{' '}
                  <span className="font-bold text-slate-400">
                    ({sec.entries.length})
                  </span>
                </h3>
                <p className="text-[10px] font-medium text-slate-400">
                  {sec.subtitle}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {sec.entries.map((entry) => (
                  <HandGuideCard
                    key={`${variant}-${entry.id}`}
                    entry={entry}
                    showIndex={showIndex}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
