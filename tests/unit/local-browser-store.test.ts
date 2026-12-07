import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LocalBrowserWorkspaceStore,
  createMemoryStoreDriver,
} from '../../src/services/local-browser-store';
import { WhiteboardDocumentSchema } from '../../src/shared/schemas/documents';

test('LocalBrowserWorkspaceStore seeds initial workspace and persists settings', async () => {
  const store = new LocalBrowserWorkspaceStore(createMemoryStoreDriver());

  const boards = await store.listBoards();
  const notes = await store.listNotes();
  const notebooks = await store.listNotebooks();

  assert.equal(boards.length, 1);
  assert.equal(boards[0].id, 'board_welcome_arch');
  assert.equal(notes.length, 1);
  assert.equal(notes[0].id, 'note_studio_journal');
  assert.equal(notebooks.length, 1);

  const initialSettings = await store.getSettings();
  assert.equal(initialSettings.theme, 'light');

  const updated = await store.saveSettings({
    ...initialSettings,
    theme: 'botanical',
    defaultPageSize: 'Letter',
  });
  assert.equal(updated.theme, 'botanical');
  assert.equal((await store.getSettings()).defaultPageSize, 'Letter');
});

test('LocalBrowserWorkspaceStore handles board/note CRUD and optimistic revision conflicts', async () => {
  const store = new LocalBrowserWorkspaceStore(createMemoryStoreDriver());

  const board = await store.createBoard('Roadmap', 'Q3 planning');
  assert.equal(board.revision, 1);

  const saved = await store.saveBoard(board.id, { ...board, name: 'Roadmap v2' }, 1);
  assert.equal(saved.revision, 2);
  assert.equal(saved.name, 'Roadmap v2');

  await assert.rejects(
    () => store.saveBoard(board.id, { ...saved, name: 'Stale write' }, 1),
    (err: Error & { status?: number }) => err.status === 409
  );

  const note = await store.createNote('Meeting Notes', 'nb_personal');
  assert.equal(note.revision, 1);

  const savedNote = await store.saveNote(note.id, { ...note, title: 'Meeting Notes Updated' }, 1);
  assert.equal(savedNote.revision, 2);

  await store.saveDrawing({
    documentType: 'embedded-drawing',
    drawingVersion: 1,
    id: 'draw_test_1',
    noteId: note.id,
    width: 400,
    height: 240,
    background: '#ffffff',
    objects: [],
    assets: [],
    updatedAt: Date.now(),
  });
  assert.equal((await store.listDrawingsForNote(note.id)).length, 1);

  await store.deleteNote(note.id);
  assert.equal((await store.listDrawingsForNote(note.id)).length, 0);
});

test('LocalBrowserWorkspaceStore stores data URL assets compatible with WhiteboardDocumentSchema', async () => {
  const store = new LocalBrowserWorkspaceStore(createMemoryStoreDriver());
  const sampleBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const dataUrl = `data:image/png;base64,${sampleBase64}`;

  const asset = await store.uploadAsset('pixel.png', 'image/png', dataUrl);
  assert.equal(asset.url, dataUrl);
  assert.equal((await store.listAssets()).length, 1);

  // Deduplicates identical content
  const asset2 = await store.uploadAsset('pixel-copy.png', 'image/png', dataUrl);
  assert.equal(asset2.id, asset.id);
  assert.equal((await store.listAssets()).length, 1);

  // Validate large data URL passes WhiteboardDocumentSchema
  const board = await store.createBoard('Image Test');
  const parsed = WhiteboardDocumentSchema.parse({
    ...board,
    objects: [
      {
        id: 'img_1',
        type: 'image',
        x: 10,
        y: 20,
        width: 100,
        height: 100,
        rotation: 0,
        zIndex: 1,
        locked: false,
        assetId: asset.id,
        src: asset.url,
        style: {
          stroke: '#000000',
          fill: 'transparent',
          strokeWidth: 1,
          opacity: 1,
        },
      },
    ],
    assets: [asset.id],
  });
  assert.equal(parsed.objects.length, 1);
});

test('LocalBrowserWorkspaceStore creates, restores backups and supports search', async () => {
  const store = new LocalBrowserWorkspaceStore(createMemoryStoreDriver());
  const customBoard = await store.createBoard('Quantum Topology Diagram', 'Microservices layout');
  const backup = await store.createBackup('Before cleanup');
  assert.equal(backup.boardCount, 2);

  await store.deleteBoard(customBoard.id);
  assert.equal((await store.listBoards()).length, 1);

  const restored = await store.restoreBackup(backup.id);
  assert.equal(restored.ok, true);
  assert.equal(restored.boards, 2);
  assert.equal((await store.listBoards()).length, 2);

  const searchRes = await store.search('Quantum Topology');
  assert.equal(searchRes.boards.length, 1);
  assert.equal(searchRes.boards[0].id, customBoard.id);
});
