import React, { useEffect, useMemo, useRef, useState } from 'react';
import { isDarkHexColor } from '../../../shared/constants/colors';
import type { NoteLayoutMode, NotePageConfig } from '../../../shared/types';

interface PageLayoutShellProps {
  layoutMode: NoteLayoutMode;
  pageConfig: NotePageConfig;
  lineSpacing: number;
  zoom?: number;
  onZoomChange?: (nextZoom: number) => void;
  onEmptySurfaceDoubleTap?: () => void;
  children: React.ReactNode;
}

const PAGE_DIMENSIONS_PX = {
  A4: { portrait: { w: 794, h: 1123 }, landscape: { w: 1123, h: 794 } },
  Letter: { portrait: { w: 816, h: 1056 }, landscape: { w: 1056, h: 816 } },
} as const;

const MARGINS_PX = {
  narrow: 48,
  normal: 72,
  wide: 96,
} as const;

const CONTINUOUS_WIDTH_CLASS = {
  narrow: 'max-w-2xl',
  standard: 'max-w-4xl',
  wide: 'max-w-6xl',
} as const;

const clampPageZoom = (z: number) => Math.min(2, Math.max(0.5, z));

export const PageLayoutShell: React.FC<PageLayoutShellProps> = ({
  layoutMode,
  pageConfig,
  lineSpacing,
  zoom = 1,
  onZoomChange,
  onEmptySurfaceDoubleTap,
  children,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastDblTriggerAtRef = useRef(0);
  const zoomRef = useRef(zoom);
  const onZoomChangeRef = useRef(onZoomChange);
  const gestureBaseZoomRef = useRef(zoom);
  const [pageCount, setPageCount] = useState(1);

  zoomRef.current = zoom;
  onZoomChangeRef.current = onZoomChange;

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!onZoomChangeRef.current) return;
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const clampedDelta = Math.max(-60, Math.min(60, dy));
      const factor = Math.exp(-clampedDelta * 0.004);
      onZoomChangeRef.current(clampPageZoom(zoomRef.current * factor));
    };

    const onGestureStart = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      gestureBaseZoomRef.current = zoomRef.current;
    };

    const onGestureChange = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      const scale = (e as unknown as { scale?: number }).scale;
      if (typeof scale === 'number' && Number.isFinite(scale) && onZoomChangeRef.current) {
        onZoomChangeRef.current(clampPageZoom(gestureBaseZoomRef.current * scale));
      }
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('gesturestart', onGestureStart, { passive: false } as AddEventListenerOptions);
    container.addEventListener('gesturechange', onGestureChange, { passive: false } as AddEventListenerOptions);
    return () => {
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('gesturestart', onGestureStart);
      container.removeEventListener('gesturechange', onGestureChange);
    };
  }, [layoutMode]);

  const dims = PAGE_DIMENSIONS_PX[pageConfig.pageSize][pageConfig.orientation];
  const marginPx = MARGINS_PX[pageConfig.margins];
  const headerFooterOffset = (pageConfig.showHeader ? 36 : 0) + (pageConfig.showFooter ? 36 : 0);
  const usablePageHeight = Math.max(300, dims.h - marginPx * 2 - headerFooterOffset);

  const triggerWriteIfSurface = (target: EventTarget | null) => {
    if (!onEmptySurfaceDoubleTap || !(target instanceof HTMLElement)) return;
    if (
      target.closest(
        '[data-node-view-wrapper], button, input, select, textarea, a'
      )
    ) {
      return;
    }
    const prose = target.closest('.ProseMirror');
    if (!prose) {
      onEmptySurfaceDoubleTap();
      return;
    }
    // If inside .ProseMirror on an empty block / root container rather than a populated text line, ensure focus
    if (target === prose || (target.tagName === 'P' && (target.textContent || '').trim() === '')) {
      onEmptySurfaceDoubleTap();
    }
  };

  const handleSurfaceDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() - lastDblTriggerAtRef.current < 150) return;
    triggerWriteIfSurface(e.target);
  };

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleSurfacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return;
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 16) return;

    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && now - prev.time < 350 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 28) {
      lastTapRef.current = null;
      lastDblTriggerAtRef.current = now;
      triggerWriteIfSurface(e.target);
    } else {
      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
    }
  };

  useEffect(() => {
    if (layoutMode !== 'page' || !contentRef.current) {
      setPageCount(1);
      return;
    }

    const measure = () => {
      if (!contentRef.current) return;
      const prose = contentRef.current.querySelector('.ProseMirror') as HTMLElement | null;
      const contentH = prose ? prose.scrollHeight : contentRef.current.scrollHeight;
      const manualBreaks = contentRef.current.querySelectorAll('[data-page-break="true"]').length;
      const computed = Math.max(1, Math.ceil(contentH / usablePageHeight) + manualBreaks);
      setPageCount(computed);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(contentRef.current);
    return () => ro.disconnect();
  }, [layoutMode, usablePageHeight, children]);

  const pageSheets = useMemo(() => {
    return Array.from({ length: pageCount }, (_, i) => i + 1);
  }, [pageCount]);

  const customBg =
    pageConfig.backgroundColor && pageConfig.backgroundColor !== 'auto'
      ? pageConfig.backgroundColor
      : null;
  const customIsDark = customBg ? isDarkHexColor(customBg) : false;

  if (layoutMode === 'continuous') {
    return (
      <div
        ref={scrollContainerRef}
        data-testid="notes-layout-continuous"
        onDoubleClick={handleSurfaceDoubleClick}
        onPointerDown={handleSurfacePointerDown}
        onPointerUp={handleSurfacePointerUp}
        style={customBg ? { backgroundColor: customBg } : undefined}
        className="flex-1 overflow-y-auto bg-white dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-cream aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-botanical-mist px-6 sm:px-12 py-10 cursor-text transition-colors"
      >
        <div
          data-custom-bg={customBg ? (customIsDark ? 'dark' : 'light') : undefined}
          style={{
            lineHeight: String(lineSpacing),
            ...(zoom !== 1 ? { zoom } : {}),
            ...(customBg ? { color: customIsDark ? '#FAF7F2' : '#0f172a' } : {}),
          }}
          className={`mx-auto ${CONTINUOUS_WIDTH_CLASS[pageConfig.continuousWidth]} tiptap-editor-root text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen`}
        >
          {children}
        </div>
      </div>
    );
  }

  // Page Mode: renders visual paper sheets with headers, footers, page numbers, and page boundaries
  // while keeping ONE single editable Tiptap document overlayed cleanly inside the flow!
  const unscaledTotalHeight = pageCount * dims.h + Math.max(0, pageCount - 1) * 24;

  return (
    <div
      ref={scrollContainerRef}
      data-testid="notes-layout-page"
      data-page-count={pageCount}
      onDoubleClick={handleSurfaceDoubleClick}
      onPointerDown={handleSurfacePointerDown}
      onPointerUp={handleSurfacePointerUp}
      className="flex-1 overflow-auto bg-slate-200/75 dark:bg-slate-900/90 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam py-8 px-6 cursor-text"
    >
      <div
        style={{
          width: `${dims.w * zoom}px`,
          height: `${unscaledTotalHeight * zoom}px`,
        }}
        className="mx-auto relative shrink-0"
      >
        <div
          style={{
            width: `${dims.w}px`,
            height: `${unscaledTotalHeight}px`,
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
          }}
          className="relative"
        >
          {/* Background paper sheets with page headers, footers & page numbers */}
          <div className="space-y-6 pointer-events-none select-none" aria-hidden="true">
            {pageSheets.map((pageNum) => (
              <div
                key={pageNum}
                style={{
                  width: `${dims.w}px`,
                  height: `${dims.h}px`,
                  ...(customBg
                    ? {
                        backgroundColor: customBg,
                        borderColor: customIsDark
                          ? 'rgba(248, 250, 252, 0.22)'
                          : 'rgba(15, 23, 42, 0.16)',
                      }
                    : {}),
                }}
                className="bg-white dark:bg-slate-950 amethyst:bg-[#F5EEFF] tiramisu:bg-tiramisu-cream aurora:bg-[#EDF7F1] blush:bg-white linen:bg-linen-cream lavender:bg-white velvet:bg-velvet-eggnog botanical:bg-white rounded-sm shadow-sm border border-slate-300 dark:border-slate-800 amethyst:border-amethyst-soft/60 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/70 lavender:border-lavender-petal velvet:border-velvet-mustard botanical:border-botanical-sage relative flex flex-col justify-between transition-colors"
              >
                <div
                  style={{
                    paddingLeft: `${marginPx}px`,
                    paddingRight: `${marginPx}px`,
                    ...(customBg
                      ? {
                          color: customIsDark
                            ? 'rgba(248, 250, 252, 0.65)'
                            : 'rgba(15, 23, 42, 0.52)',
                        }
                      : {}),
                  }}
                  className="pt-5 text-xs text-slate-400 dark:text-slate-500 amethyst:text-amethyst-plum/75 tiramisu:text-tiramisu-muted/85 aurora:text-aurora-teal/75 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-forest/70 botanical:text-botanical-muted/80 flex items-center justify-between h-11"
                >
                  <span>{pageConfig.showHeader ? pageConfig.headerText : ''}</span>
                  <span className="font-mono text-[11px]">{pageConfig.pageSize}</span>
                </div>

                <div
                  style={{
                    paddingLeft: `${marginPx}px`,
                    paddingRight: `${marginPx}px`,
                    ...(customBg
                      ? {
                          color: customIsDark
                            ? 'rgba(248, 250, 252, 0.65)'
                            : 'rgba(15, 23, 42, 0.52)',
                        }
                      : {}),
                  }}
                  className="pb-5 text-xs text-slate-400 dark:text-slate-500 amethyst:text-amethyst-plum/75 tiramisu:text-tiramisu-muted/85 aurora:text-aurora-teal/75 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-forest/70 botanical:text-botanical-muted/80 flex items-center justify-between h-11"
                >
                  <span>{pageConfig.showFooter ? pageConfig.footerText : ''}</span>
                  {pageConfig.showPageNumbers && (
                    <span className="font-mono tabular-nums text-[11px]">
                      Page {pageNum} of {pageCount}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Single live editable Tiptap document positioned over the paper sheets */}
          <div
            ref={contentRef}
            data-custom-bg={customBg ? (customIsDark ? 'dark' : 'light') : undefined}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: `${dims.w}px`,
              paddingTop: `${marginPx + (pageConfig.showHeader ? 24 : 0)}px`,
              paddingBottom: `${marginPx + (pageConfig.showFooter ? 24 : 0)}px`,
              paddingLeft: `${marginPx}px`,
              paddingRight: `${marginPx}px`,
              lineHeight: String(lineSpacing),
              minHeight: `${dims.h}px`,
              ...(customBg ? { color: customIsDark ? '#FAF7F2' : '#0f172a' } : {}),
            }}
            className="tiptap-editor-root text-slate-900 dark:text-slate-100 amethyst:text-amethyst-void tiramisu:text-tiramisu-cocoa aurora:text-aurora-abyss blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-forest botanical:text-botanical-evergreen"
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
