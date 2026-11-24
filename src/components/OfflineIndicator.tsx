import React from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { Language } from '../types/farm';

interface OfflineIndicatorProps {
  pendingCount: number;
  lang: Language;
  onSyncNow: () => void;
  isSyncing: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  pendingCount,
  lang,
  onSyncNow,
  isSyncing,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && pendingCount === 0) {
    return null;
  }

  return (
    <div className="border-b border-[#F2D59B] bg-[#FFFBEB] px-4 py-2 text-xs text-[#92400E]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        <div className="flex items-center gap-2 font-medium">
          <WifiOff className="h-4 w-4 shrink-0 text-[#D97706]" />
          <span>
            {!isOnline
              ? lang === 'sw'
                ? 'Hali ya Nje ya Mtandao (Offline) — Mabadiliko yanahifadhiwa kwenye simu.'
                : 'Offline Mode — Changes are queued locally and will sync automatically.'
              : lang === 'sw'
                ? `Mabadiliko ${pendingCount} yanasubiri kusawazishwa.`
                : `${pendingCount} offline changes waiting to sync.`}
          </span>
        </div>
        {isOnline && pendingCount > 0 && (
          <button
            type="button"
            onClick={onSyncNow}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#24371B] px-3.5 py-1 font-semibold text-white transition-colors hover:bg-[#334C26] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{lang === 'sw' ? 'Sawazisha Sasa' : 'Sync Now'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
