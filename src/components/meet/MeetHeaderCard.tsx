import {
  ArrowLeft,
  Calendar,
  Copy,
  CopyPlus,
  FileDown,
  MapPin,
  Pencil,
  Trash2,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ActionMenu, type ActionMenuItem } from '../ActionMenu';
import { AddToCalendarButton } from '../AddToCalendarModal';
import { MeetShareMenu } from '../MeetShareMenu';
import { SportBadge } from '../SportBadge';
import {
  getScoreUnitLabel,
  resolveMeetMahjongConfig,
} from '../../lib/mahjong';
import {
  SPORT_META,
  formatCompactTimeRange,
  formatTimeRange,
  getScoringPreset,
} from '../../lib/sports';
import type { Meet, MeetStatus, Participant } from '../../types';

export function MeetHeaderCard({
  meet,
  joined,
  waitlist,
  isJoined,
  isJoinedViaGuest = false,
  isWaitlisted,
  waitlistIdx,
  coHostNames = [],
  isHost,
  canDeleteMeet,
  isRosterLocked,
  canExportPdf = false,
  effectiveStatus,
  hasStartTimePassed,
  hasCompletedMatches,
  busy,
  onStatusChange,
  onOpenEdit,
  onDeleteMeet,
  onJoinOrLeave,
  onExportPdf,
  onCopyWhatsAppInvite,
  onCopyWhatsAppResults,
  onCloneMeet,
}: {
  meet: Meet;
  joined: Participant[];
  waitlist: Participant[];
  isJoined: boolean;
  isJoinedViaGuest?: boolean;
  isWaitlisted: boolean;
  waitlistIdx: number;
  coHostNames?: string[];
  isHost: boolean;
  canDeleteMeet: boolean;
  isRosterLocked: boolean;
  canExportPdf?: boolean;
  effectiveStatus: MeetStatus;
  hasStartTimePassed: boolean;
  hasCompletedMatches: boolean;
  busy: boolean;
  onStatusChange: (status: MeetStatus) => void;
  onOpenEdit: () => void;
  onDeleteMeet: () => void;
  onJoinOrLeave: () => void;
  onExportPdf: () => void;
  onCopyWhatsAppInvite: () => void;
  onCopyWhatsAppResults: () => void;
  onCloneMeet?: () => void;
}) {
  const preset = getScoringPreset(meet.scoringPresetId);
  const padelMeta = SPORT_META.padel;
  const mahjongMeta = SPORT_META.mahjong;
  const mahjongCfg =
    meet.sport === 'mahjong'
      ? resolveMeetMahjongConfig(meet.scoringPresetId, meet.mahjongConfig)
      : null;

  const menuItems: ActionMenuItem[] = [
    {
      id: 'copy-lineup',
      label: 'Copy Lineup (WhatsApp)',
      icon: <Copy className="h-3.5 w-3.5" />,
      onSelect: onCopyWhatsAppInvite,
    },
  ];

  if (hasCompletedMatches) {
    menuItems.push({
      id: 'copy-results',
      label: 'Copy Results (WhatsApp)',
      icon: <Copy className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />,
      onSelect: onCopyWhatsAppResults,
    });
  }

  if (onCloneMeet) {
    menuItems.push({
      id: 'clone-meet',
      label: 'Clone Meet',
      icon: <CopyPlus className="h-3.5 w-3.5" />,
      onSelect: onCloneMeet,
    });
  }

  if (isHost) {
    menuItems.push({
      id: 'edit-meet',
      label: 'Edit Meet',
      icon: <Pencil className="h-3.5 w-3.5" />,
      dividerBefore: true,
      onSelect: onOpenEdit,
    });
  }

  if (canDeleteMeet) {
    menuItems.push({
      id: 'delete-meet',
      label: 'Delete Meet',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      tone: 'danger',
      dividerBefore: !isHost,
      onSelect: onDeleteMeet,
    });
  }

  return (
    <>
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-800 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Meets
        </Link>

        <div className="flex items-center gap-1.5">
          {isHost && (
            <select
              aria-label="Meet status"
              value={effectiveStatus}
              onChange={(e) => onStatusChange(e.target.value as MeetStatus)}
              className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="upcoming" disabled={hasStartTimePassed}>
                {hasStartTimePassed
                  ? 'Upcoming (start time passed)'
                  : 'Upcoming'}
              </option>
              <option value="live">Live</option>
              <option value="completed">Completed</option>
            </select>
          )}
          <MeetShareMenu meet={meet} />
          <ActionMenu items={menuItems} ariaLabel="Meet actions" />
        </div>
      </div>

      {/* Meet Summary Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <SportBadge sport={meet.sport} />
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              · {preset?.label}
            </span>
            {meet.sport === 'padel' && meet.padelGoldenPoint && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${padelMeta.softBadgeClass}`}
              >
                Golden Pt
              </span>
            )}
            {meet.sport === 'padel' &&
              meet.scoringPresetId === 'pad_americano' && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${padelMeta.softBadgeClass}`}
                >
                  {meet.padelTargetPoints ?? 24} pts
                </span>
              )}
            {mahjongCfg && (
              <>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${mahjongMeta.softBadgeClass}`}
                >
                  {mahjongCfg.minScore === 0
                    ? mahjongCfg.variant === 'mcr'
                      ? '0 Min'
                      : 'Chicken Hand'
                    : `Min ${mahjongCfg.minScore} ${getScoreUnitLabel(mahjongCfg.variant)}`}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${mahjongMeta.softBadgeClass}`}
                >
                  {mahjongCfg.maxCap > 0 ? `Cap ${mahjongCfg.maxCap}` : 'No Cap'}
                </span>
                {mahjongCfg.variant === 'hongkong' && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${mahjongMeta.softBadgeClass}`}
                  >
                    {(mahjongCfg.hkPayoutMode ?? 'full_shooter') === 'full_shooter'
                      ? 'Full-Shooter'
                      : 'Half-Shooter'}
                  </span>
                )}
                {mahjongCfg.variant === 'mcr' && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${mahjongMeta.softBadgeClass}`}
                  >
                    Fan + 8
                  </span>
                )}
              </>
            )}
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              effectiveStatus === 'live'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                : effectiveStatus === 'completed'
                ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                : 'bg-cyan-50 text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300'
            }`}
          >
            {effectiveStatus}
          </span>
        </div>

        <h1 className="mt-2 text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
          {meet.title}
        </h1>
        <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          Hosted by {meet.hostName}
          {coHostNames.length > 0 && ` · Co-host: ${coHostNames.join(', ')}`}
        </p>

        <div className="mt-2.5 space-y-1 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
            <span>{meet.clubName}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                {meet.date}
              </span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {formatTimeRange(meet.startHour, meet.durationHours)}
              </span>
            </div>
            {effectiveStatus !== 'completed' && (
              <AddToCalendarButton meet={meet} variant="compact" />
            )}
          </div>
          {meet.courtBookings && meet.courtBookings.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {meet.courtBookings.map((cb) => (
                <span
                  key={cb.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  <span>{cb.courtLabel}</span>
                  <span className="font-semibold text-emerald-700/80 dark:text-emerald-400/80">
                    {formatCompactTimeRange(cb.startHour, cb.durationHours)}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
              <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              {joined.length} / {meet.maxPlayers} Joined
            </div>
            {waitlist.length > 0 && (
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                {waitlist.length} on Waitlist (auto-promotes)
              </p>
            )}
          </div>

          {isRosterLocked || canExportPdf ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={onExportPdf}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <FileDown className="h-4 w-4" />
                Export PDF
              </button>
              {isRosterLocked ? (
                <span
                  className={`inline-flex min-h-[42px] items-center rounded-xl border px-3.5 text-xs font-bold ${
                    isJoined || isJoinedViaGuest
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : isWaitlisted
                      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {isJoined
                    ? 'Joined'
                    : isJoinedViaGuest
                    ? 'Joined (Guest)'
                    : isWaitlisted
                    ? `Waitlist #${waitlistIdx + 1}`
                    : 'Completed'}
                </span>
              ) : isJoinedViaGuest ? (
                <span className="inline-flex min-h-[42px] items-center rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  On Roster (Linked Guest)
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onJoinOrLeave}
                  className={`min-h-[42px] rounded-xl px-4 text-xs font-bold transition disabled:opacity-60 ${
                    isJoined
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950'
                      : isWaitlisted
                      ? 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950'
                      : joined.length >= meet.maxPlayers
                      ? 'bg-amber-500 text-white hover:bg-amber-600'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  {isJoined
                    ? 'Leave Meet'
                    : isWaitlisted
                    ? `Waitlist #${waitlistIdx + 1} · Leave`
                    : joined.length >= meet.maxPlayers
                    ? 'Join Waitlist'
                    : 'Join Meet'}
                </button>
              )}
            </div>
          ) : isJoinedViaGuest ? (
            <span className="inline-flex min-h-[42px] items-center rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              On Roster (Linked Guest)
            </span>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={onJoinOrLeave}
              className={`min-h-[42px] rounded-xl px-4 text-xs font-bold transition disabled:opacity-60 ${
                isJoined
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950'
                  : isWaitlisted
                  ? 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950'
                  : joined.length >= meet.maxPlayers
                  ? 'bg-amber-500 text-white hover:bg-amber-600'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              {isJoined
                ? 'Leave Meet'
                : isWaitlisted
                ? `Waitlist #${waitlistIdx + 1} · Leave`
                : joined.length >= meet.maxPlayers
                ? 'Join Waitlist'
                : 'Join Meet'}
            </button>
          )}
        </div>
      </section>
    </>
  );
}
