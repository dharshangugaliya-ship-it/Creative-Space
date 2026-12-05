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
  onClose: () => void;
}

export const WhiteboardExportModal: React.FC<WhiteboardExportModalProps> = ({
  board,
  selectedIds,
  onImportBoard,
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
      className="fixed inset-0 z-50 bg-slate-950/50 aesthetic:bg-forest-deep/75 blush:bg-blush-ink/35 linen:bg-linen-ink/40 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
            Export & Import Board
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-700 dark:text-slate-300 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink font-medium">
              Export Scope
            </span>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 aesthetic:bg-forest-deep blush:bg-blush-soft linen:bg-linen-sand/60">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1 text-xs rounded-md cursor-pointer ${
                  scope === 'all'
                    ? 'bg-white dark:bg-slate-900 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream font-medium shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate'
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
                    ? 'bg-white dark:bg-slate-900 aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream font-medium shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate'
                }`}
              >
                Selection ({selectedIds.length})
              </button>
            </div>
          </div>

          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-slate-700 dark:text-slate-300 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink font-medium">
              Include Canvas Background
            </span>
            <input
              type="checkbox"
              checked={includeBackground}
              onChange={(e) => setIncludeBackground(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe"
            />
          </label>

          <div className="flex items-center justify-between">
            <span className="text-slate-700 dark:text-slate-300 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink font-medium">
              PDF Orientation
            </span>
            <select
              aria-label="PDF orientation"
              value={pdfOrientation}
              onChange={(e) => setPdfOrientation(e.target.value as 'landscape' | 'portrait')}
              className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
            >
              <option value="landscape">Landscape</option>
              <option value="portrait">Portrait</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="p-3 text-xs rounded-lg bg-red-50 dark:bg-red-950/40 aesthetic:bg-garnet/60 blush:bg-blush-soft linen:bg-linen-sand text-red-700 dark:text-red-300 aesthetic:text-eggnog blush:text-blush-accent-hover linen:text-linen-ink border border-red-200 dark:border-red-800 aesthetic:border-copper/50 blush:border-blush-rose linen:border-linen-taupe">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportPngOrJpg('png')}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PNG</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportPngOrJpg('jpeg')}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JPG</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleExportSvg}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export SVG</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportPdf()}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleExportJson}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate aesthetic:font-semibold cursor-pointer col-span-2 sm:col-span-2"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON (Editable)</span>
          </button>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15 blush:border-blush-warm linen:border-linen-sand flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
            Import a saved Creative Space JSON board
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
          </button>
        </div>
      </div>
    </div>
  );
};
