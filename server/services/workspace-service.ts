import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  AppSettingsSchema,
  EmbeddedDrawingSchema,
  NoteDocumentSchema,
  WhiteboardDocumentSchema,
} from '../../src/shared/schemas/documents';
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
} from '../../src/shared/types/index';
import { countWordsInTiptapNode } from '../../src/shared/utils/markdown';
import {
  ALLOWED_IMAGE_MIMES,
  MAX_ASSET_BYTES,
  resolveSafePath,
  verifyImageSignature,
} from '../security/validation';

export class RevisionConflictError extends Error {
  public currentRevision: number;
  constructor(message: string, currentRevision: number) {
    super(message);
    this.name = 'RevisionConflictError';
    this.currentRevision = currentRevision;
  }
}

export class WorkspaceService {
  private db: DatabaseSync;
  private dataDir: string;

  constructor(db: DatabaseSync, dataDir: string) {
    this.db = db;
    this.dataDir = path.resolve(dataDir);
    fs.mkdirSync(path.join(this.dataDir, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(this.dataDir, 'backups'), { recursive: true });
  }

  public addLog(
    severity: 'info' | 'warn' | 'error',
    category: string,
    operation: string,
    message: string
  ): void {
    try {
      const id = `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      this.db
        .prepare(
          'INSERT INTO diagnostic_logs (id, timestamp, severity, category, operation, message) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(id, Date.now(), severity, category, operation, message.slice(0, 500));
    } catch {
      // Never crash caller if logging fails
    }
  }

  public listLogs(limit: number = 100): DiagnosticLog[] {
    const safeLimit = Math.min(500, Math.max(1, limit));
    return this.db
      .prepare(
        'SELECT id, timestamp, severity, category, operation, message FROM diagnostic_logs ORDER BY timestamp DESC LIMIT ?'
      )
      .all(safeLimit) as unknown as DiagnosticLog[];
  }

  // --- BOARDS ---

  public listBoards(): BoardSummary[] {
    const rows = this.db
      .prepare(
        'SELECT id, name, description, document_version, revision, content_json, created_at, updated_at FROM boards ORDER BY updated_at DESC'
      )
      .all() as Array<{
      id: string;
      name: string;
      description: string;
      document_version: number;
      revision: number;
      content_json: string;
      created_at: number;
      updated_at: number;
    }>;

    return rows.map((r) => {
      let objectCount = 0;
      try {
        const parsed = JSON.parse(r.content_json) as { objects?: unknown[] };
        objectCount = Array.isArray(parsed.objects) ? parsed.objects.length : 0;
      } catch {
        objectCount = 0;
      }
      return {
        id: r.id,
        name: r.name,
        description: r.description || '',
        documentVersion: r.document_version,
        objectCount,
        revision: r.revision,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });
  }

  public getBoard(id: string): WhiteboardDocument | null {
    const row = this.db
      .prepare('SELECT content_json, revision, updated_at FROM boards WHERE id = ?')
      .get(id) as { content_json: string; revision: number; updated_at: number } | undefined;

    if (!row) return null;
    const parsed = JSON.parse(row.content_json) as WhiteboardDocument;
    parsed.revision = row.revision;
    parsed.updatedAt = row.updated_at;
    return parsed;
  }

  public createBoard(name: string, description: string = ''): WhiteboardDocument {
    const now = Date.now();
    const settings = this.getSettings();
    const id = `board_${now}_${crypto.randomBytes(3).toString('hex')}`;
    const doc: WhiteboardDocument = {
      documentType: 'whiteboard',
      schemaVersion: 1,
      id,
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

    this.db
      .prepare(
        'INSERT INTO boards (id, name, description, document_version, revision, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(doc.id, doc.name, doc.description || '', doc.schemaVersion, doc.revision, JSON.stringify(doc), now, now);

    this.addLog('info', 'whiteboard', 'createBoard', `Created board ${doc.id}`);
    return doc;
  }

  public saveBoard(
    id: string,
    payload: unknown,
    expectedRevision?: number
  ): WhiteboardDocument {
    const parsed = WhiteboardDocumentSchema.parse(payload) as WhiteboardDocument;
    if (parsed.id !== id) {
      throw new Error('Board ID mismatch.');
    }

    const existing = this.db
      .prepare('SELECT revision, created_at FROM boards WHERE id = ?')
      .get(id) as { revision: number; created_at: number } | undefined;

    if (!existing) {
      const now = Date.now();
      const inserted: WhiteboardDocument = {
        ...parsed,
        revision: 1,
        updatedAt: now,
      };
      this.db
        .prepare(
          'INSERT INTO boards (id, name, description, document_version, revision, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          inserted.id,
          inserted.name,
          inserted.description || '',
          inserted.schemaVersion,
          inserted.revision,
          JSON.stringify(inserted),
          now,
          now
        );
      return inserted;
    }

    if (expectedRevision !== undefined && existing.revision !== expectedRevision) {
      throw new RevisionConflictError(
        `Revision conflict for board ${id}: expected ${expectedRevision}, got ${existing.revision}`,
        existing.revision
      );
    }

    const nextRevision = existing.revision + 1;
    const now = Date.now();
    const nextDoc: WhiteboardDocument = {
      ...parsed,
      revision: nextRevision,
      updatedAt: now,
    };

    const jsonStr = JSON.stringify(nextDoc);

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          'UPDATE boards SET name = ?, description = ?, document_version = ?, revision = ?, content_json = ?, updated_at = ? WHERE id = ?'
        )
        .run(
          nextDoc.name,
          nextDoc.description || '',
          nextDoc.schemaVersion,
          nextRevision,
          jsonStr,
          now,
          id
        );

      if (nextRevision % 10 === 0) {
        const histId = `hist_${now}_${crypto.randomBytes(3).toString('hex')}`;
        this.db
          .prepare(
            'INSERT INTO document_history (id, document_id, document_type, version_number, content_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(histId, id, 'whiteboard', nextRevision, jsonStr, now);
      }

      // Mark active checkpoints for this document as resolved
      this.db
        .prepare(
          "UPDATE recovery_checkpoints SET status = 'restored' WHERE document_id = ? AND status = 'active'"
        )
        .run(id);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      this.addLog('error', 'whiteboard', 'saveBoard', `Save failed for board ${id}`);
      throw err;
    }

    return nextDoc;
  }

  public deleteBoard(id: string): boolean {
    const res = this.db.prepare('DELETE FROM boards WHERE id = ?').run(id);
    if (res.changes > 0) {
      this.addLog('info', 'whiteboard', 'deleteBoard', `Deleted board ${id}`);
      return true;
    }
    return false;
  }

  // --- NOTEBOOKS & NOTES ---

  public listNotebooks(): NotebookRecord[] {
    return this.db
      .prepare(
        'SELECT id, name, parent_id as parentId, created_at as createdAt, updated_at as updatedAt FROM notebooks ORDER BY name ASC'
      )
      .all() as unknown as NotebookRecord[];
  }

  public createNotebook(name: string, parentId: string | null = null): NotebookRecord {
    const now = Date.now();
    const id = `nb_${now}_${crypto.randomBytes(3).toString('hex')}`;
    this.db
      .prepare('INSERT INTO notebooks (id, name, parent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, name.trim() || 'New Notebook', parentId, now, now);
    return { id, name: name.trim() || 'New Notebook', parentId, createdAt: now, updatedAt: now };
  }

  public deleteNotebook(id: string): boolean {
    const res = this.db.prepare('DELETE FROM notebooks WHERE id = ?').run(id);
    return res.changes > 0;
  }

  public listNotes(): NoteSummary[] {
    return this.db
      .prepare(
        'SELECT id, notebook_id as notebookId, title, layout_mode as layoutMode, word_count as wordCount, revision, created_at as createdAt, updated_at as updatedAt FROM notes ORDER BY updated_at DESC'
      )
      .all() as unknown as NoteSummary[];
  }

  public getNote(id: string): NoteDocument | null {
    const row = this.db
      .prepare('SELECT content_json, revision, updated_at FROM notes WHERE id = ?')
      .get(id) as { content_json: string; revision: number; updated_at: number } | undefined;

    if (!row) return null;
    const parsed = JSON.parse(row.content_json) as NoteDocument;
    parsed.revision = row.revision;
    parsed.updatedAt = row.updated_at;
    return parsed;
  }

  public createNote(title: string, notebookId: string | null = null): NoteDocument {
    const now = Date.now();
    const settings = this.getSettings();
    const id = `note_${now}_${crypto.randomBytes(3).toString('hex')}`;
    const cleanTitle = title.trim() || 'Untitled Note';
    const doc: NoteDocument = {
      documentType: 'note',
      schemaVersion: 1,
      id,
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

    this.db
      .prepare(
        'INSERT INTO notes (id, notebook_id, title, document_version, revision, content_json, layout_mode, word_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        doc.id,
        doc.notebookId,
        doc.title,
        doc.schemaVersion,
        doc.revision,
        JSON.stringify(doc),
        doc.layoutMode,
        doc.wordCount,
        now,
        now
      );

    this.addLog('info', 'notes', 'createNote', `Created note ${doc.id}`);
    return doc;
  }

  public saveNote(
    id: string,
    payload: unknown,
    expectedRevision?: number
  ): NoteDocument {
    const parsed = NoteDocumentSchema.parse(payload) as NoteDocument;
    if (parsed.id !== id) {
      throw new Error('Note ID mismatch.');
    }

    const wordCount = countWordsInTiptapNode(parsed.content);
    const existing = this.db
      .prepare('SELECT revision, created_at FROM notes WHERE id = ?')
      .get(id) as { revision: number; created_at: number } | undefined;

    if (!existing) {
      const now = Date.now();
      const inserted: NoteDocument = {
        ...parsed,
        wordCount,
        revision: 1,
        createdAt: parsed.createdAt || now,
        updatedAt: now,
      };
      this.db
        .prepare(
          'INSERT INTO notes (id, notebook_id, title, document_version, revision, content_json, layout_mode, word_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          inserted.id,
          inserted.notebookId,
          inserted.title,
          inserted.schemaVersion,
          inserted.revision,
          JSON.stringify(inserted),
          inserted.layoutMode,
          wordCount,
          inserted.createdAt,
          now
        );
      return inserted;
    }

    if (expectedRevision !== undefined && existing.revision !== expectedRevision) {
      throw new RevisionConflictError(
        `Revision conflict for note ${id}: expected ${expectedRevision}, got ${existing.revision}`,
        existing.revision
      );
    }

    const nextRevision = existing.revision + 1;
    const now = Date.now();
    const nextDoc: NoteDocument = {
      ...parsed,
      wordCount,
      revision: nextRevision,
      createdAt: existing.created_at,
      updatedAt: now,
    };

    const jsonStr = JSON.stringify(nextDoc);

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          'UPDATE notes SET notebook_id = ?, title = ?, document_version = ?, revision = ?, content_json = ?, layout_mode = ?, word_count = ?, updated_at = ? WHERE id = ?'
        )
        .run(
          nextDoc.notebookId,
          nextDoc.title,
          nextDoc.schemaVersion,
          nextRevision,
          jsonStr,
          nextDoc.layoutMode,
          wordCount,
          now,
          id
        );

      if (nextRevision % 10 === 0) {
        const histId = `hist_${now}_${crypto.randomBytes(3).toString('hex')}`;
        this.db
          .prepare(
            'INSERT INTO document_history (id, document_id, document_type, version_number, content_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(histId, id, 'note', nextRevision, jsonStr, now);
      }

      this.db
        .prepare(
          "UPDATE recovery_checkpoints SET status = 'restored' WHERE document_id = ? AND status = 'active'"
        )
        .run(id);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      this.addLog('error', 'notes', 'saveNote', `Save failed for note ${id}`);
      throw err;
    }

    return nextDoc;
  }

  public deleteNote(id: string): boolean {
    const res = this.db.prepare('DELETE FROM notes WHERE id = ?').run(id);
    if (res.changes > 0) {
      this.addLog('info', 'notes', 'deleteNote', `Deleted note ${id}`);
      return true;
    }
    return false;
  }

  // --- EMBEDDED DRAWINGS ---

  public getEmbeddedDrawing(id: string): EmbeddedDrawingDocument | null {
    const row = this.db
      .prepare('SELECT content_json, updated_at FROM embedded_drawings WHERE id = ?')
      .get(id) as { content_json: string; updated_at: number } | undefined;

    if (!row) return null;
    const parsed = JSON.parse(row.content_json) as EmbeddedDrawingDocument;
    parsed.updatedAt = row.updated_at;
    return parsed;
  }

  public listDrawingsForNote(noteId: string): EmbeddedDrawingDocument[] {
    const rows = this.db
      .prepare('SELECT content_json FROM embedded_drawings WHERE note_id = ? ORDER BY created_at ASC')
      .all(noteId) as Array<{ content_json: string }>;
    return rows.map((r) => JSON.parse(r.content_json) as EmbeddedDrawingDocument);
  }

  public upsertEmbeddedDrawing(payload: unknown): EmbeddedDrawingDocument {
    const parsed = EmbeddedDrawingSchema.parse(payload) as EmbeddedDrawingDocument;
    const now = Date.now();
    const doc: EmbeddedDrawingDocument = {
      ...parsed,
      updatedAt: now,
    };

    const existing = this.db
      .prepare('SELECT id FROM embedded_drawings WHERE id = ?')
      .get(doc.id) as { id: string } | undefined;

    const jsonStr = JSON.stringify(doc);

    if (existing) {
      this.db
        .prepare(
          'UPDATE embedded_drawings SET drawing_version = ?, content_json = ?, updated_at = ? WHERE id = ?'
        )
        .run(doc.drawingVersion, jsonStr, now, doc.id);
    } else {
      this.db
        .prepare(
          'INSERT INTO embedded_drawings (id, note_id, drawing_version, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(doc.id, doc.noteId, doc.drawingVersion, jsonStr, now, now);
    }

    return doc;
  }

  public deleteEmbeddedDrawing(id: string): boolean {
    const res = this.db.prepare('DELETE FROM embedded_drawings WHERE id = ?').run(id);
    return res.changes > 0;
  }

  // --- ASSETS ---

  public uploadAsset(fileName: string, mimeType: string, base64Data: string): AssetRecord {
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      throw new Error(`Unsupported asset MIME type: ${mimeType}`);
    }
    const cleanB64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_ASSET_BYTES) {
      throw new Error(`Asset size must be between 1 byte and ${MAX_ASSET_BYTES} bytes.`);
    }
    if (!verifyImageSignature(buffer, mimeType)) {
      throw new Error('Asset file signature does not match declared MIME type.');
    }

    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    const existing = this.db
      .prepare(
        'SELECT id, hash, file_name as fileName, mime_type as mimeType, file_size as fileSize, storage_path as storagePath, created_at as createdAt FROM assets WHERE hash = ?'
      )
      .get(hash) as Omit<AssetRecord, 'url'> | undefined;

    if (existing) {
      return { ...existing, url: `/api/assets/${existing.id}` };
    }

    const extMap: Record<string, string> = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'image/svg+xml': '.svg',
    };
    const ext = extMap[mimeType] || '.bin';
    const id = `asset_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const storedName = `${id}${ext}`;
    const assetsDir = path.join(this.dataDir, 'assets');
    const targetPath = resolveSafePath(assetsDir, storedName);
    if (!targetPath) {
      throw new Error('Invalid asset storage path.');
    }

    // Atomic write: write temp file then rename
    const tmpPath = `${targetPath}.tmp`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, targetPath);

    const now = Date.now();
    this.db
      .prepare(
        'INSERT INTO assets (id, hash, file_name, mime_type, file_size, storage_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, hash, fileName.slice(0, 255), mimeType, buffer.length, storedName, now);

    this.addLog('info', 'assets', 'uploadAsset', `Stored asset ${id} (${buffer.length} bytes)`);
    return {
      id,
      hash,
      fileName: fileName.slice(0, 255),
      mimeType,
      fileSize: buffer.length,
      storagePath: storedName,
      url: `/api/assets/${id}`,
      createdAt: now,
    };
  }

  public getAssetBinary(id: string): { mimeType: string; buffer: Buffer } | null {
    const row = this.db
      .prepare('SELECT mime_type, storage_path FROM assets WHERE id = ?')
      .get(id) as { mime_type: string; storage_path: string } | undefined;

    if (!row) return null;
    const assetsDir = path.join(this.dataDir, 'assets');
    const resolved = resolveSafePath(assetsDir, row.storage_path);
    if (!resolved || !fs.existsSync(resolved)) {
      return null;
    }
    return {
      mimeType: row.mime_type,
      buffer: fs.readFileSync(resolved),
    };
  }

  public listAssets(): AssetRecord[] {
    const rows = this.db
      .prepare(
        'SELECT id, hash, file_name as fileName, mime_type as mimeType, file_size as fileSize, storage_path as storagePath, created_at as createdAt FROM assets ORDER BY created_at DESC'
      )
      .all() as Array<Omit<AssetRecord, 'url'>>;
    return rows.map((r) => ({ ...r, url: `/api/assets/${r.id}` }));
  }

  // --- SETTINGS ---

  public getSettings(): AppSettings {
    const row = this.db
      .prepare("SELECT value_json FROM settings WHERE key = 'app_settings'")
      .get() as { value_json: string } | undefined;
    if (!row) {
      return {
        theme: 'light',
        autosaveDebounceMs: 650,
        autosaveMaxIntervalMs: 3000,
        defaultGridType: 'dots',
        defaultNoteLayout: 'continuous',
        defaultPageSize: 'A4',
        defaultLineSpacing: 1.6,
        backupRetentionCount: 15,
      };
    }
    const raw = JSON.parse(row.value_json) as Record<string, unknown>;
    if (raw && raw.theme === 'aesthetic') {
      raw.theme = 'aurora';
    }
    return AppSettingsSchema.parse(raw) as AppSettings;
  }

  public saveSettings(settings: unknown): AppSettings {
    const parsed = AppSettingsSchema.parse(settings) as AppSettings;
    const now = Date.now();
    this.db
      .prepare(
        'INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
      )
      .run('app_settings', JSON.stringify(parsed), now);
    return parsed;
  }

  // --- RECOVERY CHECKPOINTS ---

  public saveRecoveryCheckpoint(input: {
    documentId: string;
    documentType: 'whiteboard' | 'note';
    revision: number;
    title: string;
    contentJson: string;
  }): RecoveryCheckpoint {
    const now = Date.now();
    const id = `chk_${input.documentId}`;
    this.db
      .prepare(
        `INSERT INTO recovery_checkpoints (id, document_id, document_type, revision, title, content_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
         ON CONFLICT(id) DO UPDATE SET
           revision = excluded.revision,
           title = excluded.title,
           content_json = excluded.content_json,
           status = 'active',
           created_at = excluded.created_at`
      )
      .run(id, input.documentId, input.documentType, input.revision, input.title, input.contentJson, now);

    return {
      id,
      documentId: input.documentId,
      documentType: input.documentType,
      revision: input.revision,
      title: input.title,
      contentJson: input.contentJson,
      status: 'active',
      createdAt: now,
    };
  }

  public listActiveCheckpoints(): RecoveryCheckpoint[] {
    return this.db
      .prepare(
        "SELECT id, document_id as documentId, document_type as documentType, revision, title, content_json as contentJson, status, created_at as createdAt FROM recovery_checkpoints WHERE status = 'active' ORDER BY created_at DESC"
      )
      .all() as unknown as RecoveryCheckpoint[];
  }

  public restoreCheckpoint(id: string): boolean {
    const chk = this.db
      .prepare('SELECT * FROM recovery_checkpoints WHERE id = ?')
      .get(id) as
      | {
          id: string;
          document_id: string;
          document_type: 'whiteboard' | 'note';
          content_json: string;
        }
      | undefined;
    if (!chk) return false;

    const payload = JSON.parse(chk.content_json);
    if (chk.document_type === 'whiteboard') {
      this.saveBoard(chk.document_id, payload);
    } else {
      this.saveNote(chk.document_id, payload);
    }
    this.db.prepare("UPDATE recovery_checkpoints SET status = 'restored' WHERE id = ?").run(id);
    this.addLog('info', 'recovery', 'restoreCheckpoint', `Restored checkpoint ${id}`);
    return true;
  }

  public discardCheckpoint(id: string): boolean {
    const res = this.db
      .prepare("UPDATE recovery_checkpoints SET status = 'discarded' WHERE id = ?")
      .run(id);
    return res.changes > 0;
  }

  // --- BACKUPS ---

  public createBackup(label: string = 'Manual Backup'): BackupRecord {
    const now = Date.now();
    const id = `bkp_${now}_${crypto.randomBytes(3).toString('hex')}`;
    const fileName = `${id}.json`;
    const backupsDir = path.join(this.dataDir, 'backups');
    const targetPath = resolveSafePath(backupsDir, fileName);
    if (!targetPath) throw new Error('Invalid backup path.');

    const boards = this.db.prepare('SELECT * FROM boards').all();
    const notebooks = this.db.prepare('SELECT * FROM notebooks').all();
    const notes = this.db.prepare('SELECT * FROM notes').all();
    const drawings = this.db.prepare('SELECT * FROM embedded_drawings').all();
    const settings = this.getSettings();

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

    const json = JSON.stringify(snapshot, null, 2);
    const tmpPath = `${targetPath}.tmp`;
    fs.writeFileSync(tmpPath, json, 'utf8');
    fs.renameSync(tmpPath, targetPath);

    const fileSize = Buffer.byteLength(json, 'utf8');
    this.db
      .prepare(
        'INSERT INTO backups (id, label, file_name, file_size, board_count, note_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, label, fileName, fileSize, boards.length, notes.length, now);

    // Rotate old backups according to retention setting
    const retention = settings.backupRetentionCount || 15;
    const oldBackups = this.db
      .prepare('SELECT id, file_name FROM backups ORDER BY created_at DESC LIMIT -1 OFFSET ?')
      .all(retention) as Array<{ id: string; file_name: string }>;

    for (const old of oldBackups) {
      const oldPath = resolveSafePath(backupsDir, old.file_name);
      if (oldPath && fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
      this.db.prepare('DELETE FROM backups WHERE id = ?').run(old.id);
    }

    this.addLog('info', 'backup', 'createBackup', `Created backup ${id}`);
    return {
      id,
      label,
      fileName,
      fileSize,
      boardCount: boards.length,
      noteCount: notes.length,
      createdAt: now,
    };
  }

  public listBackups(): BackupRecord[] {
    return this.db
      .prepare(
        'SELECT id, label, file_name as fileName, file_size as fileSize, board_count as boardCount, note_count as noteCount, created_at as createdAt FROM backups ORDER BY created_at DESC'
      )
      .all() as unknown as BackupRecord[];
  }

  public restoreBackup(id: string): { boards: number; notes: number } {
    const record = this.db
      .prepare('SELECT file_name FROM backups WHERE id = ?')
      .get(id) as { file_name: string } | undefined;
    if (!record) throw new Error('Backup not found.');

    const backupsDir = path.join(this.dataDir, 'backups');
    const resolved = resolveSafePath(backupsDir, record.file_name);
    if (!resolved || !fs.existsSync(resolved)) {
      throw new Error('Backup file missing on disk.');
    }

    const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8')) as {
      format: string;
      boards: Array<Record<string, unknown>>;
      notebooks: Array<Record<string, unknown>>;
      notes: Array<Record<string, unknown>>;
      embeddedDrawings: Array<Record<string, unknown>>;
      settings?: AppSettings;
    };

    if (parsed.format !== 'creative-space-backup') {
      throw new Error('Invalid backup archive format.');
    }

    this.db.exec('BEGIN');
    try {
      this.db.exec('DELETE FROM embedded_drawings');
      this.db.exec('DELETE FROM notes');
      this.db.exec('DELETE FROM notebooks');
      this.db.exec('DELETE FROM boards');

      for (const nb of parsed.notebooks || []) {
        this.db
          .prepare(
            'INSERT INTO notebooks (id, name, parent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(nb.id as string, nb.name as string, (nb.parent_id as string | null) ?? null, nb.created_at as number, nb.updated_at as number);
      }

      for (const b of parsed.boards || []) {
        this.db
          .prepare(
            'INSERT INTO boards (id, name, description, document_version, revision, content_json, thumbnail_path, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            b.id as string,
            b.name as string,
            (b.description as string) || '',
            (b.document_version as number) || 1,
            (b.revision as number) || 1,
            b.content_json as string,
            (b.thumbnail_path as string | null) ?? null,
            b.created_at as number,
            b.updated_at as number
          );
      }

      for (const n of parsed.notes || []) {
        this.db
          .prepare(
            'INSERT INTO notes (id, notebook_id, title, document_version, revision, content_json, layout_mode, word_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            n.id as string,
            (n.notebook_id as string | null) ?? null,
            n.title as string,
            (n.document_version as number) || 1,
            (n.revision as number) || 1,
            n.content_json as string,
            (n.layout_mode as string) || 'continuous',
            (n.word_count as number) || 0,
            n.created_at as number,
            n.updated_at as number
          );
      }

      for (const d of parsed.embeddedDrawings || []) {
        this.db
          .prepare(
            'INSERT INTO embedded_drawings (id, note_id, drawing_version, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(
            d.id as string,
            d.note_id as string,
            (d.drawing_version as number) || 1,
            d.content_json as string,
            d.created_at as number,
            d.updated_at as number
          );
      }

      if (parsed.settings) {
        const normalizedSettings =
          (parsed.settings as unknown as { theme?: string }).theme === 'aesthetic'
            ? { ...parsed.settings, theme: 'aurora' }
            : parsed.settings;
        this.saveSettings(normalizedSettings);
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      this.addLog('error', 'backup', 'restoreBackup', `Restore failed for backup ${id}`);
      throw err;
    }

    this.addLog('info', 'backup', 'restoreBackup', `Restored backup ${id}`);
    return {
      boards: (parsed.boards || []).length,
      notes: (parsed.notes || []).length,
    };
  }

  public search(query: string): { boards: BoardSummary[]; notes: NoteSummary[] } {
    const q = `%${query.trim().toLowerCase()}%`;
    const boards = this.listBoards().filter(
      (b) => b.name.toLowerCase().includes(query.trim().toLowerCase()) || b.description.toLowerCase().includes(query.trim().toLowerCase())
    );
    const notes = this.db
      .prepare(
        'SELECT id, notebook_id as notebookId, title, layout_mode as layoutMode, word_count as wordCount, revision, created_at as createdAt, updated_at as updatedAt FROM notes WHERE LOWER(title) LIKE ? ORDER BY updated_at DESC'
      )
      .all(q) as unknown as NoteSummary[];
    return { boards, notes };
  }
}
