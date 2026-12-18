import { CloudUpload, RefreshCw, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { applyPwaUpdate, subscribePwaUpdate } from '../lib/pwaUpdate';
import {
  subscribeSyncStatus,
  triggerSyncRefresh,
  type SyncStatusState,
} from '../lib/syncStatus';

export function StatusBanners() {
  const online = useOnlineStatus();
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatusState>({
    fromCache: false,
    hasPendingWrites: false,
  });

  useEffect(() => subscribePwaUpdate(setNeedsRefresh), []);
  useEffect(() => subscribeSyncStatus(setSyncStatus), []);

  const showPendingSync = online && syncStatus.hasPendingWrites;
  const showCachedData =
    online && syncStatus.fromCache && !syncStatus.hasPendingWrites;

  if (online && !needsRefresh && !showPendingSync && !showCachedData) {
    return null;
  }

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
      {showPendingSync && (
        <div
          role="status"
          className="flex items-center justify-center gap-1.5 bg-sky-600 px-3 py-1.5 text-[11px] font-bold text-white"
        >
          <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
          Syncing changes to cloud…
        </div>
      )}
      {showCachedData && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 bg-slate-700 px-3 py-1.5 text-[11px] font-bold text-white"
        >
          Showing cached data — syncing…
          <button
            type="button"
            onClick={triggerSyncRefresh}
            className="inline-flex items-center gap-1 rounded-md bg-white/20 px-2 py-0.5 hover:bg-white/30"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </button>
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
