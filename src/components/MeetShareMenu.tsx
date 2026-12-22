import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { CalendarPlus, Link2, Share2 } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import {
  buildGoogleCalendarUrl,
  buildMeetDeepLink,
  buildOutlookCalendarUrl,
  exportMeetToCalendarIcs,
} from '../lib/calendarExport';
import {
  computeFloatingMenuPosition,
  getFloatingViewportMetrics,
  measureMenuSize,
  type FloatingMenuPosition,
} from '../lib/floatingMenuPosition';
import { formatMeetWhatsAppInvite } from '../lib/whatsappExport';
import type { Meet } from '../types';

export function MeetShareMenu({ meet }: { meet: Meet }) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<FloatingMenuPosition | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const toast = useToast();
  const link = buildMeetDeepLink(meet.id, window.location.href);

  const updatePosition = useCallback(() => {
    const buttonEl = buttonRef.current;
    const menuEl = menuRef.current;
    if (!buttonEl || !menuEl) return;

    const triggerRect = buttonEl.getBoundingClientRect();
    const menuSize = measureMenuSize(menuEl);
    const { viewport, topInset, bottomInset } = getFloatingViewportMetrics();

    const next = computeFloatingMenuPosition({
      triggerRect,
      menuSize,
      viewport,
      align: 'right',
      topInset,
      bottomInset,
    });

    if (!next.isTriggerVisible) {
      setOpen(false);
      return;
    }

    setMenuPos((prev) =>
      prev &&
      prev.top === next.top &&
      prev.left === next.left &&
      prev.maxHeight === next.maxHeight &&
      prev.placement === next.placement
        ? prev
        : next
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node | null;
      if (
        !ref.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onScroll(e: Event) {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) {
        return;
      }
      updatePosition();
    }
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('scroll', updatePosition);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('scroll', updatePosition);
    };
  }, [open, updatePosition]);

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

  async function handleIcs() {
    setOpen(false);
    try {
      const outcome = await exportMeetToCalendarIcs(meet, link);
      if (outcome === 'downloaded') {
        toast.success('Calendar file (.ics) downloaded');
      } else if (outcome === 'shared') {
        toast.success('Opened calendar share sheet');
      }
    } catch {
      toast.error('Could not export calendar file');
    }
  }

  const itemClass =
    'flex w-full min-h-[44px] items-center gap-2 px-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800';

  return (
    <div ref={ref} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Share or add meet to calendar"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
      >
        <Share2 className="h-4 w-4" />
      </button>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            data-placement={menuPos?.placement}
            style={{
              top: menuPos?.top ?? 0,
              left: menuPos?.left ?? 0,
              maxHeight: menuPos ? `${menuPos.maxHeight}px` : undefined,
              visibility: menuPos ? 'visible' : 'hidden',
            }}
            className="fixed z-50 w-56 max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-lg ring-1 ring-black/5 dark:border-slate-700 dark:bg-slate-900 dark:ring-white/10"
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
            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
            <button
              role="menuitem"
              type="button"
              className={itemClass}
              onClick={() => void handleIcs()}
            >
              <CalendarPlus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Apple / Device (.ics)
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
            <a
              role="menuitem"
              href={buildOutlookCalendarUrl(meet, link)}
              target="_blank"
              rel="noreferrer"
              className={itemClass}
              onClick={() => setOpen(false)}
            >
              <CalendarPlus className="h-4 w-4" /> Outlook Calendar
            </a>
          </div>,
          document.body
        )}
    </div>
  );
}
