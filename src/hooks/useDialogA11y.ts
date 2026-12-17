import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

let scrollLocks = 0;

/**
 * Dialog accessibility: Escape to close, Tab focus trap, body scroll lock,
 * initial focus and focus restore. Attach the returned ref to the dialog panel
 * and spread `dialogProps` on it.
 */
export function useDialogA11y<T extends HTMLElement = HTMLDivElement>(
  onClose: () => void,
  options: { disableClose?: boolean } = {}
) {
  const ref = useRef<T>(null);
  const closeRef = useRef(onClose);
  const disableRef = useRef(options.disableClose ?? false);
  closeRef.current = onClose;
  disableRef.current = options.disableClose ?? false;

  useEffect(() => {
    const panel = ref.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    if (scrollLocks++ === 0) document.body.style.overflow = 'hidden';

    if (panel && !panel.contains(document.activeElement)) {
      const first = panel.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel).focus({ preventScroll: true });
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !disableRef.current) {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null
      );
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !panel.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !panel.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (--scrollLocks === 0) document.body.style.overflow = '';
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  return {
    ref,
    dialogProps: {
      role: 'dialog' as const,
      'aria-modal': true as const,
      tabIndex: -1,
    },
  };
}
