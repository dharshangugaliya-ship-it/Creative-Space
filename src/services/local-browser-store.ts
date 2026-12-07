import {
  AppSettingsSchema,
  EmbeddedDrawingSchema,
  NoteDocumentSchema,
  WhiteboardDocumentSchema,
} from '../shared/schemas/documents';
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
import { countWordsInTiptapNode } from '../shared/utils/markdown';
import { migrateAndValidateWhiteboard } from '../shared/utils/migration';

const DB_NAME = 'creative-space-browser-db';
const DB_VERSION = 1;

const STORE_NAMES = [
  'settings',
  'boards',
  'notebooks',
  'notes',
  'drawings',
  'assets',
  'checkpoints',
  'backups',
  'logs',
] as const;

type StoreName = (typeof STORE_NAMES)[number];

interface StoredSettingsEntry {
  key: string;
  value: AppSettings;
  updatedAt: number;
}

interface StoredBackupEntry extends BackupRecord {
  snapshotJson: string;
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

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

const MAX_ASSET_BYTES = 10 * 1024 * 1024;

function randomId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function computeDigestHex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const encoded = new TextEncoder().encode(input);
      const buf = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // fallback below
    }
  }
  let h1 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `fnv_${(h1 >>> 0).toString(16)}_${input.length}`;
}

export interface KeyValueStoreDriver {
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getAll<T>(store: StoreName): Promise<T[]>;
  put<T>(store: StoreName, value: T): Promise<void>;
  delete(store: StoreName, key: string): Promise<void>;
  clear(store: StoreName): Promise<void>;
}

export function createMemoryStoreDriver(): KeyValueStoreDriver {
  const tables = new Map<StoreName, Map<string, unknown>>();
  for (const name of STORE_NAMES) {
    tables.set(name, new Map());
  }

  const keyFor = (store: StoreName, value: unknown): string => {
    const rec = value as Record<string, unknown>;
    if (store === 'settings') return String(rec.key);
    return String(rec.id);
  };

  return {
    async get<T>(store: StoreName, key: string) {
      return tables.get(store)?.get(key) as T | undefined;
    },
    async getAll<T>(store: StoreName) {
      return Array.from(tables.get(store)?.values() ?? []) as T[];
    },
    async put<T>(store: StoreName, value: T) {
      tables.get(store)?.set(keyFor(store, value), structuredClone(value));
    },
    async delete(store: StoreName, key: string) {
      tables.get(store)?.delete(key);
    },
    async clear(store: StoreName) {
      tables.get(store)?.clear();
    },
  };
}

function createIndexedDBDriver(): KeyValueStoreDriver {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const openDb = (): Promise<IDBDatabase> => {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORE_NAMES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, {
              keyPath: name === 'settings' ? 'key' : 'id',
            });
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });
    return dbPromise;
  };

  const withStore = async <T>(
    store: StoreName,
    mode: IDBTransactionMode,
    run: (objStore: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> => {
    const db = await openDb();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const objStore = tx.objectStore(store);
      const req = run(objStore);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error(`IndexedDB error in ${store}`));
    });
  };

  return {
    get: <T>(store: StoreName, key: string) =>
      withStore<T | undefined>(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>),
    getAll: <T>(store: StoreName) =>
      withStore<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>),
    put: async <T>(store: StoreName, value: T) => {
      await withStore(store, 'readwrite', (s) => s.put(value));
    },
    delete: async (store: StoreName, key: string) => {
      await withStore(store, 'readwrite', (s) => s.delete(key));
    },
    clear: async (store: StoreName) => {
      await withStore(store, 'readwrite', (s) => s.clear());
    },
  };
}

export class LocalBrowserWorkspaceStore {
  private driver: KeyValueStoreDriver;
  private seedPromise: Promise<void> | null = null;

  constructor(driver?: KeyValueStoreDriver) {
    if (driver) {
      this.driver = driver;
    } else if (typeof indexedDB !== 'undefined') {
      this.driver = createIndexedDBDriver();
    } else {
      this.driver = createMemoryStoreDriver();
    }
  }

  private async ensureSeeded(): Promise<void> {
    if (this.seedPromise) return this.seedPromise;
    this.seedPromise = (async () => {
      const existingSettings = await this.driver.get<StoredSettingsEntry>(
        'settings',
        'app_settings'
      );
      if (!existingSettings) {
        await this.driver.put<StoredSettingsEntry>('settings', {
          key: 'app_settings',
          value: DEFAULT_SETTINGS,
          updatedAt: Date.now(),
        });
      }

      const [boards, notes] = await Promise.all([
        this.driver.getAll<WhiteboardDocument>('boards'),
        this.driver.getAll<NoteDocument>('notes'),
      ]);

      if (boards.length > 0 || notes.length > 0) return;

      const now = Date.now();
      const sampleBoard: WhiteboardDocument = {
        documentType: 'whiteboard',
        schemaVersion: 1,
        id: 'board_welcome_arch',
        name: 'Product Architecture Map',
        description: 'Visual workspace map connecting ideas, milestones, and system blocks.',
        canvas: {
          background: '#ffffff',
          gridType: 'dots',
          gridVisible: true,
          snapToGrid: false,
        },
        viewport: { x: 80, y: 60, zoom: 1 },
        objects: [
          {
            id: 'rect_1',
            type: 'rect',
            x: 80,
            y: 120,
            width: 190,
            height: 84,
            rotation: 0,
            zIndex: 2,
            locked: false,
            text: 'Capture Ideas\n(Whiteboard)',
            style: {
              stroke: '#2563eb',
              fill: '#eff6ff',
              strokeWidth: 2,
              opacity: 1,
              fontSize: 14,
              textColor: '#1e3a8a',
            },
          },
          {
            id: 'arrow_1',
            type: 'arrow',
            x: 270,
            y: 162,
            width: 90,
            height: 1,
            rotation: 0,
            zIndex: 3,
            locked: false,
            points: [
              { x: 270, y: 162 },
              { x: 360, y: 162 },
            ],
            startObjectId: 'rect_1',
            endObjectId: 'diamond_1',
            style: { stroke: '#475569', fill: 'transparent', strokeWidth: 2, opacity: 1 },
          },
          {
            id: 'diamond_1',
            type: 'diamond',
            x: 360,
            y: 102,
            width: 150,
            height: 120,
            rotation: 0,
            zIndex: 4,
            locked: false,
            text: 'Structure?',
            style: {
              stroke: '#0d9488',
              fill: '#f0fdfa',
              strokeWidth: 2,
              opacity: 1,
              fontSize: 14,
              textColor: '#134e4a',
            },
          },
          {
            id: 'arrow_2',
            type: 'arrow',
            x: 510,
            y: 162,
            width: 70,
            height: 1,
            rotation: 0,
            zIndex: 5,
            locked: false,
            points: [
              { x: 510, y: 162 },
              { x: 580, y: 162 },
            ],
            startObjectId: 'diamond_1',
            endObjectId: 'sticky_1',
            style: { stroke: '#475569', fill: 'transparent', strokeWidth: 2, opacity: 1 },
          },
          {
            id: 'sticky_1',
            type: 'sticky',
            x: 580,
            y: 102,
            width: 150,
            height: 130,
            rotation: 0,
            zIndex: 6,
            locked: false,
            stickyColor: '#fef08a',
            text: 'Embed editable diagrams directly inside Notes!',
            style: { stroke: '#eab308', fill: '#fef08a', strokeWidth: 1, opacity: 1, fontSize: 14 },
          },
        ],
        assets: [],
        revision: 1,
        updatedAt: now,
      };

      const notebook: NotebookRecord = {
        id: 'nb_personal',
        name: 'Personal Studio',
        parentId: null,
        createdAt: now,
        updatedAt: now,
      };

      const sampleDrawing: EmbeddedDrawingDocument = {
        documentType: 'embedded-drawing',
        drawingVersion: 1,
        id: 'draw_system_overview',
        noteId: 'note_studio_journal',
        width: 640,
        height: 260,
        background: '#ffffff',
        objects: [
          {
            id: 'ed_rect_1',
            type: 'rect',
            x: 40,
            y: 75,
            width: 155,
            height: 76,
            rotation: 0,
            zIndex: 1,
            locked: false,
            text: 'Local Offline DB',
            style: {
              stroke: '#2563eb',
              fill: '#eff6ff',
              strokeWidth: 2,
              opacity: 1,
              fontSize: 14,
              textColor: '#1e3a8a',
            },
          },
          {
            id: 'ed_arrow_1',
            type: 'arrow',
            x: 195,
            y: 113,
            width: 65,
            height: 1,
            rotation: 0,
            zIndex: 2,
            locked: false,
            points: [
              { x: 195, y: 113 },
              { x: 260, y: 113 },
            ],
            style: { stroke: '#334155', fill: 'transparent', strokeWidth: 2, opacity: 1 },
          },
          {
            id: 'ed_ellipse_1',
            type: 'ellipse',
            x: 260,
            y: 70,
            width: 150,
            height: 86,
            rotation: 0,
            zIndex: 3,
            locked: false,
            text: 'Notes Document',
            style: {
              stroke: '#0d9488',
              fill: '#f0fdfa',
              strokeWidth: 2,
              opacity: 1,
              fontSize: 14,
              textColor: '#134e4a',
            },
          },
          {
            id: 'ed_arrow_2',
            type: 'arrow',
            x: 410,
            y: 113,
            width: 55,
            height: 1,
            rotation: 0,
            zIndex: 4,
            locked: false,
            points: [
              { x: 410, y: 113 },
              { x: 465, y: 113 },
            ],
            style: { stroke: '#334155', fill: 'transparent', strokeWidth: 2, opacity: 1 },
          },
          {
            id: 'ed_sticky_1',
            type: 'sticky',
            x: 465,
            y: 62,
            width: 140,
            height: 105,
            rotation: 0,
            zIndex: 5,
            locked: false,
            stickyColor: '#dcfce7',
            text: 'Click Edit Drawing to modify any shape.',
            style: { stroke: '#22c55e', fill: '#dcfce7', strokeWidth: 1, opacity: 1, fontSize: 13 },
          },
        ],
        assets: [],
        updatedAt: now,
      };

      const sampleNote: NoteDocument = {
        documentType: 'note',
        schemaVersion: 1,
        id: 'note_studio_journal',
        notebookId: notebook.id,
        title: 'Weekly Studio Journal',
        layoutMode: 'continuous',
        pageConfig: {
          pageSize: 'A4',
          orientation: 'portrait',
          margins: 'normal',
          showHeader: true,
          headerText: 'Creative Space — Personal Workspace',
          showFooter: true,
          footerText: 'Offline Local Archive',
          showPageNumbers: true,
          continuousWidth: 'standard',
        },
        content: {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { level: 1 },
              content: [{ type: 'text', text: 'Weekly Studio Journal' }],
            },
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Welcome to ' },
                { type: 'text', marks: [{ type: 'bold' }], text: 'Creative Space' },
                {
                  type: 'text',
                  text: '. Every note, table, and embedded diagram stays locally owned and independently editable.',
                },
              ],
            },
            {
              type: 'heading',
              attrs: { level: 2 },
              content: [{ type: 'text', text: 'Embedded Editable Diagram' }],
            },
            {
              type: 'embeddedDrawing',
              attrs: {
                drawingId: sampleDrawing.id,
                width: 640,
                height: 260,
              },
            },
          ],
        },
        wordCount: 34,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };

      await Promise.all([
        this.driver.put('notebooks', notebook),
        this.driver.put('boards', sampleBoard),
        this.driver.put('notes', sampleNote),
        this.driver.put('drawings', sampleDrawing),
      ]);
      await this.addLog('info', 'lifecycle', 'startup', 'Browser offline workspace initialized');
    })();

    return this.seedPromise;
  }

  private async addLog(
    severity: 'info' | 'warn' | 'error',
    category: string,
    operation: string,
    message: string
  ): Promise<void> {
    try {
      const log: DiagnosticLog = {
        id: randomId('log'),
        timestamp: Date.now(),
        severity,
        category,
        operation,
        message: message.slice(0, 500),
      };
      await this.driver.put('logs', log);
    } catch {
      // ignore logging error
    }
  }

  async getSettings(): Promise<AppSettings> {
    await this.ensureSeeded();
    const row = await this.driver.get<StoredSettingsEntry>('settings', 'app_settings');
    if (!row) return { ...DEFAULT_SETTINGS };
    const raw = { ...(row.value as unknown as Record<string, unknown>) };
    if (raw.theme === 'aesthetic') raw.theme = 'aurora';
    return AppSettingsSchema.parse(raw) as AppSettings;
  }

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    await this.ensureSeeded();
    const parsed = AppSettingsSchema.parse(settings) as AppSettings;
    await this.driver.put<StoredSettingsEntry>('settings', {
      key: 'app_settings',
      value: parsed,
      updatedAt: Date.now(),
    });
    return parsed;
  }

  async listBoards(): Promise<BoardSummary[]> {
    await this.ensureSeeded();
    const docs = await this.driver.getAll<WhiteboardDocument>('boards');
    return docs
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((d) => ({
        id: d.id,
        name: d.name,
        description: d.description || '',
        documentVersion: d.schemaVersion || 1,
        objectCount: Array.isArray(d.objects) ? d.objects.length : 0,
        revision: d.revision,
        createdAt: d.updatedAt,
        updatedAt: d.updatedAt,
      }));
  }

  async getBoard(id: string): Promise<WhiteboardDocument> {
    await this.ensureSeeded();
    const doc = await this.driver.get<WhiteboardDocument>('boards', id);
    if (!doc) {
      const err = new Error('Board not found') as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    return doc;
  }

  async createBoard(name: string, description: string = ''): Promise<WhiteboardDocument> {
    await this.ensureSeeded();
    const settings = await this.getSettings();
    const now = Date.now();
    const doc: WhiteboardDocument = {
      documentType: 'whiteboard',
      schemaVersion: 1,
      id: randomId('board'),
      name: name.trim() || 'Untitled Board',
      description: description.trim(),
      canvas: {
        background: '#ffffff',
        gridType: settings.defaultGridType,
        gridVisible: true,
        snapToGrid: false,
      },
      viewport: { x: 0, y: 0, zoom: 1 },
      objects: [],
      assets: [],
      revision: 1,
      updatedAt: now,
    };
    await this.driver.put('boards', doc);
    await this.addLog('info', 'whiteboard', 'createBoard', `Created board ${doc.id}`);
    return doc;
  }

  async importBoard(jsonPayload: unknown): Promise<{ board: WhiteboardDocument; warnings: string[] }> {
    await this.ensureSeeded();
    const result = migrateAndValidateWhiteboard(jsonPayload);
    if (!result.ok) {
      throw new Error(result.error);
    }
    const now = Date.now();
    const imported: WhiteboardDocument = {
      ...result.document,
      id: randomId('board'),
      name: `${result.document.name} (Imported)`,
      revision: 1,
      updatedAt: now,
    };
    await this.driver.put('boards', imported);
    await this.addLog('info', 'whiteboard', 'importBoard', `Imported board ${imported.id}`);
    return { board: imported, warnings: result.warnings };
  }

  async saveBoard(
    id: string,
    payload: WhiteboardDocument,
    expectedRevision?: number
  ): Promise<WhiteboardDocument> {
    await this.ensureSeeded();
    const parsed = WhiteboardDocumentSchema.parse(payload) as WhiteboardDocument;
    if (parsed.id !== id) throw new Error('Board ID mismatch.');

    const existing = await this.driver.get<WhiteboardDocument>('boards', id);
    const now = Date.now();

    if (!existing) {
      const inserted: WhiteboardDocument = { ...parsed, revision: 1, updatedAt: now };
      await this.driver.put('boards', inserted);
      return inserted;
    }

    if (expectedRevision !== undefined && existing.revision !== expectedRevision) {
      const err = new Error(
        `Revision conflict for board ${id}: expected ${expectedRevision}, got ${existing.revision}`
      ) as Error & { status?: number };
      err.status = 409;
      throw err;
    }

    const nextDoc: WhiteboardDocument = {
      ...parsed,
      revision: existing.revision + 1,
      updatedAt: now,
    };
    await this.driver.put('boards', nextDoc);
    await this.resolveCheckpointsForDocument(id);
    return nextDoc;
  }

  async deleteBoard(id: string): Promise<{ ok: boolean }> {
    await this.ensureSeeded();
    await this.driver.delete('boards', id);
    await this.addLog('info', 'whiteboard', 'deleteBoard', `Deleted board ${id}`);
    return { ok: true };
  }

  async listNotebooks(): Promise<NotebookRecord[]> {
    await this.ensureSeeded();
    const rows = await this.driver.getAll<NotebookRecord>('notebooks');
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }

  async createNotebook(name: string, parentId: string | null = null): Promise<NotebookRecord> {
    await this.ensureSeeded();
    const now = Date.now();
    const rec: NotebookRecord = {
      id: randomId('nb'),
      name: name.trim() || 'New Notebook',
      parentId,
      createdAt: now,
      updatedAt: now,
    };
    await this.driver.put('notebooks', rec);
    return rec;
  }

  async deleteNotebook(id: string): Promise<{ ok: boolean }> {
    await this.ensureSeeded();
    await this.driver.delete('notebooks', id);
    const notes = await this.driver.getAll<NoteDocument>('notes');
    for (const n of notes) {
      if (n.notebookId === id) {
        await this.driver.put('notes', { ...n, notebookId: null });
      }
    }
    return { ok: true };
  }

  async listNotes(): Promise<NoteSummary[]> {
    await this.ensureSeeded();
    const docs = await this.driver.getAll<NoteDocument>('notes');
    return docs
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((n) => ({
        id: n.id,
        notebookId: n.notebookId,
        title: n.title,
        layoutMode: n.layoutMode,
        wordCount: n.wordCount,
        revision: n.revision,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
      }));
  }

  async getNote(id: string): Promise<NoteDocument> {
    await this.ensureSeeded();
    const doc = await this.driver.get<NoteDocument>('notes', id);
    if (!doc) {
      const err = new Error('Note not found') as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    return doc;
  }

  async createNote(title: string, notebookId: string | null = null): Promise<NoteDocument> {
    await this.ensureSeeded();
    const settings = await this.getSettings();
    const now = Date.now();
    const cleanTitle = title.trim() || 'Untitled Note';
    const doc: NoteDocument = {
      documentType: 'note',
      schemaVersion: 1,
      id: randomId('note'),
      notebookId,
      title: cleanTitle,
      layoutMode: settings.defaultNoteLayout,
      pageConfig: {
        pageSize: settings.defaultPageSize,
        orientation: 'portrait',
        margins: 'normal',
        showHeader: true,
        headerText: cleanTitle,
        showFooter: true,
        footerText: 'Creative Space',
        showPageNumbers: true,
        continuousWidth: 'standard',
      },
      content: {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1 },
            content: [{ type: 'text', text: cleanTitle }],
          },
          { type: 'paragraph' },
        ],
      },
      wordCount: countWordsInTiptapNode({
        type: 'doc',
        content: [{ type: 'heading', content: [{ type: 'text', text: cleanTitle }] }],
      }),
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    await this.driver.put('notes', doc);
    await this.addLog('info', 'notes', 'createNote', `Created note ${doc.id}`);
    return doc;
  }

  async saveNote(
    id: string,
    payload: NoteDocument,
    expectedRevision?: number
  ): Promise<NoteDocument> {
    await this.ensureSeeded();
    const parsed = NoteDocumentSchema.parse(payload) as NoteDocument;
    if (parsed.id !== id) throw new Error('Note ID mismatch.');

    const wordCount = countWordsInTiptapNode(parsed.content);
    const existing = await this.driver.get<NoteDocument>('notes', id);
    const now = Date.now();

    if (!existing) {
      const inserted: NoteDocument = {
        ...parsed,
        wordCount,
        revision: 1,
        createdAt: parsed.createdAt || now,
        updatedAt: now,
      };
      await this.driver.put('notes', inserted);
      return inserted;
    }

    if (expectedRevision !== undefined && existing.revision !== expectedRevision) {
      const err = new Error(
        `Revision conflict for note ${id}: expected ${expectedRevision}, got ${existing.revision}`
      ) as Error & { status?: number };
      err.status = 409;
      throw err;
    }

    const nextDoc: NoteDocument = {
      ...parsed,
      wordCount,
      revision: existing.revision + 1,
      createdAt: existing.createdAt,
      updatedAt: now,
    };
    await this.driver.put('notes', nextDoc);
    await this.resolveCheckpointsForDocument(id);
    return nextDoc;
  }

  async deleteNote(id: string): Promise<{ ok: boolean }> {
    await this.ensureSeeded();
    await this.driver.delete('notes', id);
    const drawings = await this.driver.getAll<EmbeddedDrawingDocument>('drawings');
    for (const d of drawings) {
      if (d.noteId === id) {
        await this.driver.delete('drawings', d.id);
      }
    }
    await this.addLog('info', 'notes', 'deleteNote', `Deleted note ${id}`);
    return { ok: true };
  }

  async getDrawing(id: string): Promise<EmbeddedDrawingDocument> {
    await this.ensureSeeded();
    const doc = await this.driver.get<EmbeddedDrawingDocument>('drawings', id);
    if (!doc) {
      const err = new Error('Drawing not found') as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    return doc;
  }

  async listDrawingsForNote(noteId: string): Promise<EmbeddedDrawingDocument[]> {
    await this.ensureSeeded();
    const drawings = await this.driver.getAll<EmbeddedDrawingDocument>('drawings');
    return drawings.filter((d) => d.noteId === noteId);
  }

  async saveDrawing(drawing: EmbeddedDrawingDocument): Promise<EmbeddedDrawingDocument> {
    await this.ensureSeeded();
    const parsed = EmbeddedDrawingSchema.parse(drawing) as EmbeddedDrawingDocument;
    const saved: EmbeddedDrawingDocument = { ...parsed, updatedAt: Date.now() };
    await this.driver.put('drawings', saved);
    return saved;
  }

  async deleteDrawing(id: string): Promise<{ ok: boolean }> {
    await this.ensureSeeded();
    await this.driver.delete('drawings', id);
    return { ok: true };
  }

  async listAssets(): Promise<AssetRecord[]> {
    await this.ensureSeeded();
    const assets = await this.driver.getAll<AssetRecord>('assets');
    return assets.sort((a, b) => b.createdAt - a.createdAt);
  }

  async uploadAsset(fileName: string, mimeType: string, dataUrl: string): Promise<AssetRecord> {
    await this.ensureSeeded();
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      throw new Error(`Unsupported asset MIME type: ${mimeType}`);
    }
    const cleanB64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    const approxBytes = Math.floor((cleanB64.length * 3) / 4);
    if (approxBytes <= 0 || approxBytes > MAX_ASSET_BYTES) {
      throw new Error(`Asset size must be between 1 byte and ${MAX_ASSET_BYTES} bytes.`);
    }

    const normalizedUrl = dataUrl.startsWith('data:')
      ? dataUrl
      : `data:${mimeType};base64,${cleanB64}`;
    const hash = await computeDigestHex(normalizedUrl);
    const existing = (await this.driver.getAll<AssetRecord>('assets')).find(
      (a) => a.hash === hash
    );
    if (existing) return existing;

    const id = randomId('asset');
    const record: AssetRecord = {
      id,
      hash,
      fileName: fileName.slice(0, 255),
      mimeType,
      fileSize: approxBytes,
      storagePath: `indexeddb://${id}`,
      url: normalizedUrl,
      createdAt: Date.now(),
    };
    await this.driver.put('assets', record);
    await this.addLog('info', 'assets', 'uploadAsset', `Stored browser asset ${id}`);
    return record;
  }

  async listCheckpoints(): Promise<RecoveryCheckpoint[]> {
    await this.ensureSeeded();
    const all = await this.driver.getAll<RecoveryCheckpoint>('checkpoints');
    return all
      .filter((c) => c.status === 'active')
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  async saveCheckpoint(payload: {
    documentId: string;
    documentType: 'whiteboard' | 'note';
    revision: number;
    title: string;
    contentJson: string;
  }): Promise<RecoveryCheckpoint> {
    await this.ensureSeeded();
    const checkpoint: RecoveryCheckpoint = {
      id: `chk_${payload.documentId}`,
      documentId: payload.documentId,
      documentType: payload.documentType,
      revision: payload.revision,
      title: payload.title,
      contentJson: payload.contentJson,
      status: 'active',
      createdAt: Date.now(),
    };
    await this.driver.put('checkpoints', checkpoint);
    return checkpoint;
  }

  private async resolveCheckpointsForDocument(documentId: string): Promise<void> {
    const chk = await this.driver.get<RecoveryCheckpoint>('checkpoints', `chk_${documentId}`);
    if (chk && chk.status === 'active') {
      await this.driver.put('checkpoints', { ...chk, status: 'restored' as const });
    }
  }

  async restoreCheckpoint(id: string): Promise<{ ok: boolean }> {
    await this.ensureSeeded();
    const chk = await this.driver.get<RecoveryCheckpoint>('checkpoints', id);
    if (!chk) return { ok: false };
    const payload = JSON.parse(chk.contentJson);
    if (chk.documentType === 'whiteboard') {
      await this.saveBoard(chk.documentId, payload);
    } else {
      await this.saveNote(chk.documentId, payload);
    }
    await this.driver.put('checkpoints', { ...chk, status: 'restored' as const });
    return { ok: true };
  }

  async discardCheckpoint(id: string): Promise<{ ok: boolean }> {
    await this.ensureSeeded();
    const chk = await this.driver.get<RecoveryCheckpoint>('checkpoints', id);
    if (!chk) return { ok: false };
    await this.driver.put('checkpoints', { ...chk, status: 'discarded' as const });
    return { ok: true };
  }

  async listBackups(): Promise<BackupRecord[]> {
    await this.ensureSeeded();
    const rows = await this.driver.getAll<StoredBackupEntry>('backups');
    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(({ snapshotJson: _unused, ...summary }) => summary);
  }

  async createBackup(label: string = 'Manual Backup'): Promise<BackupRecord> {
    await this.ensureSeeded();
    const [boards, notebooks, notes, drawings, settings] = await Promise.all([
      this.driver.getAll<WhiteboardDocument>('boards'),
      this.driver.getAll<NotebookRecord>('notebooks'),
      this.driver.getAll<NoteDocument>('notes'),
      this.driver.getAll<EmbeddedDrawingDocument>('drawings'),
      this.getSettings(),
    ]);

    const now = Date.now();
    const id = randomId('bkp');
    const snapshot = {
      format: 'creative-space-backup',
      version: 1,
      createdAt: now,
      label,
      boards,
      notebooks,
      notes,
      embeddedDrawings: drawings,
      settings,
    };
    const snapshotJson = JSON.stringify(snapshot);
    const entry: StoredBackupEntry = {
      id,
      label,
      fileName: `${id}.json`,
      fileSize: new TextEncoder().encode(snapshotJson).length,
      boardCount: boards.length,
      noteCount: notes.length,
      createdAt: now,
      snapshotJson,
    };
    await this.driver.put('backups', entry);

    const retention = settings.backupRetentionCount || 15;
    const all = (await this.driver.getAll<StoredBackupEntry>('backups')).sort(
      (a, b) => b.createdAt - a.createdAt
    );
    for (const old of all.slice(retention)) {
      await this.driver.delete('backups', old.id);
    }

    await this.addLog('info', 'backup', 'createBackup', `Created browser backup ${id}`);
    const { snapshotJson: _unused, ...summary } = entry;
    return summary;
  }

  async restoreBackup(id: string): Promise<{ ok: boolean; boards: number; notes: number }> {
    await this.ensureSeeded();
    const entry = await this.driver.get<StoredBackupEntry>('backups', id);
    if (!entry) throw new Error('Backup not found.');
    const parsed = JSON.parse(entry.snapshotJson) as {
      format: string;
      boards: WhiteboardDocument[];
      notebooks: NotebookRecord[];
      notes: NoteDocument[];
      embeddedDrawings: EmbeddedDrawingDocument[];
      settings?: AppSettings;
    };
    if (parsed.format !== 'creative-space-backup') {
      throw new Error('Invalid backup archive format.');
    }

    await Promise.all([
      this.driver.clear('drawings'),
      this.driver.clear('notes'),
      this.driver.clear('notebooks'),
      this.driver.clear('boards'),
    ]);

    for (const nb of parsed.notebooks || []) await this.driver.put('notebooks', nb);
    for (const b of parsed.boards || []) await this.driver.put('boards', b);
    for (const n of parsed.notes || []) await this.driver.put('notes', n);
    for (const d of parsed.embeddedDrawings || []) await this.driver.put('drawings', d);
    if (parsed.settings) {
      await this.saveSettings(parsed.settings);
    }

    await this.addLog('info', 'backup', 'restoreBackup', `Restored browser backup ${id}`);
    return {
      ok: true,
      boards: (parsed.boards || []).length,
      notes: (parsed.notes || []).length,
    };
  }

  async search(q: string): Promise<{ boards: BoardSummary[]; notes: NoteSummary[] }> {
    await this.ensureSeeded();
    const query = q.trim().toLowerCase();
    const [boards, notes] = await Promise.all([this.listBoards(), this.listNotes()]);
    return {
      boards: boards.filter(
        (b) =>
          b.name.toLowerCase().includes(query) ||
          b.description.toLowerCase().includes(query)
      ),
      notes: notes.filter((n) => n.title.toLowerCase().includes(query)),
    };
  }

  async listLogs(limit: number = 100): Promise<DiagnosticLog[]> {
    await this.ensureSeeded();
    const safeLimit = Math.min(500, Math.max(1, limit));
    const logs = await this.driver.getAll<DiagnosticLog>('logs');
    return logs.sort((a, b) => b.timestamp - a.timestamp).slice(0, safeLimit);
  }
}

export const localBrowserStore = new LocalBrowserWorkspaceStore();
