# Creative Space

**Think. Write. Draw. Create.**

An offline-first personal productivity and creative workspace combining an infinite **Whiteboard** and a rich-text **Notes** environment with independently editable embedded drawings, backed by local SQLite persistence.

## Commands

```bash
npm run dev      # Start Express + SQLite + Vite server on port 3000
npm run test     # Run unit and database integration tests
npm run lint     # TypeScript type-check (tsc --noEmit)
npm run build    # Build production client bundle
npm run start    # Run server
```

## Architecture

- **Frontend (`src/`)**: React 19, TypeScript, Tailwind CSS v4, Zustand, Tiptap v3, Zod, `jsPDF`, `docx`, `marked`, `DOMPurify`.
- **Backend (`server.ts`, `server/`)**: Express + Node `node:sqlite` (`DatabaseSync`) with WAL mode, foreign-key enforcement, versioned schema migrations, atomic asset storage, recovery checkpoints, and backup rotation.
- **Shared Pure Core (`src/shared/`)**: World-coordinate math, hit testing, bounded undo/redo history, Zod schemas, SVG exporter, and Markdown serializer.
