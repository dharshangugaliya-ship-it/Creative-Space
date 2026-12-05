import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { canShowHeaderInstallButton } from '../../utils/pwa';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowIOSGuide(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showIOSGuide]);

  const iosModal = showIOSGuide ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setShowIOSGuide(false);
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/50 aesthetic:bg-forest-deep blush:bg-blush-soft linen:bg-linen-sand text-blue-600 dark:text-blue-400 aesthetic:text-copper blush:text-blush-accent linen:text-linen-ink">
              <Smartphone className="w-4 h-4" />
            </div>
            <h3
              id="ios-install-dialog-title"
              className="text-base font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
            >
              Install on iPhone or iPad
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            aria-label="Close install instructions"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 aesthetic:text-mustard aesthetic:hover:text-eggnog blush:text-blush-muted blush:hover:text-blush-ink linen:text-linen-slate linen:hover:text-linen-ink cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 aesthetic:text-eggnog/90 blush:text-blush-muted linen:text-linen-slate">
          <li className="flex items-start gap-2">
            <span className="font-semibold text-slate-900 dark:text-white aesthetic:text-mustard blush:text-blush-ink linen:text-linen-ink">1.</span>
            <span>
              Tap the <strong className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">Share <Share className="w-3.5 h-3.5" /></strong> button in Safari&apos;s toolbar.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="font-semibold text-slate-900 dark:text-white aesthetic:text-mustard blush:text-blush-ink linen:text-linen-ink">2.</span>
            <span>
              Scroll down and tap <strong className="font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="font-semibold text-slate-900 dark:text-white aesthetic:text-mustard blush:text-blush-ink linen:text-linen-ink">3.</span>
            <span>
              Tap <strong className="font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">Add</strong> to launch Creative Space in its own window.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={() => setShowIOSGuide(false)}
          className="w-full py-2 px-4 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate transition-colors cursor-pointer"
        >
          Got it
        </button>
      </div>
    </div>
  ) : null;

  if (variant === 'header') {
    if (!canShowHeaderInstallButton({ isInstalled, isInstallable, isIOS })) {
      return null;
    }

    if (isInstallable) {
      return (
        <button
          type="button"
          onClick={() => void install()}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/35 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-800 aesthetic:bg-forest-raised blush:bg-blush-soft linen:bg-linen-sand/60 text-slate-800 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-700 aesthetic:hover:border-copper blush:hover:bg-blush-warm linen:hover:bg-linen-sand transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 aesthetic:text-copper blush:text-blush-accent linen:text-linen-ink" />
          <span>Install App</span>
        </button>
      );
    }

    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/35 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-800 aesthetic:bg-forest-raised blush:bg-blush-soft linen:bg-linen-sand/60 text-slate-800 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-700 aesthetic:hover:border-copper blush:hover:bg-blush-warm linen:hover:bg-linen-sand transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 aesthetic:text-copper blush:text-blush-accent linen:text-linen-ink" />
          <span>Install on iOS</span>
        </button>
        {iosModal}
      </>
    );
  }

  // Card variant for Settings -> Shortcuts & About
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
            Install Creative Space App
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
            Run Creative Space as a standalone desktop or home-screen app with offline asset caching.
          </p>
        </div>

        {isInstalled ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-50 dark:bg-emerald-950/40 aesthetic:bg-forest-deep blush:bg-blush-soft linen:bg-linen-sand text-emerald-700 dark:text-emerald-300 aesthetic:text-mustard blush:text-blush-ink linen:text-linen-ink border border-emerald-200 dark:border-emerald-800 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Installed</span>
          </span>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={() => void install()}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Install App</span>
          </button>
        ) : isIOS ? (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate transition-colors cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            <span>Install on iOS</span>
          </button>
        ) : null}
      </div>

      {!isInstalled && !isInstallable && !isIOS && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose/80 linen:border-linen-taupe/50 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/60 p-3.5 text-xs text-slate-600 dark:text-slate-300 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate space-y-1">
          <p className="font-medium text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
            Browser install options
          </p>
          <p>
            In Chrome or Edge, click the install icon in the address bar or open the browser menu and select{' '}
            <strong className="font-semibold text-slate-800 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
              Install Creative Space
            </strong>
            . On Mac Safari, choose{' '}
            <strong className="font-semibold text-slate-800 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
              File &rarr; Add to Dock
            </strong>
            .
          </p>
        </div>
      )}

      {iosModal}
    </div>
  );
};
