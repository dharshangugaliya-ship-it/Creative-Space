import { create } from 'zustand';
import type {
  AppSettings,
  BoardSummary,
  NotebookRecord,
  NoteSummary,
  RecoveryCheckpoint,
  ThemeMode,
} from '../shared/types';
import { workspaceApi } from '../services/api';
import { getThemeBarColor } from '../utils/pwa';

export type ActiveRoute = 'dashboard' | 'whiteboard' | 'notes' | 'split' | 'settings';

interface AppState {
  route: ActiveRoute;
  activeBoardId: string | null;
  activeNoteId: string | null;
  boards: BoardSummary[];
  notes: NoteSummary[];
  notebooks: NotebookRecord[];
  checkpoints: RecoveryCheckpoint[];
  settings: AppSettings;
  loading: boolean;
  error: string | null;
  toast: { message: string; type: 'info' | 'success' | 'error' } | null;
  headerVisible: boolean;

  initialize: () => Promise<void>;
  setHeaderVisible: (visible: boolean) => void;
  refreshLists: () => Promise<void>;
  navigate: (route: ActiveRoute, id?: string) => void;
  setTheme: (theme: ThemeMode) => Promise<void>;
  updateSettings: (next: AppSettings) => Promise<void>;
  openBoard: (id: string) => void;
  createAndOpenBoard: (name?: string) => Promise<string>;
  deleteBoard: (id: string) => Promise<void>;
  openNote: (id: string) => void;
  createAndOpenNote: (title?: string, notebookId?: string | null) => Promise<string>;
  deleteNote: (id: string) => Promise<void>;
  createNotebook: (name: string) => Promise<void>;
  restoreCheckpoint: (id: string) => Promise<void>;
  discardCheckpoint: (id: string) => Promise<void>;
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void;
  clearToast: () => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  autosaveDebounceMs: 650,
  autosaveMaxIntervalMs: 3000,
  defaultGridType: 'dots',
  defaultNoteLayout: 'continuous',
  defaultPageSize: 'A4',
  defaultLineSpacing: 1.6,
  backupRetentionCount: 15,
};

export function applyThemeToDom(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isAmethyst = theme === 'amethyst';
  const isTiramisu = theme === 'tiramisu';
  const isAurora = theme === 'aurora';
  const isBlush = theme === 'blush';
  const isLinen = theme === 'linen';
  const isLavender = theme === 'lavender';
  const isVelvet = theme === 'velvet';
  const isBotanical = theme === 'botanical';
  const shouldBeDark =
    !isAmethyst &&
    !isTiramisu &&
    !isAurora &&
    !isBlush &&
    !isLinen &&
    !isLavender &&
    !isVelvet &&
    !isBotanical &&
    (theme === 'dark' || (theme === 'system' && prefersDark));
  root.classList.toggle('dark', shouldBeDark);
  root.classList.toggle('amethyst', isAmethyst);
  root.classList.toggle('tiramisu', isTiramisu);
  root.classList.toggle('aurora', isAurora);
  root.classList.toggle('blush', isBlush);
  root.classList.toggle('linen', isLinen);
  root.classList.toggle('lavender', isLavender);
  root.classList.toggle('velvet', isVelvet);
  root.classList.toggle('botanical', isBotanical);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', getThemeBarColor(theme, prefersDark));
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  route: 'dashboard',
  activeBoardId: null,
  activeNoteId: null,
  boards: [],
  notes: [],
  notebooks: [],
  checkpoints: [],
  settings: DEFAULT_SETTINGS,
  loading: true,
  error: null,
  toast: null,
  headerVisible: true,

  setHeaderVisible: (visible) => set({ headerVisible: visible }),

  initialize: async () => {
    set({ loading: true, error: null });
    try {
      const [settings, boards, notes, notebooks, checkpoints] = await Promise.all([
        workspaceApi.getSettings(),
        workspaceApi.listBoards(),
        workspaceApi.listNotes(),
        workspaceApi.listNotebooks(),
        workspaceApi.listCheckpoints(),
      ]);
      applyThemeToDom(settings.theme);

      // Support ?autostart=whiteboard or ?autostart=notes or ?autostart=1 for quick navigation
      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const autostart = params?.get('autostart');
      let initialRoute: ActiveRoute = 'dashboard';
      let activeBoardId = boards[0]?.id ?? null;
      let activeNoteId = notes[0]?.id ?? null;
      if (autostart === 'whiteboard' && activeBoardId) initialRoute = 'whiteboard';
      if (autostart === 'notes' && activeNoteId) initialRoute = 'notes';
      if (autostart === 'split') initialRoute = 'split';

      set({
        settings,
        boards,
        notes,
        notebooks,
        checkpoints,
        activeBoardId,
        activeNoteId,
        route: initialRoute,
        loading: false,
      });
    } catch (err) {
      set({ loading: false, error: (err as Error).message });
    }
  },

  refreshLists: async () => {
    try {
      const [boards, notes, notebooks, checkpoints] = await Promise.all([
        workspaceApi.listBoards(),
        workspaceApi.listNotes(),
        workspaceApi.listNotebooks(),
        workspaceApi.listCheckpoints(),
      ]);
      set({ boards, notes, notebooks, checkpoints });
    } catch {
      // ignore transient refresh failure
    }
  },

  navigate: (route, id) => {
    if (route === 'whiteboard') {
      const boardId = id || get().activeBoardId || get().boards[0]?.id || null;
      set({ route, activeBoardId: boardId });
      return;
    }
    if (route === 'notes') {
      const noteId = id || get().activeNoteId || get().notes[0]?.id || null;
      set({ route, activeNoteId: noteId });
      return;
    }
    if (route === 'split') {
      const boardId = get().activeBoardId || get().boards[0]?.id || null;
      const noteId = get().activeNoteId || get().notes[0]?.id || null;
      set({ route, activeBoardId: boardId, activeNoteId: noteId });
      return;
    }
    set({ route });
  },

  setTheme: async (theme) => {
    const next = { ...get().settings, theme };
    applyThemeToDom(theme);
    set({ settings: next });
    try {
      await workspaceApi.saveSettings(next);
    } catch (err) {
      get().showToast(`Could not save theme preference: ${(err as Error).message}`, 'error');
    }
  },

  updateSettings: async (next) => {
    applyThemeToDom(next.theme);
    set({ settings: next });
    const saved = await workspaceApi.saveSettings(next);
    set({ settings: saved });
    get().showToast('Settings saved', 'success');
  },

  openBoard: (id) => {
    const nextRoute = get().route === 'split' ? 'split' : 'whiteboard';
    set({ route: nextRoute, activeBoardId: id });
  },

  createAndOpenBoard: async (name) => {
    const created = await workspaceApi.createBoard(name || 'Untitled Board');
    await get().refreshLists();
    const nextRoute = get().route === 'split' ? 'split' : 'whiteboard';
    set({ route: nextRoute, activeBoardId: created.id });
    return created.id;
  },

  deleteBoard: async (id) => {
    await workspaceApi.deleteBoard(id);
    const boards = await workspaceApi.listBoards();
    const activeBoardId = get().activeBoardId === id ? (boards[0]?.id ?? null) : get().activeBoardId;
    set({ boards, activeBoardId });
    get().showToast('Board deleted', 'info');
  },

  openNote: (id) => {
    const nextRoute = get().route === 'split' ? 'split' : 'notes';
    set({ route: nextRoute, activeNoteId: id });
  },

  createAndOpenNote: async (title, notebookId = null) => {
    const created = await workspaceApi.createNote(title || 'Untitled Note', notebookId);
    await get().refreshLists();
    const nextRoute = get().route === 'split' ? 'split' : 'notes';
    set({ route: nextRoute, activeNoteId: created.id });
    return created.id;
  },

  deleteNote: async (id) => {
    await workspaceApi.deleteNote(id);
    const notes = await workspaceApi.listNotes();
    const activeNoteId = get().activeNoteId === id ? (notes[0]?.id ?? null) : get().activeNoteId;
    set({ notes, activeNoteId });
    get().showToast('Note deleted', 'info');
  },

  createNotebook: async (name) => {
    await workspaceApi.createNotebook(name);
    const notebooks = await workspaceApi.listNotebooks();
    set({ notebooks });
    get().showToast(`Created notebook "${name}"`, 'success');
  },

  restoreCheckpoint: async (id) => {
    await workspaceApi.restoreCheckpoint(id);
    await get().refreshLists();
    get().showToast('Document restored from recovery checkpoint', 'success');
  },

  discardCheckpoint: async (id) => {
    await workspaceApi.discardCheckpoint(id);
    await get().refreshLists();
  },

  showToast: (message, type = 'info') => {
    set({ toast: { message, type } });
    setTimeout(() => {
      if (get().toast?.message === message) {
        set({ toast: null });
      }
    }, 3400);
  },

  clearToast: () => set({ toast: null }),
}));
