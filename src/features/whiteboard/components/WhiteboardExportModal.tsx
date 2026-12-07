import React, { useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, Upload, X } from 'lucide-react';
import type { WhiteboardDocument } from '../../../shared/types';
import { buildWhiteboardSvg } from '../../../shared/utils/export-svg';
import { renderBoardToRasterDataUrl } from '../rendering/canvas-renderer';

interface WhiteboardExportModalProps {
  board: WhiteboardDocument;
  selectedIds: string[];
  onImportBoard: (rawJson: unknown) => Promise<void>;
  onOpenPdfImport?: () => void;
  onClose: () => void;
}

export const WhiteboardExportModal: React.FC<WhiteboardExportModalProps> = ({
  board,
  selectedIds,
  onImportBoard,
  onOpenPdfImport,
  onClose,
}) => {
  const [scope, setScope] = useState<'all' | 'selection'>('all');
  const [includeBackground, setIncludeBackground] = useState(true);
  const [pdfOrientation, setPdfOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const exportObjects =
    scope === 'selection' && selectedIds.length > 0
      ? board.objects.filter((o) => selectedIds.includes(o.id))
      : board.objects;

  const safeSlug = board.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'board';

  const triggerDownload = (href: string, fileName: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = fileName;
    a.click();
  };

  const handleExportPngOrJpg = async (format: 'png' | 'jpeg') => {
    setBusy(true);
    setError(null);
    try {
      const bg = format === 'jpeg' ? board.canvas.background || '#ffffff' : includeBackground ? board.canvas.background : null;
      const { dataUrl } = await renderBoardToRasterDataUrl(exportObjects, {
        format,
        background: bg,
        scale: 2,
      });
      triggerDownload(dataUrl, `${safeSlug}.${format === 'jpeg' ? 'jpg' : 'png'}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleExportSvg = () => {
    setError(null);
    const svg = buildWhiteboardSvg(exportObjects, {
      background: includeBackground ? board.canvas.background : null,
      padding: 32,
    });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `${safeSlug}.svg`);
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    setBusy(true);
    setError(null);
    try {
      const { dataUrl, width, height } = await renderBoardToRasterDataUrl(exportObjects, {
        format: 'png',
        background: includeBackground ? board.canvas.background : '#ffffff',
        scale: 2,
      });
      const pdf = new jsPDF({
        orientation: pdfOrientation,
        unit: 'pt',
        format: 'a4',
      });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 28;
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;
      const ratio = Math.min(availW / width, availH / height);
      const drawW = width * ratio;
      const drawH = height * ratio;
      const x = (pageW - drawW) / 2;
      const y = (pageH - drawH) / 2;
      pdf.addImage(dataUrl, 'PNG', x, y, drawW, drawH);
      pdf.save(`${safeSlug}.pdf`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleExportJson = () => {
    setError(null);
    const json = JSON.stringify(board, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `${safeSlug}.creative-board.json`);
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await onImportBoard(parsed);
      onClose();
    } catch (err) {
      setError(`Import failed: ${(err as Error).message}`);
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export and Import Whiteboard"
      className="fixed inset-0 z-50 bg-slate-950/50 amethyst:bg-amethyst-void/80 tiramisu:bg-tiramisu-cocoa/45 aurora:bg-aurora-abyss/80 blush:bg-blush-ink/35 linen:bg-linen-ink/40 lavender:bg-lavender-ink/35 velvet:bg-velvet-deep/80 botanical:bg-botanical-evergreen/45 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
            Export & Import Board
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen font-medium">
              Export Scope
            </span>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-soft linen:bg-linen-sand/60 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/70">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1 text-xs rounded-md cursor-pointer ${
                  scope === 'all'
                    ? 'bg-white dark:bg-slate-900 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-royal lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white font-medium shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted'
                }`}
              >
                Entire Board
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => setScope('selection')}
                className={`px-3 py-1 text-xs rounded-md disabled:opacity-40 cursor-pointer ${
                  scope === 'selection'
                    ? 'bg-white dark:bg-slate-900 amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-royal lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white font-medium shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted'
                }`}
              >
                Selection ({selectedIds.length})
              </button>
            </div>
          </div>

          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen font-medium">
              Include Canvas Background
            </span>
            <input
              type="checkbox"
              checked={includeBackground}
              onChange={(e) => setIncludeBackground(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 amethyst:border-amethyst-soft/35 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage"
            />
          </label>

          <div className="flex items-center justify-between">
            <span className="text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen font-medium">
              PDF Orientation
            </span>
            <select
              aria-label="PDF orientation"
              value={pdfOrientation}
              onChange={(e) => setPdfOrientation(e.target.value as 'landscape' | 'portrait')}
              className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam/45 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
            >
              <option value="landscape">Landscape</option>
              <option value="portrait">Portrait</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="p-3 text-xs rounded-lg bg-red-50 dark:bg-red-950/40 amethyst:bg-amethyst-plum/60 tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-spruce/50 blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-soft velvet:bg-velvet-garnet/50 botanical:bg-botanical-seafoam text-red-700 dark:text-red-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-coffee aurora:text-aurora-ink blush:text-blush-accent-hover linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-eggnog botanical:text-botanical-evergreen border border-red-200 dark:border-red-800 amethyst:border-amethyst-bright/50 tiramisu:border-tiramisu-coffee/40 aurora:border-aurora-glow/40 blush:border-blush-rose linen:border-linen-taupe lavender:border-lavender-royal velvet:border-velvet-copper botanical:border-botanical-forest">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportPngOrJpg('png')}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PNG</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportPngOrJpg('jpeg')}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JPG</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleExportSvg}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export SVG</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportPdf()}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleExportJson}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal amethyst:font-semibold tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa tiramisu:font-semibold aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime aurora:font-semibold blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen cursor-pointer col-span-2 sm:col-span-2"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON (Editable)</span>
          </button>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-soft velvet:border-velvet-mustard/20 botanical:border-botanical-sage/55 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
            Import JSON board or PDF pages
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <div className="flex items-center gap-2">
            {onOpenPdfImport && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onClose();
                  onOpenPdfImport();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import PDF</span>
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/30 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import JSON</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
