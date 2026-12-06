import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from '../../server/database/connection';
import { runMigrations } from '../../server/database/migrations';
import { resolveSafePath } from '../../server/security/validation';
import { RevisionConflictError, WorkspaceService } from '../../server/services/workspace-service';

function makeTempWorkspace() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-test-'));
  const db = createDatabase(path.join(tmpDir, 'test.db'));
  runMigrations(db);
  const service = new WorkspaceService(db, tmpDir);
  return { tmpDir, db, service };
}

test('SQLite board persistence enforces revision conflict checks', () => {
  const { tmpDir, db, service } = makeTempWorkspace();
  try {
    const board = service.createBoard('Architecture');
    assert.equal(board.revision, 1);

    const saved = service.saveBoard(board.id, { ...board, name: 'Architecture v2' }, 1);
    assert.equal(saved.revision, 2);

    assert.throws(
      () => service.saveBoard(board.id, { ...board, name: 'Stale' }, 1),
      RevisionConflictError
    );
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Notes and embedded drawings persist independently and cascade delete cleanly', () => {
  const { tmpDir, db, service } = makeTempWorkspace();
  try {
    const note = service.createNote('Design Spec');
    const drawing = service.upsertEmbeddedDrawing({
      documentType: 'embedded-drawing',
      drawingVersion: 1,
      id: 'draw_abc',
      noteId: note.id,
      width: 640,
      height: 300,
      background: '#ffffff',
      objects: [
        {
          id: 'r1',
          type: 'rect',
          x: 20,
          y: 20,
          width: 100,
          height: 60,
          rotation: 0,
          zIndex: 1,
          locked: false,
          style: { stroke: '#2563eb', fill: '#eff6ff', strokeWidth: 2, opacity: 1 },
        },
      ],
      assets: [],
      updatedAt: Date.now(),
    });

    const fetched = service.getEmbeddedDrawing(drawing.id);
    assert.equal(fetched?.objects.length, 1);

    // Deleting the parent note must cascade delete its embedded drawing
    service.deleteNote(note.id);
    assert.equal(service.getEmbeddedDrawing(drawing.id), null);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Asset upload validates PNG magic bytes, deduplicates hashes, and blocks path traversal', () => {
  const { tmpDir, db, service } = makeTempWorkspace();
  try {
    // Valid 1x1 PNG header + bytes
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]).toString('base64');

    const a1 = service.uploadAsset('pixel.png', 'image/png', validPng);
    const a2 = service.uploadAsset('duplicate.png', 'image/png', validPng);
    assert.equal(a1.id, a2.id); // Deduplicated via SHA-256

    const fakePng = Buffer.from('not-actually-a-png').toString('base64');
    assert.throws(() => service.uploadAsset('evil.png', 'image/png', fakePng));

    assert.equal(resolveSafePath('/tmp/assets', '../secret.txt'), null);
    assert.equal(resolveSafePath('/tmp/assets', '..'), null);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Backup creation and restoration roundtrips boards, notes, and embedded drawings', () => {
  const { tmpDir, db, service } = makeTempWorkspace();
  try {
    const board = service.createBoard('Before Backup');
    const note = service.createNote('Journal Backup');
    const backup = service.createBackup('Test Backup');

    service.deleteBoard(board.id);
    service.deleteNote(note.id);
    assert.equal(service.listBoards().length, 0);

    const restored = service.restoreBackup(backup.id);
    assert.equal(restored.boards, 1);
    assert.equal(restored.notes, 1);
    assert.equal(service.listBoards()[0].name, 'Before Backup');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Settings schema and SQLite persistence support all theme modes including lavender, velvet, and botanical', async () => {
  const { AppSettingsSchema } = await import('../../src/shared/schemas/documents');
  const { tmpDir, db, service } = makeTempWorkspace();
  try {
    const base = service.getSettings();
    for (const theme of [
      'amethyst',
      'tiramisu',
      'aurora',
      'blush',
      'linen',
      'lavender',
      'velvet',
      'botanical',
    ] as const) {
      const parsed = AppSettingsSchema.parse({ ...base, theme });
      assert.equal(parsed.theme, theme);

      const saved = service.saveSettings(parsed);
      assert.equal(saved.theme, theme);
      assert.equal(service.getSettings().theme, theme);
    }

    // Legacy stored value normalizes to aurora cleanly
    db.prepare(`UPDATE settings SET value_json = ? WHERE key = 'app_settings'`).run(
      JSON.stringify({ ...base, theme: 'aesthetic' })
    );
    assert.equal(service.getSettings().theme, 'aurora');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Note pageConfig backgroundColor passes schema validation and persists in SQLite', async () => {
  const { NoteDocumentSchema } = await import('../../src/shared/schemas/documents');
  const { tmpDir, db, service } = makeTempWorkspace();
  try {
    const note = service.createNote('Palette Note');
    const updatedPayload = NoteDocumentSchema.parse({
      ...note,
      pageConfig: {
        ...note.pageConfig,
        backgroundColor: '#EBE8F9',
      },
    });
    const saved = service.saveNote(note.id, updatedPayload, note.revision);
    assert.equal(saved.pageConfig.backgroundColor, '#EBE8F9');
    assert.equal(service.getNote(note.id)?.pageConfig.backgroundColor, '#EBE8F9');

    const velvetSaved = service.saveNote(
      note.id,
      {
        ...saved,
        pageConfig: {
          ...saved.pageConfig,
          backgroundColor: '#1E3226',
        },
      },
      saved.revision
    );
    assert.equal(velvetSaved.pageConfig.backgroundColor, '#1E3226');
    assert.equal(service.getNote(note.id)?.pageConfig.backgroundColor, '#1E3226');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
