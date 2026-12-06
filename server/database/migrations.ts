import type { DatabaseSync } from 'node:sqlite';
import type {
  AppSettings,
  EmbeddedDrawingDocument,
  NoteDocument,
  WhiteboardDocument,
} from '../../src/shared/types/index';

interface Migration {
  version: number;
  name: string;
  up: (db: DatabaseSync) => void;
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

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS boards (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT DEFAULT '',
          document_version INTEGER NOT NULL DEFAULT 1,
          revision INTEGER NOT NULL DEFAULT 1,
          content_json TEXT NOT NULL,
          thumbnail_path TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS notebooks (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          parent_id TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (parent_id) REFERENCES notebooks(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS notes (
          id TEXT PRIMARY KEY,
          notebook_id TEXT,
          title TEXT NOT NULL,
          document_version INTEGER NOT NULL DEFAULT 1,
          revision INTEGER NOT NULL DEFAULT 1,
          content_json TEXT NOT NULL,
          layout_mode TEXT NOT NULL DEFAULT 'continuous',
          word_count INTEGER DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (notebook_id) REFERENCES notebooks(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS assets (
          id TEXT PRIMARY KEY,
          hash TEXT UNIQUE NOT NULL,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_size INTEGER NOT NULL,
          storage_path TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS embedded_drawings (
          id TEXT PRIMARY KEY,
          note_id TEXT NOT NULL,
          drawing_version INTEGER NOT NULL DEFAULT 1,
          content_json TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS document_history (
          id TEXT PRIMARY KEY,
          document_id TEXT NOT NULL,
          document_type TEXT NOT NULL,
          version_number INTEGER NOT NULL,
          content_json TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS recovery_checkpoints (
          id TEXT PRIMARY KEY,
          document_id TEXT NOT NULL,
          document_type TEXT NOT NULL,
          revision INTEGER NOT NULL,
          title TEXT NOT NULL,
          content_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'active',
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS backups (
          id TEXT PRIMARY KEY,
          label TEXT NOT NULL,
          file_name TEXT NOT NULL,
          file_size INTEGER NOT NULL,
          board_count INTEGER NOT NULL,
          note_count INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS diagnostic_logs (
          id TEXT PRIMARY KEY,
          timestamp INTEGER NOT NULL,
          severity TEXT NOT NULL,
          category TEXT NOT NULL,
          operation TEXT NOT NULL,
          message TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_boards_updated ON boards(updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_notes_notebook ON notes(notebook_id);
        CREATE INDEX IF NOT EXISTS idx_drawings_note ON embedded_drawings(note_id);
        CREATE INDEX IF NOT EXISTS idx_history_doc ON document_history(document_id, version_number DESC);
        CREATE INDEX IF NOT EXISTS idx_checkpoints_doc ON recovery_checkpoints(document_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_logs_ts ON diagnostic_logs(timestamp DESC);
      `);
    },
  },
  {
    version: 2,
    name: 'remove_legacy_frames',
    up: (db) => {
      const rows = db
        .prepare('SELECT id, content_json FROM boards')
        .all() as Array<{ id: string; content_json: string }>;
      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.content_json) as { objects?: Array<{ type?: string }> };
          if (Array.isArray(parsed.objects)) {
            const filtered = parsed.objects.filter((o) => o && o.type !== 'frame');
            if (filtered.length !== parsed.objects.length) {
              parsed.objects = filtered;
              db.prepare('UPDATE boards SET content_json = ? WHERE id = ?').run(
                JSON.stringify(parsed),
                row.id
              );
            }
          }
        } catch {
          // Ignore malformed rows
        }
      }
    },
  },
  {
    version: 3,
    name: 'replace_legacy_aesthetic_theme',
    up: (db) => {
      const row = db
        .prepare("SELECT value_json FROM settings WHERE key = 'app_settings'")
        .get() as { value_json: string } | undefined;
      if (!row) return;
      try {
        const parsed = JSON.parse(row.value_json) as { theme?: string };
        if (parsed.theme === 'aesthetic') {
          parsed.theme = 'aurora';
          db.prepare("UPDATE settings SET value_json = ?, updated_at = ? WHERE key = 'app_settings'").run(
            JSON.stringify(parsed),
            Date.now()
          );
        }
      } catch {
        // Ignore malformed settings JSON
      }
    },
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const existing = new Set<number>();
  const rows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  for (const row of rows) {
    existing.add(row.version);
  }

  for (const migration of MIGRATIONS) {
    if (!existing.has(migration.version)) {
      db.exec('BEGIN');
      try {
        migration.up(db);
        db.prepare(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
        ).run(migration.version, migration.name, Date.now());
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    }
  }
}

export function seedInitialWorkspaceIfEmpty(db: DatabaseSync): void {
  const now = Date.now();
  const settingsCount = (
    db.prepare('SELECT COUNT(*) as c FROM settings').get() as { c: number }
  ).c;

  if (settingsCount === 0) {
    db.prepare(
      'INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)'
    ).run('app_settings', JSON.stringify(DEFAULT_SETTINGS), now);
  }

  const boardCount = (db.prepare('SELECT COUNT(*) as c FROM boards').get() as { c: number }).c;
  const noteCount = (db.prepare('SELECT COUNT(*) as c FROM notes').get() as { c: number }).c;

  if (boardCount > 0 || noteCount > 0) {
    return;
  }

  const sampleBoardId = 'board_welcome_arch';
  const sampleBoard: WhiteboardDocument = {
    documentType: 'whiteboard',
    schemaVersion: 1,
    id: sampleBoardId,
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

  const notebookId = 'nb_personal';
  const sampleNoteId = 'note_studio_journal';
  const sampleDrawingId = 'draw_system_overview';

  const sampleDrawing: EmbeddedDrawingDocument = {
    documentType: 'embedded-drawing',
    drawingVersion: 1,
    id: sampleDrawingId,
    noteId: sampleNoteId,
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
        text: 'Local SQLite DB',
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
    id: sampleNoteId,
    notebookId,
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
            {
              type: 'text',
              text: 'Welcome to ',
            },
            {
              type: 'text',
              marks: [{ type: 'bold' }],
              text: 'Creative Space',
            },
            {
              type: 'text',
              text: '. Every note, table, and embedded diagram stays locally owned and independently editable.',
            },
          ],
        },
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Action Checklist' }],
        },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Initialize offline SQLite storage and autosave queue' }],
                },
              ],
            },
            {
              type: 'taskItem',
              attrs: { checked: false },
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Double-click or click Edit Drawing on the diagram below' }],
                },
              ],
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
            drawingId: sampleDrawingId,
            width: 640,
            height: 260,
          },
        },
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Project Milestones' }],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableHeader',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Environment' }] }],
                },
                {
                  type: 'tableHeader',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Capability' }] }],
                },
                {
                  type: 'tableHeader',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Export Formats' }] }],
                },
              ],
            },
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Whiteboard' }] }],
                },
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Infinite canvas, shapes, freehand, sticky notes' }] }],
                },
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'PNG, JPG, SVG, PDF, JSON' }] }],
                },
              ],
            },
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Notes' }] }],
                },
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Rich text, page layout, editable drawings' }] }],
                },
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'PDF, DOCX, Markdown, HTML' }] }],
                },
              ],
            },
          ],
        },
      ],
    },
    wordCount: 54,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  };

  db.exec('BEGIN');
  try {
    db.prepare(
      'INSERT INTO notebooks (id, name, parent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run(notebookId, 'Personal Studio', null, now, now);

    db.prepare(
      'INSERT INTO boards (id, name, description, document_version, revision, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      sampleBoard.id,
      sampleBoard.name,
      sampleBoard.description || '',
      sampleBoard.schemaVersion,
      sampleBoard.revision,
      JSON.stringify(sampleBoard),
      now,
      now
    );

    db.prepare(
      'INSERT INTO notes (id, notebook_id, title, document_version, revision, content_json, layout_mode, word_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      sampleNote.id,
      sampleNote.notebookId,
      sampleNote.title,
      sampleNote.schemaVersion,
      sampleNote.revision,
      JSON.stringify(sampleNote),
      sampleNote.layoutMode,
      sampleNote.wordCount,
      now,
      now
    );

    db.prepare(
      'INSERT INTO embedded_drawings (id, note_id, drawing_version, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      sampleDrawing.id,
      sampleDrawing.noteId,
      sampleDrawing.drawingVersion,
      JSON.stringify(sampleDrawing),
      now,
      now
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
