import React, { useEffect } from 'react';
import { AppHeader } from './components/common/AppHeader';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { DashboardView } from './features/dashboard/DashboardView';
import { NotesWorkspace } from './features/notes/NotesWorkspace';
import { SettingsView } from './features/settings/SettingsView';
import { SplitWorkspace } from './features/split/SplitWorkspace';
import { WhiteboardWorkspace } from './features/whiteboard/WhiteboardWorkspace';
import { useAppStore } from './stores/useAppStore';

export default function App() {
  const { route, loading, error, toast, initialize, clearToast } = useAppStore();

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    const onWindowWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };
    const onGesture = (e: Event) => {
      e.preventDefault();
    };
    window.addEventListener('wheel', onWindowWheel, { passive: false });
    window.addEventListener('gesturestart', onGesture, { passive: false } as AddEventListenerOptions);
    window.addEventListener('gesturechange', onGesture, { passive: false } as AddEventListenerOptions);
    return () => {
      window.removeEventListener('wheel', onWindowWheel);
      window.removeEventListener('gesturestart', onGesture);
      window.removeEventListener('gesturechange', onGesture);
    };
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-canvas lavender:bg-lavender-mist velvet:bg-velvet-forest botanical:bg-botanical-seafoam text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
      <AppHeader />

      {loading ? (
        <div className="flex-1 flex items-center justify-center text-sm text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
          Initializing Creative Space...
        </div>
      ) : error ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
          <p className="text-sm text-red-600 dark:text-red-400 amethyst:text-amethyst-ink tiramisu:text-tiramisu-coffee aurora:text-aurora-ink blush:text-blush-accent-hover linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
            Could not initialize local workspace: {error}
          </p>
          <button
            type="button"
            onClick={() => void initialize()}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-royal lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {route === 'dashboard' && <DashboardView />}
          {route === 'whiteboard' && <WhiteboardWorkspace />}
          {route === 'notes' && <NotesWorkspace />}
          {route === 'split' && <SplitWorkspace />}
          {route === 'settings' && <SettingsView />}
        </>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg text-xs font-medium shadow-lg border flex items-center gap-3 ${
            toast.type === 'error'
              ? 'bg-red-600 text-white border-red-700 amethyst:bg-amethyst-plum amethyst:text-amethyst-ink amethyst:border-amethyst-bright/60 tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:border-tiramisu-cocoa aurora:bg-aurora-spruce aurora:text-aurora-ink aurora:border-aurora-glow/50 blush:bg-blush-accent-hover blush:text-white blush:border-blush-ink/30 linen:bg-linen-ink linen:text-linen-cream linen:border-linen-slate lavender:bg-lavender-plum lavender:text-white lavender:border-lavender-royal velvet:bg-velvet-garnet velvet:text-velvet-eggnog velvet:border-velvet-copper/60 botanical:bg-botanical-evergreen botanical:text-botanical-seafoam botanical:border-botanical-forest'
              : toast.type === 'success'
              ? 'bg-slate-900 text-white border-slate-800 dark:bg-blue-600 dark:border-blue-500 amethyst:bg-amethyst-bright amethyst:text-white amethyst:border-amethyst-soft/40 tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:border-tiramisu-gold/40 aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:border-aurora-lime blush:bg-blush-accent blush:text-white blush:border-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:border-linen-taupe/40 lavender:bg-lavender-royal lavender:text-white lavender:border-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:border-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:border-botanical-evergreen'
              : 'bg-white text-slate-900 border-slate-200 dark:bg-slate-800 dark:text-white dark:border-slate-700 amethyst:bg-amethyst-surface amethyst:text-amethyst-ink amethyst:border-amethyst-soft/30 tiramisu:bg-tiramisu-cream tiramisu:text-tiramisu-cocoa tiramisu:border-tiramisu-border aurora:bg-aurora-fjord aurora:text-aurora-ink aurora:border-aurora-jade/50 blush:bg-white blush:text-blush-ink blush:border-blush-rose linen:bg-linen-cream linen:text-linen-ink linen:border-linen-taupe/60 lavender:bg-lavender-surface lavender:text-lavender-ink lavender:border-lavender-petal velvet:bg-velvet-surface velvet:text-velvet-eggnog velvet:border-velvet-mustard/40 botanical:bg-botanical-mist botanical:text-botanical-evergreen botanical:border-botanical-sage'
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={clearToast}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
