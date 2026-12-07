import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Columns2,
  FileText,
  FileUp,
  Monitor,
  Moon,
  PenTool,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  PdfImportModal,
  type PdfImportConfirmedPayload,
} from '../../components/common/PdfImportModal';
import { workspaceApi } from '../../services/api';
import { DEFAULT_FONT_CSS } from '../../shared/constants/fonts';
import type { ThemeMode, WhiteboardObject } from '../../shared/types';
import { computeZoomToFit } from '../../shared/utils/coordinates';
import { countWordsInTiptapNode } from '../../shared/utils/markdown';
import {
  buildNoteTiptapNodesFromPdf,
  computeWhiteboardPdfLayout,
  deriveTitleFromPdfFileName,
} from '../../shared/utils/pdf-import';
import { useAppStore } from '../../stores/useAppStore';

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export const DashboardView: React.FC = () => {
  const {
    boards,
    notes,
    checkpoints,
    settings,
    setTheme,
    navigate,
    openBoard,
    createAndOpenBoard,
    deleteBoard,
    openNote,
    createAndOpenNote,
    deleteNote,
    restoreCheckpoint,
    discardCheckpoint,
    refreshLists,
    showToast,
  } = useAppStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [newBoardName, setNewBoardName] = useState('');
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [pdfImportTarget, setPdfImportTarget] = useState<'whiteboard' | 'notes' | null>(null);

  const filteredBoards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return boards;
    return boards.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
    );
  }, [boards, searchQuery]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => n.title.toLowerCase().includes(q));
  }, [notes, searchQuery]);

  const recentActivity = useMemo(() => {
    const combined = [
      ...filteredBoards.map((b) => ({
        kind: 'whiteboard' as const,
        id: b.id,
        title: b.name,
        meta: `Whiteboard · ${b.objectCount} objects · Rev ${b.revision}`,
        updatedAt: b.updatedAt,
      })),
      ...filteredNotes.map((n) => ({
        kind: 'note' as const,
        id: n.id,
        title: n.title,
        meta: `Notes · ${n.layoutMode === 'page' ? 'Page layout' : 'Continuous'} · ${n.wordCount} words`,
        updatedAt: n.updatedAt,
      })),
    ];
    return combined.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
  }, [filteredBoards, filteredNotes]);

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: React.ReactNode }> = [
    { id: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
    { id: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
    { id: 'system', label: 'System', icon: <Monitor className="w-3.5 h-3.5" /> },
    {
      id: 'amethyst',
      label: 'Amethyst',
      icon: (
        <span
          aria-hidden="true"
          className="w-3 h-3 rounded-full bg-amethyst-bright border border-amethyst-soft inline-block shrink-0"
        />
      ),
    },
    {
      id: 'tiramisu',
      label: 'Tiramisu',
      icon: (
        <span
          aria-hidden="true"
          className="w-3 h-3 rounded-full bg-tiramisu-coffee border border-tiramisu-gold inline-block shrink-0"
        />
      ),
    },
    {
      id: 'aurora',
      label: 'Aurora',
      icon: (
        <span
          aria-hidden="true"
          className="w-3 h-3 rounded-full bg-aurora-glow border border-aurora-jade inline-block shrink-0"
        />
      ),
    },
    {
      id: 'blush',
      label: 'Blush',
      icon: (
        <span
          aria-hidden="true"
          className="w-3 h-3 rounded-full bg-blush-rose border border-blush-accent/50 inline-block shrink-0"
        />
      ),
    },
    {
      id: 'linen',
      label: 'Linen',
      icon: (
        <span
          aria-hidden="true"
          className="w-3 h-3 rounded-full bg-linen-sand border border-linen-ink/50 inline-block shrink-0"
        />
      ),
    },
    {
      id: 'lavender',
      label: 'Lavender',
      icon: (
        <span
          aria-hidden="true"
          className="w-3 h-3 rounded-full bg-lavender-petal border border-lavender-plum/60 inline-block shrink-0"
        />
      ),
    },
    {
      id: 'velvet',
      label: 'Velvet Forest',
      icon: (
        <span
          aria-hidden="true"
          className="w-3 h-3 rounded-full bg-velvet-forest border border-velvet-mustard inline-block shrink-0"
        />
      ),
    },
    {
      id: 'botanical',
      label: 'Botanical',
      icon: (
        <span
          aria-hidden="true"
          className="w-3 h-3 rounded-full bg-botanical-forest border border-botanical-sage inline-block shrink-0"
        />
      ),
    },
  ];

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newBoardName.trim() || `Board ${boards.length + 1}`;
    setNewBoardName('');
    await createAndOpenBoard(name);
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newNoteTitle.trim() || `Note ${notes.length + 1}`;
    setNewNoteTitle('');
    await createAndOpenNote(title);
  };

  const handleDashboardPdfConfirm = async (payload: PdfImportConfirmedPayload) => {
    const docTitle = deriveTitleFromPdfFileName(payload.fileName);

    if (pdfImportTarget === 'whiteboard') {
      const board = await workspaceApi.createBoard(docTitle, `Imported from ${payload.fileName}`);
      const placements = computeWhiteboardPdfLayout(
        payload.pages.map((p) => ({
          pageNumber: p.pageNumber,
          width: p.width,
          height: p.height,
        })),
        { x: 80, y: 80 },
        payload.whiteboardLayout,
        560,
        48
      );
      const placementByPage = new Map(placements.map((pl) => [pl.pageNumber, pl]));
      let nextZ = 0;
      const objects: WhiteboardObject[] = [];
      const assetIds: string[] = [];

      for (const page of payload.pages) {
        if (!page.dataUrl) continue;
        const mime = page.mimeType || 'image/png';
        const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
        const asset = await workspaceApi.uploadAsset(
          `${docTitle}-page-${page.pageNumber}.${ext}`,
          mime,
          page.dataUrl
        );
        assetIds.push(asset.id);
        const pos = placementByPage.get(page.pageNumber);
        if (!pos) continue;

        if (payload.whiteboardIncludeLabels) {
          nextZ += 1;
          objects.push({
            id: `pdf_lbl_${Date.now()}_${page.pageNumber}`,
            type: 'text',
            x: pos.x,
            y: pos.y - 28,
            width: 240,
            height: 24,
            rotation: 0,
            zIndex: nextZ,
            locked: payload.whiteboardLockPages,
            text: `${docTitle} — Page ${page.pageNumber}`,
            style: {
              stroke: '#475569',
              fill: 'transparent',
              strokeWidth: 1,
              opacity: 0.9,
              fontSize: 13,
              fontFamily: DEFAULT_FONT_CSS,
            },
          });
        }

        nextZ += 1;
        objects.push({
          id: `pdf_pg_${Date.now()}_${page.pageNumber}`,
          type: 'image',
          x: pos.x,
          y: pos.y,
          width: pos.width,
          height: pos.height,
          rotation: 0,
          zIndex: nextZ,
          locked: payload.whiteboardLockPages,
          assetId: asset.id,
          src: asset.url,
          alt: `${docTitle} Page ${page.pageNumber}`,
          style: {
            stroke: '#cbd5e1',
            fill: 'transparent',
            strokeWidth: 1.5,
            opacity: 1,
          },
        });
      }

      const viewport = computeZoomToFit(objects, 960, 640, 48);
      await workspaceApi.saveBoard(
        board.id,
        {
          ...board,
          objects,
          assets: assetIds,
          viewport,
          updatedAt: Date.now(),
        },
        board.revision
      );
      await refreshLists();
      openBoard(board.id);
      showToast(
        `Created board "${docTitle}" with ${payload.pages.length} PDF ${payload.pages.length === 1 ? 'page' : 'pages'}`,
        'success'
      );
      return;
    }

    if (pdfImportTarget === 'notes') {
      const noteDoc = await workspaceApi.createNote(docTitle);
      const preparedPages = [];
      for (const page of payload.pages) {
        let imageUrl: string | undefined;
        if (
          (payload.noteMode === 'images' || payload.noteMode === 'both') &&
          page.dataUrl
        ) {
          const mime = page.mimeType || 'image/png';
          const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
          const asset = await workspaceApi.uploadAsset(
            `${docTitle}-page-${page.pageNumber}.${ext}`,
            mime,
            page.dataUrl
          );
          imageUrl = asset.url;
        }
        preparedPages.push({
          pageNumber: page.pageNumber,
          paragraphs: page.paragraphs,
          imageUrl,
        });
      }

      const nodes = buildNoteTiptapNodesFromPdf(preparedPages, {
        fileName: payload.fileName,
        mode: payload.noteMode,
        insertPageBreaks: payload.noteInsertPageBreaks,
        includePageHeadings: payload.noteIncludePageHeadings,
      });
      const content = { type: 'doc', content: nodes };
      await workspaceApi.saveNote(
        noteDoc.id,
        {
          ...noteDoc,
          layoutMode: payload.noteInsertPageBreaks ? 'page' : noteDoc.layoutMode,
          content,
          wordCount: countWordsInTiptapNode(content),
          updatedAt: Date.now(),
        },
        noteDoc.revision
      );
      await refreshLists();
      openNote(noteDoc.id);
      showToast(
        `Created note "${docTitle}" from ${payload.pages.length} PDF ${payload.pages.length === 1 ? 'page' : 'pages'}`,
        'success'
      );
    }
  };

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-canvas lavender:bg-lavender-mist velvet:bg-velvet-forest botanical:bg-botanical-seafoam">
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Hero & Utility Strip */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage">
          <div className="space-y-1.5">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen text-balance">
              Creative Space
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
              Think. Write. Draw. Create. Offline-first personal workspace stored locally.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 amethyst:text-amethyst-muted/80 tiramisu:text-tiramisu-muted/80 aurora:text-aurora-muted/80 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-mustard/80 botanical:text-botanical-muted/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="dashboard-search" className="sr-only">
                Search boards and notes
              </label>
              <input
                id="dashboard-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search boards and notes..."
                className="pl-9 pr-3 py-2 w-60 text-sm rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen placeholder:text-slate-400 amethyst:placeholder:text-amethyst-muted/60 tiramisu:placeholder:text-tiramisu-muted/65 aurora:placeholder:text-aurora-muted/60 blush:placeholder:text-blush-muted/70 linen:placeholder:text-linen-slate/70 lavender:placeholder:text-lavender-muted/70 velvet:placeholder:text-velvet-mustard/65 botanical:placeholder:text-botanical-muted/70 focus:outline-none focus:ring-2 focus:ring-blue-600 amethyst:focus:ring-amethyst-bright tiramisu:focus:ring-tiramisu-coffee aurora:focus:ring-aurora-glow blush:focus:ring-blush-accent linen:focus:ring-linen-ink lavender:focus:ring-lavender-royal velvet:focus:ring-velvet-copper botanical:focus:ring-botanical-forest"
              />
            </div>

            {/* Theme Segmented Control */}
            <div
              role="group"
              aria-label="Theme mode"
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist"
            >
              {themeOptions.map((opt) => {
                const active = settings.theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void setTheme(opt.id)}
                    aria-pressed={active}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white amethyst:bg-amethyst-bright amethyst:text-white amethyst:font-semibold tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:font-semibold aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:font-semibold blush:bg-blush-accent blush:text-white blush:font-semibold linen:bg-linen-ink linen:text-linen-cream linen:font-semibold lavender:bg-lavender-royal lavender:text-white lavender:font-semibold velvet:bg-velvet-copper velvet:text-velvet-deep velvet:font-semibold botanical:bg-botanical-forest botanical:text-white botanical:font-semibold'
                        : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:text-slate-900 dark:hover:text-slate-100 amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-cocoa aurora:hover:text-aurora-ink blush:hover:text-blush-ink linen:hover:text-linen-ink lavender:hover:text-lavender-ink velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen'
                    }`}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => navigate('split')}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Split View</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('settings')}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
          </div>
        </section>

        {/* Crash Recovery Prompt (only shown when active checkpoints exist) */}
        {checkpoints.length > 0 && (
          <section
            aria-label="Recovery checkpoints"
            className="rounded-xl border border-amber-300 dark:border-amber-700/60 amethyst:border-amethyst-bright/50 tiramisu:border-tiramisu-gold aurora:border-aurora-glow/40 blush:border-blush-rose linen:border-linen-taupe lavender:border-lavender-iris velvet:border-velvet-copper/60 botanical:border-botanical-olive bg-amber-50 dark:bg-amber-950/30 amethyst:bg-amethyst-plum/45 tiramisu:bg-tiramisu-gold/25 aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand/70 lavender:bg-lavender-soft/65 velvet:bg-velvet-garnet/35 botanical:bg-botanical-sage/35 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                <RotateCcw className="w-4 h-4 amethyst:text-amethyst-soft tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest" />
                <h2 className="text-sm font-semibold">
                  Unsaved Recovery Checkpoints Found ({checkpoints.length})
                </h2>
              </div>
            </div>
            <div className="divide-y divide-amber-200/70 dark:divide-amber-800/50 amethyst:divide-amethyst-soft/20 tiramisu:divide-tiramisu-border aurora:divide-aurora-teal blush:divide-blush-rose/70 linen:divide-linen-taupe/45 lavender:divide-lavender-petal velvet:divide-velvet-mustard/20 botanical:divide-botanical-sage">
              {checkpoints.map((chk) => (
                <div key={chk.id} className="py-2 flex items-center justify-between gap-4">
                  <div className="text-sm text-amber-950 dark:text-amber-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                    <span className="font-medium">{chk.title}</span>
                    <span className="text-xs text-amber-800 dark:text-amber-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted ml-2">
                      {chk.documentType === 'whiteboard' ? 'Whiteboard' : 'Note'} · Saved checkpoint{' '}
                      {formatRelativeTime(chk.createdAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void restoreCheckpoint(chk.id)}
                      className="px-3 py-1.5 text-xs font-medium rounded-md bg-amber-700 text-white hover:bg-amber-800 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen transition-colors cursor-pointer"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => void discardCheckpoint(chk.id)}
                      aria-label={`Discard checkpoint for ${chk.title}`}
                      className="p-1.5 text-amber-800 dark:text-amber-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-amber-200/50 dark:hover:bg-amber-900/40 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-jade/40 blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-sage/40 rounded-md cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Two Primary Environments */}
        <section aria-label="Primary Environments" className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* ENVIRONMENT 1: WHITEBOARD */}
          <div
            data-testid="env-card-whiteboard"
            className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-6"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <PenTool className="w-5 h-5 text-blue-600 dark:text-blue-400 amethyst:text-amethyst-bright tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-ink lavender:text-lavender-royal velvet:text-velvet-copper botanical:text-botanical-forest" />
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                      Whiteboard
                    </h2>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                    Infinite visual canvas for freehand drawing, mind maps, flowcharts, and sticky notes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('whiteboard')}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Open Whiteboard</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <form onSubmit={handleCreateBoard} className="flex items-center gap-2">
                <label htmlFor="new-board-input" className="sr-only">
                  New board name
                </label>
                <input
                  id="new-board-input"
                  type="text"
                  value={newBoardName}
                  onChange={(e) => setNewBoardName(e.target.value)}
                  placeholder="Name a new board..."
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen placeholder:text-slate-400 amethyst:placeholder:text-amethyst-muted/60 tiramisu:placeholder:text-tiramisu-muted/65 aurora:placeholder:text-aurora-muted/60 blush:placeholder:text-blush-muted/70 linen:placeholder:text-linen-slate/70 lavender:placeholder:text-lavender-muted/70 velvet:placeholder:text-velvet-mustard/65 botanical:placeholder:text-botanical-muted/70 focus:outline-none focus:ring-2 focus:ring-blue-600 amethyst:focus:ring-amethyst-bright tiramisu:focus:ring-tiramisu-coffee aurora:focus:ring-aurora-glow blush:focus:ring-blush-accent linen:focus:ring-linen-ink lavender:focus:ring-lavender-royal velvet:focus:ring-velvet-copper botanical:focus:ring-botanical-forest"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/65 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage bg-white dark:bg-slate-800 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand/70 lavender:bg-lavender-soft/65 velvet:bg-velvet-raised botanical:bg-botanical-seafoam text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-700 amethyst:hover:bg-amethyst-plum tiramisu:hover:bg-tiramisu-gold/40 aurora:hover:bg-aurora-jade blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-petal/50 velvet:hover:bg-velvet-garnet botanical:hover:bg-botanical-sage/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create New Board</span>
                </button>
                <button
                  type="button"
                  data-testid="dashboard-import-pdf-board"
                  onClick={() => setPdfImportTarget('whiteboard')}
                  title="Create new board from PDF"
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/65 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage bg-white dark:bg-slate-800 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand/70 lavender:bg-lavender-soft/65 velvet:bg-velvet-raised botanical:bg-botanical-seafoam text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-700 amethyst:hover:bg-amethyst-plum tiramisu:hover:bg-tiramisu-gold/40 aurora:hover:bg-aurora-jade blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-petal/50 velvet:hover:bg-velvet-garnet botanical:hover:bg-botanical-sage/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Import PDF</span>
                </button>
              </form>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted pb-1 border-b border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/60 aurora:border-aurora-teal/60 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-soft velvet:border-velvet-mustard/20 botanical:border-botanical-sage/55">
                <span>Recent Boards</span>
                <span className="tabular-nums">{filteredBoards.length} total</span>
              </div>
              {filteredBoards.length === 0 ? (
                <p className="py-6 text-sm text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted/80 tiramisu:text-tiramisu-muted/80 aurora:text-aurora-muted/80 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-mustard/80 botanical:text-botanical-muted/80 text-center">
                  No boards match your search. Create a new board above to begin.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 amethyst:divide-amethyst-soft/15 tiramisu:divide-tiramisu-border/55 aurora:divide-aurora-teal/55 blush:divide-blush-warm linen:divide-linen-sand lavender:divide-lavender-soft velvet:divide-velvet-mustard/15 botanical:divide-botanical-sage/45">
                  {filteredBoards.slice(0, 4).map((board) => (
                    <li key={board.id} className="py-2.5 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openBoard(board.id)}
                        className="flex-1 text-left group cursor-pointer min-w-0"
                      >
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen group-hover:text-blue-600 dark:group-hover:text-blue-400 amethyst:group-hover:text-amethyst-soft tiramisu:group-hover:text-tiramisu-coffee aurora:group-hover:text-aurora-glow blush:group-hover:text-blush-accent linen:group-hover:text-linen-slate lavender:group-hover:text-lavender-plum velvet:group-hover:text-velvet-copper botanical:group-hover:text-botanical-forest truncate">
                          {board.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted/85 tiramisu:text-tiramisu-muted/85 aurora:text-aurora-muted/85 blush:text-blush-muted/85 linen:text-linen-slate/90 lavender:text-lavender-muted/85 velvet:text-velvet-mustard/85 botanical:text-botanical-muted/90 tabular-nums">
                          {board.objectCount} objects · Updated {formatRelativeTime(board.updatedAt)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteBoard(board.id)}
                        aria-label={`Delete board ${board.name}`}
                        className="p-1.5 text-slate-400 amethyst:text-amethyst-muted/75 tiramisu:text-tiramisu-muted/75 aurora:text-aurora-muted/75 blush:text-blush-muted/75 linen:text-linen-slate/75 lavender:text-lavender-muted/75 velvet:text-velvet-mustard/75 botanical:text-botanical-muted/75 hover:text-red-600 dark:hover:text-red-400 amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-coffee aurora:hover:text-aurora-ink blush:hover:text-blush-accent-hover linen:hover:text-linen-ink lavender:hover:text-lavender-plum velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-plum/60 tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* ENVIRONMENT 2: NOTES */}
          <div
            data-testid="env-card-notes"
            className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-6"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <FileText className="w-5 h-5 text-teal-600 dark:text-teal-400 amethyst:text-amethyst-soft tiramisu:text-tiramisu-caramel aurora:text-aurora-lime blush:text-blush-accent linen:text-linen-slate lavender:text-lavender-plum velvet:text-velvet-mustard botanical:text-botanical-olive" />
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                      Notes
                    </h2>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                    Rich-text documents with Page & Continuous modes, tables, checklists, and editable embedded drawings.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('notes')}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-600 text-white hover:bg-teal-700 amethyst:bg-amethyst-plum amethyst:text-amethyst-ink amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-caramel tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-coffee aurora:bg-aurora-jade aurora:text-aurora-ink aurora:hover:bg-aurora-spruce blush:bg-blush-accent-hover blush:text-white blush:hover:bg-blush-ink linen:bg-linen-slate linen:text-linen-cream linen:hover:bg-linen-ink lavender:bg-lavender-plum lavender:text-white lavender:hover:bg-lavender-royal velvet:bg-velvet-garnet velvet:text-velvet-eggnog velvet:hover:bg-velvet-copper velvet:hover:text-velvet-deep botanical:bg-botanical-evergreen botanical:text-botanical-seafoam botanical:hover:bg-botanical-forest transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Open Notes</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <form onSubmit={handleCreateNote} className="flex items-center gap-2">
                <label htmlFor="new-note-input" className="sr-only">
                  New note title
                </label>
                <input
                  id="new-note-input"
                  type="text"
                  value={newNoteTitle}
                  onChange={(e) => setNewNoteTitle(e.target.value)}
                  placeholder="Title a new document..."
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen placeholder:text-slate-400 amethyst:placeholder:text-amethyst-muted/60 tiramisu:placeholder:text-tiramisu-muted/65 aurora:placeholder:text-aurora-muted/60 blush:placeholder:text-blush-muted/70 linen:placeholder:text-linen-slate/70 lavender:placeholder:text-lavender-muted/70 velvet:placeholder:text-velvet-mustard/65 botanical:placeholder:text-botanical-muted/70 focus:outline-none focus:ring-2 focus:ring-teal-600 amethyst:focus:ring-amethyst-bright tiramisu:focus:ring-tiramisu-coffee aurora:focus:ring-aurora-glow blush:focus:ring-blush-accent linen:focus:ring-linen-ink lavender:focus:ring-lavender-royal velvet:focus:ring-velvet-copper botanical:focus:ring-botanical-forest"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/65 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage bg-white dark:bg-slate-800 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand/70 lavender:bg-lavender-soft/65 velvet:bg-velvet-raised botanical:bg-botanical-seafoam text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-700 amethyst:hover:bg-amethyst-plum tiramisu:hover:bg-tiramisu-gold/40 aurora:hover:bg-aurora-jade blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-petal/50 velvet:hover:bg-velvet-garnet botanical:hover:bg-botanical-sage/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create New Note</span>
                </button>
                <button
                  type="button"
                  data-testid="dashboard-import-pdf-note"
                  onClick={() => setPdfImportTarget('notes')}
                  title="Create new note from PDF"
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/65 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage bg-white dark:bg-slate-800 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand/70 lavender:bg-lavender-soft/65 velvet:bg-velvet-raised botanical:bg-botanical-seafoam text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-700 amethyst:hover:bg-amethyst-plum tiramisu:hover:bg-tiramisu-gold/40 aurora:hover:bg-aurora-jade blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-petal/50 velvet:hover:bg-velvet-garnet botanical:hover:bg-botanical-sage/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Import PDF</span>
                </button>
              </form>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted pb-1 border-b border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/60 aurora:border-aurora-teal/60 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-soft velvet:border-velvet-mustard/20 botanical:border-botanical-sage/55">
                <span>Recent Documents</span>
                <span className="tabular-nums">{filteredNotes.length} total</span>
              </div>
              {filteredNotes.length === 0 ? (
                <p className="py-6 text-sm text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted/80 tiramisu:text-tiramisu-muted/80 aurora:text-aurora-muted/80 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-mustard/80 botanical:text-botanical-muted/80 text-center">
                  No documents match your search. Create a new note above to begin.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 amethyst:divide-amethyst-soft/15 tiramisu:divide-tiramisu-border/55 aurora:divide-aurora-teal/55 blush:divide-blush-warm linen:divide-linen-sand lavender:divide-lavender-soft velvet:divide-velvet-mustard/15 botanical:divide-botanical-sage/45">
                  {filteredNotes.slice(0, 4).map((note) => (
                    <li key={note.id} className="py-2.5 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openNote(note.id)}
                        className="flex-1 text-left group cursor-pointer min-w-0"
                      >
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen group-hover:text-teal-600 dark:group-hover:text-teal-400 amethyst:group-hover:text-amethyst-soft tiramisu:group-hover:text-tiramisu-coffee aurora:group-hover:text-aurora-glow blush:group-hover:text-blush-accent linen:group-hover:text-linen-slate lavender:group-hover:text-lavender-plum velvet:group-hover:text-velvet-copper botanical:group-hover:text-botanical-forest truncate">
                          {note.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted/85 tiramisu:text-tiramisu-muted/85 aurora:text-aurora-muted/85 blush:text-blush-muted/85 linen:text-linen-slate/90 lavender:text-lavender-muted/85 velvet:text-velvet-mustard/85 botanical:text-botanical-muted/90 tabular-nums">
                          {note.wordCount} words · {note.layoutMode === 'page' ? 'Page mode' : 'Continuous'} · Updated{' '}
                          {formatRelativeTime(note.updatedAt)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteNote(note.id)}
                        aria-label={`Delete note ${note.title}`}
                        className="p-1.5 text-slate-400 amethyst:text-amethyst-muted/75 tiramisu:text-tiramisu-muted/75 aurora:text-aurora-muted/75 blush:text-blush-muted/75 linen:text-linen-slate/75 lavender:text-lavender-muted/75 velvet:text-velvet-mustard/75 botanical:text-botanical-muted/75 hover:text-red-600 dark:hover:text-red-400 amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-coffee aurora:hover:text-aurora-ink blush:hover:text-blush-accent-hover linen:hover:text-linen-ink lavender:hover:text-lavender-plum velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-plum/60 tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* Recent Activity */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
              Recent Activity
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted tabular-nums">
              {recentActivity.length} items
            </span>
          </div>

          {recentActivity.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted/80 tiramisu:text-tiramisu-muted/80 aurora:text-aurora-muted/80 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-mustard/80 botanical:text-botanical-muted/80 py-4">
              No recent workspace activity yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 amethyst:divide-amethyst-soft/15 tiramisu:divide-tiramisu-border/55 aurora:divide-aurora-teal/55 blush:divide-blush-warm linen:divide-linen-sand lavender:divide-lavender-soft velvet:divide-velvet-mustard/15 botanical:divide-botanical-sage/45">
              {recentActivity.map((item) => (
                <div key={`${item.kind}-${item.id}`} className="py-3 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() =>
                      item.kind === 'whiteboard' ? openBoard(item.id) : openNote(item.id)
                    }
                    className="flex items-center gap-3 text-left flex-1 min-w-0 group cursor-pointer"
                  >
                    {item.kind === 'whiteboard' ? (
                      <PenTool className="w-4 h-4 text-blue-600 dark:text-blue-400 amethyst:text-amethyst-bright tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-ink lavender:text-lavender-royal velvet:text-velvet-copper botanical:text-botanical-forest shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-teal-600 dark:text-teal-400 amethyst:text-amethyst-soft tiramisu:text-tiramisu-caramel aurora:text-aurora-lime blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-plum velvet:text-velvet-mustard botanical:text-botanical-olive shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen group-hover:underline truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted/85 tiramisu:text-tiramisu-muted/85 aurora:text-aurora-muted/85 blush:text-blush-muted/85 linen:text-linen-slate/90 lavender:text-lavender-muted/85 velvet:text-velvet-mustard/85 botanical:text-botanical-muted/90 tabular-nums">
                        {item.meta}
                      </div>
                    </div>
                  </button>
                  <span className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted tabular-nums whitespace-nowrap shrink-0">
                    {formatRelativeTime(item.updatedAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {pdfImportTarget && (
        <PdfImportModal
          target={pdfImportTarget}
          defaultNotePageBreaks={settings.defaultNoteLayout === 'page'}
          onConfirm={handleDashboardPdfConfirm}
          onClose={() => setPdfImportTarget(null)}
        />
      )}
    </main>
  );
};
