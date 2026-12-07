import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import {
  getPagePrintableEnd,
  getPagePrintableStart,
  type PageMetrics,
  type PageSpanInfo,
} from '../pagination/pagination-engine';

export interface SpacerSpec {
  kind: 'widget' | 'li-margin' | 'inline-widget' | 'table-row-widget';
  pos: number;
  amount: number;
}

export interface PaginationMeasurementResult {
  pageCount: number;
  pageSpans: PageSpanInfo[];
  changed: boolean;
}

interface PaginationPluginState {
  decorations: DecorationSet;
  specs: SpacerSpec[];
}

export const paginationPluginKey = new PluginKey<PaginationPluginState>('creativeSpacePagination');

function createSpacerElement(heightPx: number, inline: boolean): HTMLElement {
  const el = document.createElement(inline ? 'span' : 'div');
  el.setAttribute('data-pagination-spacer', 'true');
  el.setAttribute('contenteditable', 'false');
  el.setAttribute('aria-hidden', 'true');
  el.className = 'pagination-spacer';
  el.style.display = 'block';
  el.style.width = '100%';
  el.style.height = `${Math.max(0, Math.round(heightPx))}px`;
  el.style.margin = '0';
  el.style.padding = '0';
  el.style.border = '0';
  el.style.pointerEvents = 'none';
  el.style.userSelect = 'none';
  return el;
}

function createTableSpacerRowElement(heightPx: number): HTMLElement {
  const tr = document.createElement('tr');
  tr.setAttribute('data-pagination-spacer', 'true');
  tr.setAttribute('contenteditable', 'false');
  tr.setAttribute('aria-hidden', 'true');
  tr.className = 'pagination-spacer-row';

  const td = document.createElement('td');
  td.setAttribute('colspan', '99');
  td.style.height = `${Math.max(0, Math.round(heightPx))}px`;
  td.style.padding = '0';
  td.style.borderLeft = '0';
  td.style.borderRight = '0';
  td.style.background = 'transparent';
  td.style.pointerEvents = 'none';
  td.style.userSelect = 'none';
  tr.appendChild(td);
  return tr;
}

function specsAreEquivalent(a: SpacerSpec[], b: SpacerSpec[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].kind !== b[i].kind ||
      a[i].pos !== b[i].pos ||
      Math.abs(a[i].amount - b[i].amount) >= 3
    ) {
      return false;
    }
  }
  return true;
}

function sumOldPushAt(specs: SpacerSpec[], pos: number, inclusiveLiMargin: boolean = true): number {
  let sum = 0;
  for (const s of specs) {
    if (s.pos < pos) {
      sum += s.amount;
    } else if (s.pos === pos) {
      if (
        s.kind === 'widget' ||
        s.kind === 'inline-widget' ||
        s.kind === 'table-row-widget'
      ) {
        sum += s.amount;
      } else if (inclusiveLiMargin && s.kind === 'li-margin') {
        sum += s.amount;
      }
    }
  }
  return sum;
}

function safeCoordsAtPos(
  view: EditorView,
  pos: number,
  side: number = 1
): { top: number; bottom: number; left: number; right: number } | null {
  try {
    return view.coordsAtPos(pos, side);
  } catch {
    try {
      return view.coordsAtPos(pos);
    } catch {
      return null;
    }
  }
}

export const PaginationExtension = Extension.create({
  name: 'pagination',

  addProseMirrorPlugins() {
    return [
      new Plugin<PaginationPluginState>({
        key: paginationPluginKey,
        state: {
          init() {
            return { decorations: DecorationSet.empty, specs: [] };
          },
          apply(tr, value) {
            const meta = tr.getMeta(paginationPluginKey) as
              | { decorations: DecorationSet; specs: SpacerSpec[] }
              | undefined;
            if (meta) {
              return meta;
            }
            if (tr.docChanged && value.specs.length > 0) {
              // Map existing decorations cleanly across edits until next RAF measure pass
              const mappedSpecs = value.specs.map((s) => ({
                ...s,
                pos: tr.mapping.map(s.pos),
              }));
              return {
                decorations: value.decorations.map(tr.mapping, tr.doc),
                specs: mappedSpecs,
              };
            }
            return value;
          },
        },
        props: {
          decorations(state) {
            return paginationPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

export function clearPaginationDecorations(editor: Editor): void {
  const view = editor.view;
  if (!view || view.isDestroyed) return;
  const current = paginationPluginKey.getState(view.state);
  if (!current || (current.specs.length === 0 && current.decorations === DecorationSet.empty)) {
    return;
  }
  const tr = view.state.tr
    .setMeta(paginationPluginKey, {
      decorations: DecorationSet.empty,
      specs: [],
    })
    .setMeta('addToHistory', false);
  view.dispatch(tr);
}

/**
 * Measures the live ProseMirror DOM inside `contentContainer`, calculates page breaks,
 * pushes overflowing blocks/list-items/table-rows/textblock-lines onto subsequent pages via
 * non-destructive ProseMirror decorations, and returns pageCount + exact ProseMirror ranges
 * for every page.
 */
export function applyLivePagination(
  editor: Editor,
  contentContainer: HTMLElement,
  metrics: PageMetrics,
  zoom: number
): PaginationMeasurementResult {
  const view = editor.view;
  if (!view || view.isDestroyed) {
    return { pageCount: 1, pageSpans: [], changed: false };
  }

  const safeZoom = Math.max(0.25, zoom || 1);
  const pluginState = paginationPluginKey.getState(view.state) ?? {
    decorations: DecorationSet.empty,
    specs: [],
  };
  const oldSpecs = pluginState.specs;
  const containerRect = contentContainer.getBoundingClientRect();

  const newSpecs: SpacerSpec[] = [];
  const decorations: Decoration[] = [];

  let currentPage = 0;
  let maxPageIndex = 0;
  let newPushTotal = 0;
  let cursorMinY = getPagePrintableStart(0, metrics);

  const pageNodeTracker = new Map<
    number,
    {
      fromPos: number;
      toPos: number;
      hasNonEmptyNode: boolean;
      hasAnyNode: boolean;
      leadingBreakPos: number | null;
      trailingBreakPos: number | null;
    }
  >();

  const ensurePageTracker = (p: number) => {
    let t = pageNodeTracker.get(p);
    if (!t) {
      t = {
        fromPos: Number.MAX_SAFE_INTEGER,
        toPos: -1,
        hasNonEmptyNode: false,
        hasAnyNode: false,
        leadingBreakPos: null,
        trailingBreakPos: null,
      };
      pageNodeTracker.set(p, t);
    }
    return t;
  };

  const doc = view.state.doc;

  const isNodeNonEmpty = (node: typeof doc.firstChild): boolean => {
    if (!node) return false;
    if (node.type.name === 'pageBreak') return false;
    if (node.type.name === 'paragraph') {
      return node.content.size > 0;
    }
    return true;
  };

  const pushWholeBlock = (blockPos: number, currentCandidateTop: number): number => {
    currentPage += 1;
    maxPageIndex = Math.max(maxPageIndex, currentPage);
    const nextStart = getPagePrintableStart(currentPage, metrics);
    const delta = Math.max(0, nextStart - currentCandidateTop);
    if (delta >= 1) {
      newSpecs.push({ kind: 'widget', pos: blockPos, amount: delta });
      decorations.push(
        Decoration.widget(blockPos, () => createSpacerElement(delta, false), {
          side: -1,
          ignoreSelection: true,
        })
      );
      newPushTotal += delta;
      return nextStart;
    }
    return Math.max(currentCandidateTop, nextStart);
  };

  const splitTextblockAcrossPages = (
    textNode: NonNullable<typeof doc.firstChild>,
    blockPos: number,
    blockEnd: number,
    initialCandidateTop: number,
    blockHeight: number,
    trackerAnchorStartPos: number,
    trackerAnchorEndPos: number
  ) => {
    let candidateTop = initialCandidateTop;
    const contentStart = blockPos + 1;
    const contentEnd = blockPos + textNode.nodeSize - 1;
    let searchFrom = contentStart;
    let inlinePushInsideNode = 0;

    const getCandidatePosMetrics = (p: number) => {
      const side = p >= contentEnd ? -1 : 1;
      const coords = safeCoordsAtPos(view, p, side);
      if (!coords) return null;
      const oldPushAtP = sumOldPushAt(oldSpecs, p, true);
      const currentPushAtP = newPushTotal + inlinePushInsideNode;
      return {
        top: (coords.top - containerRect.top) / safeZoom - oldPushAtP + currentPushAtP,
        bottom: (coords.bottom - containerRect.top) / safeZoom - oldPushAtP + currentPushAtP,
      };
    };

    let activePage = currentPage;
    const activeTracker = ensurePageTracker(activePage);
    activeTracker.fromPos = Math.min(activeTracker.fromPos, trackerAnchorStartPos);
    activeTracker.hasAnyNode = true;
    if (isNodeNonEmpty(textNode)) activeTracker.hasNonEmptyNode = true;
    let didSplit = false;

    let safetyGuard = 0;
    while (searchFrom < contentEnd && safetyGuard < 48) {
      safetyGuard += 1;
      const pageStart = getPagePrintableStart(currentPage, metrics);
      const curSafeEnd = getPagePrintableEnd(currentPage, metrics) - 6;
      const endMetric = getCandidatePosMetrics(contentEnd);
      if (!endMetric || endMetric.bottom <= curSafeEnd) {
        cursorMinY = Math.max(cursorMinY, endMetric ? endMetric.bottom : candidateTop + blockHeight);
        break;
      }

      // Binary search for first pos whose bottom > curSafeEnd
      let lo = searchFrom;
      let hi = contentEnd;
      let overflowPos = contentEnd;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const m = getCandidatePosMetrics(mid);
        if (!m) {
          lo = mid + 1;
          continue;
        }
        if (m.bottom > curSafeEnd) {
          overflowPos = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }

      const overflowMetric = getCandidatePosMetrics(overflowPos);
      if (!overflowMetric) break;

      // Find the start of the overflowing visual line
      let lineLo = searchFrom;
      let lineHi = overflowPos;
      let lineStartPos = overflowPos;
      while (lineLo <= lineHi) {
        const mid = (lineLo + lineHi) >> 1;
        const m = getCandidatePosMetrics(mid);
        if (!m) {
          lineLo = mid + 1;
          continue;
        }
        if (Math.abs(m.top - overflowMetric.top) < 4) {
          lineStartPos = mid;
          lineHi = mid - 1;
        } else {
          lineLo = mid + 1;
        }
      }

      if (lineStartPos <= searchFrom) {
        if (searchFrom === contentStart && candidateTop > pageStart + 2) {
          candidateTop = pushWholeBlock(blockPos, candidateTop);
          activePage = currentPage;
          const nextTracker = ensurePageTracker(currentPage);
          nextTracker.fromPos = Math.min(nextTracker.fromPos, trackerAnchorStartPos);
          nextTracker.hasAnyNode = true;
          if (isNodeNonEmpty(textNode)) nextTracker.hasNonEmptyNode = true;
          continue;
        }
        break;
      }

      const prevMetric = getCandidatePosMetrics(Math.max(searchFrom, lineStartPos - 1));
      const lineStartMetric = getCandidatePosMetrics(lineStartPos) ?? overflowMetric;
      const lineBoxBoundary =
        prevMetric && prevMetric.bottom < lineStartMetric.top + 2
          ? (prevMetric.bottom + lineStartMetric.top) / 2
          : lineStartMetric.top;

      // Record exact end position on the page we are leaving
      const leftTracker = ensurePageTracker(activePage);
      leftTracker.toPos = didSplit
        ? Math.max(leftTracker.toPos, lineStartPos)
        : lineStartPos;

      currentPage += 1;
      maxPageIndex = Math.max(maxPageIndex, currentPage);
      const nextStart = getPagePrintableStart(currentPage, metrics);
      const inlineGap = Math.max(4, nextStart - lineBoxBoundary);

      newSpecs.push({ kind: 'inline-widget', pos: lineStartPos, amount: inlineGap });
      decorations.push(
        Decoration.widget(lineStartPos, () => createSpacerElement(inlineGap, true), {
          side: -1,
          ignoreSelection: true,
        })
      );
      inlinePushInsideNode += inlineGap;
      didSplit = true;

      activePage = currentPage;
      const contTracker = ensurePageTracker(currentPage);
      contTracker.fromPos = Math.min(contTracker.fromPos, lineStartPos);
      contTracker.hasAnyNode = true;
      if (isNodeNonEmpty(textNode)) contTracker.hasNonEmptyNode = true;

      searchFrom = lineStartPos;
    }

    newPushTotal += inlinePushInsideNode;
    const finalEnd = getCandidatePosMetrics(contentEnd);
    const tailY = finalEnd ? finalEnd.bottom : candidateTop + blockHeight;
    while (tailY > getPagePrintableEnd(currentPage, metrics) + 2 && blockHeight > metrics.usableHeight) {
      currentPage += 1;
      maxPageIndex = Math.max(maxPageIndex, currentPage);
      const extraTracker = ensurePageTracker(currentPage);
      extraTracker.fromPos = Math.min(extraTracker.fromPos, blockPos);
      extraTracker.toPos = Math.max(extraTracker.toPos, trackerAnchorEndPos);
      extraTracker.hasAnyNode = true;
      if (isNodeNonEmpty(textNode)) extraTracker.hasNonEmptyNode = true;
      if (currentPage > 200) break;
    }

    const finalTracker = ensurePageTracker(activePage);
    finalTracker.toPos = Math.max(finalTracker.toPos, didSplit ? contentEnd : trackerAnchorEndPos);
    cursorMinY = Math.max(cursorMinY, tailY);
  };

  doc.forEach((node, offset) => {
    const nodePos = offset;
    const nodeEnd = offset + node.nodeSize;

    // 1. Explicit Manual Page Break Node
    if (node.type.name === 'pageBreak') {
      const prevTracker = ensurePageTracker(currentPage);
      prevTracker.trailingBreakPos = nodePos;
      currentPage += 1;
      maxPageIndex = Math.max(maxPageIndex, currentPage);
      const nextTracker = ensurePageTracker(currentPage);
      nextTracker.leadingBreakPos = nodePos;
      cursorMinY = Math.max(cursorMinY, getPagePrintableStart(currentPage, metrics));
      return;
    }

    const domNode = view.nodeDOM(nodePos);
    const el = domNode instanceof HTMLElement ? domNode : null;
    if (!el) return;

    // 2. Lists (<ul>, <ol>, taskList): paginate per <li>; push parent list for li #0 to avoid CSS margin collapse
    if (
      node.type.name === 'bulletList' ||
      node.type.name === 'orderedList' ||
      node.type.name === 'taskList'
    ) {
      const listRect = el.getBoundingClientRect();
      const listOldPush = sumOldPushAt(oldSpecs, nodePos, false);
      const listNaturalTop = (listRect.top - containerRect.top) / safeZoom - listOldPush;
      let listCandidateTop = listNaturalTop + newPushTotal;
      let listTopWidgetAmount = 0;

      if (listCandidateTop < cursorMinY - 1) {
        listTopWidgetAmount += cursorMinY - listCandidateTop;
        newPushTotal += listTopWidgetAmount;
        listCandidateTop = cursorMinY;
      }

      // Check whether the very first list item overflows the current page; if so, push the whole list
      if (node.childCount > 0) {
        const firstLiOffset = 0;
        const firstLiPos = nodePos + 1 + firstLiOffset;
        const firstLiDom = view.nodeDOM(firstLiPos);
        const firstLiEl = firstLiDom instanceof HTMLElement ? firstLiDom : null;
        if (firstLiEl) {
          const firstRect = firstLiEl.getBoundingClientRect();
          const firstOldPush = sumOldPushAt(oldSpecs, firstLiPos, true);
          const firstNaturalTop = (firstRect.top - containerRect.top) / safeZoom - firstOldPush;
          const firstHeight = firstRect.height / safeZoom;
          let firstCandidateTop = Math.max(cursorMinY, firstNaturalTop + newPushTotal);
          const pageStart = getPagePrintableStart(currentPage, metrics);
          const safeEnd = getPagePrintableEnd(currentPage, metrics) - 6;

          if (firstCandidateTop > pageStart + 2 && firstCandidateTop + firstHeight > safeEnd) {
            currentPage += 1;
            maxPageIndex = Math.max(maxPageIndex, currentPage);
            const nextStart = getPagePrintableStart(currentPage, metrics);
            const delta = Math.max(0, nextStart - firstCandidateTop);
            if (delta >= 1) {
              listTopWidgetAmount += delta;
              newPushTotal += delta;
              firstCandidateTop = nextStart;
              cursorMinY = Math.max(cursorMinY, nextStart);
            }
          }
        }
      }

      if (listTopWidgetAmount >= 1) {
        newSpecs.push({ kind: 'widget', pos: nodePos, amount: listTopWidgetAmount });
        decorations.push(
          Decoration.widget(nodePos, () => createSpacerElement(listTopWidgetAmount, false), {
            side: -1,
            ignoreSelection: true,
          })
        );
      }

      const startPageForList = currentPage;
      node.forEach((liNode, liOffset) => {
        const liPos = nodePos + 1 + liOffset;
        const liDom = view.nodeDOM(liPos);
        const liEl = liDom instanceof HTMLElement ? liDom : null;
        if (!liEl) return;

        const liRect = liEl.getBoundingClientRect();
        const liOldPush = sumOldPushAt(oldSpecs, liPos, true);
        const liNaturalTop = (liRect.top - containerRect.top) / safeZoom - liOldPush;
        const liHeight = liRect.height / safeZoom;
        let liCandidateTop = liNaturalTop + newPushTotal;

        if (liCandidateTop < cursorMinY - 1) {
          liCandidateTop = cursorMinY;
        }

        const safeEnd = getPagePrintableEnd(currentPage, metrics) - 6;
        const pageStart = getPagePrintableStart(currentPage, metrics);

        if (liOffset > 0 && liCandidateTop > pageStart + 2 && liCandidateTop + liHeight > safeEnd) {
          currentPage += 1;
          maxPageIndex = Math.max(maxPageIndex, currentPage);
          const nextStart = getPagePrintableStart(currentPage, metrics);
          const delta = Math.max(0, nextStart - liCandidateTop);
          if (delta >= 1) {
            newSpecs.push({ kind: 'li-margin', pos: liPos, amount: delta });
            decorations.push(
              Decoration.node(liPos, liPos + liNode.nodeSize, {
                style: `margin-top: ${Math.round(delta)}px !important;`,
              })
            );
            newPushTotal += delta;
            liCandidateTop = nextStart;
          }
        }

        const liEndY = liCandidateTop + liHeight;
        while (
          liEndY > getPagePrintableEnd(currentPage, metrics) + 2 &&
          liHeight > metrics.usableHeight
        ) {
          currentPage += 1;
          maxPageIndex = Math.max(maxPageIndex, currentPage);
          const overflowSpan = ensurePageTracker(currentPage);
          overflowSpan.fromPos = Math.min(overflowSpan.fromPos, liPos);
          overflowSpan.toPos = Math.max(overflowSpan.toPos, liPos + liNode.nodeSize);
          overflowSpan.hasAnyNode = true;
          overflowSpan.hasNonEmptyNode = true;
          if (currentPage > 200) break;
        }

        cursorMinY = Math.max(cursorMinY, liEndY);

        const t = ensurePageTracker(currentPage);
        t.fromPos = Math.min(
          t.fromPos,
          currentPage === startPageForList && liOffset === 0 ? nodePos : liPos
        );
        t.toPos = Math.max(
          t.toPos,
          currentPage === startPageForList ? nodeEnd : liPos + liNode.nodeSize
        );
        t.hasAnyNode = true;
        t.hasNonEmptyNode = true;
      });
      return;
    }

    // Standard block element measurement
    const rect = el.getBoundingClientRect();
    const oldPush = sumOldPushAt(oldSpecs, nodePos, false);
    const naturalTop = (rect.top - containerRect.top) / safeZoom - oldPush;
    const height = rect.height / safeZoom;
    let candidateTop = naturalTop + newPushTotal;

    // Push down to cursorMinY if preceded by a manual page break or tall previous page
    if (candidateTop < cursorMinY - 1) {
      const gap = cursorMinY - candidateTop;
      newSpecs.push({ kind: 'widget', pos: nodePos, amount: gap });
      decorations.push(
        Decoration.widget(nodePos, () => createSpacerElement(gap, false), {
          side: -1,
          ignoreSelection: true,
        })
      );
      newPushTotal += gap;
      candidateTop = cursorMinY;
    }

    const pageStart = getPagePrintableStart(currentPage, metrics);
    const safeEnd = getPagePrintableEnd(currentPage, metrics) - 6;

    // 3. Multi-page Tables: push small tables whole, split tall tables row-by-row
    if (node.type.name === 'table' && height > metrics.usableHeight && node.childCount > 1) {
      const startPageForTable = currentPage;
      node.forEach((rowNode, rowOffset) => {
        const rowPos = nodePos + 1 + rowOffset;
        const rowDom = view.nodeDOM(rowPos);
        const rowEl = rowDom instanceof HTMLElement ? rowDom : null;
        if (!rowEl) return;

        const rowRect = rowEl.getBoundingClientRect();
        const rowOldPush = sumOldPushAt(oldSpecs, rowPos, true);
        const rowNaturalTop = (rowRect.top - containerRect.top) / safeZoom - rowOldPush;
        const rowHeight = rowRect.height / safeZoom;
        let rowCandidateTop = Math.max(cursorMinY, rowNaturalTop + newPushTotal);

        const curPageStart = getPagePrintableStart(currentPage, metrics);
        const curSafeEnd = getPagePrintableEnd(currentPage, metrics) - 6;

        if (
          rowOffset > 0 &&
          rowCandidateTop > curPageStart + 2 &&
          rowCandidateTop + rowHeight > curSafeEnd
        ) {
          currentPage += 1;
          maxPageIndex = Math.max(maxPageIndex, currentPage);
          const nextStart = getPagePrintableStart(currentPage, metrics);
          const delta = Math.max(0, nextStart - rowCandidateTop);
          if (delta >= 1) {
            newSpecs.push({ kind: 'table-row-widget', pos: rowPos, amount: delta });
            decorations.push(
              Decoration.widget(rowPos, () => createTableSpacerRowElement(delta), {
                side: -1,
                ignoreSelection: true,
              })
            );
            newPushTotal += delta;
            rowCandidateTop = nextStart;
          }
        }

        const rowEndY = rowCandidateTop + rowHeight;
        while (
          rowEndY > getPagePrintableEnd(currentPage, metrics) + 2 &&
          rowHeight > metrics.usableHeight
        ) {
          currentPage += 1;
          maxPageIndex = Math.max(maxPageIndex, currentPage);
          if (currentPage > 200) break;
        }
        cursorMinY = Math.max(cursorMinY, rowEndY);

        const t = ensurePageTracker(currentPage);
        t.fromPos = Math.min(
          t.fromPos,
          currentPage === startPageForTable && rowOffset === 0 ? nodePos : rowPos
        );
        t.toPos = Math.max(
          t.toPos,
          currentPage === startPageForTable ? nodeEnd : rowPos + rowNode.nodeSize
        );
        t.hasAnyNode = true;
        t.hasNonEmptyNode = true;
      });
      return;
    }

    // 4. Multi-page Blockquotes: split child-by-child across pages when taller than one page
    if (node.type.name === 'blockquote' && height > metrics.usableHeight && node.childCount > 1) {
      const startPageForQuote = currentPage;
      node.forEach((childNode, childOffset) => {
        const childPos = nodePos + 1 + childOffset;
        const childDom = view.nodeDOM(childPos);
        const childEl = childDom instanceof HTMLElement ? childDom : null;
        if (!childEl) return;

        const childRect = childEl.getBoundingClientRect();
        const childOldPush = sumOldPushAt(oldSpecs, childPos, false);
        const childNaturalTop = (childRect.top - containerRect.top) / safeZoom - childOldPush;
        const childHeight = childRect.height / safeZoom;
        let childCandidateTop = Math.max(cursorMinY, childNaturalTop + newPushTotal);

        const curPageStart = getPagePrintableStart(currentPage, metrics);
        const curSafeEnd = getPagePrintableEnd(currentPage, metrics) - 6;

        if (childNode.type.name === 'paragraph' && childCandidateTop + childHeight > curSafeEnd && childNode.content.size > 0) {
          const avail = curSafeEnd - childCandidateTop;
          if (childHeight > metrics.usableHeight || (avail >= 42 && childHeight > avail)) {
            splitTextblockAcrossPages(
              childNode,
              childPos,
              childPos + childNode.nodeSize,
              childCandidateTop,
              childHeight,
              currentPage === startPageForQuote && childOffset === 0 ? nodePos : childPos,
              childPos + childNode.nodeSize
            );
            return;
          }
        }

        if (
          childOffset > 0 &&
          childCandidateTop > curPageStart + 2 &&
          childCandidateTop + childHeight > curSafeEnd
        ) {
          childCandidateTop = pushWholeBlock(childPos, childCandidateTop);
        }

        cursorMinY = Math.max(cursorMinY, childCandidateTop + childHeight);
        const t = ensurePageTracker(currentPage);
        t.fromPos = Math.min(
          t.fromPos,
          currentPage === startPageForQuote && childOffset === 0 ? nodePos : childPos
        );
        t.toPos = Math.max(
          t.toPos,
          currentPage === startPageForQuote ? nodeEnd : childPos + childNode.nodeSize
        );
        t.hasAnyNode = true;
        t.hasNonEmptyNode = true;
      });
      return;
    }

    // 5. Paragraph / CodeBlock splitting across pages if tall or >= 2 lines fit on current page
    if (
      (node.type.name === 'paragraph' || node.type.name === 'codeBlock') &&
      candidateTop + height > safeEnd &&
      node.content.size > 0
    ) {
      const availableOnPage = safeEnd - candidateTop;
      const shouldSplitInline =
        height > metrics.usableHeight || (availableOnPage >= 42 && height > availableOnPage);

      if (shouldSplitInline) {
        splitTextblockAcrossPages(
          node,
          nodePos,
          nodeEnd,
          candidateTop,
          height,
          nodePos,
          nodeEnd
        );
        return;
      }
    }

    // 6. Whole-block move to next page if block crosses bottom boundary and is not already at page top
    if (candidateTop > pageStart + 2 && candidateTop + height > safeEnd) {
      candidateTop = pushWholeBlock(nodePos, candidateTop);
    }

    // Account for blocks that are taller than a single page (e.g. oversized single row or container)
    const blockEndY = candidateTop + height;
    while (blockEndY > getPagePrintableEnd(currentPage, metrics) + 2 && height > metrics.usableHeight) {
      currentPage += 1;
      maxPageIndex = Math.max(maxPageIndex, currentPage);
      const tSpan = ensurePageTracker(currentPage);
      tSpan.fromPos = Math.min(tSpan.fromPos, nodePos);
      tSpan.toPos = Math.max(tSpan.toPos, nodeEnd);
      tSpan.hasAnyNode = true;
      if (isNodeNonEmpty(node)) tSpan.hasNonEmptyNode = true;
      if (currentPage > 200) break;
    }

    cursorMinY = Math.max(cursorMinY, blockEndY);

    const tracker = ensurePageTracker(currentPage);
    tracker.fromPos = Math.min(tracker.fromPos, nodePos);
    tracker.toPos = Math.max(tracker.toPos, nodeEnd);
    tracker.hasAnyNode = true;
    if (isNodeNonEmpty(node)) tracker.hasNonEmptyNode = true;
  });

  const pageCount = Math.max(1, maxPageIndex + 1);
  const pageSpans: PageSpanInfo[] = [];
  for (let p = 0; p < pageCount; p++) {
    const t = pageNodeTracker.get(p);
    pageSpans.push({
      pageNumber: p + 1,
      pageIndex: p,
      fromPos: t && t.fromPos !== Number.MAX_SAFE_INTEGER ? t.fromPos : doc.content.size,
      toPos: t && t.toPos >= 0 ? t.toPos : doc.content.size,
      hasOwnContent: Boolean(t?.hasAnyNode),
      isEmpty: !t?.hasNonEmptyNode,
      hasLeadingBreak: t?.leadingBreakPos !== null && t?.leadingBreakPos !== undefined,
      leadingBreakPos: t?.leadingBreakPos ?? null,
      trailingBreakPos: t?.trailingBreakPos ?? null,
    });
  }

  const changed = !specsAreEquivalent(oldSpecs, newSpecs);
  if (changed) {
    const nextDecos = DecorationSet.create(doc, decorations);
    const tr = view.state.tr
      .setMeta(paginationPluginKey, {
        decorations: nextDecos,
        specs: newSpecs,
      })
      .setMeta('addToHistory', false);
    view.dispatch(tr);
  }

  return { pageCount, pageSpans, changed };
}

/**
 * Inserts a new blank page after `afterPageIndex` (0-indexed) inside the single logical Tiptap doc,
 * places the cursor on the new page without scrolling the viewport backward, and returns the 1-indexed new page number.
 */
export function insertNewPageAfter(
  editor: Editor,
  afterPageIndex: number,
  pageSpans: PageSpanInfo[]
): number {
  const { state, view } = editor;
  const { doc, schema } = state;
  const clampedIdx = Math.max(0, Math.min(Math.max(0, pageSpans.length - 1), afterPageIndex));
  const targetSpan = pageSpans[clampedIdx];
  const isLastPage = clampedIdx >= pageSpans.length - 1;

  const pageBreakType = schema.nodes.pageBreak;
  const paragraphType = schema.nodes.paragraph;
  if (!pageBreakType || !paragraphType) {
    return clampedIdx + 1;
  }

  if (!targetSpan || isLastPage) {
    const endPos = doc.content.size;
    const tr = state.tr.insert(endPos, [pageBreakType.create(), paragraphType.create()]);
    const cursorPos = Math.max(1, tr.doc.content.size - 1);
    try {
      tr.setSelection(TextSelection.create(tr.doc, cursorPos));
    } catch {
      // ignore fallback selection
    }
    view.dispatch(tr);
    view.dom.focus({ preventScroll: true });
    return pageSpans.length + 1;
  }

  // Inserting between clampedIdx and clampedIdx + 1
  if (targetSpan.trailingBreakPos !== null) {
    const afterBreakPos = Math.min(doc.content.size, targetSpan.trailingBreakPos + 1);
    const tr = state.tr.insert(afterBreakPos, [paragraphType.create(), pageBreakType.create()]);
    const cursorPos = Math.min(tr.doc.content.size, afterBreakPos + 1);
    try {
      tr.setSelection(TextSelection.create(tr.doc, cursorPos));
    } catch {
      // ignore fallback selection
    }
    view.dispatch(tr);
    view.dom.focus({ preventScroll: true });
    return clampedIdx + 2;
  }

  // No explicit break yet at the end of clampedIdx: check if boundary is inside a block or between blocks
  const boundaryPos = Math.max(0, Math.min(doc.content.size, targetSpan.toPos));
  const resolved = doc.resolve(boundaryPos);
  if (resolved.depth === 0) {
    const tr = state.tr.insert(boundaryPos, [
      pageBreakType.create(),
      paragraphType.create(),
      pageBreakType.create(),
    ]);
    const cursorPos = Math.min(tr.doc.content.size, boundaryPos + 2);
    try {
      tr.setSelection(TextSelection.create(tr.doc, cursorPos));
    } catch {
      // ignore fallback selection
    }
    view.dispatch(tr);
    view.dom.focus({ preventScroll: true });
    return clampedIdx + 2;
  }

  // Boundary is inside a split block: split block cleanly first, then insert blank page between halves
  const splitTr = state.tr.split(boundaryPos);
  const mappedBreakPos = splitTr.mapping.map(boundaryPos);
  const $mapped = splitTr.doc.resolve(mappedBreakPos);
  const topBoundary = $mapped.depth > 0 ? $mapped.after(1) : mappedBreakPos;
  splitTr.insert(topBoundary, [
    pageBreakType.create(),
    paragraphType.create(),
    pageBreakType.create(),
  ]);
  const cursorTarget = Math.min(splitTr.doc.content.size, topBoundary + 2);
  try {
    splitTr.setSelection(TextSelection.create(splitTr.doc, cursorTarget));
  } catch {
    // ignore fallback selection
  }
  view.dispatch(splitTr);
  view.dom.focus({ preventScroll: true });
  return clampedIdx + 2;
}

/**
 * Deletes the page at `targetPageIndex` (0-indexed) in a single undoable ProseMirror transaction.
 */
export function deletePageAt(
  editor: Editor,
  targetPageIndex: number,
  pageSpans: PageSpanInfo[]
): void {
  if (pageSpans.length <= 1) {
    editor.commands.setContent({ type: 'doc', content: [{ type: 'paragraph' }] });
    editor.commands.setTextSelection(1);
    editor.view.dom.focus({ preventScroll: true });
    return;
  }

  const span = pageSpans[targetPageIndex];
  if (!span) return;

  const ranges: Array<{ from: number; to: number }> = [];

  if (span.hasOwnContent && span.fromPos < span.toPos) {
    ranges.push({ from: span.fromPos, to: span.toPos });
  }

  // Remove the break associated with this page (leading break if not first page, else trailing break)
  if (targetPageIndex > 0 && span.leadingBreakPos !== null) {
    ranges.push({ from: span.leadingBreakPos, to: span.leadingBreakPos + 1 });
  } else if (span.trailingBreakPos !== null) {
    ranges.push({ from: span.trailingBreakPos, to: span.trailingBreakPos + 1 });
  }

  if (ranges.length === 0) return;

  // Sort descending and merge overlapping ranges so deletion indices stay exact
  ranges.sort((a, b) => b.from - a.from);
  const tr = editor.state.tr;
  for (const r of ranges) {
    const safeFrom = Math.max(0, Math.min(tr.doc.content.size, r.from));
    const safeTo = Math.max(safeFrom, Math.min(tr.doc.content.size, r.to));
    if (safeTo > safeFrom) {
      tr.delete(safeFrom, safeTo);
    }
  }

  // Ensure document never ends up with zero blocks
  if (tr.doc.content.childCount === 0 && editor.state.schema.nodes.paragraph) {
    tr.insert(0, editor.state.schema.nodes.paragraph.create());
  }

  const nextCursor = Math.max(1, Math.min(tr.doc.content.size, span.fromPos));
  try {
    tr.setSelection(TextSelection.near(tr.doc.resolve(nextCursor)));
  } catch {
    // ignore if doc is minimal
  }
  editor.view.dispatch(tr);
  editor.view.dom.focus({ preventScroll: true });
}
