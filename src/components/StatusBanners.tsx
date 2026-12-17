import { RefreshCw, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { applyPwaUpdate, subscribePwaUpdate } from '../lib/pwaUpdate';

export function StatusBanners() {
  const online = useOnlineStatus();
  const [needsRefresh, setNeedsRefresh] = useState(false);

  useEffect(() => subscribePwaUpdate(setNeedsRefresh), []);

  if (online && !needsRefresh) return null;

  return (
    <div className="pt-safe fixed inset-x-0 top-0 z-50 flex flex-col">
      {!online && (
        <div
          role="status"
          className="flex items-center justify-center gap-1.5 bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-white"
        >
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          Offline — changes will sync when you reconnect
        </div>
      )}
      {needsRefresh && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white"
        >
          New version available
          <button
            type="button"
            onClick={applyPwaUpdate}
            className="inline-flex items-center gap-1 rounded-md bg-white/20 px-2 py-0.5 hover:bg-white/30"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </button>
        </div>
      )}
    </div>
  );
}
