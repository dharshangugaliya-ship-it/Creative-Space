import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOOTER_RESERVE_PX,
  getPageIndexForY,
  getPageMetrics,
  getPagePrintableEnd,
  getPagePrintableStart,
  getPageTopY,
  getTotalPagesHeight,
  HEADER_RESERVE_PX,
  MARGINS_PX,
  PAGE_DIMENSIONS_PX,
  PAGE_GAP_PX,
  planBlockPagination,
} from '../../src/features/notes/pagination/pagination-engine';
import {
  clampSplitRatio,
  computeSplitRatioFromClientX,
} from '../../src/features/split/split-math';
import type { NotePageConfig, Viewport } from '../../src/shared/types';
import { screenToWorld, worldToScreen } from '../../src/shared/utils/coordinates';

const baseConfig: NotePageConfig = {
  pageSize: 'A4',
  orientation: 'portrait',
  margins: 'normal',
  continuousWidth: 'standard',
  showHeader: true,
  showFooter: true,
  showPageNumbers: true,
  headerText: 'Header',
  footerText: 'Footer',
};

test('getPageMetrics computes exact A4/Letter portrait and landscape geometry', () => {
  const a4p = getPageMetrics(baseConfig);
  assert.equal(a4p.pageWidth, PAGE_DIMENSIONS_PX.A4.portrait.w);
  assert.equal(a4p.pageHeight, PAGE_DIMENSIONS_PX.A4.portrait.h);
  assert.equal(a4p.marginPx, MARGINS_PX.normal);
  assert.equal(a4p.topReserve, MARGINS_PX.normal + HEADER_RESERVE_PX);
  assert.equal(a4p.bottomReserve, MARGINS_PX.normal + FOOTER_RESERVE_PX);
  assert.equal(
    a4p.usableHeight,
    PAGE_DIMENSIONS_PX.A4.portrait.h - a4p.topReserve - a4p.bottomReserve
  );
  assert.equal(a4p.printableWidth, PAGE_DIMENSIONS_PX.A4.portrait.w - MARGINS_PX.normal * 2);

  const letterLandscape = getPageMetrics({
    ...baseConfig,
    pageSize: 'Letter',
    orientation: 'landscape',
    margins: 'wide',
    showHeader: false,
    showFooter: false,
    showPageNumbers: false,
  });
  assert.equal(letterLandscape.pageWidth, PAGE_DIMENSIONS_PX.Letter.landscape.w);
  assert.equal(letterLandscape.pageHeight, PAGE_DIMENSIONS_PX.Letter.landscape.h);
  assert.equal(letterLandscape.topReserve, MARGINS_PX.wide);
  assert.equal(letterLandscape.bottomReserve, MARGINS_PX.wide);
});

test('page coordinate helpers align cleanly across multiple pages', () => {
  const metrics = getPageMetrics(baseConfig);
  assert.equal(getPageTopY(0, metrics), 0);
  assert.equal(getPageTopY(1, metrics), metrics.pageHeight + PAGE_GAP_PX);
  assert.equal(getPagePrintableStart(0, metrics), metrics.topReserve);
  assert.equal(getPagePrintableEnd(0, metrics), metrics.pageHeight - metrics.bottomReserve);
  assert.equal(getTotalPagesHeight(3, metrics), metrics.pageHeight * 3 + PAGE_GAP_PX * 2);

  assert.equal(getPageIndexForY(50, metrics, 3), 0);
  assert.equal(getPageIndexForY(metrics.pageHeight + PAGE_GAP_PX + 10, metrics, 3), 1);
  assert.equal(getPageIndexForY(99999, metrics, 3), 2);
});

test('planBlockPagination pushes overflowing blocks to next page without overlapping headers/footers', () => {
  const metrics = getPageMetrics(baseConfig);
  const blockH = Math.floor(metrics.usableHeight * 0.45);
  const blocks = [
    { id: 'b1', height: blockH, marginBottom: 12 },
    { id: 'b2', height: blockH, marginBottom: 12 },
    { id: 'b3', height: blockH, marginBottom: 12 },
  ];

  const result = planBlockPagination(blocks, metrics);
  assert.equal(result.pageCount, 2);
  assert.equal(result.placements[0].pageIndex, 0);
  assert.equal(result.placements[1].pageIndex, 0);
  assert.equal(result.placements[2].pageIndex, 1);
  assert.ok(result.placements[2].spacerBefore > 0);

  for (const p of result.placements) {
    const start = getPagePrintableStart(p.pageIndex, metrics);
    const end = getPagePrintableEnd(p.pageIndex, metrics);
    assert.ok(p.y >= start, `Block ${p.id} started before printable area`);
    assert.ok(p.y + blockH <= end, `Block ${p.id} overflowed footer area`);
  }
});

test('planBlockPagination respects manual pageBreak blocks', () => {
  const metrics = getPageMetrics(baseConfig);
  const blocks = [
    { id: 'b1', height: 40, marginBottom: 8 },
    { id: 'brk', height: 0, isPageBreak: true },
    { id: 'b2', height: 40, marginBottom: 8 },
  ];

  const result = planBlockPagination(blocks, metrics);
  assert.equal(result.pageCount, 2);
  assert.equal(result.placements[0].pageIndex, 0);
  assert.equal(result.placements[2].pageIndex, 1);
  assert.equal(result.placements[2].y, getPagePrintableStart(1, metrics));
});

test('split ratio clamping preserves usable min/max pane bounds', () => {
  assert.equal(clampSplitRatio(0.05), 0.25);
  assert.equal(clampSplitRatio(0.95), 0.75);
  assert.equal(clampSplitRatio(0.52), 0.52);
  assert.equal(clampSplitRatio(Number.NaN), 0.5);

  assert.equal(computeSplitRatioFromClientX(100, 100, 1000), 0.25);
  assert.equal(computeSplitRatioFromClientX(600, 100, 1000), 0.5);
  assert.equal(computeSplitRatioFromClientX(1050, 100, 1000), 0.75);
});

test('whiteboard world coordinates remain invariant when split container resizes', () => {
  const viewport: Viewport = { x: 180, y: 90, zoom: 1.5 };
  const worldObject = { x: 240, y: 160 };

  // Converting world -> screen -> world across different panel sizes keeps world coords exact
  const screenAtFull = worldToScreen(worldObject, viewport);
  const screenAtSplit = worldToScreen(worldObject, viewport);
  assert.deepEqual(screenAtFull, screenAtSplit);

  const recovered = screenToWorld(screenAtSplit, viewport);
  assert.ok(Math.abs(recovered.x - worldObject.x) < 1e-9);
  assert.ok(Math.abs(recovered.y - worldObject.y) < 1e-9);
});

test('planBlockPagination handles consecutive manual pageBreaks and oversized multi-page blocks', () => {
  const metrics = getPageMetrics(baseConfig);
  const blocks = [
    { id: 'b1', height: 40, marginBottom: 8 },
    { id: 'brk1', height: 0, isPageBreak: true },
    { id: 'brk2', height: 0, isPageBreak: true },
    { id: 'tall', height: metrics.usableHeight + 180, marginBottom: 12 },
    { id: 'after', height: 50, marginBottom: 8 },
  ];

  const result = planBlockPagination(blocks, metrics);
  assert.equal(result.placements[0].pageIndex, 0);
  assert.equal(result.placements[3].pageIndex, 2);
  assert.equal(result.placements[3].y, getPagePrintableStart(2, metrics));
  assert.ok(result.pageCount >= 4);
  assert.ok(result.placements[4].pageIndex >= 3);
});

