import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Circle,
  Diamond,
  Eraser,
  Hand,
  Minus,
  MousePointer2,
  Pen,
  Redo2,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { DEFAULT_FONT_CSS, WORKSPACE_FONTS } from '../../../shared/constants/fonts';
import type {
  EmbeddedDrawingDocument,
  Viewport,
  WhiteboardObject,
} from '../../../shared/types';
import { HistoryManager } from '../../../shared/utils/history';
import {
  WhiteboardCanvasCore,
  type ActiveToolStyle,
  type WhiteboardTool,
} from '../../whiteboard/components/WhiteboardCanvasCore';

interface EmbeddedDrawingEditorModalProps {
  drawing: EmbeddedDrawingDocument;
  onSave: (updated: EmbeddedDrawingDocument) => Promise<void>;
  onClose: () => void;
}

const STROKE_COLORS = ['#0f172a', '#2563eb', '#0d9488', '#dc2626', '#d97706'];
const FILL_COLORS = ['transparent', '#eff6ff', '#f0fdfa', '#fef9c3', '#fef2f2'];

export const EmbeddedDrawingEditorModal: React.FC<EmbeddedDrawingEditorModalProps> = ({
  drawing,
  onSave,
  onClose,
}) => {
  const [objects, setObjects] = useState<WhiteboardObject[]>(drawing.objects);
  const [viewport, setViewport] = useState<Viewport>({ x: 40, y: 30, zoom: 1 });
  const [tool, setTool] = useState<WhiteboardTool>('rect');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [toolStyle, setToolStyle] = useState<ActiveToolStyle>({
    stroke: '#2563eb',
    fill: '#eff6ff',
    strokeWidth: 2,
    opacity: 1,
    stickyColor: '#fef08a',
    fontSize: 15,
    fontFamily: DEFAULT_FONT_CSS,
    dashed: false,
  });

  const historyRef = useRef(new HistoryManager(80));
  const objectsRef = useRef(objects);
  objectsRef.current = objects;

  useEffect(() => {
    historyRef.current.clear();
    setObjects(drawing.objects);
  }, [drawing]);

  const commitObjects = useCallback(
    (nextObjects: WhiteboardObject[], label: string, coalesceKey?: string) => {
      historyRef.current.record(label, objectsRef.current, nextObjects, coalesceKey);
      setObjects(nextObjects);
    },
    []
  );

  const handleUndo = () => {
    const prev = historyRef.current.undo();
    if (prev) {
      setObjects(prev);
      setSelectedIds([]);
    }
  };

  const handleRedo = () => {
    const next = historyRef.current.redo();
    if (next) {
      setObjects(next);
      setSelectedIds([]);
    }
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    commitObjects(
      objects.filter((o) => !set.has(o.id)),
      'Delete selection'
    );
    setSelectedIds([]);
  };

  const handleSaveAndClose = async () => {
    setSaving(true);
    try {
      await onSave({
        ...drawing,
        objects,
        updatedAt: Date.now(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const tools: Array<{ id: WhiteboardTool; label: string; icon: React.ReactNode }> = [
    { id: 'select', label: 'Select', icon: <MousePointer2 className="w-4 h-4" /> },
    { id: 'hand', label: 'Pan', icon: <Hand className="w-4 h-4" /> },
    { id: 'pen', label: 'Pen', icon: <Pen className="w-4 h-4" /> },
    { id: 'eraser', label: 'Eraser', icon: <Eraser className="w-4 h-4" /> },
    { id: 'rect', label: 'Rectangle', icon: <Square className="w-4 h-4" /> },
    { id: 'ellipse', label: 'Ellipse', icon: <Circle className="w-4 h-4" /> },
    { id: 'diamond', label: 'Diamond', icon: <Diamond className="w-4 h-4" /> },
    { id: 'line', label: 'Line', icon: <Minus className="w-4 h-4" /> },
    { id: 'arrow', label: 'Arrow', icon: <ArrowRight className="w-4 h-4" /> },
    { id: 'sticky', label: 'Sticky Note', icon: <StickyNote className="w-4 h-4" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-4 h-4" /> },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Embedded Drawing Editor"
      className="fixed inset-0 z-50 bg-slate-950/60 aesthetic:bg-forest-deep/80 blush:bg-blush-ink/35 linen:bg-linen-ink/40 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-5xl h-[82vh] rounded-xl border border-slate-200 dark:border-slate-800 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="h-12 px-4 border-b border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
              Embedded Diagram Editor
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate font-mono tabular-nums">
              {objects.length} objects
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!historyRef.current.canUndo()}
              aria-label="Undo drawing edit"
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!historyRef.current.canRedo()}
              aria-label="Redo drawing edit"
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={handleDeleteSelected}
                aria-label="Delete selected diagram object"
                className="p-1.5 rounded text-red-600 aesthetic:text-copper blush:text-blush-accent-hover linen:text-linen-ink hover:bg-red-50 dark:hover:bg-red-950/30 aesthetic:hover:bg-garnet/50 blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 aesthetic:bg-mustard/20 blush:bg-blush-rose linen:bg-linen-taupe/45 mx-1" />

            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveAndClose()}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Drawing'}</span>
            </button>
          </div>
        </div>

        {/* Sub-toolbar for colors */}
        <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-warm linen:border-linen-sand bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 flex flex-wrap items-center gap-4 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
              Stroke:
            </span>
            {STROKE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Diagram stroke ${c}`}
                onClick={() => setToolStyle((s) => ({ ...s, stroke: c }))}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded border cursor-pointer ${
                  toolStyle.stroke === c
                    ? 'ring-2 ring-blue-600 aesthetic:ring-copper blush:ring-blush-accent linen:ring-linen-ink'
                    : 'border-slate-300 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
              Fill:
            </span>
            {FILL_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Diagram fill ${c}`}
                onClick={() => setToolStyle((s) => ({ ...s, fill: c }))}
                style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
                className={`w-5 h-5 rounded border cursor-pointer ${
                  toolStyle.fill === c
                    ? 'ring-2 ring-blue-600 aesthetic:ring-copper blush:ring-blush-accent linen:ring-linen-ink'
                    : 'border-slate-300 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="diagram-font-family"
              className="text-xs text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate"
            >
              Font:
            </label>
            <select
              id="diagram-font-family"
              aria-label="Diagram font family"
              value={toolStyle.fontFamily || DEFAULT_FONT_CSS}
              onChange={(e) => {
                const ff = e.target.value;
                setToolStyle((s) => ({ ...s, fontFamily: ff }));
                if (selectedIds.length > 0) {
                  const sel = new Set(selectedIds);
                  commitObjects(
                    objects.map((o) =>
                      sel.has(o.id) ? { ...o, style: { ...o.style, fontFamily: ff } } : o
                    ),
                    'Change diagram font'
                  );
                }
              }}
              className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-white dark:bg-slate-900 aesthetic:bg-forest-deep blush:bg-white linen:bg-linen-cream aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
            >
              {WORKSPACE_FONTS.map((font) => (
                <option key={font.id} value={font.cssFamily}>
                  {font.label}
                </option>
              ))}
            </select>
          </div>
          <span className="text-xs text-slate-400 aesthetic:text-mustard/80 blush:text-blush-muted/85 linen:text-linen-slate/85 ml-auto">
            Double-tap empty space to write text, or double-click a shape to edit
          </span>
        </div>

        {/* Body: Tool dock + Canvas */}
        <div className="flex-1 flex overflow-hidden">
          <aside className="w-12 border-r border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream py-2 flex flex-col items-center gap-1 shrink-0">
            {tools.map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.label}
                aria-label={`Diagram ${t.label}`}
                aria-pressed={tool === t.id}
                onClick={() => setTool(t.id)}
                className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer ${
                  tool === t.id
                    ? 'bg-blue-600 text-white aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'text-slate-600 dark:text-slate-300 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand aesthetic:hover:text-eggnog blush:hover:text-blush-ink linen:hover:text-linen-ink'
                }`}
              >
                {t.icon}
              </button>
            ))}
          </aside>

          <div className="flex-1 relative bg-white">
            <WhiteboardCanvasCore
              testId="embedded-drawing-canvas"
              objects={objects}
              viewport={viewport}
              background={drawing.background || '#ffffff'}
              gridType="dots"
              gridVisible={true}
              tool={tool}
              toolStyle={toolStyle}
              selectedIds={selectedIds}
              onSelectIds={setSelectedIds}
              onChangeTool={setTool}
              onViewportChange={(v) => setViewport(v)}
              onCommitObjects={commitObjects}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
