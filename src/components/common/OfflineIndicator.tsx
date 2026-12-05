import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-indicator"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-600/30 bg-amber-500 px-3.5 py-2 text-xs font-medium text-white shadow-lg aesthetic:border-copper aesthetic:bg-garnet aesthetic:text-eggnog blush:border-blush-rose blush:bg-blush-accent-hover blush:text-white linen:border-linen-taupe linen:bg-linen-ink linen:text-linen-cream"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline Mode — Cached workspace shell active.</span>
    </div>
  );
};
