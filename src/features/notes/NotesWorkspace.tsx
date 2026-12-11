import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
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
import { DOMParser as PMDOMParser } from '@tiptap/pm/model';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Code,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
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
  Palette,
  PanelLeft,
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
import {
  PdfImportModal,
  type PdfImportConfirmedPayload,
} from '../../components/common/PdfImportModal';
import { workspaceApi } from '../../services/api';
import { SaveQueueCoordinator, type SaveStatus } from '../../services/save-coordinator';
import {
  isDarkHexColor,
  NOTE_HIGHLIGHT_SWATCHES,
  NOTE_PAGE_BG_SWATCHES,
  NOTE_TEXT_COLOR_SWATCHES,
} from '../../shared/constants/colors';
import { findWorkspaceFont, WORKSPACE_FONTS } from '../../shared/constants/fonts';
import type {
  EmbeddedDrawingDocument,
  NoteDocument,
  NoteLayoutMode,
  TiptapJSONNode,
} from '../../shared/types';
import { countWordsInTiptapNode, tiptapJsonToMarkdown } from '../../shared/utils/markdown';
import {
  buildNoteTiptapNodesFromPdf,
  deriveTitleFromImportedFileName,
  deriveTitleFromPdfFileName,
} from '../../shared/utils/pdf-import';
import { useAppStore } from '../../stores/useAppStore';
import { EmbeddedDrawingEditorModal } from './embedded-drawings/EmbeddedDrawingEditorModal';
import {
  DrawingBridgeContext,
  EmbeddedDrawingNode,
} from './extensions/EmbeddedDrawingNode';
import {
  createReplaceAllTransaction,
  NotesEditorBehaviorExtension,
  NotesStarterKit,
} from './extensions/NotesEditorBehavior';
import { NoteImageNode } from './extensions/NoteImageNode';
import { PageBreakNode } from './extensions/PageBreakNode';
import {
  deletePageAt,
  insertNewPageAfter,
  PaginationExtension,
} from './extensions/PaginationExtension';
import { PageLayoutShell, type PageStateSnapshot } from './pagination/PageLayoutShell';
import {
  exportNoteToDocxBlob,
  exportNoteToPdf,
  markdownToSafeHtml,
  sanitizeImportedHtml,
} from './services/notes-export';

export interface NotesWorkspaceProps {
  isSplitPane?: boolean;
  shortcutsEnabled?: boolean;
  onPaneFocus?: () => void;
}

export const NotesWorkspace: React.FC<NotesWorkspaceProps> = ({
  isSplitPane = false,
  shortcutsEnabled = true,
  onPaneFocus,
}) => {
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
  const [showColorMenu, setShowColorMenu] = useState<'page' | 'text' | 'highlight' | null>(null);
  const [showFindBar, setShowFindBar] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('https://');
  const [lineSpacing, setLineSpacing] = useState<number>(settings.defaultLineSpacing || 1.6);
  const [pageZoom, setPageZoom] = useState(1);
  const [sidebarOpen, setSidebarOpen] = useState(!isSplitPane);
  const [showTopBar, setShowTopBar] = useState(true);
  const [showFormatBar, setShowFormatBar] = useState(true);
  const [showPageBar, setShowPageBar] = useState(true);
  const [showZoomControls, setShowZoomControls] = useState(true);
  const [showPanelsMenu, setShowPanelsMenu] = useState(false);
  const [pageState, setPageState] = useState<PageStateSnapshot>({
    pageCount: 1,
    pageSpans: [],
    currentPage: 1,
  });
  const [pendingDeletePageIdx, setPendingDeletePageIdx] = useState<number | null>(null);
  const [showPdfImportModal, setShowPdfImportModal] = useState(false);
  const [pendingPdfFile, setPendingPdfFile] = useState<File | null>(null);
  const [pendingDocImport, setPendingDocImport] = useState<{
    fileName: string;
    derivedTitle: string;
    html: string;
  } | null>(null);
  const [importingDocBusy, setImportingDocBusy] = useState(false);

  const clampNoteZoom = (z: number) => Math.min(2, Math.max(0.5, z));

  const noteRef = useRef<NoteDocument | null>(null);
  const editingDrawingRef = useRef<EmbeddedDrawingDocument | null>(null);
  const shortcutsEnabledRef = useRef(shortcutsEnabled);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const scrollToPageRef = useRef<((pageNumber: number) => void) | null>(null);
  const preserveViewportDuringRef = useRef<((action: () => number | void) => void) | null>(null);
  const isHydratingRef = useRef(false);

  noteRef.current = note;
  editingDrawingRef.current = editingDrawing;
  shortcutsEnabledRef.current = shortcutsEnabled;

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
      NotesStarterKit.configure({
        bulletList: {
          keepMarks: true,
        },
        orderedList: {
          keepMarks: true,
        },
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
      TaskItem.extend({ content: '(paragraph | heading) block*' }).configure({ nested: true }),
      NoteImageNode.configure({ inline: false, allowBase64: true }),
      PageBreakNode,
      EmbeddedDrawingNode,
      PaginationExtension,
      NotesEditorBehaviorExtension,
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

  // Track active toolbar formatting/list states on cursor/selection changes without
  // re-rendering on non-selection pagination decoration updates.
  const activeEditorMarks = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      if (!ed) {
        return {
          h1: false,
          h2: false,
          h3: false,
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          superscript: false,
          subscript: false,
          highlight: false,
          bulletList: false,
          orderedList: false,
          taskList: false,
          blockquote: false,
          codeBlock: false,
          table: false,
          image: false,
          fontFamily: '',
          fontSize: '',
        };
      }
      return {
        h1: ed.isActive('heading', { level: 1 }),
        h2: ed.isActive('heading', { level: 2 }),
        h3: ed.isActive('heading', { level: 3 }),
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        underline: ed.isActive('underline'),
        strike: ed.isActive('strike'),
        superscript: ed.isActive('superscript'),
        subscript: ed.isActive('subscript'),
        highlight: ed.isActive('highlight'),
        bulletList: ed.isActive('bulletList'),
        orderedList: ed.isActive('orderedList'),
        taskList: ed.isActive('taskList'),
        blockquote: ed.isActive('blockquote'),
        codeBlock: ed.isActive('codeBlock'),
        table: ed.isActive('table'),
        image: ed.isActive('image'),
        fontFamily: findWorkspaceFont(ed.getAttributes('textStyle').fontFamily)?.cssFamily || '',
        fontSize: (ed.getAttributes('textStyle').fontSize as string) || '',
      };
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

  // Ctrl+F Find & Replace, Ctrl+S Save, and Ctrl +/-/0 Note Zoom shortcuts (scoped to focused pane in Split Mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!shortcutsEnabledRef.current) return;
      if (editingDrawingRef.current) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowFindBar((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveCoordinatorRef.current?.flush();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setPageZoom((z) => clampNoteZoom(z * 1.25));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        setPageZoom((z) => clampNoteZoom(z * 0.8));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        setPageZoom(1);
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
    const result = createReplaceAllTransaction(editor.state, findQuery, replaceText);
    if (result) {
      editor.view.dispatch(result.tr);
      showToast(`Replaced ${result.count} match${result.count === 1 ? '' : 'es'} in document`, 'info');
    } else {
      showToast('No matches found', 'info');
    }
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
    const bg = note.pageConfig.backgroundColor;
    const bodyStyle =
      bg && bg !== 'auto'
        ? ` style="background-color:${bg};color:${isDarkHexColor(bg) ? '#FAF7F2' : '#0f172a'};padding:2rem;font-family:sans-serif;white-space:pre-wrap;tab-size:4;"`
        : ' style="white-space:pre-wrap;tab-size:4;"';
    const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${note.title}</title></head><body${bodyStyle}><h1>${note.title}</h1>${clean}</body></html>`;
    const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'note';
    a.download = `${slug}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmDocImport = async (destination: 'current' | 'new') => {
    if (!pendingDocImport || !editor) return;
    const { fileName, derivedTitle, html } = pendingDocImport;

    if (destination === 'current' && note) {
      editor.chain().focus().insertContent(html).run();
      showToast(`Imported ${fileName} into note`, 'success');
      setPendingDocImport(null);
      return;
    }

    setImportingDocBusy(true);
    try {
      await saveCoordinatorRef.current?.flush();
      const notebookId = selectedNotebookId === 'all' ? null : selectedNotebookId;
      const createdNote = await workspaceApi.createNote(derivedTitle, notebookId);
      const wrapper = document.createElement('div');
      wrapper.innerHTML = html;
      const pmDoc = PMDOMParser.fromSchema(editor.schema).parse(wrapper);
      const content = pmDoc.toJSON() as TiptapJSONNode;

      await workspaceApi.saveNote(
        createdNote.id,
        {
          ...createdNote,
          content,
          wordCount: countWordsInTiptapNode(content),
          updatedAt: Date.now(),
        },
        createdNote.revision
      );
      await refreshLists();
      openNote(createdNote.id);
      showToast(`Created note "${derivedTitle}"`, 'success');
      setPendingDocImport(null);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setImportingDocBusy(false);
    }
  };

  const handleImportDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
        setPendingPdfFile(file);
        setShowPdfImportModal(true);
        return;
      }
      const text = await file.text();
      let html: string;
      if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.txt')) {
        html = await markdownToSafeHtml(text);
      } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
        html = sanitizeImportedHtml(text);
      } else {
        throw new Error('Unsupported import format. Use .pdf, .md, .txt, or .html.');
      }

      const derivedTitle = deriveTitleFromImportedFileName(file.name);
      if (!note) {
        await saveCoordinatorRef.current?.flush();
        const notebookId = selectedNotebookId === 'all' ? null : selectedNotebookId;
        const createdNote = await workspaceApi.createNote(derivedTitle, notebookId);
        const wrapper = document.createElement('div');
        wrapper.innerHTML = html;
        const pmDoc = PMDOMParser.fromSchema(editor.schema).parse(wrapper);
        const content = pmDoc.toJSON() as TiptapJSONNode;

        await workspaceApi.saveNote(
          createdNote.id,
          {
            ...createdNote,
            content,
            wordCount: countWordsInTiptapNode(content),
            updatedAt: Date.now(),
          },
          createdNote.revision
        );
        await refreshLists();
        openNote(createdNote.id);
        showToast(`Created note "${derivedTitle}"`, 'success');
        return;
      }

      setPendingDocImport({
        fileName: file.name,
        derivedTitle,
        html,
      });
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const handlePdfImportConfirm = async (payload: PdfImportConfirmedPayload) => {
    if (!editor) return;
    const docLabel = deriveTitleFromPdfFileName(payload.fileName);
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
          `${docLabel}-page-${page.pageNumber}.${ext}`,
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

    if (payload.noteDestination === 'new' || !note) {
      await saveCoordinatorRef.current?.flush();
      const notebookId = selectedNotebookId === 'all' ? null : selectedNotebookId;
      const createdNote = await workspaceApi.createNote(docLabel, notebookId);
      const content: TiptapJSONNode = { type: 'doc', content: nodes };

      await workspaceApi.saveNote(
        createdNote.id,
        {
          ...createdNote,
          layoutMode: payload.noteInsertPageBreaks ? 'page' : createdNote.layoutMode,
          content,
          wordCount: countWordsInTiptapNode(content),
          updatedAt: Date.now(),
        },
        createdNote.revision
      );
      await refreshLists();
      openNote(createdNote.id);
      showToast(
        `Created note "${docLabel}" from ${payload.pages.length} PDF ${payload.pages.length === 1 ? 'page' : 'pages'}`,
        'success'
      );
      return;
    }

    editor
      .chain()
      .focus()
      .insertContent(nodes as unknown as Array<Record<string, unknown>>)
      .run();

    showToast(
      `Imported ${payload.pages.length} PDF ${payload.pages.length === 1 ? 'page' : 'pages'} into note`,
      'success'
    );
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

  const handleAddNewPageAfter = useCallback(
    (pageIdx: number) => {
      if (!editor || !note) return;
      const run = () => insertNewPageAfter(editor, pageIdx, pageState.pageSpans);
      if (preserveViewportDuringRef.current) {
        preserveViewportDuringRef.current(run);
      } else {
        run();
      }
    },
    [editor, note, pageState.pageSpans]
  );

  const handleRequestDeletePage = useCallback(
    (pageIdx: number) => {
      if (!editor) return;
      const span = pageState.pageSpans[pageIdx];
      if (!span || span.isEmpty) {
        const run = () => deletePageAt(editor, pageIdx, pageState.pageSpans);
        if (preserveViewportDuringRef.current) {
          preserveViewportDuringRef.current(run);
        } else {
          run();
        }
        return;
      }
      setPendingDeletePageIdx(pageIdx);
    },
    [editor, pageState.pageSpans]
  );

  const handleConfirmDeletePage = useCallback(() => {
    if (!editor || pendingDeletePageIdx === null) {
      setPendingDeletePageIdx(null);
      return;
    }
    const idx = pendingDeletePageIdx;
    setPendingDeletePageIdx(null);
    const run = () => deletePageAt(editor, idx, pageState.pageSpans);
    if (preserveViewportDuringRef.current) {
      preserveViewportDuringRef.current(run);
    } else {
      run();
    }
  }, [editor, pendingDeletePageIdx, pageState.pageSpans]);

  return (
    <div
      data-testid="notes-workspace"
      onPointerDownCapture={onPaneFocus}
      onFocusCapture={onPaneFocus}
      className="flex-1 min-h-0 min-w-0 flex overflow-hidden bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-canvas lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-mist"
    >
      {/* Left Notebook & Document Sidebar */}
      {sidebarOpen && (
        <aside
          aria-label="Notebooks and notes sidebar"
          className={`${
            isSplitPane ? 'w-52' : 'w-64'
          } border-r border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white flex flex-col shrink-0 min-h-0`}
        >
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-petal/60 velvet:border-velvet-raised botanical:border-botanical-sage/60 space-y-2">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
              Notebooks
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  void createAndOpenNote(
                    `Note ${notes.length + 1}`,
                    selectedNotebookId === 'all' ? null : selectedNotebookId
                  )
                }
                aria-label="New Note"
                className="flex items-center gap-1 px-2 py-1 text-xs font-medium rounded bg-teal-600 text-white hover:bg-teal-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-plum lavender:text-white lavender:hover:bg-lavender-royal velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Note</span>
              </button>
              <button
                type="button"
                aria-label="Hide notebooks sidebar"
                title="Hide notebooks sidebar"
                onClick={() => setSidebarOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            </div>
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
              className="flex-1 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen amethyst:placeholder:text-amethyst-muted/60 tiramisu:placeholder:text-tiramisu-muted/65 aurora:placeholder:text-aurora-muted/60 blush:placeholder:text-blush-muted/70 linen:placeholder:text-linen-slate/70 lavender:placeholder:text-lavender-muted/70 velvet:placeholder:text-velvet-mustard/65 botanical:placeholder:text-botanical-muted/70"
            />
            <button
              type="submit"
              aria-label="Create notebook"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Notebook filters */}
        <div className="px-2 py-2 border-b border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-petal/60 velvet:border-velvet-raised botanical:border-botanical-sage/60 space-y-0.5">
          <button
            type="button"
            onClick={() => setSelectedNotebookId('all')}
            className={`w-full text-left px-2.5 py-1.5 text-xs rounded-md cursor-pointer ${
              selectedNotebookId === 'all'
                ? 'bg-slate-100 dark:bg-slate-800 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-soft velvet:bg-velvet-raised botanical:bg-botanical-seafoam font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen'
                : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-slate-50 dark:hover:bg-slate-800/50 amethyst:hover:bg-amethyst-raised/60 tiramisu:hover:bg-tiramisu-mascarpone/60 aurora:hover:bg-aurora-pine/60 blush:hover:bg-blush-mist linen:hover:bg-linen-sand/50 lavender:hover:bg-lavender-mist velvet:hover:bg-velvet-raised/60 botanical:hover:bg-botanical-mist'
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
                  ? 'bg-slate-100 dark:bg-slate-800 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-soft velvet:bg-velvet-raised botanical:bg-botanical-seafoam font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen'
                  : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-slate-50 dark:hover:bg-slate-800/50 amethyst:hover:bg-amethyst-raised/60 tiramisu:hover:bg-tiramisu-mascarpone/60 aurora:hover:bg-aurora-pine/60 blush:hover:bg-blush-mist linen:hover:bg-linen-sand/50 lavender:hover:bg-lavender-mist velvet:hover:bg-velvet-raised/60 botanical:hover:bg-botanical-mist'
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
                    ? 'bg-teal-50 dark:bg-teal-950/40 amethyst:bg-amethyst-plum/70 tiramisu:bg-tiramisu-gold/30 aurora:bg-aurora-jade/55 blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-soft velvet:bg-velvet-raised botanical:bg-botanical-seafoam text-teal-900 dark:text-teal-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-mist linen:hover:bg-linen-sand/50 lavender:hover:bg-lavender-mist velvet:hover:bg-velvet-raised/60 botanical:hover:bg-botanical-mist amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen'
                }`}
              >
                <button
                  type="button"
                  onClick={() => openNote(n.id)}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 shrink-0 amethyst:text-amethyst-soft tiramisu:text-tiramisu-caramel aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-slate lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest" />
                    <span className="truncate">{n.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted/85 tiramisu:text-tiramisu-muted/85 aurora:text-aurora-muted/85 blush:text-blush-muted/85 linen:text-linen-slate/90 lavender:text-lavender-muted/85 velvet:text-velvet-mustard/85 botanical:text-botanical-muted/85 tabular-nums mt-0.5">
                    {n.wordCount} words · {n.layoutMode === 'page' ? 'Page' : 'Continuous'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteNote(n.id)}
                  aria-label={`Delete note ${n.title}`}
                  className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:text-red-600 amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-coffee aurora:hover:text-aurora-ink blush:hover:text-blush-accent-hover linen:hover:text-linen-ink lavender:hover:text-lavender-ink velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
        </aside>
      )}

      {/* Main Editor Column */}
      <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden relative">
        {loading ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
            Loading document...
          </div>
        ) : !note || !editor ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6">
            <p className="text-sm text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
              No note selected.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void createAndOpenNote('Untitled Note')}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-600 text-white hover:bg-teal-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-plum lavender:text-white lavender:hover:bg-lavender-royal velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen cursor-pointer"
              >
                Create New Note
              </button>
              {editor && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingPdfFile(null);
                    setShowPdfImportModal(true);
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import PDF</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Top Document Bar */}
            {showTopBar && (
              <div className="min-h-12 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <button
                  type="button"
                  aria-label="Toggle notebooks sidebar"
                  aria-pressed={sidebarOpen}
                  title="Toggle notebooks sidebar"
                  onClick={() => setSidebarOpen((v) => !v)}
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <PanelLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="text"
                  aria-label="Note title"
                  value={note.title}
                  onChange={(e) => scheduleNoteSave({ ...note, title: e.target.value })}
                  className={`px-2 py-1 text-sm font-bold bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 amethyst:hover:border-amethyst-soft/30 tiramisu:hover:border-tiramisu-border aurora:hover:border-aurora-jade/50 blush:hover:border-blush-rose linen:hover:border-linen-taupe/60 lavender:hover:border-lavender-petal velvet:hover:border-velvet-mustard/50 botanical:hover:border-botanical-sage focus:border-teal-600 amethyst:focus:border-amethyst-bright tiramisu:focus:border-tiramisu-coffee aurora:focus:border-aurora-glow blush:focus:border-blush-accent linen:focus:border-linen-ink lavender:focus:border-lavender-plum velvet:focus:border-velvet-copper botanical:focus:border-botanical-forest rounded-md text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen focus:outline-none min-w-0 ${
                    isSplitPane ? 'w-32 sm:w-40' : 'min-w-44'
                  }`}
                />

                {/* Continuous vs Page Mode Switch */}
                <div
                  role="group"
                  aria-label="Document layout mode"
                  className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-soft linen:bg-linen-sand/60 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-mist border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => handleLayoutModeSwitch('continuous')}
                    aria-pressed={note.layoutMode === 'continuous'}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      note.layoutMode === 'continuous'
                        ? 'bg-white dark:bg-slate-900 amethyst:bg-amethyst-bright amethyst:text-white amethyst:font-semibold tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:font-semibold aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:font-semibold blush:bg-blush-accent linen:bg-linen-ink lavender:bg-lavender-plum lavender:text-white lavender:font-semibold velvet:bg-velvet-copper velvet:text-velvet-deep velvet:font-semibold botanical:bg-botanical-forest botanical:text-white botanical:font-semibold text-slate-900 dark:text-white blush:text-white blush:font-semibold linen:text-linen-cream linen:font-semibold shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted'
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
                        ? 'bg-white dark:bg-slate-900 amethyst:bg-amethyst-bright amethyst:text-white amethyst:font-semibold tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:font-semibold aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:font-semibold blush:bg-blush-accent linen:bg-linen-ink lavender:bg-lavender-plum lavender:text-white lavender:font-semibold velvet:bg-velvet-copper velvet:text-velvet-deep velvet:font-semibold botanical:bg-botanical-forest botanical:text-white botanical:font-semibold text-slate-900 dark:text-white blush:text-white blush:font-semibold linen:text-linen-cream linen:font-semibold shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted'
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
                    className="flex items-center gap-1 px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Layout Setup</span>
                  </button>

                  {showPageConfig && (
                    <div className="absolute left-0 top-9 z-40 w-72 rounded-xl border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white p-4 shadow-xl space-y-3 text-xs amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                      <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                        <span>Page & Layout Setup</span>
                        <button
                          type="button"
                          onClick={() => setShowPageConfig(false)}
                          className="cursor-pointer amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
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
                            className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                          >
                            <option value="A4">A4</option>
                            <option value="Letter">Letter</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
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
                            className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                          >
                            <option value="portrait">Portrait</option>
                            <option value="landscape">Landscape</option>
                          </select>
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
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
                            className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                          >
                            <option value="narrow">Narrow</option>
                            <option value="normal">Normal</option>
                            <option value="wide">Wide</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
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
                            className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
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
                        className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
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

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-petal/60 velvet:border-velvet-raised botanical:border-botanical-sage/60 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                            Page & Surface Color
                          </span>
                          <input
                            type="color"
                            aria-label="Custom page setup background color"
                            value={
                              note.pageConfig.backgroundColor &&
                              note.pageConfig.backgroundColor !== 'auto' &&
                              /^#[0-9a-fA-F]{6}$/.test(note.pageConfig.backgroundColor)
                                ? note.pageConfig.backgroundColor
                                : '#ffffff'
                            }
                            onChange={(e) =>
                              scheduleNoteSave({
                                ...note,
                                pageConfig: {
                                  ...note.pageConfig,
                                  backgroundColor: e.target.value,
                                },
                              })
                            }
                            className="w-5 h-5 p-0 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {NOTE_PAGE_BG_SWATCHES.map((swatch) => {
                            const currentBg = note.pageConfig.backgroundColor || 'auto';
                            const selected = currentBg.toLowerCase() === swatch.hex.toLowerCase();
                            return (
                              <button
                                key={swatch.hex}
                                type="button"
                                title={swatch.label}
                                aria-label={`Page setup color ${swatch.label}`}
                                onClick={() =>
                                  scheduleNoteSave({
                                    ...note,
                                    pageConfig: {
                                      ...note.pageConfig,
                                      backgroundColor: swatch.hex === 'auto' ? undefined : swatch.hex,
                                    },
                                  })
                                }
                                style={
                                  swatch.hex === 'auto'
                                    ? undefined
                                    : { backgroundColor: swatch.hex }
                                }
                                className={`w-6 h-6 rounded-md border flex items-center justify-center text-[9px] font-semibold cursor-pointer ${
                                  swatch.hex === 'auto'
                                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                                    : ''
                                } ${
                                  selected
                                    ? 'ring-2 ring-blue-600 border-blue-600 amethyst:ring-amethyst-bright amethyst:border-amethyst-bright tiramisu:ring-tiramisu-coffee tiramisu:border-tiramisu-coffee aurora:ring-aurora-glow aurora:border-aurora-glow blush:ring-blush-accent blush:border-blush-accent linen:ring-linen-ink linen:border-linen-ink lavender:ring-lavender-plum lavender:border-lavender-plum velvet:ring-velvet-copper velvet:border-velvet-copper botanical:ring-botanical-forest botanical:border-botanical-forest'
                                    : 'border-slate-300 dark:border-slate-700'
                                }`}
                              >
                                {swatch.hex === 'auto' ? 'Auto' : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  data-testid="notes-word-count"
                  className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted tabular-nums hidden sm:inline"
                >
                  {note.wordCount} words
                </span>
                <span className="text-slate-300 dark:text-slate-700 amethyst:text-amethyst-soft/40 tiramisu:text-tiramisu-border aurora:text-aurora-jade/50 blush:text-blush-rose linen:text-linen-taupe lavender:text-lavender-petal velvet:text-velvet-raised botanical:text-botanical-sage hidden sm:inline">
                  ·
                </span>
                <span
                  data-testid="notes-save-status"
                  className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted tabular-nums"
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
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>

                <button
                  type="button"
                  aria-label="Find and replace"
                  onClick={() => setShowFindBar((v) => !v)}
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowExportMenu((v) => !v)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white dark:bg-teal-600 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-plum lavender:text-white lavender:hover:bg-lavender-royal velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen hover:opacity-90 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export / Import</span>
                  </button>

                  {showExportMenu && (
                    <div className="absolute right-0 top-9 z-40 w-52 rounded-xl border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white p-1.5 shadow-xl text-xs amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen space-y-0.5">
                      <button
                        type="button"
                        onClick={() => void handleExportPdf()}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                      >
                        Export as PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportDocx()}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                      >
                        Export as DOCX (Word)
                      </button>
                      <button
                        type="button"
                        onClick={handleExportMarkdown}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                      >
                        Export as Markdown (.md)
                      </button>
                      <button
                        type="button"
                        onClick={handleExportHtml}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                      >
                        Export as HTML
                      </button>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-petal/60 velvet:border-velvet-raised botanical:border-botanical-sage/60" />
                      <button
                        type="button"
                        data-testid="notes-import-pdf-btn"
                        onClick={() => {
                          setShowExportMenu(false);
                          setPendingPdfFile(null);
                          setShowPdfImportModal(true);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Import PDF...</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowExportMenu(false);
                          importInputRef.current?.click();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Import Markdown / HTML</span>
                      </button>
                    </div>
                  )}
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".pdf,application/pdf,.md,.markdown,.txt,.html,.htm"
                    onChange={(e) => void handleImportDocument(e)}
                    className="hidden"
                  />
                </div>

                {/* Panels / Toggles Visibility Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    data-testid="notes-panels-toggle"
                    aria-label="Toggle workspace panels and toolbars"
                    aria-expanded={showPanelsMenu}
                    title="Show or hide toolbars & toggles"
                    onClick={() => setShowPanelsMenu((v) => !v)}
                    className={`flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                      showPanelsMenu
                        ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Toggles</span>
                  </button>

                  {showPanelsMenu && (
                    <div className="absolute right-0 top-9 z-40 w-56 rounded-xl border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen p-3 shadow-xl space-y-2 text-xs">
                      <div className="flex items-center justify-between font-semibold pb-1 border-b border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-petal/60 velvet:border-velvet-raised botanical:border-botanical-sage/60">
                        <span>Visible Toggles & Bars</span>
                        <button
                          type="button"
                          onClick={() => setShowPanelsMenu(false)}
                          className="cursor-pointer opacity-70 hover:opacity-100"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Top Document Bar</span>
                        <input
                          type="checkbox"
                          checked={showTopBar}
                          onChange={(e) => setShowTopBar(e.target.checked)}
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Notebooks Sidebar</span>
                        <input
                          type="checkbox"
                          checked={sidebarOpen}
                          onChange={(e) => setSidebarOpen(e.target.checked)}
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Formatting Toolbar</span>
                        <input
                          type="checkbox"
                          checked={showFormatBar}
                          onChange={(e) => setShowFormatBar(e.target.checked)}
                        />
                      </label>
                      {note.layoutMode === 'page' && (
                        <label className="flex items-center justify-between cursor-pointer">
                          <span>Page Controls Bar</span>
                          <input
                            type="checkbox"
                            checked={showPageBar}
                            onChange={(e) => setShowPageBar(e.target.checked)}
                          />
                        </label>
                      )}
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Zoom Controls</span>
                        <input
                          type="checkbox"
                          checked={showZoomControls}
                          onChange={(e) => setShowZoomControls(e.target.checked)}
                        />
                      </label>
                      <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setShowTopBar(true);
                            setSidebarOpen(true);
                            setShowFormatBar(true);
                            setShowPageBar(true);
                            setShowZoomControls(true);
                            setShowPanelsMenu(false);
                          }}
                          className="flex-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-[11px] font-medium"
                        >
                          Show All
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowTopBar(false);
                            setSidebarOpen(false);
                            setShowFormatBar(false);
                            setShowPageBar(false);
                            setShowZoomControls(false);
                            setShowPanelsMenu(false);
                          }}
                          className="flex-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-[11px] font-medium"
                        >
                          Hide All
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            )}

            {/* Formatting Ribbon */}
            {showFormatBar && (
              <div className="px-4 py-1.5 border-b border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-slate-50 dark:bg-slate-900/60 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-mascarpone/70 aurora:bg-aurora-fjord blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-forest botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen flex flex-wrap items-center gap-0.5 shrink-0">
              <button
                type="button"
                aria-label="Undo text"
                onClick={() => editor.chain().focus().undo().run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Redo text"
                onClick={() => editor.chain().focus().redo().run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 amethyst:bg-amethyst-soft/25 tiramisu:bg-tiramisu-border aurora:bg-aurora-teal blush:bg-blush-rose linen:bg-linen-taupe/50 lavender:bg-lavender-petal velvet:bg-velvet-raised botanical:bg-botanical-sage mx-1" />

              {/* Headings */}
              <button
                type="button"
                aria-label="Heading 1"
                aria-pressed={Boolean(activeEditorMarks?.h1)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.h1
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <Heading1 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Heading 2"
                aria-pressed={Boolean(activeEditorMarks?.h2)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.h2
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <Heading2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Heading 3"
                aria-pressed={Boolean(activeEditorMarks?.h3)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.h3
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <Heading3 className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 amethyst:bg-amethyst-soft/25 tiramisu:bg-tiramisu-border aurora:bg-aurora-teal blush:bg-blush-rose linen:bg-linen-taupe/50 lavender:bg-lavender-petal velvet:bg-velvet-raised botanical:bg-botanical-sage mx-1" />

              {/* Character marks */}
              <button
                type="button"
                aria-label="Bold"
                aria-pressed={Boolean(activeEditorMarks?.bold)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.bold
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Italic"
                aria-pressed={Boolean(activeEditorMarks?.italic)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.italic
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Underline"
                aria-pressed={Boolean(activeEditorMarks?.underline)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleUnderline().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.underline
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <UnderlineIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Strikethrough"
                aria-pressed={Boolean(activeEditorMarks?.strike)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleStrike().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.strike
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <Strikethrough className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Superscript"
                aria-pressed={Boolean(activeEditorMarks?.superscript)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleSuperscript().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.superscript
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <SupIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Subscript"
                aria-pressed={Boolean(activeEditorMarks?.subscript)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleSubscript().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.subscript
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <SubIcon className="w-3.5 h-3.5" />
              </button>

              {/* Highlight toggle + swatches */}
              <div className="relative flex items-center">
                <button
                  type="button"
                  aria-label="Highlight"
                  aria-pressed={Boolean(activeEditorMarks?.highlight)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => editor.chain().focus().toggleHighlight({ color: '#fef08a' }).run()}
                  className={`p-1.5 rounded-l cursor-pointer ${
                    activeEditorMarks?.highlight
                      ? 'bg-yellow-200 text-slate-900 amethyst:bg-amethyst-soft amethyst:text-amethyst-void tiramisu:bg-tiramisu-gold tiramisu:text-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-warm blush:text-blush-ink linen:bg-linen-taupe linen:text-linen-ink lavender:bg-lavender-petal lavender:text-lavender-ink velvet:bg-velvet-mustard velvet:text-velvet-deep botanical:bg-botanical-seafoam botanical:text-botanical-evergreen'
                      : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                  }`}
                >
                  <Highlighter className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Highlight color swatches"
                  title="Choose highlight color"
                  onClick={() => setShowColorMenu((m) => (m === 'highlight' ? null : 'highlight'))}
                  className="px-1 py-1.5 text-[10px] rounded-r hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                >
                  ▾
                </button>
                {showColorMenu === 'highlight' && (
                  <div className="absolute left-0 top-8 z-40 w-52 rounded-xl border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white p-3 shadow-xl space-y-2 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span>Highlight Color</span>
                      <button
                        type="button"
                        onClick={() => {
                          editor.chain().focus().unsetHighlight().run();
                          setShowColorMenu(null);
                        }}
                        className="text-[11px] underline cursor-pointer opacity-80 hover:opacity-100"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {NOTE_HIGHLIGHT_SWATCHES.map((swatch) => (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.label}
                          aria-label={`Highlight ${swatch.label}`}
                          onClick={() => {
                            editor.chain().focus().setHighlight({ color: swatch.hex }).run();
                            setShowColorMenu(null);
                          }}
                          style={{ backgroundColor: swatch.hex }}
                          className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-600 cursor-pointer"
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <select
                aria-label="Font family"
                value={activeEditorMarks?.fontFamily ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) editor.chain().focus().setFontFamily(val).run();
                  else editor.chain().focus().unsetFontFamily().run();
                }}
                className="px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-cream aurora:bg-aurora-abyss blush:bg-white linen:bg-linen-cream lavender:bg-white velvet:bg-velvet-deep botanical:bg-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen ml-1 max-w-36"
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
                value={activeEditorMarks?.fontSize ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) editor.chain().focus().setFontSize(val).run();
                  else editor.chain().focus().unsetFontSize().run();
                }}
                className="px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-cream aurora:bg-aurora-abyss blush:bg-white linen:bg-linen-cream lavender:bg-white velvet:bg-velvet-deep botanical:bg-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen ml-1"
              >
                <option value="">Size</option>
                <option value="13px">13</option>
                <option value="15px">15</option>
                <option value="18px">18</option>
                <option value="22px">22</option>
                {activeEditorMarks?.fontSize &&
                  !['13px', '15px', '18px', '22px'].includes(activeEditorMarks.fontSize) && (
                    <option value={activeEditorMarks.fontSize}>
                      {activeEditorMarks.fontSize.replace(/px$/i, '')}
                    </option>
                  )}
              </select>

              {/* Text Color Picker + Curated Swatches */}
              <div className="relative flex items-center gap-0.5 ml-0.5">
                <input
                  type="color"
                  aria-label="Text color"
                  defaultValue="#0f172a"
                  onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
                  className="w-6 h-6 p-0.5 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white amethyst:bg-amethyst-void tiramisu:bg-tiramisu-cream aurora:bg-aurora-abyss blush:bg-white linen:bg-linen-cream lavender:bg-white velvet:bg-velvet-deep botanical:bg-white shrink-0 cursor-pointer"
                />
                <button
                  type="button"
                  aria-label="Text color swatches"
                  title="Choose text color swatch"
                  onClick={() => setShowColorMenu((m) => (m === 'text' ? null : 'text'))}
                  className="px-1 py-1.5 text-[10px] rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                >
                  ▾
                </button>
                {showColorMenu === 'text' && (
                  <div className="absolute left-0 top-8 z-40 w-56 rounded-xl border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white p-3 shadow-xl space-y-2 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span>Text Color</span>
                      <button
                        type="button"
                        onClick={() => {
                          editor.chain().focus().unsetColor().run();
                          setShowColorMenu(null);
                        }}
                        className="text-[11px] underline cursor-pointer opacity-80 hover:opacity-100"
                      >
                        Default
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {NOTE_TEXT_COLOR_SWATCHES.map((swatch) => (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.label}
                          aria-label={`Text color ${swatch.label}`}
                          onClick={() => {
                            editor.chain().focus().setColor(swatch.hex).run();
                            setShowColorMenu(null);
                          }}
                          style={{ backgroundColor: swatch.hex }}
                          className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-600 cursor-pointer"
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 amethyst:bg-amethyst-soft/25 tiramisu:bg-tiramisu-border aurora:bg-aurora-teal blush:bg-blush-rose linen:bg-linen-taupe/50 lavender:bg-lavender-petal velvet:bg-velvet-raised botanical:bg-botanical-sage mx-1" />

              {/* Alignment */}
              <button
                type="button"
                aria-label="Align left"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().setTextAlign('left').run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <AlignLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Align center"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().setTextAlign('center').run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <AlignCenter className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Align right"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().setTextAlign('right').run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <AlignRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Justify"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().setTextAlign('justify').run()}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <AlignJustify className="w-3.5 h-3.5" />
              </button>

              <select
                aria-label="Line spacing"
                value={lineSpacing}
                onChange={(e) => setLineSpacing(Number(e.target.value))}
                className="px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-cream aurora:bg-aurora-abyss blush:bg-white linen:bg-linen-cream lavender:bg-white velvet:bg-velvet-deep botanical:bg-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
              >
                <option value={1.25}>1.25×</option>
                <option value={1.6}>1.6×</option>
                <option value={2}>2.0×</option>
              </select>

              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 amethyst:bg-amethyst-soft/25 tiramisu:bg-tiramisu-border aurora:bg-aurora-teal blush:bg-blush-rose linen:bg-linen-taupe/50 lavender:bg-lavender-petal velvet:bg-velvet-raised botanical:bg-botanical-sage mx-1" />

              {/* Lists & Blocks */}
              <button
                type="button"
                aria-label="Bullet list"
                aria-pressed={Boolean(activeEditorMarks?.bulletList)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleBulletList().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.bulletList
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Ordered list"
                aria-pressed={Boolean(activeEditorMarks?.orderedList)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.orderedList
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Checklist"
                aria-pressed={Boolean(activeEditorMarks?.taskList)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleTaskList().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.taskList
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Blockquote"
                aria-pressed={Boolean(activeEditorMarks?.blockquote)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.blockquote
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <Quote className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Code block"
                aria-pressed={Boolean(activeEditorMarks?.codeBlock)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleCodeBlock().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  activeEditorMarks?.codeBlock
                    ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
                }`}
              >
                <Code className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 amethyst:bg-amethyst-soft/25 tiramisu:bg-tiramisu-border aurora:bg-aurora-teal blush:bg-blush-rose linen:bg-linen-taupe/50 lavender:bg-lavender-petal velvet:bg-velvet-raised botanical:bg-botanical-sage mx-1" />

              {/* Insertions: Link, Table, Image, Page Color, Page Break, Embedded Drawing */}
              <button
                type="button"
                aria-label="Insert link"
                onClick={() => setLinkPromptOpen((v) => !v)}
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                aria-label="Insert table"
                onClick={() =>
                  editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
                }
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <TableIcon className="w-3.5 h-3.5" />
              </button>

              {activeEditorMarks?.table && (
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-soft velvet:bg-velvet-raised botanical:bg-botanical-seafoam text-[11px]">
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
                    className="px-1.5 py-0.5 text-red-600 amethyst:text-amethyst-soft tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent-hover linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest hover:underline cursor-pointer"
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
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
              </button>

              {activeEditorMarks?.image && (
                <button
                  type="button"
                  data-testid="toolbar-delete-image"
                  aria-label="Delete selected image"
                  title="Delete selected image"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => editor.chain().focus().deleteSelection().run()}
                  className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-400 dark:hover:bg-red-900/60 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Del Image</span>
                </button>
              )}

              {/* Note Page Color Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Note page color"
                  title="Page & note surface color"
                  onClick={() => setShowColorMenu((m) => (m === 'page' ? null : 'page'))}
                  className="flex items-center gap-1 px-2 py-1 text-xs rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Page Color</span>
                  {note.pageConfig.backgroundColor && note.pageConfig.backgroundColor !== 'auto' && (
                    <span
                      style={{ backgroundColor: note.pageConfig.backgroundColor }}
                      className="w-3 h-3 rounded-full border border-slate-400 shrink-0"
                    />
                  )}
                </button>

                {showColorMenu === 'page' && (
                  <div className="absolute left-0 top-8 z-40 w-64 rounded-xl border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white p-3 shadow-xl space-y-2.5 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span>Note Surface Color</span>
                      <input
                        type="color"
                        aria-label="Custom note page background color"
                        value={
                          note.pageConfig.backgroundColor &&
                          note.pageConfig.backgroundColor !== 'auto' &&
                          /^#[0-9a-fA-F]{6}$/.test(note.pageConfig.backgroundColor)
                            ? note.pageConfig.backgroundColor
                            : '#ffffff'
                        }
                        onChange={(e) =>
                          scheduleNoteSave({
                            ...note,
                            pageConfig: {
                              ...note.pageConfig,
                              backgroundColor: e.target.value,
                            },
                          })
                        }
                        className="w-5 h-5 p-0 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {NOTE_PAGE_BG_SWATCHES.map((swatch) => {
                        const currentBg = note.pageConfig.backgroundColor || 'auto';
                        const selected = currentBg.toLowerCase() === swatch.hex.toLowerCase();
                        return (
                          <button
                            key={swatch.hex}
                            type="button"
                            title={swatch.label}
                            aria-label={`Page color ${swatch.label}`}
                            onClick={() => {
                              scheduleNoteSave({
                                ...note,
                                pageConfig: {
                                  ...note.pageConfig,
                                  backgroundColor: swatch.hex === 'auto' ? undefined : swatch.hex,
                                },
                              });
                              setShowColorMenu(null);
                            }}
                            style={
                              swatch.hex === 'auto'
                                ? undefined
                                : { backgroundColor: swatch.hex }
                            }
                            className={`w-6 h-6 rounded-md border flex items-center justify-center text-[9px] font-semibold cursor-pointer ${
                              swatch.hex === 'auto'
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                                : ''
                            } ${
                              selected
                                ? 'ring-2 ring-blue-600 border-blue-600 amethyst:ring-amethyst-bright amethyst:border-amethyst-bright tiramisu:ring-tiramisu-coffee tiramisu:border-tiramisu-coffee aurora:ring-aurora-glow aurora:border-aurora-glow blush:ring-blush-accent blush:border-blush-accent linen:ring-linen-ink linen:border-linen-ink lavender:ring-lavender-plum lavender:border-lavender-plum velvet:ring-velvet-copper velvet:border-velvet-copper botanical:ring-botanical-forest botanical:border-botanical-forest'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {swatch.hex === 'auto' ? 'Auto' : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-label="Insert page break"
                onClick={() => editor.chain().focus().insertPageBreak().run()}
                className="flex items-center gap-1 px-2 py-1 text-xs rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-gold/30 aurora:hover:bg-aurora-pine blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SeparatorHorizontal className="w-3.5 h-3.5" />
                <span>Page Break</span>
              </button>

              <div className="ml-auto flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleInsertNewDrawing()}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-plum lavender:text-white lavender:hover:bg-lavender-royal velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>Insert Drawing</span>
                </button>
                <button
                  type="button"
                  aria-label="Hide formatting toolbar"
                  title="Hide formatting toolbar"
                  onClick={() => setShowFormatBar(false)}
                  className="p-1 rounded text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            )}

            {/* Inline Link Bar */}
            {linkPromptOpen && (
              <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white flex items-center gap-2 text-xs">
                <input
                  type="url"
                  aria-label="Link URL"
                  value={linkUrlInput}
                  onChange={(e) => setLinkUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen w-72"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (/^https?:\/\//i.test(linkUrlInput)) {
                      editor.chain().focus().setLink({ href: linkUrlInput }).run();
                    }
                    setLinkPromptOpen(false);
                  }}
                  className="px-2.5 py-1 rounded bg-blue-600 text-white amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white font-medium cursor-pointer"
                >
                  Apply Link
                </button>
                <button
                  type="button"
                  onClick={() => {
                    editor.chain().focus().unsetLink().run();
                    setLinkPromptOpen(false);
                  }}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}

            {/* Find and Replace Bar */}
            {showFindBar && (
              <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="text"
                  aria-label="Find text"
                  value={findQuery}
                  onChange={(e) => setFindQuery(e.target.value)}
                  placeholder="Find..."
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen w-44"
                />
                <input
                  type="text"
                  aria-label="Replace with"
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="Replace with..."
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen w-44"
                />
                <button
                  type="button"
                  onClick={handleReplaceAll}
                  className="px-3 py-1 rounded bg-slate-900 text-white dark:bg-blue-600 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white font-medium cursor-pointer"
                >
                  Replace All
                </button>
                <button
                  type="button"
                  onClick={() => setShowFindBar(false)}
                  aria-label="Close find and replace"
                  className="p-1 text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:text-slate-700 amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-cocoa aurora:hover:text-aurora-ink blush:hover:text-blush-ink linen:hover:text-linen-ink lavender:hover:text-lavender-ink velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen cursor-pointer ml-auto"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Page Mode Navigation & Page Management Bar */}
            {note.layoutMode === 'page' && showPageBar && (
              <div
                data-testid="page-management-bar"
                className="px-4 py-1.5 border-b border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-white/80 dark:bg-slate-900/80 amethyst:bg-amethyst-surface/80 tiramisu:bg-tiramisu-cream/85 aurora:bg-aurora-fjord/85 blush:bg-white/90 linen:bg-linen-cream/90 lavender:bg-lavender-surface/90 velvet:bg-velvet-forest/90 botanical:bg-white/90 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
              >
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Previous page"
                    disabled={pageState.currentPage <= 1}
                    onClick={() => scrollToPageRef.current?.(Math.max(1, pageState.currentPage - 1))}
                    className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <label className="flex items-center gap-1.5 font-mono tabular-nums text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                    <span>Page</span>
                    <select
                      aria-label="Jump to page"
                      value={pageState.currentPage}
                      onChange={(e) => scrollToPageRef.current?.(Number(e.target.value))}
                      className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
                    >
                      {Array.from({ length: pageState.pageCount }, (_, idx) => (
                        <option key={idx + 1} value={idx + 1}>
                          {idx + 1}
                        </option>
                      ))}
                    </select>
                    <span>of {pageState.pageCount}</span>
                  </label>
                  <button
                    type="button"
                    aria-label="Next page"
                    disabled={pageState.currentPage >= pageState.pageCount}
                    onClick={() =>
                      scrollToPageRef.current?.(Math.min(pageState.pageCount, pageState.currentPage + 1))
                    }
                    className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="toolbar-add-page"
                    onClick={() => handleAddNewPageAfter(pageState.currentPage - 1)}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-teal-600 text-white hover:bg-teal-700 amethyst:bg-amethyst-bright amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>Add New Page</span>
                  </button>
                  <button
                    type="button"
                    data-testid="toolbar-delete-page"
                    disabled={
                      pageState.pageCount <= 1 &&
                      Boolean(pageState.pageSpans[pageState.currentPage - 1]?.isEmpty)
                    }
                    onClick={() => handleRequestDeletePage(pageState.currentPage - 1)}
                    className="flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-red-600 hover:border-red-300 disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Delete Page</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Hide page controls bar"
                    title="Hide page controls bar"
                    onClick={() => setShowPageBar(false)}
                    className="p-1 rounded text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Shared Document Editor Surface */}
            <div className="flex-1 min-h-0 min-w-0 flex flex-col relative overflow-hidden">
              <DrawingBridgeContext.Provider value={drawingBridgeValue}>
                <PageLayoutShell
                  noteId={note.id}
                  editor={editor}
                  layoutMode={note.layoutMode}
                  pageConfig={note.pageConfig}
                  lineSpacing={lineSpacing}
                  zoom={pageZoom}
                  onZoomChange={(z) => setPageZoom(clampNoteZoom(z))}
                  onEmptySurfaceDoubleTap={handleEmptySurfaceDoubleTap}
                  onPagesChange={setPageState}
                  onAddPageAfter={handleAddNewPageAfter}
                  onDeletePageAt={handleRequestDeletePage}
                  scrollToPageRef={scrollToPageRef}
                  preserveViewportDuringRef={preserveViewportDuringRef}
                >
                  <EditorContent editor={editor} />
                </PageLayoutShell>
              </DrawingBridgeContext.Provider>

              {/* Floating Restore Button when Top Bar or other bars are hidden */}
              {!showTopBar && (
                <div className="absolute top-3 left-3 z-30 flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="notes-restore-controls"
                    aria-label="Show hidden toolbars and toggles"
                    onClick={() => {
                      setShowTopBar(true);
                      setShowPanelsMenu(true);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white/95 dark:bg-slate-900/95 amethyst:bg-amethyst-surface/95 tiramisu:bg-tiramisu-cream/95 aurora:bg-aurora-fjord/95 blush:bg-white/95 linen:bg-linen-cream/95 lavender:bg-lavender-surface/95 velvet:bg-velvet-forest/95 botanical:bg-white/95 text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen shadow-md hover:opacity-95 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Show Toggles</span>
                  </button>
                </div>
              )}

              {showZoomControls && (
                <div className="absolute bottom-4 right-4 flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white/95 dark:bg-slate-900/95 amethyst:bg-amethyst-surface/95 tiramisu:bg-tiramisu-cream/95 aurora:bg-aurora-fjord/95 blush:bg-white/95 linen:bg-linen-cream/95 lavender:bg-lavender-surface/95 velvet:bg-velvet-forest/95 botanical:bg-white/95 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen shadow-sm z-10">
                  <button
                    type="button"
                    aria-label="Zoom out note"
                    onClick={() => setPageZoom((z) => clampNoteZoom(z * 0.8))}
                    className="px-2 py-1 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam rounded cursor-pointer"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    aria-label="Reset note zoom to 100%"
                    onClick={() => setPageZoom(1)}
                    className="px-2 py-1 text-xs font-mono tabular-nums hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam rounded cursor-pointer"
                  >
                    {Math.round(pageZoom * 100)}%
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom in note"
                    onClick={() => setPageZoom((z) => clampNoteZoom(z * 1.25))}
                    className="px-2 py-1 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam rounded cursor-pointer"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    aria-label="Hide note zoom controls"
                    title="Hide zoom controls"
                    onClick={() => setShowZoomControls(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
                  >
                    <EyeOff className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Delete Non-Empty Page Confirmation Modal (in-app, iframe-safe) */}
      {pendingDeletePageIdx !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-page-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <h3
              id="delete-page-modal-title"
              className="text-sm font-bold text-slate-900 dark:text-white"
            >
              Delete Page {pendingDeletePageIdx + 1}?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This page contains text or embedded items. Deleting it will remove its content from the document (you can undo with Ctrl+Z).
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeletePageIdx(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-page"
                onClick={handleConfirmDeletePage}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer"
              >
                Delete Page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Embedded Drawing Modal Editor */}
      {editingDrawing && (
        <EmbeddedDrawingEditorModal
          drawing={editingDrawing}
          onSave={handleSaveEmbeddedDrawing}
          onClose={() => setEditingDrawing(null)}
        />
      )}

      {/* Markdown / HTML Document Import Destination Modal */}
      {pendingDocImport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="doc-import-dest-title"
          className="fixed inset-0 z-50 bg-slate-950/50 amethyst:bg-amethyst-void/80 tiramisu:bg-tiramisu-cocoa/45 aurora:bg-aurora-abyss/80 blush:bg-blush-ink/35 linen:bg-linen-ink/40 lavender:bg-lavender-ink/35 velvet:bg-velvet-deep/80 botanical:bg-botanical-evergreen/45 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3
                  id="doc-import-dest-title"
                  className="text-sm font-bold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  Import Document
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted truncate mt-0.5">
                  {pendingDocImport.fileName}
                </p>
              </div>
              <button
                type="button"
                disabled={importingDocBusy}
                aria-label="Cancel document import"
                onClick={() => setPendingDocImport(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen leading-relaxed">
              Choose whether to insert this file into your open note or create a new note titled{' '}
              <span className="font-semibold">"{pendingDocImport.derivedTitle}"</span>.
            </p>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                data-testid="doc-import-same-note"
                disabled={importingDocBusy}
                onClick={() => void handleConfirmDocImport('current')}
                className="w-full px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage text-slate-800 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer disabled:opacity-40"
              >
                Import into Same Note
              </button>
              <button
                type="button"
                data-testid="doc-import-new-note"
                disabled={importingDocBusy}
                onClick={() => void handleConfirmDocImport('new')}
                className="w-full px-3.5 py-2 text-xs font-semibold rounded-lg bg-teal-600 text-white hover:bg-teal-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen cursor-pointer disabled:opacity-40"
              >
                Import as New Note ({pendingDocImport.derivedTitle})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF Import Modal */}
      {showPdfImportModal && (
        <PdfImportModal
          target="notes"
          initialFile={pendingPdfFile}
          defaultNotePageBreaks={note?.layoutMode === 'page'}
          allowNoteDestination={Boolean(note)}
          onConfirm={handlePdfImportConfirm}
          onClose={() => {
            setShowPdfImportModal(false);
            setPendingPdfFile(null);
          }}
        />
      )}
    </div>
  );
};
