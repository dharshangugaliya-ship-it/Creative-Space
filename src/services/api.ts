import type {
  AppSettings,
  AssetRecord,
  BackupRecord,
  BoardSummary,
  DiagnosticLog,
  EmbeddedDrawingDocument,
  NotebookRecord,
  NoteDocument,
  NoteSummary,
  RecoveryCheckpoint,
  WhiteboardDocument,
} from '../shared/types';
import { localBrowserStore } from './local-browser-store';

let backendCheckPromise: Promise<boolean> | null = null;
let backendAvailableCache: boolean | null =
  import.meta.env?.VITE_STATIC_MODE === 'true' ? false : null;

export function isUsingBrowserStorage(): boolean {
  return backendAvailableCache === false;
}

export async function isBackendAvailable(): Promise<boolean> {
  if (backendAvailableCache !== null) return backendAvailableCache;
  if (backendCheckPromise) return backendCheckPromise;

  backendCheckPromise = (async () => {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      backendAvailableCache = false;
      return false;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        backendAvailableCache = false;
        return false;
      }
      const data = (await res.json()) as { ok?: boolean };
      backendAvailableCache = data?.ok === true;
      return backendAvailableCache;
    } catch {
      backendAvailableCache = false;
      return false;
    } finally {
      clearTimeout(timer);
    }
  })();

  return backendCheckPromise;
}

async function withBackendOrLocal<T>(
  remoteFn: () => Promise<T>,
  localFn: () => Promise<T>
): Promise<T> {
  const hasBackend = await isBackendAvailable();
  return hasBackend ? remoteFn() : localFn();
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) message = body.error;
    } catch {
      // ignore json parse failure
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return res.json() as Promise<T>;
}

export const workspaceApi = {
  getSettings: () =>
    withBackendOrLocal(
      () => request<AppSettings>('/api/settings'),
      () => localBrowserStore.getSettings()
    ),
  saveSettings: (settings: AppSettings) =>
    withBackendOrLocal(
      () =>
        request<AppSettings>('/api/settings', {
          method: 'PUT',
          body: JSON.stringify(settings),
        }),
      () => localBrowserStore.saveSettings(settings)
    ),

  search: (q: string) =>
    withBackendOrLocal(
      () =>
        request<{ boards: BoardSummary[]; notes: NoteSummary[] }>(
          `/api/search?q=${encodeURIComponent(q)}`
        ),
      () => localBrowserStore.search(q)
    ),

  // Boards
  listBoards: () =>
    withBackendOrLocal(
      () => request<BoardSummary[]>('/api/boards'),
      () => localBrowserStore.listBoards()
    ),
  createBoard: (name: string, description: string = '') =>
    withBackendOrLocal(
      () =>
        request<WhiteboardDocument>('/api/boards', {
          method: 'POST',
          body: JSON.stringify({ name, description }),
        }),
      () => localBrowserStore.createBoard(name, description)
    ),
  importBoard: (jsonPayload: unknown) =>
    withBackendOrLocal(
      () =>
        request<{ board: WhiteboardDocument; warnings: string[] }>('/api/boards/import', {
          method: 'POST',
          body: JSON.stringify(jsonPayload),
        }),
      () => localBrowserStore.importBoard(jsonPayload)
    ),
  getBoard: (id: string) =>
    withBackendOrLocal(
      () => request<WhiteboardDocument>(`/api/boards/${encodeURIComponent(id)}`),
      () => localBrowserStore.getBoard(id)
    ),
  saveBoard: (id: string, document: WhiteboardDocument, expectedRevision?: number) =>
    withBackendOrLocal(
      () =>
        request<WhiteboardDocument>(`/api/boards/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify({ document, expectedRevision }),
        }),
      () => localBrowserStore.saveBoard(id, document, expectedRevision)
    ),
  deleteBoard: (id: string) =>
    withBackendOrLocal(
      () =>
        request<{ ok: boolean }>(`/api/boards/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        }),
      () => localBrowserStore.deleteBoard(id)
    ),

  // Notebooks & Notes
  listNotebooks: () =>
    withBackendOrLocal(
      () => request<NotebookRecord[]>('/api/notebooks'),
      () => localBrowserStore.listNotebooks()
    ),
  createNotebook: (name: string, parentId: string | null = null) =>
    withBackendOrLocal(
      () =>
        request<NotebookRecord>('/api/notebooks', {
          method: 'POST',
          body: JSON.stringify({ name, parentId }),
        }),
      () => localBrowserStore.createNotebook(name, parentId)
    ),
  deleteNotebook: (id: string) =>
    withBackendOrLocal(
      () =>
        request<{ ok: boolean }>(`/api/notebooks/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        }),
      () => localBrowserStore.deleteNotebook(id)
    ),

  listNotes: () =>
    withBackendOrLocal(
      () => request<NoteSummary[]>('/api/notes'),
      () => localBrowserStore.listNotes()
    ),
  createNote: (title: string, notebookId: string | null = null) =>
    withBackendOrLocal(
      () =>
        request<NoteDocument>('/api/notes', {
          method: 'POST',
          body: JSON.stringify({ title, notebookId }),
        }),
      () => localBrowserStore.createNote(title, notebookId)
    ),
  getNote: (id: string) =>
    withBackendOrLocal(
      () => request<NoteDocument>(`/api/notes/${encodeURIComponent(id)}`),
      () => localBrowserStore.getNote(id)
    ),
  saveNote: (id: string, document: NoteDocument, expectedRevision?: number) =>
    withBackendOrLocal(
      () =>
        request<NoteDocument>(`/api/notes/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify({ document, expectedRevision }),
        }),
      () => localBrowserStore.saveNote(id, document, expectedRevision)
    ),
  deleteNote: (id: string) =>
    withBackendOrLocal(
      () =>
        request<{ ok: boolean }>(`/api/notes/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        }),
      () => localBrowserStore.deleteNote(id)
    ),

  // Embedded Drawings
  getDrawing: (id: string) =>
    withBackendOrLocal(
      () => request<EmbeddedDrawingDocument>(`/api/drawings/${encodeURIComponent(id)}`),
      () => localBrowserStore.getDrawing(id)
    ),
  listDrawingsForNote: (noteId: string) =>
    withBackendOrLocal(
      () => request<EmbeddedDrawingDocument[]>(`/api/notes/${encodeURIComponent(noteId)}/drawings`),
      () => localBrowserStore.listDrawingsForNote(noteId)
    ),
  saveDrawing: (drawing: EmbeddedDrawingDocument) =>
    withBackendOrLocal(
      () =>
        request<EmbeddedDrawingDocument>(`/api/drawings/${encodeURIComponent(drawing.id)}`, {
          method: 'PUT',
          body: JSON.stringify(drawing),
        }),
      () => localBrowserStore.saveDrawing(drawing)
    ),
  deleteDrawing: (id: string) =>
    withBackendOrLocal(
      () =>
        request<{ ok: boolean }>(`/api/drawings/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        }),
      () => localBrowserStore.deleteDrawing(id)
    ),

  // Assets
  listAssets: () =>
    withBackendOrLocal(
      () => request<AssetRecord[]>('/api/assets'),
      () => localBrowserStore.listAssets()
    ),
  uploadAsset: (fileName: string, mimeType: string, dataUrl: string) =>
    withBackendOrLocal(
      () =>
        request<AssetRecord>('/api/assets', {
          method: 'POST',
          body: JSON.stringify({ fileName, mimeType, data: dataUrl }),
        }),
      () => localBrowserStore.uploadAsset(fileName, mimeType, dataUrl)
    ),

  // Checkpoints & Backups
  listCheckpoints: () =>
    withBackendOrLocal(
      () => request<RecoveryCheckpoint[]>('/api/checkpoints'),
      () => localBrowserStore.listCheckpoints()
    ),
  saveCheckpoint: (payload: {
    documentId: string;
    documentType: 'whiteboard' | 'note';
    revision: number;
    title: string;
    contentJson: string;
  }) =>
    withBackendOrLocal(
      () =>
        request<RecoveryCheckpoint>('/api/checkpoints', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localBrowserStore.saveCheckpoint(payload)
    ),
  restoreCheckpoint: (id: string) =>
    withBackendOrLocal(
      () =>
        request<{ ok: boolean }>(`/api/checkpoints/${encodeURIComponent(id)}/restore`, {
          method: 'POST',
        }),
      () => localBrowserStore.restoreCheckpoint(id)
    ),
  discardCheckpoint: (id: string) =>
    withBackendOrLocal(
      () =>
        request<{ ok: boolean }>(`/api/checkpoints/${encodeURIComponent(id)}/discard`, {
          method: 'POST',
        }),
      () => localBrowserStore.discardCheckpoint(id)
    ),

  listBackups: () =>
    withBackendOrLocal(
      () => request<BackupRecord[]>('/api/backups'),
      () => localBrowserStore.listBackups()
    ),
  createBackup: (label: string) =>
    withBackendOrLocal(
      () =>
        request<BackupRecord>('/api/backups', {
          method: 'POST',
          body: JSON.stringify({ label }),
        }),
      () => localBrowserStore.createBackup(label)
    ),
  restoreBackup: (id: string) =>
    withBackendOrLocal(
      () =>
        request<{ ok: boolean; boards: number; notes: number }>(
          `/api/backups/${encodeURIComponent(id)}/restore`,
          { method: 'POST' }
        ),
      () => localBrowserStore.restoreBackup(id)
    ),

  // Logs
  listLogs: (limit: number = 100) =>
    withBackendOrLocal(
      () => request<DiagnosticLog[]>(`/api/logs?limit=${limit}`),
      () => localBrowserStore.listLogs(limit)
    ),
};
