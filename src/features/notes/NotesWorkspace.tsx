import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Color,
  FontFamily,
  FontSize,
  TextStyle,
} from '@tiptap/extension-text-style';
import { Highlight } from '@tiptap/extension-highlight';
import { TextAlign } from '@tiptap/extension-text-align';
import { Superscript } from '@tiptap/extension-superscript';
import { Subscript } from '@tiptap/extension-subscript';
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from '@tiptap/extension-table';
import { TaskItem } from '@tiptap/extension-task-item';
import { TaskList } from '@tiptap/extension-task-list';
import { Image } from '@tiptap/extension-image';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  Code,
  Download,
  FileText,
  FolderPlus,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  PenTool,
  Plus,
  Quote,
  Redo2,
  Save,
  Search,
  SeparatorHorizontal,
  Settings2,
  Strikethrough,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { workspaceApi } from '../../services/api';
import { SaveQueueCoordinator, type SaveStatus } from '../../services/save-coordinator';
import { findWorkspaceFont, WORKSPACE_FONTS } from '../../shared/constants/fonts';
import type {
  EmbeddedDrawingDocument,
  NoteDocument,
  NoteLayoutMode,
  TiptapJSONNode,
} from '../../shared/types';
import { countWordsInTiptapNode, tiptapJsonToMarkdown } from '../../shared/utils/markdown';
import { useAppStore } from '../../stores/useAppStore';
import { EmbeddedDrawingEditorModal } from './embedded-drawings/EmbeddedDrawingEditorModal';
import {
  DrawingBridgeContext,
  EmbeddedDrawingNode,
} from './extensions/EmbeddedDrawingNode';
import { PageBreakNode } from './extensions/PageBreakNode';
import { PageLayoutShell } from './pagination/PageLayoutShell';
import {
  exportNoteToDocxBlob,
  exportNoteToPdf,
  markdownToSafeHtml,
  sanitizeImportedHtml,
} from './services/notes-export';

export const NotesWorkspace: React.FC = () => {
  const {
    activeNoteId,
    notes,
    notebooks,
    settings,
    openNote,
    createAndOpenNote,
    deleteNote,
    createNotebook,
    refreshLists,
    showToast,
  } = useAppStore();

  const [note, setNote] = useState<NoteDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [selectedNotebookId, setSelectedNotebookId] = useState<string>('all');
  const [newNotebookName, setNewNotebookName] = useState('');
  const [drawingsCache, setDrawingsCache] = useState<Record<string, EmbeddedDrawingDocument>>({});
  const [editingDrawing, setEditingDrawing] = useState<EmbeddedDrawingDocument | null>(null);
  const [showPageConfig, setShowPageConfig] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showFindBar, setShowFindBar] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('https://');
  const [lineSpacing, setLineSpacing] = useState<number>(settings.defaultLineSpacing || 1.6);

  const noteRef = useRef<NoteDocument | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const isHydratingRef = useRef(false);

  noteRef.current = note;

  const saveCoordinatorRef = useRef<SaveQueueCoordinator<NoteDocument> | null>(null);
  if (!saveCoordinatorRef.current) {
    saveCoordinatorRef.current = new SaveQueueCoordinator<NoteDocument>({
      debounceMs: settings.autosaveDebounceMs,
      maxIntervalMs: settings.autosaveMaxIntervalMs,
      executor: async ({ documentId, payload, expectedRevision }) => {
        return workspaceApi.saveNote(documentId, payload, expectedRevision);
      },
      onStatusChange: (status, savedDoc, error) => {
        setSaveStatus(status);
        if (status === 'saved' && savedDoc) {
          setNote((prev) =>
            prev && prev.id === savedDoc.id
              ? {
                  ...prev,
                  revision: savedDoc.revision,
                  wordCount: savedDoc.wordCount,
                  updatedAt: savedDoc.updatedAt,
                }
              : prev
          );
          void refreshLists();
        } else if (status === 'error' && error) {
          const current = noteRef.current;
          if (current) {
            void workspaceApi.saveCheckpoint({
              documentId: current.id,
              documentType: 'note',
              revision: current.revision,
              title: current.title,
              contentJson: JSON.stringify(current),
            });
          }
          showToast(`Autosave paused: ${error.message}`, 'error');
        }
      },
    });
  }

  useEffect(() => {
    saveCoordinatorRef.current?.setConfig(
      settings.autosaveDebounceMs,
      settings.autosaveMaxIntervalMs
    );
  }, [settings.autosaveDebounceMs, settings.autosaveMaxIntervalMs]);

  useEffect(() => {
    const coordinator = saveCoordinatorRef.current;
    return () => {
      void coordinator?.flush();
    };
  }, []);

  const scheduleNoteSave = useCallback((nextNote: NoteDocument) => {
    setNote(nextNote);
    saveCoordinatorRef.current?.schedule(nextNote.id, nextNote);
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: {
          openOnClick: false,
          validate: (href) => /^https?:\/\//i.test(href),
        },
        underline: {},
      }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Superscript,
      Subscript,
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Image.configure({ inline: false }),
      PageBreakNode,
      EmbeddedDrawingNode,
    ],
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
    onUpdate: ({ editor: ed }) => {
      if (isHydratingRef.current) return;
      const current = noteRef.current;
      if (!current) return;
      const json = ed.getJSON() as TiptapJSONNode;
      const wc = countWordsInTiptapNode(json);
      scheduleNoteSave({
        ...current,
        content: json,
        wordCount: wc,
        updatedAt: Date.now(),
      });
    },
  });

  // Load active note and its embedded drawings
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!activeNoteId || !editor) {
        setLoading(false);
        return;
      }
      setLoading(true);
      await saveCoordinatorRef.current?.flush();
      try {
        const [loadedNote, drawings] = await Promise.all([
          workspaceApi.getNote(activeNoteId),
          workspaceApi.listDrawingsForNote(activeNoteId),
        ]);
        if (cancelled) return;

        const cache: Record<string, EmbeddedDrawingDocument> = {};
        for (const d of drawings) {
          cache[d.id] = d;
        }

        isHydratingRef.current = true;
        editor.commands.setContent(loadedNote.content as unknown as Record<string, unknown>);
        editor.commands.setTextSelection(1);
        isHydratingRef.current = false;

        saveCoordinatorRef.current?.syncRevision(loadedNote.id, loadedNote.revision);
        setDrawingsCache(cache);
        setNote(loadedNote);
        setSaveStatus('saved');
      } catch (err) {
        if (!cancelled) showToast((err as Error).message, 'error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [activeNoteId, editor, showToast]);

  // Ctrl+F Find & Replace shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowFindBar((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveCoordinatorRef.current?.flush();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleInsertNewDrawing = async () => {
    if (!note || !editor) return;
    const newId = `draw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const freshDrawing: EmbeddedDrawingDocument = {
      documentType: 'embedded-drawing',
      drawingVersion: 1,
      id: newId,
      noteId: note.id,
      width: 640,
      height: 300,
      background: '#ffffff',
      objects: [],
      assets: [],
      updatedAt: Date.now(),
    };
    const saved = await workspaceApi.saveDrawing(freshDrawing);
    setDrawingsCache((prev) => ({ ...prev, [saved.id]: saved }));
    editor.chain().focus().insertEmbeddedDrawing({ drawingId: saved.id, width: 640, height: 300 }).run();
    setEditingDrawing(saved);
  };

  const handleOpenDrawingEditor = useCallback(
    async (drawingId: string) => {
      const cached = drawingsCache[drawingId];
      if (cached) {
        setEditingDrawing(cached);
        return;
      }
      try {
        const fetched = await workspaceApi.getDrawing(drawingId);
        setDrawingsCache((prev) => ({ ...prev, [fetched.id]: fetched }));
        setEditingDrawing(fetched);
      } catch (err) {
        showToast(`Could not load drawing: ${(err as Error).message}`, 'error');
      }
    },
    [drawingsCache, showToast]
  );

  const handleSaveEmbeddedDrawing = async (updated: EmbeddedDrawingDocument) => {
    const saved = await workspaceApi.saveDrawing(updated);
    setDrawingsCache((prev) => ({ ...prev, [saved.id]: saved }));
    showToast('Embedded drawing saved', 'success');
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const asset = await workspaceApi.uploadAsset(file.name, file.type, dataUrl);
      editor.chain().focus().setImage({ src: asset.url, alt: file.name }).run();
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleLayoutModeSwitch = (mode: NoteLayoutMode) => {
    if (!note) return;
    scheduleNoteSave({ ...note, layoutMode: mode, updatedAt: Date.now() });
  };

  const handleReplaceAll = () => {
    if (!editor || !findQuery) return;
    const html = editor.getHTML();
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'gi');
    const replaced = html.replace(regex, replaceText);
    editor.commands.setContent(replaced);
    showToast('Replaced matches in document', 'info');
  };

  const handleExportPdf = async () => {
    if (!note) return;
    setShowExportMenu(false);
    try {
      await exportNoteToPdf(note, drawingsCache);
      showToast('Exported PDF', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleExportDocx = async () => {
    if (!note) return;
    setShowExportMenu(false);
    try {
      const blob = await exportNoteToDocxBlob(note, drawingsCache);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'note';
      a.download = `${slug}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Exported DOCX', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleExportMarkdown = () => {
    if (!note) return;
    setShowExportMenu(false);
    const md = `# ${note.title}\n\n${tiptapJsonToMarkdown(note.content)}`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'note';
    a.download = `${slug}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportHtml = () => {
    if (!note || !editor) return;
    setShowExportMenu(false);
    const clean = sanitizeImportedHtml(editor.getHTML());
    const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${note.title}</title></head><body><h1>${note.title}</h1>${clean}</body></html>`;
    const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'note';
    a.download = `${slug}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    try {
      const text = await file.text();
      if (file.name.endsWith('.md') || file.name.endsWith('.markdown') || file.name.endsWith('.txt')) {
        const html = await markdownToSafeHtml(text);
        editor.chain().focus().insertContent(html).run();
        showToast(`Imported ${file.name}`, 'success');
      } else if (file.name.endsWith('.html') || file.name.endsWith('.htm')) {
        const safe = sanitizeImportedHtml(text);
        editor.chain().focus().insertContent(safe).run();
        showToast(`Imported sanitized HTML from ${file.name}`, 'success');
      } else {
        throw new Error('Unsupported import format. Use .md, .txt, or .html.');
      }
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const visibleNotes = useMemo(() => {
    if (selectedNotebookId === 'all') return notes;
    return notes.filter((n) => n.notebookId === selectedNotebookId);
  }, [notes, selectedNotebookId]);

  const drawingBridgeValue = useMemo(
    () => ({
      noteId: note?.id || '',
      drawingsCache,
      onOpenDrawingEditor: (id: string) => void handleOpenDrawingEditor(id),
    }),
    [note?.id, drawingsCache, handleOpenDrawingEditor]
  );

  const handleEmptySurfaceDoubleTap = useCallback(() => {
    if (!editor) return;
    const doc = editor.state.doc;
    const lastNode = doc.lastChild;
    const endsWithEmptyParagraph =
      lastNode?.type.name === 'paragraph' && lastNode.content.size === 0;
    if (!endsWithEmptyParagraph) {
      editor
        .chain()
        .focus('end')
        .insertContentAt(doc.content.size, { type: 'paragraph' })
        .focus('end')
        .run();
    } else {
      editor.chain().focus('end').run();
    }
  }, [editor]);

  return (
    <div className="flex-1 flex overflow-hidden bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-canvas">
      {/* Left Notebook & Document Sidebar */}
      <aside
        aria-label="Notebooks and notes sidebar"
        className="w-64 border-r border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream flex flex-col shrink-0 hidden md:flex"
      >
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15 blush:border-blush-warm linen:border-linen-sand space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
              Notebooks
            </span>
            <button
              type="button"
              onClick={() =>
                void createAndOpenNote(
                  `Note ${notes.length + 1}`,
                  selectedNotebookId === 'all' ? null : selectedNotebookId
                )
              }
              aria-label="New Note"
              className="flex items-center gap-1 px-2 py-1 text-xs font-medium rounded bg-teal-600 text-white hover:bg-teal-700 aesthetic:bg-garnet aesthetic:text-eggnog aesthetic:hover:bg-copper aesthetic:hover:text-forest-deep blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Note</span>
            </button>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newNotebookName.trim()) return;
              await createNotebook(newNotebookName.trim());
              setNewNotebookName('');
            }}
            className="flex gap-1"
          >
            <input
              type="text"
              aria-label="New notebook name"
              value={newNotebookName}
              onChange={(e) => setNewNotebookName(e.target.value)}
              placeholder="Add notebook..."
              className="flex-1 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink aesthetic:placeholder:text-mustard/60 blush:placeholder:text-blush-muted/70 linen:placeholder:text-linen-slate/70"
            />
            <button
              type="submit"
              aria-label="Create notebook"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Notebook filters */}
        <div className="px-2 py-2 border-b border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15 blush:border-blush-warm linen:border-linen-sand space-y-0.5">
          <button
            type="button"
            onClick={() => setSelectedNotebookId('all')}
            className={`w-full text-left px-2.5 py-1.5 text-xs rounded-md cursor-pointer ${
              selectedNotebookId === 'all'
                ? 'bg-slate-100 dark:bg-slate-800 aesthetic:bg-forest-raised blush:bg-blush-soft linen:bg-linen-sand font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink'
                : 'text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:bg-slate-50 dark:hover:bg-slate-800/50 aesthetic:hover:bg-forest-raised/60 blush:hover:bg-blush-mist linen:hover:bg-linen-sand/50'
            }`}
          >
            All Documents ({notes.length})
          </button>
          {notebooks.map((nb) => (
            <button
              key={nb.id}
              type="button"
              onClick={() => setSelectedNotebookId(nb.id)}
              className={`w-full text-left px-2.5 py-1.5 text-xs rounded-md truncate cursor-pointer ${
                selectedNotebookId === nb.id
                  ? 'bg-slate-100 dark:bg-slate-800 aesthetic:bg-forest-raised blush:bg-blush-soft linen:bg-linen-sand font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink'
                  : 'text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:bg-slate-50 dark:hover:bg-slate-800/50 aesthetic:hover:bg-forest-raised/60 blush:hover:bg-blush-mist linen:hover:bg-linen-sand/50'
              }`}
            >
              {nb.name}
            </button>
          ))}
        </div>

        {/* Notes list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {visibleNotes.map((n) => {
            const active = n.id === note?.id;
            return (
              <div
                key={n.id}
                className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg transition-colors ${
                  active
                    ? 'bg-teal-50 dark:bg-teal-950/40 aesthetic:bg-garnet/65 blush:bg-blush-soft linen:bg-linen-sand text-teal-900 dark:text-teal-200 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-mist linen:hover:bg-linen-sand/50 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink'
                }`}
              >
                <button
                  type="button"
                  onClick={() => openNote(n.id)}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 shrink-0 aesthetic:text-mustard blush:text-blush-accent linen:text-linen-slate" />
                    <span className="truncate">{n.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 aesthetic:text-mustard/85 blush:text-blush-muted/85 linen:text-linen-slate/90 tabular-nums mt-0.5">
                    {n.wordCount} words · {n.layoutMode === 'page' ? 'Page' : 'Continuous'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteNote(n.id)}
                  aria-label={`Delete note ${n.title}`}
                  className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:text-red-600 aesthetic:hover:text-eggnog blush:hover:text-blush-accent-hover linen:hover:text-linen-ink rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Editor Column */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {loading ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
            Loading document...
          </div>
        ) : !note || !editor ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6">
            <p className="text-sm text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
              No note selected.
            </p>
            <button
              type="button"
              onClick={() => void createAndOpenNote('Untitled Note')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-600 text-white hover:bg-teal-700 aesthetic:bg-garnet aesthetic:text-eggnog aesthetic:hover:bg-copper aesthetic:hover:text-forest-deep blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate cursor-pointer"
            >
              Create New Note
            </button>
          </div>
        ) : (
          <>
            {/* Top Document Bar */}
            <div className="h-12 px-4 border-b border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <input
                  type="text"
                  aria-label="Note title"
                  value={note.title}
                  onChange={(e) => scheduleNoteSave({ ...note, title: e.target.value })}
                  className="px-2 py-1 text-sm font-bold bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 aesthetic:hover:border-mustard/30 blush:hover:border-blush-rose linen:hover:border-linen-taupe/60 focus:border-teal-600 aesthetic:focus:border-copper blush:focus:border-blush-accent linen:focus:border-linen-ink rounded-md text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink focus:outline-none min-w-44"
                />

                {/* Continuous vs Page Mode Switch */}
                <div
                  role="group"
                  aria-label="Document layout mode"
                  className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 aesthetic:bg-forest-deep blush:bg-blush-soft linen:bg-linen-sand/60 border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/55 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => handleLayoutModeSwitch('continuous')}
                    aria-pressed={note.layoutMode === 'continuous'}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      note.layoutMode === 'continuous'
                        ? 'bg-white dark:bg-slate-900 aesthetic:bg-copper blush:bg-blush-accent linen:bg-linen-ink text-slate-900 dark:text-white aesthetic:text-forest-deep aesthetic:font-semibold blush:text-white blush:font-semibold linen:text-linen-cream linen:font-semibold shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate'
                    }`}
                  >
                    Continuous
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLayoutModeSwitch('page')}
                    aria-pressed={note.layoutMode === 'page'}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      note.layoutMode === 'page'
                        ? 'bg-white dark:bg-slate-900 aesthetic:bg-copper blush:bg-blush-accent linen:bg-linen-ink text-slate-900 dark:text-white aesthetic:text-forest-deep aesthetic:font-semibold blush:text-white blush:font-semibold linen:text-linen-cream linen:font-semibold shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate'
                    }`}
                  >
                    Page Mode
                  </button>
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowPageConfig((v) => !v)}
                    aria-label="Page setup"
                    className="flex items-center gap-1 px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Layout Setup</span>
                  </button>

                  {showPageConfig && (
                    <div className="absolute left-0 top-9 z-40 w-72 rounded-xl border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream p-4 shadow-xl space-y-3 text-xs aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
                      <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
                        <span>Page & Layout Setup</span>
                        <button
                          type="button"
                          onClick={() => setShowPageConfig(false)}
                          className="cursor-pointer aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                            Page Size
                          </span>
                          <select
                            value={note.pageConfig.pageSize}
                            onChange={(e) =>
                              scheduleNoteSave({
                                ...note,
                                pageConfig: {
                                  ...note.pageConfig,
                                  pageSize: e.target.value as 'A4' | 'Letter',
                                },
                              })
                            }
                            className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
                          >
                            <option value="A4">A4</option>
                            <option value="Letter">Letter</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                            Orientation
                          </span>
                          <select
                            value={note.pageConfig.orientation}
                            onChange={(e) =>
                              scheduleNoteSave({
                                ...note,
                                pageConfig: {
                                  ...note.pageConfig,
                                  orientation: e.target.value as 'portrait' | 'landscape',
                                },
                              })
                            }
                            className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
                          >
                            <option value="portrait">Portrait</option>
                            <option value="landscape">Landscape</option>
                          </select>
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                            Margins
                          </span>
                          <select
                            value={note.pageConfig.margins}
                            onChange={(e) =>
                              scheduleNoteSave({
                                ...note,
                                pageConfig: {
                                  ...note.pageConfig,
                                  margins: e.target.value as 'narrow' | 'normal' | 'wide',
                                },
                              })
                            }
                            className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
                          >
                            <option value="narrow">Narrow</option>
                            <option value="normal">Normal</option>
                            <option value="wide">Wide</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                            Continuous Width
                          </span>
                          <select
                            value={note.pageConfig.continuousWidth}
                            onChange={(e) =>
                              scheduleNoteSave({
                                ...note,
                                pageConfig: {
                                  ...note.pageConfig,
                                  continuousWidth: e.target.value as 'narrow' | 'standard' | 'wide',
                                },
                              })
                            }
                            className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
                          >
                            <option value="narrow">Narrow</option>
                            <option value="standard">Standard</option>
                            <option value="wide">Wide</option>
                          </select>
                        </label>
                      </div>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Show Header</span>
                        <input
                          type="checkbox"
                          checked={note.pageConfig.showHeader}
                          onChange={(e) =>
                            scheduleNoteSave({
                              ...note,
                              pageConfig: { ...note.pageConfig, showHeader: e.target.checked },
                            })
                          }
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Header text..."
                        value={note.pageConfig.headerText}
                        onChange={(e) =>
                          scheduleNoteSave({
                            ...note,
                            pageConfig: { ...note.pageConfig, headerText: e.target.value },
                          })
                        }
                        className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
                      />
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Show Footer & Page Numbers</span>
                        <input
                          type="checkbox"
                          checked={note.pageConfig.showPageNumbers}
                          onChange={(e) =>
                            scheduleNoteSave({
                              ...note,
                              pageConfig: {
                                ...note.pageConfig,
                                showFooter: e.target.checked,
                                showPageNumbers: e.target.checked,
                              },
                            })
                          }
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  data-testid="notes-word-count"
                  className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate tabular-nums hidden sm:inline"
                >
                  {note.wordCount} words
                </span>
                <span className="text-slate-300 dark:text-slate-700 aesthetic:text-mustard/40 blush:text-blush-rose linen:text-linen-taupe hidden sm:inline">
                  ·
                </span>
                <span
                  data-testid="notes-save-status"
                  className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate tabular-nums"
                >
                  {saveStatus === 'saving'
                    ? 'Saving...'
                    : saveStatus === 'pending'
                    ? 'Unsaved...'
                    : saveStatus === 'error'
                    ? 'Save error'
                    : `Saved · Rev ${note.revision}`}
                </span>

                <button
                  type="button"
                  onClick={() => void saveCoordinatorRef.current?.flush()}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>

                <button
                  type="button"
                  aria-label="Find and replace"
                  onClick={() => setShowFindBar((v) => !v)}
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowExportMenu((v) => !v)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white dark:bg-teal-600 aesthetic:bg-garnet aesthetic:text-eggnog aesthetic:hover:bg-copper aesthetic:hover:text-forest-deep blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate hover:opacity-90 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export / Import</span>
                  </button>

                  {showExportMenu && (
                    <div className="absolute right-0 top-9 z-40 w-52 rounded-xl border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream p-1.5 shadow-xl text-xs aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink space-y-0.5">
                      <button
                        type="button"
                        onClick={() => void handleExportPdf()}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
                      >
                        Export as PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportDocx()}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
                      >
                        Export as DOCX (Word)
                      </button>
                      <button
                        type="button"
                        onClick={handleExportMarkdown}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
                      >
                        Export as Markdown (.md)
                      </button>
                      <button
                        type="button"
                        onClick={handleExportHtml}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
                      >
                        Export as HTML
                      </button>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15 blush:border-blush-warm linen:border-linen-sand" />
                      <button
                        type="button"
                        onClick={() => {
                          setShowExportMenu(false);
                          importInputRef.current?.click();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Import Markdown / HTML</span>
                      </button>
                    </div>
                  )}
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".md,.markdown,.txt,.html,.htm"
                    onChange={(e) => void handleImportDocument(e)}
                    className="hidden"
                  />
                </div>
              </div>
            </div>

            {/* Formatting Ribbon */}
            <div className="px-4 py-1.5 border-b border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 bg-slate-50 dark:bg-slate-900/60 aesthetic:bg-forest blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink flex flex-wrap items-center gap-0.5 shrink-0">
              <button
                type="button"
                aria-label="Undo text"
                onClick={() => editor.chain().focus().undo().run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Redo text"
                onClick={() => editor.chain().focus().redo().run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 aesthetic:bg-mustard/25 blush:bg-blush-rose linen:bg-linen-taupe/50 mx-1" />

              {/* Headings */}
              <button
                type="button"
                aria-label="Heading 1"
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('heading', { level: 1 })
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <Heading1 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Heading 2"
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('heading', { level: 2 })
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <Heading2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Heading 3"
                onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('heading', { level: 3 })
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <Heading3 className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 aesthetic:bg-mustard/25 blush:bg-blush-rose linen:bg-linen-taupe/50 mx-1" />

              {/* Character marks */}
              <button
                type="button"
                aria-label="Bold"
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('bold')
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Italic"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('italic')
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Underline"
                onClick={() => editor.chain().focus().toggleUnderline().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('underline')
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <UnderlineIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Strikethrough"
                onClick={() => editor.chain().focus().toggleStrike().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('strike')
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <Strikethrough className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Superscript"
                onClick={() => editor.chain().focus().toggleSuperscript().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('superscript')
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <SupIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Subscript"
                onClick={() => editor.chain().focus().toggleSubscript().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('subscript')
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <SubIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Highlight"
                onClick={() => editor.chain().focus().toggleHighlight({ color: '#fef08a' }).run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('highlight')
                    ? 'bg-yellow-200 text-slate-900 aesthetic:bg-mustard aesthetic:text-forest-deep blush:bg-blush-warm blush:text-blush-ink linen:bg-linen-taupe linen:text-linen-ink'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <Highlighter className="w-3.5 h-3.5" />
              </button>

              <select
                aria-label="Font family"
                value={findWorkspaceFont(editor.getAttributes('textStyle').fontFamily)?.cssFamily || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) editor.chain().focus().setFontFamily(val).run();
                  else editor.chain().focus().unsetFontFamily().run();
                }}
                className="px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest-deep blush:bg-white linen:bg-linen-cream aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink ml-1 max-w-36"
              >
                <option value="">Font (Default)</option>
                {WORKSPACE_FONTS.map((font) => (
                  <option key={font.id} value={font.cssFamily}>
                    {font.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Font size"
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) editor.chain().focus().setFontSize(val).run();
                  else editor.chain().focus().unsetFontSize().run();
                }}
                className="px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest-deep blush:bg-white linen:bg-linen-cream aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink ml-1"
              >
                <option value="">Size</option>
                <option value="13px">13</option>
                <option value="15px">15</option>
                <option value="18px">18</option>
                <option value="22px">22</option>
              </select>

              <input
                type="color"
                aria-label="Text color"
                defaultValue="#0f172a"
                onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
                className="w-6 h-6 p-0.5 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-white aesthetic:bg-forest-deep blush:bg-white linen:bg-linen-cream shrink-0 cursor-pointer"
              />

              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 aesthetic:bg-mustard/25 blush:bg-blush-rose linen:bg-linen-taupe/50 mx-1" />

              {/* Alignment */}
              <button
                type="button"
                aria-label="Align left"
                onClick={() => editor.chain().focus().setTextAlign('left').run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <AlignLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Align center"
                onClick={() => editor.chain().focus().setTextAlign('center').run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <AlignCenter className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Align right"
                onClick={() => editor.chain().focus().setTextAlign('right').run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <AlignRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Justify"
                onClick={() => editor.chain().focus().setTextAlign('justify').run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <AlignJustify className="w-3.5 h-3.5" />
              </button>

              <select
                aria-label="Line spacing"
                value={lineSpacing}
                onChange={(e) => setLineSpacing(Number(e.target.value))}
                className="px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest-deep blush:bg-white linen:bg-linen-cream aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
              >
                <option value={1.25}>1.25×</option>
                <option value={1.6}>1.6×</option>
                <option value={2}>2.0×</option>
              </select>

              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 aesthetic:bg-mustard/25 blush:bg-blush-rose linen:bg-linen-taupe/50 mx-1" />

              {/* Lists & Blocks */}
              <button
                type="button"
                aria-label="Bullet list"
                onClick={() => editor.chain().focus().toggleBulletList().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('bulletList')
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Ordered list"
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('orderedList')
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Checklist"
                onClick={() => editor.chain().focus().toggleTaskList().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('taskList')
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Blockquote"
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <Quote className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Code block"
                onClick={() => editor.chain().focus().toggleCodeBlock().run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <Code className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 aesthetic:bg-mustard/25 blush:bg-blush-rose linen:bg-linen-taupe/50 mx-1" />

              {/* Insertions: Link, Table, Image, Page Break, Embedded Drawing */}
              <button
                type="button"
                aria-label="Insert link"
                onClick={() => setLinkPromptOpen((v) => !v)}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                aria-label="Insert table"
                onClick={() =>
                  editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
                }
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <TableIcon className="w-3.5 h-3.5" />
              </button>

              {editor.isActive('table') && (
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 aesthetic:bg-forest-raised blush:bg-blush-soft linen:bg-linen-sand text-[11px]">
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().addRowAfter().run()}
                    className="px-1.5 py-0.5 hover:underline cursor-pointer"
                  >
                    +Row
                  </button>
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().addColumnAfter().run()}
                    className="px-1.5 py-0.5 hover:underline cursor-pointer"
                  >
                    +Col
                  </button>
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().deleteTable().run()}
                    className="px-1.5 py-0.5 text-red-600 aesthetic:text-copper blush:text-blush-accent-hover linen:text-linen-ink hover:underline cursor-pointer"
                  >
                    Del Table
                  </button>
                </div>
              )}

              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                onChange={(e) => void handleImageUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                aria-label="Insert image"
                onClick={() => imageInputRef.current?.click()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                aria-label="Insert page break"
                onClick={() => editor.chain().focus().insertPageBreak().run()}
                className="flex items-center gap-1 px-2 py-1 text-xs rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-warm linen:hover:bg-linen-sand whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SeparatorHorizontal className="w-3.5 h-3.5" />
                <span>Page Break</span>
              </button>

              <button
                type="button"
                onClick={() => void handleInsertNewDrawing()}
                className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate ml-auto whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>Insert Drawing</span>
              </button>
            </div>

            {/* Inline Link Bar */}
            {linkPromptOpen && (
              <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream flex items-center gap-2 text-xs">
                <input
                  type="url"
                  aria-label="Link URL"
                  value={linkUrlInput}
                  onChange={(e) => setLinkUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink w-72"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (/^https?:\/\//i.test(linkUrlInput)) {
                      editor.chain().focus().setLink({ href: linkUrlInput }).run();
                    }
                    setLinkPromptOpen(false);
                  }}
                  className="px-2.5 py-1 rounded bg-blue-600 text-white aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream font-medium cursor-pointer"
                >
                  Apply Link
                </button>
                <button
                  type="button"
                  onClick={() => {
                    editor.chain().focus().unsetLink().run();
                    setLinkPromptOpen(false);
                  }}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}

            {/* Find and Replace Bar */}
            {showFindBar && (
              <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="text"
                  aria-label="Find text"
                  value={findQuery}
                  onChange={(e) => setFindQuery(e.target.value)}
                  placeholder="Find..."
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink w-44"
                />
                <input
                  type="text"
                  aria-label="Replace with"
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="Replace with..."
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink w-44"
                />
                <button
                  type="button"
                  onClick={handleReplaceAll}
                  className="px-3 py-1 rounded bg-slate-900 text-white dark:bg-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream font-medium cursor-pointer"
                >
                  Replace All
                </button>
                <button
                  type="button"
                  onClick={() => setShowFindBar(false)}
                  aria-label="Close find and replace"
                  className="p-1 text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:text-slate-700 aesthetic:hover:text-eggnog blush:hover:text-blush-ink linen:hover:text-linen-ink cursor-pointer ml-auto"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Shared Document Editor Surface */}
            <DrawingBridgeContext.Provider value={drawingBridgeValue}>
              <PageLayoutShell
                layoutMode={note.layoutMode}
                pageConfig={note.pageConfig}
                lineSpacing={lineSpacing}
                onEmptySurfaceDoubleTap={handleEmptySurfaceDoubleTap}
              >
                <EditorContent editor={editor} />
              </PageLayoutShell>
            </DrawingBridgeContext.Provider>
          </>
        )}
      </div>

      {/* Embedded Drawing Modal Editor */}
      {editingDrawing && (
        <EmbeddedDrawingEditorModal
          drawing={editingDrawing}
          onSave={handleSaveEmbeddedDrawing}
          onClose={() => setEditingDrawing(null)}
        />
      )}
    </div>
  );
};
