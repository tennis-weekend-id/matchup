import { useState } from 'react';
import {
  Bell,
  Calendar,
  CalendarPlus,
  ExternalLink,
  MapPin,
  X,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { useDialogA11y } from '../hooks/useDialogA11y';
import {
  buildGoogleCalendarUrl,
  buildMeetDeepLink,
  buildOutlookCalendarUrl,
  exportMeetToCalendarIcs,
  type CalendarMeet,
} from '../lib/calendarExport';
import { formatTimeRange } from '../lib/sports';

export function AddToCalendarModal({
  meet,
  onClose,
}: {
  meet: CalendarMeet;
  onClose: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const { ref: dialogRef, dialogProps } = useDialogA11y(onClose);

  const link = buildMeetDeepLink(meet.id, window.location.href);
  const googleUrl = buildGoogleCalendarUrl(meet, link);
  const outlookUrl = buildOutlookCalendarUrl(meet, link);

  async function handleIcsExport() {
    setBusy(true);
    try {
      const outcome = await exportMeetToCalendarIcs(meet, link);
      if (outcome === 'downloaded') {
        toast.success('Calendar file (.ics) downloaded');
        onClose();
      } else if (outcome === 'shared') {
        toast.success('Opened calendar share sheet');
        onClose();
      }
    } catch {
      toast.error('Could not export calendar file.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 px-0 pb-0 pt-[env(safe-area-inset-top)] sm:items-center sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))] dark:bg-black/75"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        {...dialogProps}
        aria-label="Add meet to calendar"
        className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-400">
              <CalendarPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                Add to Calendar
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save this session with venue &amp; MatchUp link
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add to calendar"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Meet Summary */}
        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/60">
          <div className="font-extrabold text-slate-900 dark:text-slate-100">
            {meet.title}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              {meet.date}
            </span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span className="font-semibold">
              {formatTimeRange(meet.startHour, meet.durationHours)}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1 text-slate-500 dark:text-slate-400">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{meet.clubName}</span>
          </div>
        </div>

        {/* Calendar Providers */}
        <div className="mt-4 space-y-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleIcsExport()}
            className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-left transition hover:bg-emerald-100/70 disabled:opacity-60 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:hover:bg-emerald-950"
          >
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-emerald-950 dark:text-emerald-200">
                Apple / Device Calendar (.ics)
              </div>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                <Bell className="h-3 w-3 shrink-0" />
                Includes built-in 1-hour reminder alarm
              </div>
            </div>
            <CalendarPlus className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          </button>

          <a
            href={googleUrl}
            target="_blank"
            rel="noreferrer"
            onClick={onClose}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-left transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700/80"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Google Calendar
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Opens pre-filled event in Google Calendar
              </div>
            </div>
            <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
          </a>

          <a
            href={outlookUrl}
            target="_blank"
            rel="noreferrer"
            onClick={onClose}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-left transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700/80"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Outlook Calendar
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Opens pre-filled event in Outlook
              </div>
            </div>
            <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
          </a>
        </div>
      </div>
    </div>
  );
}

export function AddToCalendarButton({
  meet,
  variant = 'pill',
  className = '',
}: {
  meet: CalendarMeet;
  variant?: 'pill' | 'compact' | 'icon';
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label="Add meet to calendar"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={
          variant === 'icon'
            ? `inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 ${className}`
            : variant === 'compact'
            ? `inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-2.5 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-800/70 dark:bg-slate-900/90 dark:text-emerald-300 dark:hover:bg-emerald-950/60 ${className}`
            : `inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 ${className}`
        }
      >
        <CalendarPlus className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        {variant !== 'icon' && <span>Add to Calendar</span>}
      </button>
      {open && (
        <AddToCalendarModal meet={meet} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
