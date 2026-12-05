import { useEffect, useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';

const DISMISS_KEY = 'matchup_install_banner_dismissed_v1';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function resetInstallBannerDismissal() {
  try {
    localStorage.removeItem(DISMISS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function InstallBanner({
  forceShow = false,
  onDismiss,
}: {
  forceShow?: boolean;
  onDismiss?: () => void;
}) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (forceShow) return false;
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!forceShow && (dismissed || isStandaloneMode())) {
    return null;
  }

  function handleDismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    onDismiss?.();
  }

  async function handleNativeInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  }

  return (
    <div className="relative rounded-2xl border border-emerald-200 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 p-4 text-white shadow-sm">
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss install instructions"
        className="absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="flex items-start gap-3 pr-8">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
          <Smartphone className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold tracking-tight text-white">
            Install MatchUp on your phone
          </h3>
          <p className="mt-0.5 text-xs text-slate-300">
            Add to your home screen for full-screen court-side scoring and quick access.
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-2 rounded-xl bg-white/5 p-3 text-xs text-slate-200">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 inline-flex shrink-0 items-center rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
            iOS Safari
          </span>
          <p className="leading-relaxed">
            Tap the <Share className="mx-0.5 inline h-3.5 w-3.5 text-sky-300" />{' '}
            <strong>Share</strong> icon at the bottom and select{' '}
            <strong>&ldquo;Add to Home Screen&rdquo;</strong>.
          </p>
        </div>
        <div className="flex items-start gap-2">
          <span className="mt-0.5 inline-flex shrink-0 items-center rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            Android Chrome
          </span>
          <p className="leading-relaxed">
            Tap the <MoreVertical className="mx-0.5 inline h-3.5 w-3.5 text-emerald-300" />{' '}
            <strong>three-dot menu</strong> in the top right and select{' '}
            <strong>&ldquo;Install app&rdquo;</strong> or{' '}
            <strong>&ldquo;Add to Home screen&rdquo;</strong>.
          </p>
        </div>
      </div>

      {deferredPrompt && (
        <button
          type="button"
          onClick={handleNativeInstall}
          className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 active:scale-[0.99]"
        >
          <Download className="h-4 w-4" />
          Install App Now
        </button>
      )}
    </div>
  );
}
