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
import { isUsingBrowserStorage, workspaceApi } from '../../services/api';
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

  const paletteSwatches: Record<
    'amethyst' | 'tiramisu' | 'aurora' | 'blush' | 'linen' | 'lavender' | 'velvet' | 'botanical',
    Array<{ name: string; hex: string }>
  > = {
    amethyst: [
      { name: 'Soft Lavender', hex: '#9E72C3' },
      { name: 'Bright Amethyst', hex: '#924DBF' },
      { name: 'Royal Purple', hex: '#7338A0' },
      { name: 'Deep Plum', hex: '#4A2574' },
      { name: 'Midnight Violet', hex: '#0F0529' },
    ],
    tiramisu: [
      { name: 'Cocoa Dust', hex: '#3F1604' },
      { name: 'Coffee Soak', hex: '#6E2A0B' },
      { name: 'Caramel Roast', hex: '#9C522E' },
      { name: 'Mascarpone', hex: '#EFEBE0' },
      { name: 'Golden Edge', hex: '#E2B87F' },
    ],
    aurora: [
      { name: 'Midnight Abyss', hex: '#021C25' },
      { name: 'Pine Fjord', hex: '#0E3338' },
      { name: 'Northern Jade', hex: '#165A54' },
      { name: 'Aurora Glow', hex: '#91DA73' },
      { name: 'Boreal Lime', hex: '#69B437' },
    ],
    blush: [
      { name: 'Dusty Rose', hex: '#DEC3C3' },
      { name: 'Warm Rose', hex: '#E7D3D3' },
      { name: 'Soft Blush', hex: '#F0E4E4' },
      { name: 'Petal Mist', hex: '#F9F4F4' },
      { name: 'Pure White', hex: '#FFFFFF' },
    ],
    linen: [
      { name: 'Warm Cream', hex: '#FAF7F2' },
      { name: 'Warm Sand', hex: '#E3D6C6' },
      { name: 'Muted Taupe', hex: '#B8A48A' },
      { name: 'Slate Charcoal', hex: '#5B5B5F' },
      { name: 'Obsidian Ink', hex: '#1B1C1F' },
    ],
    lavender: [
      { name: 'Lavender Whisper', hex: '#EBE8F9' },
      { name: 'Soft Lavender', hex: '#D9CFF2' },
      { name: 'Petal Lilac', hex: '#C3B1E9' },
      { name: 'Iris Lavender', hex: '#A48EDA' },
      { name: 'Royal Lavender', hex: '#7C64C0' },
      { name: 'Deep Lavender', hex: '#5B47A4' },
    ],
    velvet: [
      { name: 'Egg Nog', hex: '#FBEDC3' },
      { name: 'Mustard', hex: '#CCB363' },
      { name: 'Copper', hex: '#C27E35' },
      { name: 'Garnet', hex: '#762908' },
      { name: 'Velvet Forest', hex: '#1E3226' },
    ],
    botanical: [
      { name: 'Seafoam Green', hex: '#D7EFE5' },
      { name: 'Sage Green', hex: '#B7C5A9' },
      { name: 'Olive Green', hex: '#8A8F5A' },
      { name: 'Forest Green', hex: '#355E3B' },
      { name: 'Deep Evergreen', hex: '#1F4330' },
    ],
  };

  const activeSwatches =
    draft.theme === 'amethyst' ||
    draft.theme === 'tiramisu' ||
    draft.theme === 'aurora' ||
    draft.theme === 'blush' ||
    draft.theme === 'linen' ||
    draft.theme === 'lavender' ||
    draft.theme === 'velvet' ||
    draft.theme === 'botanical'
      ? paletteSwatches[draft.theme]
      : null;

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-canvas lavender:bg-lavender-mist velvet:bg-velvet-forest botanical:bg-botanical-seafoam">
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
            Settings
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
            Configure appearance, editor defaults, autosave intervals, local backups, and diagnostics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist w-fit">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white amethyst:bg-amethyst-bright amethyst:text-white amethyst:font-semibold tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:font-semibold aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:font-semibold blush:bg-blush-accent blush:text-white blush:font-semibold linen:bg-linen-ink linen:text-linen-cream linen:font-semibold lavender:bg-lavender-royal lavender:text-white lavender:font-semibold velvet:bg-velvet-copper velvet:text-velvet-deep velvet:font-semibold botanical:bg-botanical-forest botanical:text-white botanical:font-semibold'
                  : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:text-slate-900 dark:hover:text-slate-100 amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-cocoa aurora:hover:text-aurora-ink blush:hover:text-blush-ink linen:hover:text-linen-ink lavender:hover:text-lavender-ink velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen'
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
            className="rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-6"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label
                  htmlFor="pref-theme"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  Theme Appearance
                </label>
                <select
                  id="pref-theme"
                  value={draft.theme}
                  onChange={(e) => setDraft({ ...draft, theme: e.target.value as ThemeMode })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                  <option value="system">System Default</option>
                  <option value="amethyst">Amethyst (Lavender &amp; Midnight Violet)</option>
                  <option value="tiramisu">Tiramisu (Cocoa &amp; Mascarpone)</option>
                  <option value="aurora">Aurora (Northern Lights &amp; Pine)</option>
                  <option value="blush">Blush (Dusty Rose)</option>
                  <option value="linen">Linen (Warm Cream &amp; Charcoal)</option>
                  <option value="lavender">Soft Lavender Dreams (Pastel Violet)</option>
                  <option value="velvet">Velvet Forest &amp; Egg Nog (Forest &amp; Copper)</option>
                  <option value="botanical">Botanical Layers (Seafoam &amp; Evergreen)</option>
                </select>
                {activeSwatches && (
                  <div
                    data-testid="theme-palette-swatches"
                    className="pt-2 flex flex-wrap items-center gap-2.5"
                  >
                    {activeSwatches.map((swatch) => (
                      <div
                        key={swatch.hex}
                        className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted"
                      >
                        <span
                          className="w-3.5 h-3.5 rounded border border-black/20 amethyst:border-amethyst-soft/45 tiramisu:border-tiramisu-cocoa/25 aurora:border-aurora-glow/35 blush:border-blush-ink/25 linen:border-linen-ink/25 lavender:border-lavender-plum/30 velvet:border-velvet-mustard/40 botanical:border-botanical-evergreen/30 inline-block"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        <span>{swatch.name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="pref-grid"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  Default Whiteboard Grid
                </label>
                <select
                  id="pref-grid"
                  value={draft.defaultGridType}
                  onChange={(e) => setDraft({ ...draft, defaultGridType: e.target.value as GridType })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  <option value="dots">Dots</option>
                  <option value="lines">Lines</option>
                  <option value="none">None</option>
                </select>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="pref-layout"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  Default Note Layout
                </label>
                <select
                  id="pref-layout"
                  value={draft.defaultNoteLayout}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultNoteLayout: e.target.value as NoteLayoutMode })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  <option value="continuous">Continuous Mode</option>
                  <option value="page">Page Mode</option>
                </select>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="pref-pagesize"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  Default Page Size
                </label>
                <select
                  id="pref-pagesize"
                  value={draft.defaultPageSize}
                  onChange={(e) => setDraft({ ...draft, defaultPageSize: e.target.value as PageSize })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  <option value="A4">A4 (210 × 297 mm)</option>
                  <option value="Letter">Letter (8.5 × 11 in)</option>
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/60 aurora:border-aurora-teal/60 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-soft velvet:border-velvet-mustard/20 botanical:border-botanical-sage/55 flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen disabled:opacity-50 transition-colors cursor-pointer"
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
              className="rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                Autosave & Retention Policy
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="autosave-debounce"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted"
                  >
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
                    className="w-full px-3 py-2 text-sm tabular-nums rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="autosave-max"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted"
                  >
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
                    className="w-full px-3 py-2 text-sm tabular-nums rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="backup-retention"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted"
                  >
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
                    className="w-full px-3 py-2 text-sm tabular-nums rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen hover:opacity-90 cursor-pointer"
                >
                  Update Autosave Config
                </button>
              </div>
            </form>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                    Local Backup Snapshots
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                    Create full offline archives of all boards, notes, notebooks, and embedded drawings.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={backupLabel}
                    onChange={(e) => setBackupLabel(e.target.value)}
                    aria-label="Backup label"
                    className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreateBackup()}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen cursor-pointer"
                  >
                    Create Backup
                  </button>
                </div>
              </div>

              {backups.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted/80 tiramisu:text-tiramisu-muted/80 aurora:text-aurora-muted/80 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-mustard/80 botanical:text-botanical-muted/80 py-4">
                  No manual backups created yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 amethyst:divide-amethyst-soft/15 tiramisu:divide-tiramisu-border/55 aurora:divide-aurora-teal/55 blush:divide-blush-warm linen:divide-linen-sand lavender:divide-lavender-soft velvet:divide-velvet-mustard/15 botanical:divide-botanical-sage/45">
                  {backups.map((b) => (
                    <div key={b.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                          {b.label}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted/85 tiramisu:text-tiramisu-muted/85 aurora:text-aurora-muted/85 blush:text-blush-muted/85 linen:text-linen-slate/90 lavender:text-lavender-muted/85 velvet:text-velvet-mustard/85 botanical:text-botanical-muted/90 tabular-nums">
                          {b.boardCount} boards · {b.noteCount} notes · {(b.fileSize / 1024).toFixed(1)} KB ·{' '}
                          {new Date(b.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRestoreBackup(b.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam text-slate-800 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen cursor-pointer"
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
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                  Active Recovery Checkpoints
                </h2>
                {checkpoints.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between py-2 border-t border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-soft velvet:border-velvet-mustard/20 botanical:border-botanical-sage/55"
                  >
                    <div>
                      <div className="text-sm font-medium amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                        {c.title}
                      </div>
                      <div className="text-xs text-slate-500 amethyst:text-amethyst-muted/85 tiramisu:text-tiramisu-muted/85 aurora:text-aurora-muted/85 blush:text-blush-muted/85 linen:text-linen-slate lavender:text-lavender-muted/85 velvet:text-velvet-mustard/85 botanical:text-botanical-muted tabular-nums">
                        {c.documentType} · Rev {c.revision} · {new Date(c.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void restoreCheckpoint(c.id)}
                        className="px-3 py-1 text-xs rounded bg-blue-600 text-white amethyst:bg-amethyst-bright amethyst:text-white amethyst:font-semibold tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:font-semibold blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-royal lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white cursor-pointer"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => void discardCheckpoint(c.id)}
                        className="px-3 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen cursor-pointer"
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
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <HardDrive className="w-5 h-5 text-slate-500 amethyst:text-amethyst-bright tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-ink lavender:text-lavender-royal velvet:text-velvet-copper botanical:text-botanical-forest" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                    Local Storage & Managed Assets
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted tabular-nums">
                    {assets.length} deduplicated binary assets stored locally in{' '}
                    {isUsingBrowserStorage()
                      ? 'Browser IndexedDB (offline-ready)'
                      : 'SQLite + filesystem'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleExportLogs}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Diagnostics</span>
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-soft velvet:border-velvet-mustard/20 botanical:border-botanical-sage/55">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                  Structured Local Event Logs
                </h3>
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 amethyst:divide-amethyst-soft/15 tiramisu:divide-tiramisu-border/55 aurora:divide-aurora-teal/55 blush:divide-blush-warm linen:divide-linen-sand lavender:divide-lavender-soft velvet:divide-velvet-mustard/15 botanical:divide-botanical-sage/45">
                {logs.map((log) => (
                  <div key={log.id} className="px-6 py-2.5 text-xs flex items-center justify-between gap-4 font-mono">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-semibold uppercase ${
                          log.severity === 'error'
                            ? 'text-red-600 dark:text-red-400 amethyst:text-amethyst-bright tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent-hover linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-evergreen'
                            : log.severity === 'warn'
                            ? 'text-amber-600 dark:text-amber-400 amethyst:text-amethyst-soft tiramisu:text-tiramisu-caramel aurora:text-aurora-lime blush:text-blush-accent linen:text-linen-slate lavender:text-lavender-royal velvet:text-velvet-mustard botanical:text-botanical-olive'
                            : 'text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted/80 tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard/80 botanical:text-botanical-muted'
                        }`}
                      >
                        {log.severity}
                      </span>
                      <span className="text-slate-500 amethyst:text-amethyst-muted/80 tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard/80 botanical:text-botanical-muted">
                        [{log.category}:{log.operation}]
                      </span>
                      <span className="text-slate-800 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen truncate">
                        {log.message}
                      </span>
                    </div>
                    <span className="text-slate-400 amethyst:text-amethyst-muted/75 tiramisu:text-tiramisu-muted/75 aurora:text-aurora-muted/75 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-mustard/75 botanical:text-botanical-muted/80 tabular-nums shrink-0">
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

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-6">
              <div className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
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
                    ['S / T', 'Sticky Note / Text'],
                    ['Ctrl+Z / Ctrl+Y', 'Undo / Redo'],
                    ['Ctrl+D', 'Duplicate selected object'],
                    ['Delete / Backspace', 'Remove selected object'],
                  ].map(([key, desc]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-soft velvet:border-velvet-mustard/20 botanical:border-botanical-sage/55"
                    >
                      <span className="text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                        {desc}
                      </span>
                      <kbd className="px-2 py-0.5 text-xs font-mono rounded bg-slate-100 dark:bg-slate-800 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam text-slate-800 dark:text-slate-200 amethyst:text-amethyst-muted tiramisu:text-tiramisu-cocoa aurora:text-aurora-glow blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-mustard botanical:text-botanical-evergreen border border-transparent amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose/80 linen:border-linen-taupe/50 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage">
                        {key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-soft velvet:border-velvet-mustard/20 botanical:border-botanical-sage/55 space-y-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                  Creative Space v1.0.0
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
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
