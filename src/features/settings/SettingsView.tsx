import React, { useEffect, useState } from 'react';
import {
  Archive,
  Download,
  HardDrive,
  Keyboard,
  RotateCcw,
  Save,
  Sliders,
  Terminal,
} from 'lucide-react';
import { PWAInstallButton } from '../../components/common/PWAInstallButton';
import { workspaceApi } from '../../services/api';
import type {
  AppSettings,
  AssetRecord,
  BackupRecord,
  DiagnosticLog,
  GridType,
  NoteLayoutMode,
  PageSize,
  ThemeMode,
} from '../../shared/types';
import { useAppStore } from '../../stores/useAppStore';

type SettingsTab = 'preferences' | 'backup' | 'diagnostics' | 'shortcuts';

export const SettingsView: React.FC = () => {
  const {
    settings,
    checkpoints,
    updateSettings,
    restoreCheckpoint,
    discardCheckpoint,
    refreshLists,
    showToast,
  } = useAppStore();

  const [tab, setTab] = useState<SettingsTab>('preferences');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [logs, setLogs] = useState<DiagnosticLog[]>([]);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [backupLabel, setBackupLabel] = useState('Manual Snapshot');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const loadStorageAndLogs = async () => {
    try {
      const [b, l, a] = await Promise.all([
        workspaceApi.listBackups(),
        workspaceApi.listLogs(100),
        workspaceApi.listAssets(),
      ]);
      setBackups(b);
      setLogs(l);
      setAssets(a);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadStorageAndLogs();
  }, [tab]);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await updateSettings(draft);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBackup = async () => {
    setBusy(true);
    try {
      await workspaceApi.createBackup(backupLabel.trim() || 'Manual Backup');
      await loadStorageAndLogs();
      showToast('Backup archive created', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreBackup = async (id: string) => {
    setBusy(true);
    try {
      const res = await workspaceApi.restoreBackup(id);
      await refreshLists();
      await loadStorageAndLogs();
      showToast(`Restored ${res.boards} boards and ${res.notes} notes`, 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportLogs = () => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `creative-space-diagnostics-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'preferences', label: 'Preferences', icon: <Sliders className="w-4 h-4" /> },
    { id: 'backup', label: 'Autosave & Backups', icon: <Archive className="w-4 h-4" /> },
    { id: 'diagnostics', label: 'Storage & Diagnostics', icon: <Terminal className="w-4 h-4" /> },
    { id: 'shortcuts', label: 'Shortcuts & About', icon: <Keyboard className="w-4 h-4" /> },
  ];

  const aestheticSwatches = [
    { name: 'Egg Nog', hex: '#FBEDC3' },
    { name: 'Mustard', hex: '#CCB363' },
    { name: 'Copper', hex: '#C27E35' },
    { name: 'Garnet', hex: '#762908' },
    { name: 'Velvet Forest', hex: '#1E3226' },
  ];

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep">
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white aesthetic:text-eggnog">Settings</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 aesthetic:text-mustard">
            Configure appearance, editor defaults, autosave intervals, local backups, and diagnostics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-white dark:bg-slate-900 aesthetic:bg-forest w-fit">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:font-semibold'
                  : 'text-slate-600 dark:text-slate-400 aesthetic:text-mustard hover:text-slate-900 dark:hover:text-slate-100 aesthetic:hover:text-eggnog'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {tab === 'preferences' && (
          <form
            onSubmit={handleSavePrefs}
            className="rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-white dark:bg-slate-900 aesthetic:bg-forest p-6 space-y-6"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="pref-theme" className="block text-sm font-medium text-slate-900 dark:text-slate-100 aesthetic:text-eggnog">
                  Theme Appearance
                </label>
                <select
                  id="pref-theme"
                  value={draft.theme}
                  onChange={(e) => setDraft({ ...draft, theme: e.target.value as ThemeMode })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep text-slate-900 dark:text-slate-100 aesthetic:text-eggnog"
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                  <option value="system">System Default</option>
                  <option value="aesthetic">Aesthetic (Velvet & Copper)</option>
                </select>
                {draft.theme === 'aesthetic' && (
                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    {aestheticSwatches.map((swatch) => (
                      <div key={swatch.hex} className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 aesthetic:text-mustard">
                        <span
                          className="w-3.5 h-3.5 rounded border border-black/20 aesthetic:border-mustard/40 inline-block"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        <span>{swatch.name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label htmlFor="pref-grid" className="block text-sm font-medium text-slate-900 dark:text-slate-100 aesthetic:text-eggnog">
                  Default Whiteboard Grid
                </label>
                <select
                  id="pref-grid"
                  value={draft.defaultGridType}
                  onChange={(e) => setDraft({ ...draft, defaultGridType: e.target.value as GridType })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep text-slate-900 dark:text-slate-100 aesthetic:text-eggnog"
                >
                  <option value="dots">Dots</option>
                  <option value="lines">Lines</option>
                  <option value="none">None</option>
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="pref-layout" className="block text-sm font-medium text-slate-900 dark:text-slate-100 aesthetic:text-eggnog">
                  Default Note Layout
                </label>
                <select
                  id="pref-layout"
                  value={draft.defaultNoteLayout}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultNoteLayout: e.target.value as NoteLayoutMode })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep text-slate-900 dark:text-slate-100 aesthetic:text-eggnog"
                >
                  <option value="continuous">Continuous Mode</option>
                  <option value="page">Page Mode</option>
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="pref-pagesize" className="block text-sm font-medium text-slate-900 dark:text-slate-100 aesthetic:text-eggnog">
                  Default Page Size
                </label>
                <select
                  id="pref-pagesize"
                  value={draft.defaultPageSize}
                  onChange={(e) => setDraft({ ...draft, defaultPageSize: e.target.value as PageSize })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep text-slate-900 dark:text-slate-100 aesthetic:text-eggnog"
                >
                  <option value="A4">A4 (210 × 297 mm)</option>
                  <option value="Letter">Letter (8.5 × 11 in)</option>
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15 flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Save Preferences</span>
              </button>
            </div>
          </form>
        )}

        {tab === 'backup' && (
          <div className="space-y-6">
            <form
              onSubmit={handleSavePrefs}
              className="rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-white dark:bg-slate-900 aesthetic:bg-forest p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog">
                Autosave & Retention Policy
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="autosave-debounce" className="block text-xs font-medium text-slate-600 dark:text-slate-400 aesthetic:text-mustard">
                    Debounce (ms)
                  </label>
                  <input
                    id="autosave-debounce"
                    type="number"
                    min={200}
                    max={10000}
                    value={draft.autosaveDebounceMs}
                    onChange={(e) =>
                      setDraft({ ...draft, autosaveDebounceMs: Number(e.target.value) || 650 })
                    }
                    className="w-full px-3 py-2 text-sm tabular-nums rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep text-slate-900 dark:text-slate-100 aesthetic:text-eggnog"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="autosave-max" className="block text-xs font-medium text-slate-600 dark:text-slate-400 aesthetic:text-mustard">
                    Max Unsaved Interval (ms)
                  </label>
                  <input
                    id="autosave-max"
                    type="number"
                    min={1000}
                    max={30000}
                    value={draft.autosaveMaxIntervalMs}
                    onChange={(e) =>
                      setDraft({ ...draft, autosaveMaxIntervalMs: Number(e.target.value) || 3000 })
                    }
                    className="w-full px-3 py-2 text-sm tabular-nums rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep text-slate-900 dark:text-slate-100 aesthetic:text-eggnog"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="backup-retention" className="block text-xs font-medium text-slate-600 dark:text-slate-400 aesthetic:text-mustard">
                    Max Historical Backups
                  </label>
                  <input
                    id="backup-retention"
                    type="number"
                    min={1}
                    max={100}
                    value={draft.backupRetentionCount}
                    onChange={(e) =>
                      setDraft({ ...draft, backupRetentionCount: Number(e.target.value) || 15 })
                    }
                    className="w-full px-3 py-2 text-sm tabular-nums rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep text-slate-900 dark:text-slate-100 aesthetic:text-eggnog"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep hover:opacity-90 cursor-pointer"
                >
                  Update Autosave Config
                </button>
              </div>
            </form>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-white dark:bg-slate-900 aesthetic:bg-forest p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog">
                    Local Backup Snapshots
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard">
                    Create full offline archives of all boards, notes, notebooks, and embedded drawings.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={backupLabel}
                    onChange={(e) => setBackupLabel(e.target.value)}
                    aria-label="Backup label"
                    className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep text-slate-900 dark:text-slate-100 aesthetic:text-eggnog"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreateBackup()}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard cursor-pointer"
                  >
                    Create Backup
                  </button>
                </div>
              </div>

              {backups.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 aesthetic:text-mustard/80 py-4">
                  No manual backups created yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 aesthetic:divide-mustard/15">
                  {backups.map((b) => (
                    <div key={b.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 aesthetic:text-eggnog">
                          {b.label}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard/85 tabular-nums">
                          {b.boardCount} boards · {b.noteCount} notes · {(b.fileSize / 1024).toFixed(1)} KB ·{' '}
                          {new Date(b.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRestoreBackup(b.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/30 hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised text-slate-800 dark:text-slate-200 aesthetic:text-eggnog cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {checkpoints.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-white dark:bg-slate-900 aesthetic:bg-forest p-6 space-y-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog">
                  Active Recovery Checkpoints
                </h2>
                {checkpoints.map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-2 border-t border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15">
                    <div>
                      <div className="text-sm font-medium aesthetic:text-eggnog">{c.title}</div>
                      <div className="text-xs text-slate-500 aesthetic:text-mustard/85 tabular-nums">
                        {c.documentType} · Rev {c.revision} · {new Date(c.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void restoreCheckpoint(c.id)}
                        className="px-3 py-1 text-xs rounded bg-blue-600 text-white aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:font-semibold cursor-pointer"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => void discardCheckpoint(c.id)}
                        className="px-3 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 aesthetic:border-mustard/30 aesthetic:text-eggnog cursor-pointer"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'diagnostics' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-white dark:bg-slate-900 aesthetic:bg-forest p-6 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <HardDrive className="w-5 h-5 text-slate-500 aesthetic:text-copper" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog">
                    Local Storage & Managed Assets
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard tabular-nums">
                    {assets.length} deduplicated binary assets stored locally in SQLite + filesystem
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleExportLogs}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/30 aesthetic:text-eggnog hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Diagnostics</span>
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-white dark:bg-slate-900 aesthetic:bg-forest overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog">
                  Structured Local Event Logs
                </h3>
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 aesthetic:divide-mustard/15">
                {logs.map((log) => (
                  <div key={log.id} className="px-6 py-2.5 text-xs flex items-center justify-between gap-4 font-mono">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-semibold uppercase ${
                          log.severity === 'error'
                            ? 'text-red-600 dark:text-red-400 aesthetic:text-copper'
                            : log.severity === 'warn'
                            ? 'text-amber-600 dark:text-amber-400 aesthetic:text-mustard'
                            : 'text-slate-500 dark:text-slate-400 aesthetic:text-mustard/80'
                        }`}
                      >
                        {log.severity}
                      </span>
                      <span className="text-slate-500 aesthetic:text-mustard/80">[{log.category}:{log.operation}]</span>
                      <span className="text-slate-800 dark:text-slate-200 aesthetic:text-eggnog truncate">{log.message}</span>
                    </div>
                    <span className="text-slate-400 aesthetic:text-mustard/75 tabular-nums shrink-0">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'shortcuts' && (
          <div className="space-y-6">
            <PWAInstallButton variant="card" />

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 bg-white dark:bg-slate-900 aesthetic:bg-forest p-6 space-y-6">
              <div className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog">
                  Whiteboard Keyboard Shortcuts
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  {[
                    ['V', 'Select & Move tool'],
                    ['H / Space+Drag', 'Pan infinite canvas'],
                    ['P', 'Freehand Pen tool'],
                    ['E', 'Eraser tool'],
                    ['R / O', 'Rectangle / Ellipse shape'],
                    ['A / L', 'Arrow / Connector line'],
                    ['S / T / F', 'Sticky Note / Text / Frame'],
                    ['Ctrl+Z / Ctrl+Y', 'Undo / Redo'],
                    ['Ctrl+D', 'Duplicate selected object'],
                    ['Delete / Backspace', 'Remove selected object'],
                  ].map(([key, desc]) => (
                    <div key={key} className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15">
                      <span className="text-slate-700 dark:text-slate-300 aesthetic:text-eggnog">{desc}</span>
                      <kbd className="px-2 py-0.5 text-xs font-mono rounded bg-slate-100 dark:bg-slate-800 aesthetic:bg-forest-deep text-slate-800 dark:text-slate-200 aesthetic:text-mustard border border-transparent aesthetic:border-mustard/25">
                        {key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15 space-y-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog">
                  Creative Space v1.0.0
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard">
                  Offline-first local SQLite architecture. Zero cloud lock-in. Think. Write. Draw. Create.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
