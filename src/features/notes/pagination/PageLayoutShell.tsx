import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Plus, Trash2 } from 'lucide-react';
import { isDarkHexColor } from '../../../shared/constants/colors';
import type { NoteLayoutMode, NotePageConfig } from '../../../shared/types';
import {
  applyLivePagination,
  clearPaginationDecorations,
} from '../extensions/PaginationExtension';
import {
  getPageIndexForY,
  getPageMetrics,
  getPageTopY,
  getTotalPagesHeight,
  PAGE_GAP_PX,
  type PageSpanInfo,
} from './pagination-engine';

export interface PageStateSnapshot {
  pageCount: number;
  pageSpans: PageSpanInfo[];
  currentPage: number;
}

interface PageLayoutShellProps {
  noteId: string;
  editor: Editor | null;
  layoutMode: NoteLayoutMode;
  pageConfig: NotePageConfig;
  lineSpacing: number;
  zoom?: number;
  onZoomChange?: (nextZoom: number) => void;
  onEmptySurfaceDoubleTap?: () => void;
  onPagesChange?: (snapshot: PageStateSnapshot) => void;
  onAddPageAfter?: (pageIndex: number) => void;
  onDeletePageAt?: (pageIndex: number) => void;
  scrollToPageRef?: React.MutableRefObject<((pageNumber: number) => void) | null>;
  preserveViewportDuringRef?: React.MutableRefObject<((action: () => number | void) => void) | null>;
  children: React.ReactNode;
}

const CONTINUOUS_WIDTH_CLASS = {
  narrow: 'max-w-2xl',
  standard: 'max-w-4xl',
  wide: 'max-w-6xl',
} as const;

const clampPageZoom = (z: number) => Math.min(2, Math.max(0.5, z));

const noteScrollMemory = new Map<string, number>();

function rememberScrollPosition(key: string, top: number): void {
  if (noteScrollMemory.size > 120) {
    const oldestKey = noteScrollMemory.keys().next().value;
    if (oldestKey !== undefined) noteScrollMemory.delete(oldestKey);
  }
  noteScrollMemory.set(key, top);
}

export const PageLayoutShell: React.FC<PageLayoutShellProps> = ({
  noteId,
  editor,
  layoutMode,
  pageConfig,
  lineSpacing,
  zoom = 1,
  onZoomChange,
  onEmptySurfaceDoubleTap,
  onPagesChange,
  onAddPageAfter,
  onDeletePageAt,
  scrollToPageRef,
  preserveViewportDuringRef,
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
  const prevNoteIdRef = useRef<string>(noteId);
  const prevLayoutRef = useRef<NoteLayoutMode>(layoutMode);
  const initialMountRef = useRef(true);

  const [pageCount, setPageCount] = useState(1);
  const [pageSpans, setPageSpans] = useState<PageSpanInfo[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [continuousContentH, setContinuousContentH] = useState(400);

  const pageCountRef = useRef(pageCount);
  const suppressSelectionPageSyncRef = useRef(false);

  zoomRef.current = zoom;
  onZoomChangeRef.current = onZoomChange;
  pageCountRef.current = pageCount;

  const metrics = useMemo(() => getPageMetrics(pageConfig), [pageConfig]);
  const isPage = layoutMode === 'page';

  // Wheel & trackpad pinch zoom handler scoped to the notes scroll container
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
  }, []);

  // Scroll restoration when mounting, switching notes, or switching layout modes
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const noteChanged = prevNoteIdRef.current !== noteId;
    const layoutChanged = prevLayoutRef.current !== layoutMode;
    const isInitial = initialMountRef.current;
    prevNoteIdRef.current = noteId;
    prevLayoutRef.current = layoutMode;
    initialMountRef.current = false;

    if (isInitial || noteChanged || layoutChanged) {
      const saved = noteScrollMemory.get(`${noteId}:${layoutMode}`) ?? 0;
      const raf = requestAnimationFrame(() => {
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = saved;
        }
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [noteId, layoutMode]);

  // Expose smooth scrollToPage helper to parent using live pageCountRef
  useEffect(() => {
    if (!scrollToPageRef) return;
    scrollToPageRef.current = (pageNumber: number) => {
      const container = scrollContainerRef.current;
      if (!container) return;
      const clampedPage = Math.max(1, Math.min(pageCountRef.current, pageNumber));
      const targetY = Math.max(0, getPageTopY(clampedPage - 1, metrics) * zoomRef.current - 12);
      container.scrollTo({ top: targetY, behavior: 'smooth' });
      setCurrentPage(clampedPage);
    };
    return () => {
      scrollToPageRef.current = null;
    };
  }, [scrollToPageRef, metrics]);

  // Notify parent of page state changes
  const onPagesChangeRef = useRef(onPagesChange);
  onPagesChangeRef.current = onPagesChange;
  useEffect(() => {
    onPagesChangeRef.current?.({ pageCount, pageSpans, currentPage });
  }, [pageCount, pageSpans, currentPage]);

  // Measure continuous mode height accurately across zoom, font/lineSpacing, edits, and async image loads
  useEffect(() => {
    if (isPage || !contentRef.current) return;
    const el = contentRef.current;
    const updateH = () => {
      const measured = Math.max(240, el.scrollHeight, el.offsetHeight);
      setContinuousContentH(measured);
    };
    updateH();
    const raf = requestAnimationFrame(updateH);
    const ro = new ResizeObserver(updateH);
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    el.addEventListener('load', updateH, true);
    editor?.on('update', updateH);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('load', updateH, true);
      editor?.off('update', updateH);
    };
  }, [isPage, noteId, lineSpacing, pageConfig.continuousWidth, zoom, editor]);

  // Live automatic pagination engine in Page Mode
  const measurePassCountRef = useRef(0);
  const rafMeasureRef = useRef<number | null>(null);
  const isMeasuringRef = useRef(false);

  const runPaginationNow = useCallback(() => {
    if (!editor || !contentRef.current || layoutMode !== 'page') return;
    if (isMeasuringRef.current) return;
    isMeasuringRef.current = true;
    try {
      const res = applyLivePagination(editor, contentRef.current, metrics, zoomRef.current);
      pageCountRef.current = res.pageCount;
      setPageCount(res.pageCount);
      setPageSpans(res.pageSpans);
      if (!suppressSelectionPageSyncRef.current) {
        setCurrentPage((prev) => Math.max(1, Math.min(res.pageCount, prev)));
      }

      if (res.changed && measurePassCountRef.current < 5) {
        measurePassCountRef.current += 1;
        rafMeasureRef.current = requestAnimationFrame(() => {
          runPaginationNow();
        });
      } else {
        measurePassCountRef.current = 0;
      }
    } finally {
      isMeasuringRef.current = false;
    }
  }, [editor, layoutMode, metrics]);

  const schedulePagination = useCallback(() => {
    if (layoutMode !== 'page') return;
    if (rafMeasureRef.current !== null) {
      cancelAnimationFrame(rafMeasureRef.current);
    }
    measurePassCountRef.current = 0;
    rafMeasureRef.current = requestAnimationFrame(() => {
      rafMeasureRef.current = null;
      runPaginationNow();
    });
  }, [layoutMode, runPaginationNow]);

  // Pin scroll position across page insertion/deletion so the viewport never jumps back to previous pages
  useEffect(() => {
    if (!preserveViewportDuringRef) return;
    preserveViewportDuringRef.current = (action: () => number | void) => {
      const container = scrollContainerRef.current;
      const savedTop = container ? container.scrollTop : 0;
      const savedLeft = container ? container.scrollLeft : 0;

      suppressSelectionPageSyncRef.current = true;
      const maybeNewPageNum = action();
      runPaginationNow();

      if (typeof maybeNewPageNum === 'number' && Number.isFinite(maybeNewPageNum)) {
        setCurrentPage(Math.max(1, Math.min(pageCountRef.current, maybeNewPageNum)));
      }

      const restoreScroll = () => {
        const el = scrollContainerRef.current;
        if (!el) return;
        el.scrollTop = savedTop;
        el.scrollLeft = savedLeft;
        rememberScrollPosition(`${noteId}:${layoutMode}`, savedTop);
      };

      restoreScroll();
      requestAnimationFrame(() => {
        restoreScroll();
        requestAnimationFrame(() => {
          restoreScroll();
          suppressSelectionPageSyncRef.current = false;
        });
      });
    };
    return () => {
      preserveViewportDuringRef.current = null;
    };
  }, [preserveViewportDuringRef, runPaginationNow, noteId, layoutMode]);

  useLayoutEffect(() => {
    if (!editor) return;
    if (layoutMode !== 'page') {
      clearPaginationDecorations(editor);
      pageCountRef.current = 1;
      setPageCount(1);
      setPageSpans([]);
      setCurrentPage(1);
      return;
    }

    runPaginationNow();

    const onUpdate = () => schedulePagination();
    const onSelectionUpdate = () => {
      if (suppressSelectionPageSyncRef.current) return;
      if (!contentRef.current || editor.view.isDestroyed) return;
      try {
        const coords = editor.view.coordsAtPos(editor.state.selection.head);
        const rect = contentRef.current.getBoundingClientRect();
        const unscaledY = (coords.top - rect.top) / Math.max(0.25, zoomRef.current);
        const pageIdx = getPageIndexForY(unscaledY, metrics, pageCountRef.current);
        setCurrentPage(pageIdx + 1);
      } catch {
        // ignore invalid selection coords
      }
    };

    editor.on('update', onUpdate);
    editor.on('selectionUpdate', onSelectionUpdate);

    const contentEl = contentRef.current;
    const scrollEl = scrollContainerRef.current;
    const ro = new ResizeObserver(() => {
      if (!isMeasuringRef.current) {
        schedulePagination();
      }
    });
    if (contentEl) {
      ro.observe(contentEl);
      contentEl.addEventListener('load', schedulePagination, true);
    }
    if (scrollEl) {
      ro.observe(scrollEl);
    }

    const onFontsDone = () => schedulePagination();
    document.fonts?.addEventListener?.('loadingdone', onFontsDone);

    return () => {
      if (rafMeasureRef.current !== null) {
        cancelAnimationFrame(rafMeasureRef.current);
        rafMeasureRef.current = null;
      }
      editor.off('update', onUpdate);
      editor.off('selectionUpdate', onSelectionUpdate);
      ro.disconnect();
      if (contentEl) {
        contentEl.removeEventListener('load', schedulePagination, true);
      }
      document.fonts?.removeEventListener?.('loadingdone', onFontsDone);
    };
  }, [editor, layoutMode, metrics, zoom, lineSpacing, noteId, runPaginationNow, schedulePagination]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    rememberScrollPosition(`${noteId}:${layoutMode}`, el.scrollTop);
    if (isPage && !suppressSelectionPageSyncRef.current) {
      const centerUnscaledY = (el.scrollTop + el.clientHeight * 0.3) / Math.max(0.25, zoom);
      const idx = getPageIndexForY(centerUnscaledY, metrics, pageCountRef.current);
      setCurrentPage(idx + 1);
    }
  };

  const triggerWriteIfSurface = (target: EventTarget | null) => {
    if (!onEmptySurfaceDoubleTap || !(target instanceof HTMLElement)) return;
    if (target.closest('[data-node-view-wrapper], button, input, select, textarea, a')) {
      return;
    }
    const prose = target.closest('.ProseMirror');
    if (!prose) {
      onEmptySurfaceDoubleTap();
      return;
    }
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

  const pageSheets = useMemo(() => {
    return Array.from({ length: pageCount }, (_, i) => i + 1);
  }, [pageCount]);

  const customBg =
    pageConfig.backgroundColor && pageConfig.backgroundColor !== 'auto'
      ? pageConfig.backgroundColor
      : null;
  const customIsDark = customBg ? isDarkHexColor(customBg) : false;

  const unscaledTotalHeight = getTotalPagesHeight(pageCount, metrics);
  const pageExtraBottom = onAddPageAfter ? 64 : 24;

  return (
    <div
      ref={scrollContainerRef}
      data-testid={isPage ? 'notes-layout-page' : 'notes-layout-continuous'}
      data-layout-mode={layoutMode}
      data-page-count={isPage ? pageCount : undefined}
      onScroll={handleScroll}
      onDoubleClick={handleSurfaceDoubleClick}
      onPointerDown={handleSurfacePointerDown}
      onPointerUp={handleSurfacePointerUp}
      style={!isPage && customBg ? { backgroundColor: customBg } : undefined}
      className={
        isPage
          ? 'flex-1 min-h-0 min-w-0 overflow-auto [overflow-anchor:none] bg-slate-200 dark:bg-slate-900 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam py-8 px-6 cursor-text'
          : 'flex-1 min-h-0 min-w-0 overflow-auto bg-white dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-cream aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-botanical-mist px-6 sm:px-12 pt-8 pb-28 cursor-text transition-colors'
      }
    >
      <div
        style={
          isPage
            ? {
                width: `${metrics.pageWidth * zoom}px`,
                height: `${(unscaledTotalHeight + pageExtraBottom) * zoom}px`,
              }
            : zoom !== 1
            ? {
                height: `${Math.max(240, continuousContentH * zoom)}px`,
              }
            : undefined
        }
        className={isPage ? 'mx-auto relative shrink-0' : 'w-full relative'}
      >
        <div
          style={
            isPage
              ? {
                  width: `${metrics.pageWidth}px`,
                  height: `${unscaledTotalHeight + pageExtraBottom}px`,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }
              : zoom !== 1
              ? {
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: `${100 / zoom}%`,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }
              : undefined
          }
          className={isPage ? 'relative' : 'w-full'}
        >
          {/* Paper Sheets Backdrop + Per-Page Controls (Page Mode Only) */}
          {isPage && (
            <div className="pointer-events-none select-none" aria-hidden="true">
              {pageSheets.map((pageNum, idx) => {
                const span = pageSpans[idx];
                const canDelete = pageCount > 1 || (span && !span.isEmpty);
                return (
                  <React.Fragment key={pageNum}>
                    <div
                      data-testid={`page-sheet-${pageNum}`}
                      style={{
                        width: `${metrics.pageWidth}px`,
                        height: `${metrics.pageHeight}px`,
                        marginBottom: idx < pageCount - 1 ? `${PAGE_GAP_PX}px` : 0,
                        ...(customBg
                          ? {
                              backgroundColor: customBg,
                              borderColor: customIsDark
                                ? 'rgba(248, 250, 252, 0.22)'
                                : 'rgba(15, 23, 42, 0.16)',
                            }
                          : {}),
                      }}
                      className="group/page bg-white dark:bg-slate-950 amethyst:bg-[#F5EEFF] tiramisu:bg-tiramisu-cream aurora:bg-[#EDF7F1] blush:bg-white linen:bg-linen-cream lavender:bg-white velvet:bg-velvet-eggnog botanical:bg-white rounded-sm shadow-sm border border-slate-300 dark:border-slate-800 amethyst:border-amethyst-soft/60 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/70 lavender:border-lavender-petal velvet:border-velvet-mustard botanical:border-botanical-sage relative flex flex-col justify-between transition-colors overflow-hidden"
                    >
                      {/* Page Header Strip */}
                      <div
                        style={{
                          paddingLeft: `${metrics.marginPx}px`,
                          paddingRight: `${metrics.marginPx}px`,
                          height: `${metrics.topReserve}px`,
                          paddingTop: `${Math.max(12, Math.min(24, metrics.marginPx * 0.32))}px`,
                          ...(customBg
                            ? {
                                color: customIsDark
                                  ? 'rgba(248, 250, 252, 0.65)'
                                  : 'rgba(15, 23, 42, 0.52)',
                              }
                            : {}),
                        }}
                        className="text-xs text-slate-400 dark:text-slate-500 amethyst:text-amethyst-plum/75 tiramisu:text-tiramisu-muted/85 aurora:text-aurora-teal/75 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-forest/70 botanical:text-botanical-muted/80 flex items-start justify-between shrink-0"
                      >
                        <span className="truncate max-w-[70%]">
                          {pageConfig.showHeader ? pageConfig.headerText : ''}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[11px]">{pageConfig.pageSize}</span>
                          {onDeletePageAt && canDelete && (
                            <button
                              type="button"
                              aria-label={`Delete page ${pageNum}`}
                              title={`Delete page ${pageNum}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeletePageAt(idx);
                              }}
                              className="pointer-events-auto opacity-0 group-hover/page:opacity-100 focus:opacity-100 p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-400 hover:text-red-600 transition-opacity cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Page Footer Strip */}
                      <div
                        style={{
                          paddingLeft: `${metrics.marginPx}px`,
                          paddingRight: `${metrics.marginPx}px`,
                          height: `${metrics.bottomReserve}px`,
                          paddingBottom: `${Math.max(12, Math.min(24, metrics.marginPx * 0.32))}px`,
                          ...(customBg
                            ? {
                                color: customIsDark
                                  ? 'rgba(248, 250, 252, 0.65)'
                                  : 'rgba(15, 23, 42, 0.52)',
                              }
                            : {}),
                        }}
                        className="text-xs text-slate-400 dark:text-slate-500 amethyst:text-amethyst-plum/75 tiramisu:text-tiramisu-muted/85 aurora:text-aurora-teal/75 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-forest/70 botanical:text-botanical-muted/80 flex items-end justify-between shrink-0"
                      >
                        <span className="truncate max-w-[70%]">
                          {pageConfig.showFooter ? pageConfig.footerText : ''}
                        </span>
                        {pageConfig.showPageNumbers && (
                          <span className="font-mono tabular-nums text-[11px]">
                            Page {pageNum} of {pageCount}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Crisp Inter-Page Gap Separator & Insert Page Button */}
                    {idx < pageCount - 1 && (
                      <div
                        style={{
                          top: `${(idx + 1) * metrics.pageHeight + idx * PAGE_GAP_PX}px`,
                          height: `${PAGE_GAP_PX}px`,
                        }}
                        className="absolute left-0 right-0 z-10 pointer-events-none bg-slate-200 dark:bg-slate-900 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-seafoam flex items-center justify-center"
                      >
                        {onAddPageAfter && (
                          <div className="z-20 pointer-events-auto opacity-0 hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onAddPageAfter(idx);
                              }}
                              aria-label={`Insert new page after page ${pageNum}`}
                              className="flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium rounded-full border border-slate-300 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-300 hover:border-teal-500 shadow-sm cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Insert Page</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}

              {/* Add New Page button below final page */}
              {onAddPageAfter && (
                <div className="mt-4 flex justify-center pointer-events-auto">
                  <button
                    type="button"
                    data-testid="add-new-page-bottom"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddPageAfter(pageCount - 1);
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 amethyst:border-amethyst-soft/35 tiramisu:border-tiramisu-border aurora:border-aurora-jade/55 blush:border-blush-rose linen:border-linen-taupe lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white/95 dark:bg-slate-900/95 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-white text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:border-teal-600 shadow-sm transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add New Page</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Single live editable Tiptap document container (stable across mode switches!) */}
          <div
            ref={contentRef}
            data-custom-bg={customBg ? (customIsDark ? 'dark' : 'light') : undefined}
            style={
              isPage
                ? ({
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: `${metrics.pageWidth}px`,
                    paddingTop: `${metrics.topReserve}px`,
                    paddingBottom: `${metrics.bottomReserve}px`,
                    paddingLeft: `${metrics.marginPx}px`,
                    paddingRight: `${metrics.marginPx}px`,
                    lineHeight: String(lineSpacing),
                    minHeight: `${unscaledTotalHeight}px`,
                    '--page-usable-height': `${metrics.usableHeight}px`,
                    ...(customBg ? { color: customIsDark ? '#FAF7F2' : '#0f172a' } : {}),
                  } as React.CSSProperties)
                : {
                    lineHeight: String(lineSpacing),
                    ...(customBg ? { color: customIsDark ? '#FAF7F2' : '#0f172a' } : {}),
                  }
            }
            className={
              isPage
                ? 'tiptap-editor-root text-slate-900 dark:text-slate-100 amethyst:text-amethyst-void tiramisu:text-tiramisu-cocoa aurora:text-aurora-abyss blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-forest botanical:text-botanical-evergreen'
                : `mx-auto ${CONTINUOUS_WIDTH_CLASS[pageConfig.continuousWidth]} tiptap-editor-root text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen`
            }
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
