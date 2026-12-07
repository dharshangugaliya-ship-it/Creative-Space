import type { NotePageConfig } from '../../../shared/types';

export const PAGE_DIMENSIONS_PX = {
  A4: { portrait: { w: 794, h: 1123 }, landscape: { w: 1123, h: 794 } },
  Letter: { portrait: { w: 816, h: 1056 }, landscape: { w: 1056, h: 816 } },
} as const;

export const MARGINS_PX = {
  narrow: 48,
  normal: 72,
  wide: 96,
} as const;

export const PAGE_GAP_PX = 24;
export const HEADER_RESERVE_PX = 28;
export const FOOTER_RESERVE_PX = 28;

export interface PageMetrics {
  pageWidth: number;
  pageHeight: number;
  marginPx: number;
  topReserve: number;
  bottomReserve: number;
  usableHeight: number;
  printableWidth: number;
  pageGap: number;
  hasHeader: boolean;
  hasFooter: boolean;
}

export function getPageMetrics(pageConfig: NotePageConfig): PageMetrics {
  const dims = PAGE_DIMENSIONS_PX[pageConfig.pageSize][pageConfig.orientation];
  const marginPx = MARGINS_PX[pageConfig.margins];
  const hasHeader = Boolean(pageConfig.showHeader);
  const hasFooter = Boolean(pageConfig.showFooter || pageConfig.showPageNumbers);
  const topReserve = marginPx + (hasHeader ? HEADER_RESERVE_PX : 0);
  const bottomReserve = marginPx + (hasFooter ? FOOTER_RESERVE_PX : 0);
  const usableHeight = Math.max(240, dims.h - topReserve - bottomReserve);
  const printableWidth = Math.max(200, dims.w - marginPx * 2);

  return {
    pageWidth: dims.w,
    pageHeight: dims.h,
    marginPx,
    topReserve,
    bottomReserve,
    usableHeight,
    printableWidth,
    pageGap: PAGE_GAP_PX,
    hasHeader,
    hasFooter,
  };
}

export function getPageTopY(pageIndex: number, metrics: PageMetrics): number {
  return pageIndex * (metrics.pageHeight + metrics.pageGap);
}

export function getPagePrintableStart(pageIndex: number, metrics: PageMetrics): number {
  return getPageTopY(pageIndex, metrics) + metrics.topReserve;
}

export function getPagePrintableEnd(pageIndex: number, metrics: PageMetrics): number {
  return getPageTopY(pageIndex, metrics) + metrics.pageHeight - metrics.bottomReserve;
}

export function getTotalPagesHeight(pageCount: number, metrics: PageMetrics): number {
  const count = Math.max(1, pageCount);
  return count * metrics.pageHeight + Math.max(0, count - 1) * metrics.pageGap;
}

export function getPageIndexForY(y: number, metrics: PageMetrics, pageCount: number): number {
  const stride = metrics.pageHeight + metrics.pageGap;
  if (stride <= 0) return 0;
  const idx = Math.floor(Math.max(0, y) / stride);
  return Math.max(0, Math.min(Math.max(1, pageCount) - 1, idx));
}

export interface PureBlockInput {
  id: string;
  height: number;
  marginBottom?: number;
  isPageBreak?: boolean;
}

export interface PureBlockPlacement {
  id: string;
  pageIndex: number;
  y: number;
  spacerBefore: number;
}

export interface PurePaginationResult {
  pageCount: number;
  placements: PureBlockPlacement[];
}

/**
 * Pure block-level pagination solver used both as a reference algorithm
 * and for unit testing page boundary math without requiring a browser DOM.
 */
export function planBlockPagination(
  blocks: PureBlockInput[],
  metrics: PageMetrics
): PurePaginationResult {
  let currentPage = 0;
  let cursorY = getPagePrintableStart(0, metrics);
  let maxPageIndex = 0;
  const placements: PureBlockPlacement[] = [];

  for (const block of blocks) {
    if (block.isPageBreak) {
      placements.push({ id: block.id, pageIndex: currentPage, y: cursorY, spacerBefore: 0 });
      currentPage += 1;
      maxPageIndex = Math.max(maxPageIndex, currentPage);
      cursorY = getPagePrintableStart(currentPage, metrics);
      continue;
    }

    const pageStart = getPagePrintableStart(currentPage, metrics);
    const pageEnd = getPagePrintableEnd(currentPage, metrics);
    const safeH = Math.max(0, block.height);
    const mb = Math.max(0, block.marginBottom ?? 0);

    let spacerBefore = 0;
    if (cursorY > pageStart + 1 && cursorY + safeH > pageEnd) {
      currentPage += 1;
      maxPageIndex = Math.max(maxPageIndex, currentPage);
      const nextStart = getPagePrintableStart(currentPage, metrics);
      spacerBefore = Math.max(0, nextStart - cursorY);
      cursorY = nextStart;
    }

    placements.push({
      id: block.id,
      pageIndex: currentPage,
      y: cursorY,
      spacerBefore,
    });

    cursorY += safeH + mb;
    // If block itself is taller than one page, advance page tracking cleanly
    while (cursorY > getPagePrintableEnd(currentPage, metrics) && safeH > metrics.usableHeight) {
      currentPage += 1;
      maxPageIndex = Math.max(maxPageIndex, currentPage);
    }
  }

  return {
    pageCount: Math.max(1, maxPageIndex + 1),
    placements,
  };
}

export interface PageSpanInfo {
  pageNumber: number; // 1-indexed
  pageIndex: number;  // 0-indexed
  fromPos: number;    // ProseMirror start pos of first node on this page
  toPos: number;      // ProseMirror end pos of last node on this page
  hasOwnContent: boolean;
  isEmpty: boolean;
  hasLeadingBreak: boolean;
  leadingBreakPos: number | null;
  trailingBreakPos: number | null;
}
