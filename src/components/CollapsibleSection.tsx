import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export function CollapsibleSection({
  title,
  icon,
  badge,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  className = '',
  children,
}: {
  title: string;
  icon?: ReactNode;
  badge?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  className?: string;
  children: ReactNode;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const contentId = useId();
  const isOpen = controlledOpen ?? uncontrolledOpen;

  function toggle() {
    const next = !isOpen;
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  }

  return (
    <section
      className={`rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        aria-controls={contentId}
        className="flex min-h-[46px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
      >
        <span className="flex min-w-0 items-center gap-2 text-xs font-extrabold text-slate-800 dark:text-slate-100">
          {icon && <span className="shrink-0">{icon}</span>}
          <span className="truncate">{title}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {badge && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {badge}
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform duration-200 dark:text-slate-500 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {isOpen && (
        <div
          id={contentId}
          className="border-t border-slate-100 px-4 pb-4 pt-3 dark:border-slate-800"
        >
          {children}
        </div>
      )}
    </section>
  );
}
