import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Columns2,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  Maximize2,
  PenTool,
  RotateCcw,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { NotesWorkspace } from '../notes/NotesWorkspace';
import { WhiteboardWorkspace } from '../whiteboard/WhiteboardWorkspace';
import {
  clampSplitRatio,
  computeSplitRatioFromClientX,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
} from './split-math';

const SPLIT_RATIO_STORAGE_KEY = 'creative-space:split-ratio';
const SPLIT_SWAPPED_STORAGE_KEY = 'creative-space:split-swapped';

export const SplitWorkspace: React.FC = () => {
  const { navigate } = useAppStore();

  const [splitRatio, setSplitRatio] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(SPLIT_RATIO_STORAGE_KEY);
      return saved ? clampSplitRatio(Number(saved)) : 0.5;
    } catch {
      return 0.5;
    }
  });

  const [swapped, setSwapped] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SPLIT_SWAPPED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [activePane, setActivePane] = useState<'whiteboard' | 'notes'>('whiteboard');
  const [dragging, setDragging] = useState(false);
  const [showSplitStrip, setShowSplitStrip] = useState(true);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SPLIT_RATIO_STORAGE_KEY, String(splitRatio));
    } catch {
      // ignore storage errors
    }
  }, [splitRatio]);

  useEffect(() => {
    try {
      localStorage.setItem(SPLIT_SWAPPED_STORAGE_KEY, String(swapped));
    } catch {
      // ignore storage errors
    }
  }, [swapped]);

  const handleDividerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };

  const handleDividerPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const next = computeSplitRatioFromClientX(e.clientX, rect.left, rect.width);
      setSplitRatio(next);
    },
    [dragging]
  );

  const handleDividerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
  };

  const handleDividerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSplitRatio((r) => clampSplitRatio(r - 0.03));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSplitRatio((r) => clampSplitRatio(r + 0.03));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSplitRatio(MIN_SPLIT_RATIO);
    } else if (e.key === 'End') {
      e.preventDefault();
      setSplitRatio(MAX_SPLIT_RATIO);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSplitRatio(0.5);
    }
  };

  const leftPct = Math.round(splitRatio * 1000) / 10;
  const rightPct = Math.round((1 - splitRatio) * 1000) / 10;

  // Keep Whiteboard and Notes mounted in stable React slots and reorder via CSS flex `order`
  // so swapping panes never unmounts Tiptap or loses canvas undo/scroll state.
  const whiteboardPct = swapped ? rightPct : leftPct;
  const notesPct = swapped ? leftPct : rightPct;

  return (
    <div
      data-testid="split-workspace"
      className={`flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden relative ${
        dragging ? 'select-none cursor-col-resize' : ''
      }`}
    >
      {/* Split Control Strip */}
      {showSplitStrip ? (
        <div className="h-9 px-3 border-b border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-slate-50 dark:bg-slate-900/90 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/70 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/60 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Columns2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted shrink-0" />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen whitespace-nowrap">
              Split Workspace
            </span>
            <span
              data-testid="split-ratio-label"
              className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted"
            >
              {Math.round(leftPct)}% / {Math.round(rightPct)}%
            </span>
            <span className="hidden sm:inline text-[11px] text-slate-400 dark:text-slate-500 amethyst:text-amethyst-muted/75 tiramisu:text-tiramisu-muted/80 aurora:text-aurora-muted/75 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-mustard/80 botanical:text-botanical-muted/80">
              · Active shortcuts: {activePane === 'whiteboard' ? 'Whiteboard' : 'Notes'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSplitRatio(0.5)}
              aria-label="Reset split to 50/50"
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage bg-white dark:bg-slate-800 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>50/50</span>
            </button>

            <button
              type="button"
              onClick={() => setSwapped((s) => !s)}
              aria-label="Swap left and right panels"
              data-testid="split-swap-panels"
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage bg-white dark:bg-slate-800 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span>Swap</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('whiteboard')}
              aria-label="Expand Whiteboard to full screen"
              className="hidden sm:flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage bg-white dark:bg-slate-800 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <PenTool className="w-3 h-3" />
              <Maximize2 className="w-2.5 h-2.5" />
            </button>

            <button
              type="button"
              onClick={() => navigate('notes')}
              aria-label="Expand Notes to full screen"
              className="hidden sm:flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/35 botanical:border-botanical-sage bg-white dark:bg-slate-800 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <FileText className="w-3 h-3" />
              <Maximize2 className="w-2.5 h-2.5" />
            </button>

            <button
              type="button"
              data-testid="hide-split-strip"
              aria-label="Hide split controls"
              title="Hide split controls"
              onClick={() => setShowSplitStrip(false)}
              className="p-1 rounded text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          data-testid="show-split-strip"
          aria-label="Show split controls"
          title="Show split controls"
          onClick={() => setShowSplitStrip(true)}
          className="absolute top-1.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium rounded-full border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white/95 dark:bg-slate-900/95 amethyst:bg-amethyst-surface/95 tiramisu:bg-tiramisu-cream/95 aurora:bg-aurora-fjord/95 blush:bg-white/95 linen:bg-linen-cream/95 lavender:bg-lavender-surface/95 velvet:bg-velvet-forest/95 botanical:bg-white/95 text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen shadow-sm hover:opacity-95 cursor-pointer"
        >
          <Eye className="w-3 h-3" />
          <span>Split Bar</span>
        </button>
      )}

      {/* Resizable Split Panes */}
      <div ref={containerRef} className="flex-1 min-h-0 min-w-0 flex overflow-hidden relative">
        {/* Whiteboard Pane */}
        <section
          aria-label="Whiteboard split panel"
          data-testid="split-pane-whiteboard"
          data-active-pane={activePane === 'whiteboard'}
          style={{
            width: `calc(${whiteboardPct}% - 4px)`,
            order: swapped ? 3 : 1,
          }}
          className={`min-w-0 min-h-0 h-full overflow-hidden flex flex-col shrink-0 ${
            activePane === 'whiteboard'
              ? 'ring-1 ring-inset ring-blue-500/30 amethyst:ring-amethyst-bright/40 tiramisu:ring-tiramisu-coffee/30 aurora:ring-aurora-glow/30'
              : ''
          }`}
        >
          <WhiteboardWorkspace
            isSplitPane
            shortcutsEnabled={activePane === 'whiteboard'}
            onPaneFocus={() => setActivePane('whiteboard')}
          />
        </section>

        {/* Resizable Divider */}
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize split panels"
          aria-valuemin={Math.round(MIN_SPLIT_RATIO * 100)}
          aria-valuemax={Math.round(MAX_SPLIT_RATIO * 100)}
          aria-valuenow={Math.round(splitRatio * 100)}
          data-testid="split-divider"
          onPointerDown={handleDividerPointerDown}
          onPointerMove={handleDividerPointerMove}
          onPointerUp={handleDividerPointerUp}
          onPointerCancel={handleDividerPointerUp}
          onDoubleClick={() => setSplitRatio(0.5)}
          onKeyDown={handleDividerKeyDown}
          style={{ order: 2 }}
          className={`w-2 shrink-0 cursor-col-resize flex items-center justify-center border-x border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 z-20 ${
            dragging
              ? 'bg-blue-500/20 amethyst:bg-amethyst-bright/30 tiramisu:bg-tiramisu-coffee/25 aurora:bg-aurora-glow/25'
              : 'bg-slate-100 dark:bg-slate-900 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-mist hover:bg-slate-200 dark:hover:bg-slate-800'
          }`}
        >
          <GripVertical className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted pointer-events-none" />
        </div>

        {/* Notes Pane */}
        <section
          aria-label="Notes split panel"
          data-testid="split-pane-notes"
          data-active-pane={activePane === 'notes'}
          style={{
            width: `calc(${notesPct}% - 4px)`,
            order: swapped ? 1 : 3,
          }}
          className={`min-w-0 min-h-0 h-full overflow-hidden flex flex-col shrink-0 ${
            activePane === 'notes'
              ? 'ring-1 ring-inset ring-blue-500/30 amethyst:ring-amethyst-bright/40 tiramisu:ring-tiramisu-coffee/30 aurora:ring-aurora-glow/30'
              : ''
          }`}
        >
          <NotesWorkspace
            isSplitPane
            shortcutsEnabled={activePane === 'notes'}
            onPaneFocus={() => setActivePane('notes')}
          />
        </section>
      </div>
    </div>
  );
};
