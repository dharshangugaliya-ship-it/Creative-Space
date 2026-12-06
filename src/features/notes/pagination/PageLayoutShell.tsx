import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { NoteLayoutMode, NotePageConfig } from '../../../shared/types';

interface PageLayoutShellProps {
  layoutMode: NoteLayoutMode;
  pageConfig: NotePageConfig;
  lineSpacing: number;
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

export const PageLayoutShell: React.FC<PageLayoutShellProps> = ({
  layoutMode,
  pageConfig,
  lineSpacing,
  onEmptySurfaceDoubleTap,
  children,
}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastDblTriggerAtRef = useRef(0);
  const [pageCount, setPageCount] = useState(1);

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

  if (layoutMode === 'continuous') {
    return (
      <div
        data-testid="notes-layout-continuous"
        onDoubleClick={handleSurfaceDoubleClick}
        onPointerDown={handleSurfacePointerDown}
        onPointerUp={handleSurfacePointerUp}
        className="flex-1 overflow-y-auto bg-white dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-cream px-6 sm:px-12 py-10 cursor-text"
      >
        <div
          style={{ lineHeight: String(lineSpacing) }}
          className={`mx-auto ${CONTINUOUS_WIDTH_CLASS[pageConfig.continuousWidth]} tiptap-editor-root text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink`}
        >
          {children}
        </div>
      </div>
    );
  }

  // Page Mode: renders visual paper sheets with headers, footers, page numbers, and page boundaries
  // while keeping ONE single editable Tiptap document overlayed cleanly inside the flow!
  return (
    <div
      data-testid="notes-layout-page"
      data-page-count={pageCount}
      onDoubleClick={handleSurfaceDoubleClick}
      onPointerDown={handleSurfacePointerDown}
      onPointerUp={handleSurfacePointerUp}
      className="flex-1 overflow-auto bg-slate-200/75 dark:bg-slate-900/90 aesthetic:bg-forest-deep blush:bg-blush-soft linen:bg-linen-sand py-8 px-6 cursor-text"
    >
      <div
        style={{ width: `${dims.w}px` }}
        className="mx-auto relative"
      >
        {/* Background paper sheets with page headers, footers & page numbers */}
        <div className="space-y-6 pointer-events-none select-none" aria-hidden="true">
          {pageSheets.map((pageNum) => (
            <div
              key={pageNum}
              style={{ width: `${dims.w}px`, height: `${dims.h}px` }}
              className="bg-white dark:bg-slate-950 aesthetic:bg-eggnog blush:bg-white linen:bg-linen-cream rounded-sm shadow-sm border border-slate-300 dark:border-slate-800 aesthetic:border-mustard/60 blush:border-blush-rose linen:border-linen-taupe/70 relative flex flex-col justify-between"
            >
              <div
                style={{ paddingLeft: `${marginPx}px`, paddingRight: `${marginPx}px` }}
                className="pt-5 text-xs text-slate-400 dark:text-slate-500 aesthetic:text-garnet/75 blush:text-blush-muted/80 linen:text-linen-slate/80 flex items-center justify-between h-11"
              >
                <span>{pageConfig.showHeader ? pageConfig.headerText : ''}</span>
                <span className="font-mono text-[11px]">{pageConfig.pageSize}</span>
              </div>

              <div
                style={{ paddingLeft: `${marginPx}px`, paddingRight: `${marginPx}px` }}
                className="pb-5 text-xs text-slate-400 dark:text-slate-500 aesthetic:text-garnet/75 blush:text-blush-muted/80 linen:text-linen-slate/80 flex items-center justify-between h-11"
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
          }}
          className="tiptap-editor-root text-slate-900 dark:text-slate-100 aesthetic:text-forest blush:text-blush-ink linen:text-linen-ink"
        >
          {children}
        </div>
      </div>
    </div>
  );
};
