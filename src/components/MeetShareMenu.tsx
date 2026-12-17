import { useEffect, useRef, useState } from 'react';
import { CalendarPlus, Link2, Share2 } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import {
  buildGoogleCalendarUrl,
  buildMeetDeepLink,
  downloadIcs,
} from '../lib/calendarExport';
import { formatMeetWhatsAppInvite } from '../lib/whatsappExport';
import type { Meet } from '../types';

export function MeetShareMenu({ meet }: { meet: Meet }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const link = buildMeetDeepLink(meet.id, window.location.href);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent | TouchEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy link');
    }
  }

  async function share() {
    setOpen(false);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: meet.title,
          text: formatMeetWhatsAppInvite(meet),
          url: link,
        });
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') await copyLink();
      }
      return;
    }
    await copyLink();
  }

  const itemClass =
    'flex w-full min-h-[44px] items-center gap-2 px-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Share or add meet to calendar"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
      >
        <Share2 className="h-4 w-4" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-1 w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          <button role="menuitem" type="button" className={itemClass} onClick={share}>
            <Share2 className="h-4 w-4" /> Share invite
          </button>
          <button
            role="menuitem"
            type="button"
            className={itemClass}
            onClick={() => {
              setOpen(false);
              void copyLink();
            }}
          >
            <Link2 className="h-4 w-4" /> Copy link
          </button>
          <button
            role="menuitem"
            type="button"
            className={itemClass}
            onClick={() => {
              setOpen(false);
              downloadIcs(meet, link);
            }}
          >
            <CalendarPlus className="h-4 w-4" /> Add to calendar (.ics)
          </button>
          <a
            role="menuitem"
            href={buildGoogleCalendarUrl(meet, link)}
            target="_blank"
            rel="noreferrer"
            className={itemClass}
            onClick={() => setOpen(false)}
          >
            <CalendarPlus className="h-4 w-4" /> Google Calendar
          </a>
        </div>
      )}
    </div>
  );
}
