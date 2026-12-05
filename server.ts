import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { ZodError } from 'zod';
import { migrateAndValidateWhiteboard } from './src/shared/utils/migration';
import { createDatabase, getDataDirectory } from './server/database/connection';
import { runMigrations, seedInitialWorkspaceIfEmpty } from './server/database/migrations';
import {
  RevisionConflictError,
  WorkspaceService,
} from './server/services/workspace-service';

async function startServer() {
  const dataDir = getDataDirectory();
  const db = createDatabase(path.join(dataDir, 'creative-space.db'));
  runMigrations(db);
  seedInitialWorkspaceIfEmpty(db);

  const service = new WorkspaceService(db, dataDir);
  service.addLog('info', 'lifecycle', 'startup', 'Creative Space server initialized');

  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // Search
  app.get('/api/search', (req, res) => {
    const q = String(req.query.q || '');
    res.json(service.search(q));
  });

  // Settings
  app.get('/api/settings', (_req, res) => {
    res.json(service.getSettings());
  });

  app.put('/api/settings', (req, res) => {
    try {
      const updated = service.saveSettings(req.body);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Boards
  app.get('/api/boards', (_req, res) => {
    res.json(service.listBoards());
  });

  app.post('/api/boards', (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : 'Untitled Board';
      const description = typeof req.body?.description === 'string' ? req.body.description : '';
      const created = service.createBoard(name, description);
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/boards/import', (req, res) => {
    try {
      const result = migrateAndValidateWhiteboard(req.body);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      const imported = {
        ...result.document,
        id: `board_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: `${result.document.name} (Imported)`,
        revision: 1,
        updatedAt: Date.now(),
      };
      const saved = service.saveBoard(imported.id, imported);
      res.status(201).json({ board: saved, warnings: result.warnings });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/boards/:id', (req, res) => {
    const board = service.getBoard(req.params.id);
    if (!board) {
      res.status(404).json({ error: 'Board not found.' });
      return;
    }
    res.json(board);
  });

  app.put('/api/boards/:id', (req, res) => {
    try {
      const expectedRevision =
        typeof req.body?.expectedRevision === 'number' ? req.body.expectedRevision : undefined;
      const doc = req.body?.document ?? req.body;
      const saved = service.saveBoard(req.params.id, doc, expectedRevision);
      res.json(saved);
    } catch (err) {
      if (err instanceof RevisionConflictError) {
        res.status(409).json({ error: err.message, currentRevision: err.currentRevision });
        return;
      }
      if (err instanceof ZodError) {
        res.status(400).json({ error: err.issues.map((i) => i.message).join('; ') });
        return;
      }
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/boards/:id', (req, res) => {
    const deleted = service.deleteBoard(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Board not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Notebooks
  app.get('/api/notebooks', (_req, res) => {
    res.json(service.listNotebooks());
  });

  app.post('/api/notebooks', (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : 'New Notebook';
      const parentId = typeof req.body?.parentId === 'string' ? req.body.parentId : null;
      const created = service.createNotebook(name, parentId);
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/notebooks/:id', (req, res) => {
    const deleted = service.deleteNotebook(req.params.id);
    res.json({ ok: deleted });
  });

  // Notes
  app.get('/api/notes', (_req, res) => {
    res.json(service.listNotes());
  });

  app.post('/api/notes', (req, res) => {
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title : 'Untitled Note';
      const notebookId = typeof req.body?.notebookId === 'string' ? req.body.notebookId : null;
      const created = service.createNote(title, notebookId);
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/notes/:id', (req, res) => {
    const note = service.getNote(req.params.id);
    if (!note) {
      res.status(404).json({ error: 'Note not found.' });
      return;
    }
    res.json(note);
  });

  app.put('/api/notes/:id', (req, res) => {
    try {
      const expectedRevision =
        typeof req.body?.expectedRevision === 'number' ? req.body.expectedRevision : undefined;
      const doc = req.body?.document ?? req.body;
      const saved = service.saveNote(req.params.id, doc, expectedRevision);
      res.json(saved);
    } catch (err) {
      if (err instanceof RevisionConflictError) {
        res.status(409).json({ error: err.message, currentRevision: err.currentRevision });
        return;
      }
      if (err instanceof ZodError) {
        res.status(400).json({ error: err.issues.map((i) => i.message).join('; ') });
        return;
      }
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/notes/:id', (req, res) => {
    const deleted = service.deleteNote(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Note not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Embedded Drawings (Independently stored & editable)
  app.get('/api/drawings/:id', (req, res) => {
    const drawing = service.getEmbeddedDrawing(req.params.id);
    if (!drawing) {
      res.status(404).json({ error: 'Embedded drawing not found.' });
      return;
    }
    res.json(drawing);
  });

  app.get('/api/notes/:noteId/drawings', (req, res) => {
    res.json(service.listDrawingsForNote(req.params.noteId));
  });

  app.put('/api/drawings/:id', (req, res) => {
    try {
      const saved = service.upsertEmbeddedDrawing({ ...req.body, id: req.params.id });
      res.json(saved);
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(400).json({ error: err.issues.map((i) => i.message).join('; ') });
        return;
      }
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/drawings/:id', (req, res) => {
    res.json({ ok: service.deleteEmbeddedDrawing(req.params.id) });
  });

  // Assets
  app.get('/api/assets', (_req, res) => {
    res.json(service.listAssets());
  });

  app.post('/api/assets', (req, res) => {
    try {
      const { fileName, mimeType, data } = req.body || {};
      if (typeof fileName !== 'string' || typeof mimeType !== 'string' || typeof data !== 'string') {
        res.status(400).json({ error: 'Invalid asset upload payload.' });
        return;
      }
      const record = service.uploadAsset(fileName, mimeType, data);
      res.status(201).json(record);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/assets/:id', (req, res) => {
    const asset = service.getAssetBinary(req.params.id);
    if (!asset) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(asset.buffer);
  });

  // Recovery Checkpoints
  app.get('/api/checkpoints', (_req, res) => {
    res.json(service.listActiveCheckpoints());
  });

  app.post('/api/checkpoints', (req, res) => {
    try {
      const { documentId, documentType, revision, title, contentJson } = req.body || {};
      if (
        typeof documentId !== 'string' ||
        (documentType !== 'whiteboard' && documentType !== 'note') ||
        typeof revision !== 'number' ||
        typeof title !== 'string' ||
        typeof contentJson !== 'string'
      ) {
        res.status(400).json({ error: 'Invalid checkpoint payload.' });
        return;
      }
      const saved = service.saveRecoveryCheckpoint({
        documentId,
        documentType,
        revision,
        title,
        contentJson,
      });
      res.json(saved);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/checkpoints/:id/restore', (req, res) => {
    try {
      const ok = service.restoreCheckpoint(req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'Checkpoint not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/checkpoints/:id/discard', (req, res) => {
    res.json({ ok: service.discardCheckpoint(req.params.id) });
  });

  // Backups
  app.get('/api/backups', (_req, res) => {
    res.json(service.listBackups());
  });

  app.post('/api/backups', (req, res) => {
    try {
      const label = typeof req.body?.label === 'string' ? req.body.label : 'Manual Backup';
      const backup = service.createBackup(label);
      res.status(201).json(backup);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/backups/:id/restore', (req, res) => {
    try {
      const result = service.restoreBackup(req.params.id);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Diagnostics Logs
  app.get('/api/logs', (req, res) => {
    const limit = Number(req.query.limit || 100);
    res.json(service.listLogs(limit));
  });

  const httpServer = http.createServer(app);

  // Vite Dev Middleware or Static Production Dist
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript');
        res.send(
          [
            'const sheetsMap = new Map();',
            'export function updateStyle(id, content) {',
            '  if (typeof document === "undefined") return;',
            '  let style = sheetsMap.get(id) || document.querySelector(`style[data-vite-dev-id="${CSS.escape(id)}"]`);',
            '  if (!style) {',
            '    style = document.createElement("style");',
            '    style.setAttribute("type", "text/css");',
            '    style.setAttribute("data-vite-dev-id", id);',
            '    style.textContent = content;',
            '    document.head.appendChild(style);',
            '  } else if (style.textContent !== content) {',
            '    style.textContent = content;',
            '  }',
            '  sheetsMap.set(id, style);',
            '}',
            'export function removeStyle(id) {',
            '  if (typeof document === "undefined") return;',
            '  const style = sheetsMap.get(id) || document.querySelector(`style[data-vite-dev-id="${CSS.escape(id)}"]`);',
            '  if (style) { style.remove(); sheetsMap.delete(id); }',
            '}',
            'export function createHotContext() {',
            '  return { data: {}, accept(){}, dispose(){}, prune(){}, invalidate(){}, decline(){}, on(){}, off(){}, send(){} };',
            '}',
            'export function injectQuery(url) { return url; }',
            'export class ErrorOverlay {}',
          ].join('\n'),
        );
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Creative Space running on http://localhost:${PORT}`);
  });

  const shutdown = () => {
    service.addLog('info', 'lifecycle', 'shutdown', 'Creative Space server shutting down');
    httpServer.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start Creative Space server:', err);
  process.exit(1);
});
