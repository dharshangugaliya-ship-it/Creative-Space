import React, { useEffect } from 'react';
import { AppHeader } from './components/common/AppHeader';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { DashboardView } from './features/dashboard/DashboardView';
import { NotesWorkspace } from './features/notes/NotesWorkspace';
import { SettingsView } from './features/settings/SettingsView';
import { WhiteboardWorkspace } from './features/whiteboard/WhiteboardWorkspace';
import { useAppStore } from './stores/useAppStore';

export default function App() {
  const { route, loading, error, toast, initialize, clearToast } = useAppStore();

  useEffect(() => {
    void initialize();
  }, [initialize]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-canvas text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
      <AppHeader />

      {loading ? (
        <div className="flex-1 flex items-center justify-center text-sm text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
          Initializing Creative Space...
        </div>
      ) : error ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
          <p className="text-sm text-red-600 dark:text-red-400 aesthetic:text-eggnog blush:text-blush-accent-hover linen:text-linen-ink">
            Could not initialize local workspace: {error}
          </p>
          <button
            type="button"
            onClick={() => void initialize()}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {route === 'dashboard' && <DashboardView />}
          {route === 'whiteboard' && <WhiteboardWorkspace />}
          {route === 'notes' && <NotesWorkspace />}
          {route === 'settings' && <SettingsView />}
        </>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg text-xs font-medium shadow-lg border flex items-center gap-3 ${
            toast.type === 'error'
              ? 'bg-red-600 text-white border-red-700 aesthetic:bg-garnet aesthetic:text-eggnog aesthetic:border-copper/60 blush:bg-blush-accent-hover blush:text-white blush:border-blush-ink/30 linen:bg-linen-ink linen:text-linen-cream linen:border-linen-slate'
              : toast.type === 'success'
              ? 'bg-slate-900 text-white border-slate-800 dark:bg-blue-600 dark:border-blue-500 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:border-eggnog/30 blush:bg-blush-accent blush:text-white blush:border-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:border-linen-taupe/40'
              : 'bg-white text-slate-900 border-slate-200 dark:bg-slate-800 dark:text-white dark:border-slate-700 aesthetic:bg-forest aesthetic:text-eggnog aesthetic:border-mustard/30 blush:bg-white blush:text-blush-ink blush:border-blush-rose linen:bg-linen-cream linen:text-linen-ink linen:border-linen-taupe/60'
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
