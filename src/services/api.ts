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
  getSettings: () => request<AppSettings>('/api/settings'),
  saveSettings: (settings: AppSettings) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  search: (q: string) =>
    request<{ boards: BoardSummary[]; notes: NoteSummary[] }>(
      `/api/search?q=${encodeURIComponent(q)}`
    ),

  // Boards
  listBoards: () => request<BoardSummary[]>('/api/boards'),
  createBoard: (name: string, description: string = '') =>
    request<WhiteboardDocument>('/api/boards', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    }),
  importBoard: (jsonPayload: unknown) =>
    request<{ board: WhiteboardDocument; warnings: string[] }>('/api/boards/import', {
      method: 'POST',
      body: JSON.stringify(jsonPayload),
    }),
  getBoard: (id: string) => request<WhiteboardDocument>(`/api/boards/${encodeURIComponent(id)}`),
  saveBoard: (id: string, document: WhiteboardDocument, expectedRevision?: number) =>
    request<WhiteboardDocument>(`/api/boards/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ document, expectedRevision }),
    }),
  deleteBoard: (id: string) =>
    request<{ ok: boolean }>(`/api/boards/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Notebooks & Notes
  listNotebooks: () => request<NotebookRecord[]>('/api/notebooks'),
  createNotebook: (name: string, parentId: string | null = null) =>
    request<NotebookRecord>('/api/notebooks', {
      method: 'POST',
      body: JSON.stringify({ name, parentId }),
    }),
  deleteNotebook: (id: string) =>
    request<{ ok: boolean }>(`/api/notebooks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listNotes: () => request<NoteSummary[]>('/api/notes'),
  createNote: (title: string, notebookId: string | null = null) =>
    request<NoteDocument>('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ title, notebookId }),
    }),
  getNote: (id: string) => request<NoteDocument>(`/api/notes/${encodeURIComponent(id)}`),
  saveNote: (id: string, document: NoteDocument, expectedRevision?: number) =>
    request<NoteDocument>(`/api/notes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ document, expectedRevision }),
    }),
  deleteNote: (id: string) =>
    request<{ ok: boolean }>(`/api/notes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Embedded Drawings
  getDrawing: (id: string) =>
    request<EmbeddedDrawingDocument>(`/api/drawings/${encodeURIComponent(id)}`),
  listDrawingsForNote: (noteId: string) =>
    request<EmbeddedDrawingDocument[]>(`/api/notes/${encodeURIComponent(noteId)}/drawings`),
  saveDrawing: (drawing: EmbeddedDrawingDocument) =>
    request<EmbeddedDrawingDocument>(`/api/drawings/${encodeURIComponent(drawing.id)}`, {
      method: 'PUT',
      body: JSON.stringify(drawing),
    }),
  deleteDrawing: (id: string) =>
    request<{ ok: boolean }>(`/api/drawings/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Assets
  listAssets: () => request<AssetRecord[]>('/api/assets'),
  uploadAsset: (fileName: string, mimeType: string, dataUrl: string) =>
    request<AssetRecord>('/api/assets', {
      method: 'POST',
      body: JSON.stringify({ fileName, mimeType, data: dataUrl }),
    }),

  // Checkpoints & Backups
  listCheckpoints: () => request<RecoveryCheckpoint[]>('/api/checkpoints'),
  saveCheckpoint: (payload: {
    documentId: string;
    documentType: 'whiteboard' | 'note';
    revision: number;
    title: string;
    contentJson: string;
  }) =>
    request<RecoveryCheckpoint>('/api/checkpoints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  restoreCheckpoint: (id: string) =>
    request<{ ok: boolean }>(`/api/checkpoints/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    }),
  discardCheckpoint: (id: string) =>
    request<{ ok: boolean }>(`/api/checkpoints/${encodeURIComponent(id)}/discard`, {
      method: 'POST',
    }),

  listBackups: () => request<BackupRecord[]>('/api/backups'),
  createBackup: (label: string) =>
    request<BackupRecord>('/api/backups', {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),
  restoreBackup: (id: string) =>
    request<{ ok: boolean; boards: number; notes: number }>(
      `/api/backups/${encodeURIComponent(id)}/restore`,
      { method: 'POST' }
    ),

  // Logs
  listLogs: (limit: number = 100) => request<DiagnosticLog[]>(`/api/logs?limit=${limit}`),
};
