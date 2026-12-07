import React, { useEffect, useRef, useState } from 'react';
import { FileText, FileUp, Loader2, Lock, X } from 'lucide-react';
import {
  openPdfFileForImport,
  processPdfPagesForImport,
  type ImportedPdfPageOutput,
  type InspectedPdfHandle,
} from '../../services/pdf-importer';
import {
  deriveTitleFromPdfFileName,
  parsePdfPageSelection,
  type PdfNoteImportMode,
  type PdfWhiteboardLayout,
} from '../../shared/utils/pdf-import';

export type PdfNoteImportDestination = 'current' | 'new';

export interface PdfImportConfirmedPayload {
  fileName: string;
  title?: string;
  totalPages: number;
  selectedPages: number[];
  pages: ImportedPdfPageOutput[];
  whiteboardLayout: PdfWhiteboardLayout;
  whiteboardLockPages: boolean;
  whiteboardIncludeLabels: boolean;
  noteDestination: PdfNoteImportDestination;
  noteMode: PdfNoteImportMode;
  noteInsertPageBreaks: boolean;
  noteIncludePageHeadings: boolean;
}

interface PdfImportModalProps {
  target: 'whiteboard' | 'notes';
  initialFile?: File | null;
  defaultNotePageBreaks?: boolean;
  allowNoteDestination?: boolean;
  onConfirm: (payload: PdfImportConfirmedPayload) => Promise<void>;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PdfImportModal: React.FC<PdfImportModalProps> = ({
  target,
  initialFile = null,
  defaultNotePageBreaks = true,
  allowNoteDestination = false,
  onConfirm,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inspectedRef = useRef<InspectedPdfHandle | null>(null);

  const [inspected, setInspected] = useState<InspectedPdfHandle | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [pageScope, setPageScope] = useState<'all' | 'custom'>('all');
  const [pageRangeInput, setPageRangeInput] = useState('1-5');

  // Whiteboard options
  const [wbLayout, setWbLayout] = useState<PdfWhiteboardLayout>('grid');
  const [wbScale, setWbScale] = useState<number>(2);
  const [wbLockPages, setWbLockPages] = useState(false);
  const [wbIncludeLabels, setWbIncludeLabels] = useState(true);

  // Notes options
  const [noteDestination, setNoteDestination] = useState<PdfNoteImportDestination>(
    allowNoteDestination ? 'current' : 'new'
  );
  const [noteMode, setNoteMode] = useState<PdfNoteImportMode>('text');
  const [notePageBreaks, setNotePageBreaks] = useState(defaultNotePageBreaks);
  const [notePageHeadings, setNotePageHeadings] = useState(true);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const destroyCurrentDoc = () => {
    if (inspectedRef.current) {
      void inspectedRef.current.destroy();
      inspectedRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      destroyCurrentDoc();
    };
  }, []);

  const loadFile = async (file: File) => {
    setInspecting(true);
    setError(null);
    destroyCurrentDoc();
    setInspected(null);
    try {
      const handle = await openPdfFileForImport(file);
      inspectedRef.current = handle;
      setInspected(handle);
      setPageScope('all');
      setPageRangeInput(handle.numPages > 1 ? `1-${Math.min(handle.numPages, 5)}` : '1');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setInspecting(false);
    }
  };

  useEffect(() => {
    if (initialFile) {
      void loadFile(initialFile);
    }
  }, [initialFile]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void loadFile(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleImport = async () => {
    if (!inspected) return;
    setError(null);

    let selectedPages: number[];
    try {
      selectedPages = parsePdfPageSelection(
        pageScope === 'all' ? 'all' : pageRangeInput,
        inspected.numPages
      );
    } catch (err) {
      setError((err as Error).message);
      return;
    }

    setBusy(true);
    setProgress({ done: 0, total: selectedPages.length });
    try {
      const renderImages =
        target === 'whiteboard' || noteMode === 'images' || noteMode === 'both';
      const extractText =
        target === 'notes' && (noteMode === 'text' || noteMode === 'both');

      const pages = await processPdfPagesForImport(inspected.doc, {
        pages: selectedPages,
        renderImages,
        extractText,
        scale: target === 'whiteboard' ? wbScale : 1.75,
        onProgress: (done, total) => setProgress({ done, total }),
      });

      const resolvedNoteDestination: PdfNoteImportDestination = allowNoteDestination
        ? noteDestination
        : 'new';

      await onConfirm({
        fileName: inspected.fileName,
        title: inspected.title,
        totalPages: inspected.numPages,
        selectedPages,
        pages,
        whiteboardLayout: wbLayout,
        whiteboardLockPages: wbLockPages,
        whiteboardIncludeLabels: wbIncludeLabels,
        noteDestination: resolvedNoteDestination,
        noteMode,
        noteInsertPageBreaks: notePageBreaks,
        noteIncludePageHeadings: notePageHeadings,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import PDF Document"
      className="fixed inset-0 z-50 bg-slate-950/50 amethyst:bg-amethyst-void/80 tiramisu:bg-tiramisu-cocoa/45 aurora:bg-aurora-abyss/80 blush:bg-blush-ink/35 linen:bg-linen-ink/40 lavender:bg-lavender-ink/35 velvet:bg-velvet-deep/80 botanical:bg-botanical-evergreen/45 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400 amethyst:text-amethyst-bright tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
              {target === 'whiteboard' ? 'Import PDF to Whiteboard' : 'Import PDF to Notes'}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close PDF import modal"
            className="p-1.5 rounded-lg text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          onChange={handleFileChange}
          className="hidden"
        />

        {!inspected && !inspecting && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-8 px-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 amethyst:border-amethyst-soft/35 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage hover:bg-slate-50 dark:hover:bg-slate-800/50 amethyst:hover:bg-amethyst-raised/40 tiramisu:hover:bg-tiramisu-mascarpone/50 aurora:hover:bg-aurora-pine/50 blush:hover:bg-blush-soft/50 linen:hover:bg-linen-sand/40 lavender:hover:bg-lavender-soft/40 velvet:hover:bg-velvet-raised/40 botanical:hover:bg-botanical-seafoam/50 flex flex-col items-center gap-2 text-center cursor-pointer transition-colors"
          >
            <FileUp className="w-7 h-7 text-slate-400 amethyst:text-amethyst-soft tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-slate lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest" />
            <div className="text-sm font-medium text-slate-800 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
              Choose a PDF file
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
              Processed locally in your browser (up to 50 MB)
            </div>
          </button>
        )}

        {inspecting && (
          <div className="py-8 flex items-center justify-center gap-2.5 text-sm text-slate-600 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Inspecting PDF pages...</span>
          </div>
        )}

        {inspected && (
          <div className="space-y-4 text-sm">
            {/* Selected File Summary Card */}
            <div className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/40 blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950/60 amethyst:bg-amethyst-void/60 tiramisu:bg-tiramisu-mascarpone/55 aurora:bg-aurora-abyss/60 blush:bg-blush-mist linen:bg-linen-sand/40 lavender:bg-lavender-mist/60 velvet:bg-velvet-deep/60 botanical:bg-botanical-seafoam/40">
              {inspected.previewDataUrl ? (
                <img
                  src={inspected.previewDataUrl}
                  alt="PDF page 1 preview"
                  className="w-12 h-16 object-contain rounded border border-slate-200 dark:border-slate-700 bg-white shrink-0"
                />
              ) : (
                <div className="w-12 h-16 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5 text-slate-400" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen truncate">
                  {inspected.fileName}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted tabular-nums">
                  {inspected.numPages} {inspected.numPages === 1 ? 'page' : 'pages'} ·{' '}
                  {formatBytes(inspected.fileSize)}
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 disabled:opacity-40"
              >
                Change
              </button>
            </div>

            {/* Page Range Selection */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                  Pages to Import
                </span>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-soft linen:bg-linen-sand/60 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/70">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPageScope('all')}
                    className={`px-2.5 py-1 text-xs rounded-md cursor-pointer ${
                      pageScope === 'all'
                        ? 'bg-white dark:bg-slate-900 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-royal lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white font-medium shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted'
                    }`}
                  >
                    All ({inspected.numPages})
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPageScope('custom')}
                    className={`px-2.5 py-1 text-xs rounded-md cursor-pointer ${
                      pageScope === 'custom'
                        ? 'bg-white dark:bg-slate-900 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-royal lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white font-medium shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted'
                    }`}
                  >
                    Custom Range
                  </button>
                </div>
              </div>

              {pageScope === 'custom' && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label="Custom page range"
                    disabled={busy}
                    value={pageRangeInput}
                    onChange={(e) => setPageRangeInput(e.target.value)}
                    placeholder={`e.g. 1-3, 5 (max ${inspected.numPages})`}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                  />
                </div>
              )}
            </div>

            {target === 'whiteboard' ? (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                    Canvas Arrangement
                  </span>
                  <select
                    aria-label="Whiteboard PDF layout"
                    disabled={busy}
                    value={wbLayout}
                    onChange={(e) => setWbLayout(e.target.value as PdfWhiteboardLayout)}
                    className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                  >
                    <option value="grid">Grid (3 per row)</option>
                    <option value="row">Horizontal Row</option>
                    <option value="column">Vertical Stack</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                    Render Sharpness
                  </span>
                  <select
                    aria-label="PDF render sharpness"
                    disabled={busy}
                    value={wbScale}
                    onChange={(e) => setWbScale(Number(e.target.value))}
                    className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                  >
                    <option value={1.5}>Standard (1.5×)</option>
                    <option value={2}>High (2× Crisp)</option>
                  </select>
                </div>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen font-medium">
                    Add page labels above pages
                  </span>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={wbIncludeLabels}
                    onChange={(e) => setWbIncludeLabels(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen font-medium">
                    <Lock className="w-3.5 h-3.5 opacity-75" />
                    <span>Lock pages as background (for annotating)</span>
                  </span>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={wbLockPages}
                    onChange={(e) => setWbLockPages(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                {allowNoteDestination && (
                  <div className="space-y-1.5">
                    <span className="block font-medium text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                      Destination
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="pdf-note-dest-current"
                        disabled={busy}
                        onClick={() => setNoteDestination('current')}
                        className={`px-2.5 py-2 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                          noteDestination === 'current'
                            ? 'border-teal-600 bg-teal-600 text-white amethyst:border-amethyst-bright amethyst:bg-amethyst-bright amethyst:text-white tiramisu:border-tiramisu-coffee tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:border-aurora-glow aurora:bg-aurora-glow aurora:text-aurora-abyss blush:border-blush-accent blush:bg-blush-accent blush:text-white linen:border-linen-ink linen:bg-linen-ink linen:text-linen-cream lavender:border-lavender-royal lavender:bg-lavender-royal lavender:text-white velvet:border-velvet-copper velvet:bg-velvet-copper velvet:text-velvet-deep botanical:border-botanical-forest botanical:bg-botanical-forest botanical:text-white'
                            : 'border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen'
                        }`}
                      >
                        Same Note
                      </button>
                      <button
                        type="button"
                        data-testid="pdf-note-dest-new"
                        disabled={busy}
                        onClick={() => setNoteDestination('new')}
                        className={`px-2.5 py-2 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                          noteDestination === 'new'
                            ? 'border-teal-600 bg-teal-600 text-white amethyst:border-amethyst-bright amethyst:bg-amethyst-bright amethyst:text-white tiramisu:border-tiramisu-coffee tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:border-aurora-glow aurora:bg-aurora-glow aurora:text-aurora-abyss blush:border-blush-accent blush:bg-blush-accent blush:text-white linen:border-linen-ink linen:bg-linen-ink linen:text-linen-cream lavender:border-lavender-royal lavender:bg-lavender-royal lavender:text-white velvet:border-velvet-copper velvet:bg-velvet-copper velvet:text-velvet-deep botanical:border-botanical-forest botanical:bg-botanical-forest botanical:text-white'
                            : 'border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen'
                        }`}
                      >
                        New Note
                      </button>
                    </div>
                  </div>
                )}

                {(!allowNoteDestination || noteDestination === 'new') && (
                  <div
                    data-testid="pdf-new-note-title-preview"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/40 blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950/60 amethyst:bg-amethyst-void/60 tiramisu:bg-tiramisu-mascarpone/55 aurora:bg-aurora-abyss/60 blush:bg-blush-mist linen:bg-linen-sand/40 lavender:bg-lavender-mist/60 velvet:bg-velvet-deep/60 botanical:bg-botanical-seafoam/40 text-xs text-slate-600 dark:text-slate-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted truncate"
                  >
                    New note title:{' '}
                    <span className="font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                      {deriveTitleFromPdfFileName(inspected.fileName)}
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <span className="block font-medium text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                    Import Mode
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'text', label: 'Editable Text' },
                        { id: 'images', label: 'Page Images' },
                        { id: 'both', label: 'Text + Images' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={busy}
                        onClick={() => setNoteMode(opt.id)}
                        className={`px-2.5 py-2 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                          noteMode === opt.id
                            ? 'border-teal-600 bg-teal-600 text-white amethyst:border-amethyst-bright amethyst:bg-amethyst-bright amethyst:text-white tiramisu:border-tiramisu-coffee tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:border-aurora-glow aurora:bg-aurora-glow aurora:text-aurora-abyss blush:border-blush-accent blush:bg-blush-accent blush:text-white linen:border-linen-ink linen:bg-linen-ink linen:text-linen-cream lavender:border-lavender-royal lavender:bg-lavender-royal lavender:text-white velvet:border-velvet-copper velvet:bg-velvet-copper velvet:text-velvet-deep botanical:border-botanical-forest botanical:bg-botanical-forest botanical:text-white'
                            : 'border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen font-medium">
                    Insert page headings
                  </span>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={notePageHeadings}
                    onChange={(e) => setNotePageHeadings(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen font-medium">
                    Insert page breaks between PDF pages
                  </span>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={notePageBreaks}
                    onChange={(e) => setNotePageBreaks(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {progress && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted tabular-nums">
              <span>Processing PDF pages...</span>
              <span>
                {progress.done} / {progress.total}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 amethyst:bg-amethyst-bright tiramisu:bg-tiramisu-coffee aurora:bg-aurora-glow blush:bg-blush-accent linen:bg-linen-ink lavender:bg-lavender-royal velvet:bg-velvet-copper botanical:bg-botanical-forest transition-all"
                style={{
                  width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 text-xs rounded-lg bg-red-50 dark:bg-red-950/40 amethyst:bg-amethyst-plum/60 tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-spruce/50 blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-soft velvet:bg-velvet-garnet/50 botanical:bg-botanical-seafoam text-red-700 dark:text-red-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-coffee aurora:text-aurora-ink blush:text-blush-accent-hover linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-eggnog botanical:text-botanical-evergreen border border-red-200 dark:border-red-800">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-soft velvet:border-velvet-mustard/20 botanical:border-botanical-sage/55">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!inspected || inspecting || busy}
            onClick={() => void handleImport()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen disabled:opacity-40 cursor-pointer"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>
              {target === 'whiteboard'
                ? 'Place Pages on Board'
                : !allowNoteDestination || noteDestination === 'new'
                  ? 'Create Note from PDF'
                  : 'Insert into Note'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
