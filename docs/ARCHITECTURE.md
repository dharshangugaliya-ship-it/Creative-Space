# Architecture & Database Overview

## Process Boundaries
- **Renderer (`src/`)**: React UI, HTML5 Canvas 2D whiteboard engine, Tiptap v3 document editor, Zustand state, and `SaveQueueCoordinator` autosave queue.
- **Server (`server.ts`, `server/`)**: Express API endpoints validating payloads with Zod, enforcing optimistic revision checks (`expectedRevision`), managing local binary assets (`data/assets/`), backups (`data/backups/`), and structured diagnostic logs.

## SQLite Schema
Tables initialized by `server/database/migrations.ts`:
- `schema_migrations` — Versioned schema tracking
- `boards` — Whiteboard documents (`content_json`, `revision`, `document_version`)
- `notebooks` — Hierarchical note folders
- `notes` — Tiptap documents (`content_json`, `layout_mode`, `word_count`, `revision`)
- `embedded_drawings` — Independently stored structured drawings linked to `notes(id)` via `ON DELETE CASCADE`
- `assets` — SHA-256 deduplicated binary metadata pointing to local files
- `settings` — Persisted application and theme preferences
- `document_history` — Periodic document revision snapshots
- `recovery_checkpoints` — Unsaved recovery snapshots
- `backups` — Local archive metadata
- `diagnostic_logs` — Structured operational events (never logs document contents)

## Security Safeguards
- Parameterized SQL statements everywhere.
- `resolveSafePath()` normalizes paths and enforces `baseDir + path.sep` containment.
- Asset uploads validate MIME type, file size (<= 10 MB), and binary magic-byte signatures.
- HTML imports and SVG uploads are sanitized against script tags, event attributes, and `javascript:` URIs.
