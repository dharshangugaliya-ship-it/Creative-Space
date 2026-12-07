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
- **Browser Offline Fallback (`src/services/local-browser-store.ts`)**: When hosted statically (such as on GitHub Pages), all boards, notes, drawings, settings, assets, and backups automatically persist locally in browser IndexedDB, enabling full offline usage and one-click PWA installation.
- **Shared Pure Core (`src/shared/`)**: World-coordinate math, hit testing, bounded undo/redo history, Zod schemas, SVG exporter, and Markdown serializer.

## Deploy & Install from GitHub Pages

1. Push this repository to GitHub (on the `main` branch).
2. In your repository on GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy-pages.yml`) automatically builds and publishes the app to `https://<your-username>.github.io/<repo-name>/`.
4. Open that URL in Chrome, Edge, or Safari and click **Install** in the app header (or browser address bar) to install Creative Space as an offline desktop/mobile app.
