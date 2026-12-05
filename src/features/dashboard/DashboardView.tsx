import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  FileText,
  Monitor,
  Moon,
  Palette,
  PenTool,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { ThemeMode } from '../../shared/types';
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
  } = useAppStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [newBoardName, setNewBoardName] = useState('');
  const [newNoteTitle, setNewNoteTitle] = useState('');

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
    { id: 'aesthetic', label: 'Aesthetic', icon: <Palette className="w-3.5 h-3.5" /> },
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

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-canvas">
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Hero & Utility Strip */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55">
          <div className="space-y-1.5">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink text-balance">
              Creative Space
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
              Think. Write. Draw. Create. Offline-first personal workspace stored locally.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 aesthetic:text-mustard/80 blush:text-blush-muted/80 linen:text-linen-slate/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="dashboard-search" className="sr-only">
                Search boards and notes
              </label>
              <input
                id="dashboard-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search boards and notes..."
                className="pl-9 pr-3 py-2 w-60 text-sm rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink placeholder:text-slate-400 aesthetic:placeholder:text-mustard/60 blush:placeholder:text-blush-muted/70 linen:placeholder:text-linen-slate/70 focus:outline-none focus:ring-2 focus:ring-blue-600 aesthetic:focus:ring-copper blush:focus:ring-blush-accent linen:focus:ring-linen-ink"
              />
            </div>

            {/* Theme Segmented Control */}
            <div
              role="group"
              aria-label="Theme mode"
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream"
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
                        ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:font-semibold blush:bg-blush-accent blush:text-white blush:font-semibold linen:bg-linen-ink linen:text-linen-cream linen:font-semibold'
                        : 'text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:text-slate-900 dark:hover:text-slate-100 aesthetic:hover:text-eggnog blush:hover:text-blush-ink linen:hover:text-linen-ink'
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
              onClick={() => navigate('settings')}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream text-slate-700 dark:text-slate-200 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
            className="rounded-xl border border-amber-300 dark:border-amber-700/60 aesthetic:border-copper/50 blush:border-blush-rose linen:border-linen-taupe bg-amber-50 dark:bg-amber-950/30 aesthetic:bg-garnet/35 blush:bg-blush-soft linen:bg-linen-sand/70 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
                <RotateCcw className="w-4 h-4 aesthetic:text-copper blush:text-blush-accent linen:text-linen-ink" />
                <h2 className="text-sm font-semibold">
                  Unsaved Recovery Checkpoints Found ({checkpoints.length})
                </h2>
              </div>
            </div>
            <div className="divide-y divide-amber-200/70 dark:divide-amber-800/50 aesthetic:divide-mustard/20 blush:divide-blush-rose/70 linen:divide-linen-taupe/45">
              {checkpoints.map((chk) => (
                <div key={chk.id} className="py-2 flex items-center justify-between gap-4">
                  <div className="text-sm text-amber-950 dark:text-amber-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
                    <span className="font-medium">{chk.title}</span>
                    <span className="text-xs text-amber-800 dark:text-amber-300 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate ml-2">
                      {chk.documentType === 'whiteboard' ? 'Whiteboard' : 'Note'} · Saved checkpoint{' '}
                      {formatRelativeTime(chk.createdAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void restoreCheckpoint(chk.id)}
                      className="px-3 py-1.5 text-xs font-medium rounded-md bg-amber-700 text-white hover:bg-amber-800 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate transition-colors cursor-pointer"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => void discardCheckpoint(chk.id)}
                      aria-label={`Discard checkpoint for ${chk.title}`}
                      className="p-1.5 text-amber-800 dark:text-amber-300 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:bg-amber-200/50 dark:hover:bg-amber-900/40 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand rounded-md cursor-pointer"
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
            className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream p-6 space-y-6"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <PenTool className="w-5 h-5 text-blue-600 dark:text-blue-400 aesthetic:text-copper blush:text-blush-accent linen:text-linen-ink" />
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
                      Whiteboard
                    </h2>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                    Infinite visual canvas for freehand drawing, mind maps, flowcharts, sticky notes, and frames.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('whiteboard')}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink placeholder:text-slate-400 aesthetic:placeholder:text-mustard/60 blush:placeholder:text-blush-muted/70 linen:placeholder:text-linen-slate/70 focus:outline-none focus:ring-2 focus:ring-blue-600 aesthetic:focus:ring-copper blush:focus:ring-blush-accent linen:focus:ring-linen-ink"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/65 bg-white dark:bg-slate-800 aesthetic:bg-forest-raised blush:bg-blush-soft linen:bg-linen-sand/70 text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-700 aesthetic:hover:bg-forest-deep blush:hover:bg-blush-warm linen:hover:bg-linen-sand transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create New Board</span>
                </button>
              </form>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate pb-1 border-b border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15 blush:border-blush-warm linen:border-linen-sand">
                <span>Recent Boards</span>
                <span className="tabular-nums">{filteredBoards.length} total</span>
              </div>
              {filteredBoards.length === 0 ? (
                <p className="py-6 text-sm text-slate-500 dark:text-slate-400 aesthetic:text-mustard/80 blush:text-blush-muted/80 linen:text-linen-slate/80 text-center">
                  No boards match your search. Create a new board above to begin.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 aesthetic:divide-mustard/15 blush:divide-blush-warm linen:divide-linen-sand">
                  {filteredBoards.slice(0, 4).map((board) => (
                    <li key={board.id} className="py-2.5 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openBoard(board.id)}
                        className="flex-1 text-left group cursor-pointer min-w-0"
                      >
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink group-hover:text-blue-600 dark:group-hover:text-blue-400 aesthetic:group-hover:text-copper blush:group-hover:text-blush-accent linen:group-hover:text-linen-slate truncate">
                          {board.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard/85 blush:text-blush-muted/85 linen:text-linen-slate/90 tabular-nums">
                          {board.objectCount} objects · Updated {formatRelativeTime(board.updatedAt)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteBoard(board.id)}
                        aria-label={`Delete board ${board.name}`}
                        className="p-1.5 text-slate-400 aesthetic:text-mustard/75 blush:text-blush-muted/75 linen:text-linen-slate/75 hover:text-red-600 dark:hover:text-red-400 aesthetic:hover:text-eggnog blush:hover:text-blush-accent-hover linen:hover:text-linen-ink rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-garnet/60 blush:hover:bg-blush-warm linen:hover:bg-linen-sand transition-colors cursor-pointer"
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
            className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream p-6 space-y-6"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <FileText className="w-5 h-5 text-teal-600 dark:text-teal-400 aesthetic:text-mustard blush:text-blush-accent linen:text-linen-slate" />
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
                      Notes
                    </h2>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                    Rich-text documents with Page & Continuous modes, tables, checklists, and editable embedded drawings.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('notes')}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-600 text-white hover:bg-teal-700 aesthetic:bg-garnet aesthetic:text-eggnog aesthetic:hover:bg-copper aesthetic:hover:text-forest-deep blush:bg-blush-accent-hover blush:text-white blush:hover:bg-blush-ink linen:bg-linen-slate linen:text-linen-cream linen:hover:bg-linen-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink placeholder:text-slate-400 aesthetic:placeholder:text-mustard/60 blush:placeholder:text-blush-muted/70 linen:placeholder:text-linen-slate/70 focus:outline-none focus:ring-2 focus:ring-teal-600 aesthetic:focus:ring-copper blush:focus:ring-blush-accent linen:focus:ring-linen-ink"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/65 bg-white dark:bg-slate-800 aesthetic:bg-forest-raised blush:bg-blush-soft linen:bg-linen-sand/70 text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-700 aesthetic:hover:bg-forest-deep blush:hover:bg-blush-warm linen:hover:bg-linen-sand transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create New Note</span>
                </button>
              </form>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate pb-1 border-b border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15 blush:border-blush-warm linen:border-linen-sand">
                <span>Recent Documents</span>
                <span className="tabular-nums">{filteredNotes.length} total</span>
              </div>
              {filteredNotes.length === 0 ? (
                <p className="py-6 text-sm text-slate-500 dark:text-slate-400 aesthetic:text-mustard/80 blush:text-blush-muted/80 linen:text-linen-slate/80 text-center">
                  No documents match your search. Create a new note above to begin.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 aesthetic:divide-mustard/15 blush:divide-blush-warm linen:divide-linen-sand">
                  {filteredNotes.slice(0, 4).map((note) => (
                    <li key={note.id} className="py-2.5 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openNote(note.id)}
                        className="flex-1 text-left group cursor-pointer min-w-0"
                      >
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink group-hover:text-teal-600 dark:group-hover:text-teal-400 aesthetic:group-hover:text-mustard blush:group-hover:text-blush-accent linen:group-hover:text-linen-slate truncate">
                          {note.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard/85 blush:text-blush-muted/85 linen:text-linen-slate/90 tabular-nums">
                          {note.wordCount} words · {note.layoutMode === 'page' ? 'Page mode' : 'Continuous'} · Updated{' '}
                          {formatRelativeTime(note.updatedAt)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteNote(note.id)}
                        aria-label={`Delete note ${note.title}`}
                        className="p-1.5 text-slate-400 aesthetic:text-mustard/75 blush:text-blush-muted/75 linen:text-linen-slate/75 hover:text-red-600 dark:hover:text-red-400 aesthetic:hover:text-eggnog blush:hover:text-blush-accent-hover linen:hover:text-linen-ink rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-garnet/60 blush:hover:bg-blush-warm linen:hover:bg-linen-sand transition-colors cursor-pointer"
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
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
              Recent Activity
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate tabular-nums">
              {recentActivity.length} items
            </span>
          </div>

          {recentActivity.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 aesthetic:text-mustard/80 blush:text-blush-muted/80 linen:text-linen-slate/80 py-4">
              No recent workspace activity yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 aesthetic:divide-mustard/15 blush:divide-blush-warm linen:divide-linen-sand">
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
                      <PenTool className="w-4 h-4 text-blue-600 dark:text-blue-400 aesthetic:text-copper blush:text-blush-accent linen:text-linen-ink shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-teal-600 dark:text-teal-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink group-hover:underline truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard/85 blush:text-blush-muted/85 linen:text-linen-slate/90 tabular-nums">
                        {item.meta}
                      </div>
                    </div>
                  </button>
                  <span className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate tabular-nums whitespace-nowrap shrink-0">
                    {formatRelativeTime(item.updatedAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
};
