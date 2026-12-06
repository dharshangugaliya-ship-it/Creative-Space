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
      <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/50 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine text-blue-600 dark:text-blue-400 amethyst:text-amethyst-soft tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:bg-blush-soft blush:text-blush-accent linen:bg-linen-sand linen:text-linen-ink lavender:bg-lavender-soft lavender:text-lavender-plum velvet:bg-velvet-forest velvet:text-velvet-copper botanical:bg-botanical-seafoam botanical:text-botanical-forest">
              <Smartphone className="w-4 h-4" />
            </div>
            <h3
              id="ios-install-dialog-title"
              className="text-base font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
            >
              Install on iPhone or iPad
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            aria-label="Close install instructions"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 amethyst:text-amethyst-muted amethyst:hover:text-amethyst-ink tiramisu:text-tiramisu-muted tiramisu:hover:text-tiramisu-cocoa aurora:text-aurora-muted aurora:hover:text-aurora-ink blush:text-blush-muted blush:hover:text-blush-ink linen:text-linen-slate linen:hover:text-linen-ink lavender:text-lavender-muted lavender:hover:text-lavender-ink velvet:text-velvet-mustard velvet:hover:text-velvet-eggnog botanical:text-botanical-muted botanical:hover:text-botanical-evergreen cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 amethyst:text-amethyst-ink/90 tiramisu:text-tiramisu-muted aurora:text-aurora-ink/90 blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-eggnog/85 botanical:text-botanical-muted">
          <li className="flex items-start gap-2">
            <span className="font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-soft tiramisu:text-tiramisu-cocoa aurora:text-aurora-glow blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest">1.</span>
            <span>
              Tap the <strong className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">Share <Share className="w-3.5 h-3.5" /></strong> button in Safari&apos;s toolbar.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-soft tiramisu:text-tiramisu-cocoa aurora:text-aurora-glow blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest">2.</span>
            <span>
              Scroll down and tap <strong className="font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-soft tiramisu:text-tiramisu-cocoa aurora:text-aurora-glow blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest">3.</span>
            <span>
              Tap <strong className="font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">Add</strong> to launch Creative Space in its own window.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={() => setShowIOSGuide(false)}
          className="w-full py-2 px-4 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen transition-colors cursor-pointer"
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
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/35 tiramisu:border-tiramisu-border aurora:border-aurora-jade/60 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-800 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand/60 lavender:bg-lavender-mist velvet:bg-velvet-raised botanical:bg-botanical-seafoam/60 text-slate-800 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-700 amethyst:hover:border-amethyst-bright tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-jade blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-garnet botanical:hover:bg-botanical-sage/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 amethyst:text-amethyst-soft tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-ink lavender:text-lavender-royal velvet:text-velvet-copper botanical:text-botanical-forest" />
          <span>Install App</span>
        </button>
      );
    }

    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/35 tiramisu:border-tiramisu-border aurora:border-aurora-jade/60 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-800 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand/60 lavender:bg-lavender-mist velvet:bg-velvet-raised botanical:bg-botanical-seafoam/60 text-slate-800 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-700 amethyst:hover:border-amethyst-bright tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-jade blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-garnet botanical:hover:bg-botanical-sage/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 amethyst:text-amethyst-soft tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-ink lavender:text-lavender-royal velvet:text-velvet-copper botanical:text-botanical-forest" />
          <span>Install on iOS</span>
        </button>
        {iosModal}
      </>
    );
  }

  // Card variant for Settings -> Shortcuts & About
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
            Install Creative Space App
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
            Run Creative Space as a standalone desktop or home-screen app with offline asset caching.
          </p>
        </div>

        {isInstalled ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-50 dark:bg-emerald-950/40 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-mist velvet:bg-velvet-forest botanical:bg-botanical-seafoam text-emerald-700 dark:text-emerald-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-cocoa aurora:text-aurora-glow blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-eggnog botanical:text-botanical-evergreen border border-emerald-200 dark:border-emerald-800 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-glow/35 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Installed</span>
          </span>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={() => void install()}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Install App</span>
          </button>
        ) : isIOS ? (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen transition-colors cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            <span>Install on iOS</span>
          </button>
        ) : null}
      </div>

      {!isInstalled && !isInstallable && !isIOS && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose/80 linen:border-linen-taupe/50 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/70 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/60 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/55 p-3.5 text-xs text-slate-600 dark:text-slate-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted space-y-1">
          <p className="font-medium text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
            Browser install options
          </p>
          <p>
            In Chrome or Edge, click the install icon in the address bar or open the browser menu and select{' '}
            <strong className="font-semibold text-slate-800 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
              Install Creative Space
            </strong>
            . On Mac Safari, choose{' '}
            <strong className="font-semibold text-slate-800 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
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
