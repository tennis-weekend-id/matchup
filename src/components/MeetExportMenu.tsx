import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Copy, FileDown, MessageCircle } from 'lucide-react';
import {
  computeFloatingMenuPosition,
  getFloatingViewportMetrics,
  measureMenuSize,
  type FloatingMenuPosition,
} from '../lib/floatingMenuPosition';

export function MeetExportMenu({
  onExportPdf,
  onCopyWhatsAppResults,
  onShareWhatsAppResults,
  busy = false,
  compact = false,
  ariaLabel = 'Export meet results',
}: {
  onExportPdf: () => void | Promise<void>;
  onCopyWhatsAppResults: () => void | Promise<void>;
  onShareWhatsAppResults: () => void | Promise<void>;
  busy?: boolean;
  compact?: boolean;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<FloatingMenuPosition | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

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

    function handlePointerDown(e: PointerEvent) {
      const target = e.target as Node | null;
      if (
        !containerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
      }
    }

    function handleScroll(e: Event) {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) {
        return;
      }
      updatePosition();
    }

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('scroll', updatePosition);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('scroll', updatePosition);
    };
  }, [open, updatePosition]);

  const itemClass =
    'flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-slate-100 disabled:opacity-45 dark:hover:bg-slate-800';

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <button
        ref={buttonRef}
        type="button"
        disabled={busy}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={
          compact
            ? 'inline-flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500'
            : 'inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500'
        }
      >
        <FileDown className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        <span>{busy ? '...' : 'Export'}</span>
        {!busy && <ChevronDown className="h-3.5 w-3.5 opacity-80" />}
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
            className="fixed z-50 w-56 max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-1 shadow-lg ring-1 ring-black/5 dark:border-slate-700 dark:bg-slate-900 dark:ring-white/10"
          >
            <button
              role="menuitem"
              type="button"
              disabled={busy}
              className={itemClass}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                void onExportPdf();
              }}
            >
              <FileDown className="h-4 w-4 shrink-0 text-slate-700 dark:text-slate-200" />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-slate-100">
                  Export as PDF
                </span>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                  Download formatted score report
                </span>
              </span>
            </button>

            <button
              role="menuitem"
              type="button"
              disabled={busy}
              className={itemClass}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                void onCopyWhatsAppResults();
              }}
            >
              <Copy className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-slate-100">
                  Copy Results Text
                </span>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                  WhatsApp-ready text to clipboard
                </span>
              </span>
            </button>

            <button
              role="menuitem"
              type="button"
              disabled={busy}
              className={itemClass}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                void onShareWhatsAppResults();
              }}
            >
              <MessageCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-slate-100">
                  Share to WhatsApp
                </span>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                  Open directly in WhatsApp
                </span>
              </span>
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
