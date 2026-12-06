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
} from 'lucide-react';
import {
  DIAGRAM_CANVAS_BG_SWATCHES,
  DIAGRAM_FILL_SWATCHES,
  DIAGRAM_STROKE_SWATCHES,
} from '../../../shared/constants/colors';
import { DEFAULT_FONT_CSS, WORKSPACE_FONTS } from '../../../shared/constants/fonts';
import type {
  EmbeddedDrawingDocument,
  Viewport,
  WhiteboardObject,
} from '../../../shared/types';
import { clampZoom, zoomAtScreenPoint } from '../../../shared/utils/coordinates';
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

export const EmbeddedDrawingEditorModal: React.FC<EmbeddedDrawingEditorModalProps> = ({
  drawing,
  onSave,
  onClose,
}) => {
  const [objects, setObjects] = useState<WhiteboardObject[]>(drawing.objects);
  const [background, setBackground] = useState<string>(drawing.background || '#ffffff');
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
  const viewportRef = useRef(viewport);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  objectsRef.current = objects;
  viewportRef.current = viewport;

  const applyCenterZoom = useCallback((nextZoomRaw: number) => {
    const rect = canvasWrapperRef.current?.getBoundingClientRect();
    const centerPt = rect ? { x: rect.width / 2, y: rect.height / 2 } : { x: 400, y: 240 };
    setViewport((vp) => zoomAtScreenPoint(vp, centerPt, clampZoom(nextZoomRaw)));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        applyCenterZoom(viewportRef.current.zoom * 1.25);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        applyCenterZoom(viewportRef.current.zoom * 0.8);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        applyCenterZoom(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyCenterZoom]);

  useEffect(() => {
    historyRef.current.clear();
    setObjects(drawing.objects);
    setBackground(drawing.background || '#ffffff');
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
        background,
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
      className="fixed inset-0 z-50 bg-slate-950/60 amethyst:bg-amethyst-void/80 tiramisu:bg-tiramisu-cocoa/45 aurora:bg-aurora-abyss/80 blush:bg-blush-ink/35 linen:bg-linen-ink/40 lavender:bg-lavender-ink/35 velvet:bg-velvet-deep/80 botanical:bg-botanical-evergreen/45 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-5xl h-[82vh] rounded-xl border border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="h-12 px-4 border-b border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
              Embedded Diagram Editor
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted font-mono tabular-nums">
              {objects.length} objects
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!historyRef.current.canUndo()}
              aria-label="Undo drawing edit"
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!historyRef.current.canRedo()}
              aria-label="Redo drawing edit"
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={handleDeleteSelected}
                aria-label="Delete selected diagram object"
                className="p-1.5 rounded text-red-600 amethyst:text-amethyst-soft tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent-hover linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest hover:bg-red-50 dark:hover:bg-red-950/30 amethyst:hover:bg-amethyst-plum/50 tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-spruce/50 blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 amethyst:bg-amethyst-soft/20 tiramisu:bg-tiramisu-border aurora:bg-aurora-teal blush:bg-blush-rose linen:bg-linen-taupe/45 lavender:bg-lavender-petal velvet:bg-velvet-raised botanical:bg-botanical-sage mx-1" />

            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveAndClose()}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-plum lavender:text-white lavender:hover:bg-lavender-royal velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Drawing'}</span>
            </button>
          </div>
        </div>

        {/* Sub-toolbar for colors */}
        <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border/60 aurora:border-aurora-teal blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-petal/60 velvet:border-velvet-raised botanical:border-botanical-sage/60 bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-mist flex flex-wrap items-center gap-3.5 shrink-0">
          <div className="flex items-center gap-1">
            <span className="text-xs text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted mr-0.5">
              Stroke:
            </span>
            {DIAGRAM_STROKE_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Diagram stroke ${c}`}
                onClick={() => setToolStyle((s) => ({ ...s, stroke: c }))}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded border cursor-pointer ${
                  toolStyle.stroke === c
                    ? 'ring-2 ring-blue-600 amethyst:ring-amethyst-bright tiramisu:ring-tiramisu-coffee aurora:ring-aurora-glow blush:ring-blush-accent linen:ring-linen-ink lavender:ring-lavender-plum velvet:ring-velvet-copper botanical:ring-botanical-forest'
                    : 'border-slate-300 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-1">
            <span className="text-xs text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted mr-0.5">
              Fill:
            </span>
            {DIAGRAM_FILL_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Diagram fill ${c}`}
                onClick={() => setToolStyle((s) => ({ ...s, fill: c }))}
                style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
                className={`w-5 h-5 rounded border cursor-pointer relative overflow-hidden ${
                  toolStyle.fill === c
                    ? 'ring-2 ring-blue-600 amethyst:ring-amethyst-bright tiramisu:ring-tiramisu-coffee aurora:ring-aurora-glow blush:ring-blush-accent linen:ring-linen-ink lavender:ring-lavender-plum velvet:ring-velvet-copper botanical:ring-botanical-forest'
                    : 'border-slate-300 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage'
                }`}
              >
                {c === 'transparent' && (
                  <span className="absolute inset-0 border-t-2 border-red-400 rotate-45 translate-y-2" />
                )}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <span className="text-xs text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted mr-0.5">
              Canvas:
            </span>
            {DIAGRAM_CANVAS_BG_SWATCHES.map((bg) => (
              <button
                key={bg.hex}
                type="button"
                title={bg.label}
                aria-label={`Diagram canvas background ${bg.hex}`}
                onClick={() => setBackground(bg.hex)}
                style={{ backgroundColor: bg.hex }}
                className={`w-5 h-5 rounded border cursor-pointer ${
                  background.toLowerCase() === bg.hex.toLowerCase()
                    ? 'ring-2 ring-blue-600 amethyst:ring-amethyst-bright tiramisu:ring-tiramisu-coffee aurora:ring-aurora-glow blush:ring-blush-accent linen:ring-linen-ink lavender:ring-lavender-plum velvet:ring-velvet-copper botanical:ring-botanical-forest'
                    : 'border-slate-300 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage'
                }`}
              />
            ))}
            <input
              type="color"
              aria-label="Custom diagram canvas background color"
              value={/^#[0-9a-fA-F]{6}$/.test(background) ? background : '#ffffff'}
              onChange={(e) => setBackground(e.target.value)}
              className="w-5 h-5 p-0 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="diagram-font-family"
              className="text-xs text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted"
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
              className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
            >
              {WORKSPACE_FONTS.map((font) => (
                <option key={font.id} value={font.cssFamily}>
                  {font.label}
                </option>
              ))}
            </select>
          </div>
          <span className="text-xs text-slate-400 amethyst:text-amethyst-muted/80 tiramisu:text-tiramisu-muted/80 aurora:text-aurora-muted/80 blush:text-blush-muted/85 linen:text-linen-slate/85 lavender:text-lavender-muted/85 velvet:text-velvet-mustard/80 botanical:text-botanical-muted/85 ml-auto">
            Double-tap empty space to write text, or double-click a shape to edit
          </span>
        </div>

        {/* Body: Tool dock + Canvas */}
        <div className="flex-1 flex overflow-hidden">
          <aside className="w-12 border-r border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white py-2 flex flex-col items-center gap-1 shrink-0">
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
                    ? 'bg-blue-600 text-white amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'text-slate-600 dark:text-slate-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-cocoa aurora:hover:text-aurora-ink blush:hover:text-blush-ink linen:hover:text-linen-ink lavender:hover:text-lavender-ink velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen'
                }`}
              >
                {t.icon}
              </button>
            ))}
          </aside>

          <div
            ref={canvasWrapperRef}
            style={{ backgroundColor: background }}
            className="flex-1 relative"
          >
            <WhiteboardCanvasCore
              testId="embedded-drawing-canvas"
              objects={objects}
              viewport={viewport}
              background={background}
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
            <div className="absolute bottom-3 left-3 flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white/95 dark:bg-slate-900/95 amethyst:bg-amethyst-surface/95 tiramisu:bg-tiramisu-cream/95 aurora:bg-aurora-fjord/95 blush:bg-white/95 linen:bg-linen-cream/95 lavender:bg-lavender-surface/95 velvet:bg-velvet-forest/95 botanical:bg-white/95 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen shadow-sm z-10">
              <button
                type="button"
                aria-label="Zoom out diagram"
                onClick={() => applyCenterZoom(viewport.zoom * 0.8)}
                className="px-2 py-1 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam rounded cursor-pointer"
              >
                -
              </button>
              <button
                type="button"
                aria-label="Reset diagram zoom to 100%"
                onClick={() => applyCenterZoom(1)}
                className="px-2 py-1 text-xs font-mono tabular-nums hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam rounded cursor-pointer"
              >
                {Math.round(viewport.zoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="Zoom in diagram"
                onClick={() => applyCenterZoom(viewport.zoom * 1.25)}
                className="px-2 py-1 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam rounded cursor-pointer"
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
