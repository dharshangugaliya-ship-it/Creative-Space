import {
  Extension,
  findParentNode,
  getNodeType,
  isList,
  Node,
  type CommandProps,
} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Fragment, Node as PMNode } from '@tiptap/pm/model';
import {
  AllSelection,
  Selection,
  TextSelection,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state';
import { canJoin } from '@tiptap/pm/transform';

/**
 * StarterKit configured so `listItem` can directly hold `heading` as well as `paragraph`,
 * preventing headings (H1/H2/H3) from losing their size and styling when turned into bullets/numbers.
 */
export const NotesStarterKit = StarterKit.extend({
  addExtensions() {
    const parentExtensions = (this.parent?.() ?? []) as Array<Extension | Node>;
    return parentExtensions.map((ext) =>
      ext.name === 'listItem'
        ? (ext as Node).extend({ content: '(paragraph | heading) block*' })
        : ext
    );
  },
});

export type TargetListName = 'bulletList' | 'orderedList';

export const MAX_INDENT_LEVEL = 8;
export const INDENT_STEP_REM = 2;

export function clampIndentLevel(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(MAX_INDENT_LEVEL, Math.round(num));
}

function parseIndentFromHtmlElement(element: HTMLElement): number {
  const attr = element.getAttribute('data-indent');
  if (attr !== null && attr !== '') {
    return clampIndentLevel(parseInt(attr, 10));
  }
  const ml = element.style?.marginLeft;
  if (!ml) return 0;
  const trimmed = ml.trim().toLowerCase();
  if (trimmed.endsWith('rem') || trimmed.endsWith('em')) {
    const val = parseFloat(trimmed);
    return Number.isFinite(val) ? clampIndentLevel(val / INDENT_STEP_REM) : 0;
  }
  if (trimmed.endsWith('px')) {
    const val = parseFloat(trimmed);
    return Number.isFinite(val) ? clampIndentLevel(val / 32) : 0;
  }
  if (trimmed.endsWith('pt')) {
    const val = parseFloat(trimmed);
    return Number.isFinite(val) ? clampIndentLevel(val / 24) : 0;
  }
  return 0;
}

export function getNodeIndentLevel(node: PMNode | null | undefined): number {
  if (!node) return 0;
  return clampIndentLevel(node.attrs?.indent);
}

interface VisualLineSpan {
  startPos: number;
  endPos: number;
  blockPos: number;
  blockNode: PMNode;
}

/**
 * Collects every visual line inside textblocks overlapping [from, to].
 * Lines inside a block are separated by hardBreak (<br>) nodes or '\n' characters.
 */
function collectSelectedLineSpans(doc: PMNode, from: number, to: number): VisualLineSpan[] {
  const spans: VisualLineSpan[] = [];
  const $from = doc.resolve(from);
  const $to = doc.resolve(to);
  const sameParent = $from.sameParent($to);

  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true;

    const blockStart = pos + 1;
    const blockEnd = pos + node.nodeSize - 1;
    const rawSegments: Array<{ startPos: number; endPos: number }> = [];

    let curSegStart = blockStart;
    let cursorPos = blockStart;

    node.content.forEach((child) => {
      if (child.type.name === 'hardBreak') {
        rawSegments.push({ startPos: curSegStart, endPos: cursorPos });
        cursorPos += child.nodeSize;
        curSegStart = cursorPos;
      } else if (child.isText && child.text) {
        let searchFrom = 0;
        while (searchFrom < child.text.length) {
          const nlIdx = child.text.indexOf('\n', searchFrom);
          if (nlIdx === -1) break;
          const nlPos = cursorPos + nlIdx;
          rawSegments.push({ startPos: curSegStart, endPos: nlPos });
          curSegStart = nlPos + 1;
          searchFrom = nlIdx + 1;
        }
        cursorPos += child.nodeSize;
      } else {
        cursorPos += child.nodeSize;
      }
    });
    rawSegments.push({ startPos: curSegStart, endPos: blockEnd });

    for (const seg of rawSegments) {
      if (from === to) {
        if (from >= seg.startPos && from <= seg.endPos) {
          spans.push({
            startPos: seg.startPos,
            endPos: seg.endPos,
            blockPos: pos,
            blockNode: node,
          });
        }
        continue;
      }

      // When selection ends at offset 0 of a different trailing block (e.g. triple-click),
      // do not include that untouched trailing block.
      if (!sameParent && $to.parentOffset === 0 && seg.startPos === to && from < to) {
        continue;
      }

      const overlaps =
        seg.startPos === seg.endPos
          ? from <= seg.startPos && to > seg.startPos
          : from < seg.endPos && to > seg.startPos;

      if (overlaps) {
        spans.push({
          startPos: seg.startPos,
          endPos: seg.endPos,
          blockPos: pos,
          blockNode: node,
        });
      }
    }

    return false;
  });

  return spans;
}

/**
 * Finds the start position of the visual line containing `pos` inside its parent textblock.
 */
function findCurrentLineStartPos(doc: PMNode, pos: number): {
  lineStartPos: number;
  lineEndPos: number;
  blockStartPos: number;
  blockPos: number;
  blockNode: PMNode;
} | null {
  const $pos = doc.resolve(pos);
  const parent = $pos.parent;
  if (!parent.isTextblock) return null;

  const blockStartPos = $pos.start();
  const blockPos = $pos.before();
  const blockEndPos = $pos.end();
  let curStart = blockStartPos;
  let cursor = blockStartPos;
  let foundStart = blockStartPos;
  let foundEnd = blockEndPos;
  let lockedStart = false;

  parent.content.forEach((child) => {
    if (child.type.name === 'hardBreak') {
      const brPos = cursor;
      if (!lockedStart && pos <= brPos) {
        foundStart = curStart;
        foundEnd = brPos;
        lockedStart = true;
      }
      cursor += child.nodeSize;
      curStart = cursor;
    } else if (child.isText && child.text) {
      let searchFrom = 0;
      while (searchFrom < child.text.length) {
        const nlIdx = child.text.indexOf('\n', searchFrom);
        if (nlIdx === -1) break;
        const nlPos = cursor + nlIdx;
        if (!lockedStart && pos <= nlPos) {
          foundStart = curStart;
          foundEnd = nlPos;
          lockedStart = true;
        }
        curStart = nlPos + 1;
        searchFrom = nlIdx + 1;
      }
      cursor += child.nodeSize;
    } else {
      cursor += child.nodeSize;
    }
  });

  if (!lockedStart) {
    foundStart = curStart;
    foundEnd = blockEndPos;
  }

  return {
    lineStartPos: foundStart,
    lineEndPos: foundEnd,
    blockStartPos,
    blockPos,
    blockNode: parent,
  };
}

function readCharsInBlockRange(doc: PMNode, from: number, to: number): string {
  if (to <= from) return '';
  let out = '';
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText || !node.text) return true;
    const startOffset = Math.max(0, from - pos);
    const endOffset = Math.min(node.text.length, to - pos);
    if (endOffset > startOffset) {
      out += node.text.slice(startOffset, endOffset);
    }
    return false;
  });
  return out;
}

function countLeadingTabChars(node: PMNode): number {
  let count = 0;
  let stopped = false;
  node.content.forEach((child) => {
    if (stopped) return;
    if (!child.isText || !child.text) {
      stopped = true;
      return;
    }
    for (let i = 0; i < child.text.length; i++) {
      if (child.text[i] === '\t') {
        count += 1;
      } else {
        stopped = true;
        break;
      }
    }
  });
  return count;
}

function nodeHasHardBreakOrNewline(node: PMNode): boolean {
  let found = false;
  node.content.forEach((child) => {
    if (found) return;
    if (child.type.name === 'hardBreak') {
      found = true;
    } else if (child.isText && child.text && child.text.includes('\n')) {
      found = true;
    }
  });
  return found;
}

function getTrailingIndentLength(text: string): number {
  if (!text) return 0;
  if (text.endsWith('\t')) return 1;
  let spaces = 0;
  for (let i = text.length - 1; i >= 0 && spaces < 4; i--) {
    const ch = text[i];
    if (ch === ' ' || ch === '\u00A0') {
      spaces += 1;
    } else {
      break;
    }
  }
  return spaces;
}

function getLeadingIndentLength(text: string): number {
  if (!text) return 0;
  if (text.startsWith('\t')) return 1;
  let spaces = 0;
  for (let i = 0; i < text.length && spaces < 4; i++) {
    const ch = text[i];
    if (ch === ' ' || ch === '\u00A0') {
      spaces += 1;
    } else {
      break;
    }
  }
  return spaces;
}

function isIndentableTopBlock(node: PMNode): boolean {
  return node.type.name === 'paragraph' || node.type.name === 'heading';
}

function isIndentableListItem(node: PMNode): boolean {
  return node.type.name === 'listItem' || node.type.name === 'taskItem';
}

/**
 * Collects unique block nodes (listItem/taskItem if inside a list, else paragraph/heading)
 * overlapped by [from, to], excluding an untouched trailing block at offset 0.
 */
function collectTouchedIndentTargets(
  doc: PMNode,
  from: number,
  to: number
): Array<{ pos: number; node: PMNode }> {
  const seen = new Set<number>();
  const targets: Array<{ pos: number; node: PMNode }> = [];
  const $from = doc.resolve(from);
  const $to = doc.resolve(to);
  const sameParent = $from.sameParent($to);

  if (from === to) {
    for (let d = $from.depth; d >= 1; d--) {
      const ancestor = $from.node(d);
      if (isIndentableListItem(ancestor)) {
        const pos = $from.before(d);
        if (!seen.has(pos)) {
          seen.add(pos);
          targets.push({ pos, node: ancestor });
        }
        return targets;
      }
    }
    if ($from.depth >= 1 && isIndentableTopBlock($from.parent)) {
      targets.push({ pos: $from.before(), node: $from.parent });
    }
    return targets;
  }

  doc.nodesBetween(from, to, (node, pos) => {
    if (isIndentableListItem(node)) {
      const itemStart = pos + 1;
      if (!sameParent && $to.parentOffset === 0 && to <= itemStart + 1 && from < to) {
        return false;
      }
      if (!seen.has(pos)) {
        seen.add(pos);
        targets.push({ pos, node });
      }
      // Continue into nested lists only if selection extends inside nested sublists
      return true;
    }

    if (isIndentableTopBlock(node)) {
      const blockStart = pos + 1;
      if (!sameParent && $to.parentOffset === 0 && blockStart === to && from < to) {
        return false;
      }
      // If inside a listItem/taskItem that was already added as a target, do not also indent the inner <p>
      const $nodePos = doc.resolve(pos);
      let insideListItem = false;
      for (let d = $nodePos.depth; d >= 1; d--) {
        if (isIndentableListItem($nodePos.node(d))) {
          insideListItem = true;
          break;
        }
      }
      if (!insideListItem && !seen.has(pos)) {
        seen.add(pos);
        targets.push({ pos, node });
      }
      return false;
    }

    return true;
  });

  // If both a parent listItem and its child listItem exist, only keep deepest leaf listItems
  // inside selection if selection started inside child, or keep direct listItems cleanly.
  return targets;
}

/**
 * Adjusts block-level `indent` attribute across touched list items or paragraphs/headings.
 */
export function adjustBlockIndentation(
  state: EditorState,
  delta: 1 | -1,
  dispatch?: (tr: Transaction) => void
): boolean {
  const { selection } = state;
  const targets = collectTouchedIndentTargets(state.doc, selection.from, selection.to);
  if (targets.length === 0) return false;

  // Check if any target can actually change (or normalize leading tabs on delta > 0)
  let willChange = false;
  for (const { node } of targets) {
    const curIndent = getNodeIndentLevel(node);
    const leadingTabs =
      delta > 0 && isIndentableTopBlock(node) ? countLeadingTabChars(node) : 0;
    const nextIndent = clampIndentLevel(curIndent + leadingTabs + delta);
    if (nextIndent !== curIndent || leadingTabs > 0) {
      willChange = true;
      break;
    }
  }

  if (!willChange) return false;

  if (dispatch) {
    const tr = state.tr;
    // Process in descending document order so leading-tab deletions never shift earlier targets
    const sorted = [...targets].sort((a, b) => b.pos - a.pos);
    for (const { pos, node } of sorted) {
      const curIndent = getNodeIndentLevel(node);
      const leadingTabs =
        delta > 0 && isIndentableTopBlock(node) ? countLeadingTabChars(node) : 0;
      const nextIndent = clampIndentLevel(curIndent + leadingTabs + delta);

      if (leadingTabs > 0) {
        tr.delete(pos + 1, pos + 1 + leadingTabs);
      }
      if (nextIndent !== curIndent) {
        tr.setNodeMarkup(pos, undefined, {
          ...node.attrs,
          indent: nextIndent,
        });
      }
    }
    dispatch(tr.scrollIntoView());
  }

  return true;
}

/**
 * Inserts Tab indentation:
 * - Collapsed at line start / leading whitespace of a non-hardBreak block: increases block `indent`
 *   so converting to a list later keeps the bullet marker aligned with the indented line.
 * - Non-empty selection spanning whole/multiple blocks (without intra-paragraph hardBreak selection):
 *   increases block `indent` across touched blocks.
 * - Mid-line collapsed cursor (or intra-paragraph hardBreak line): inserts '\t' at cursor/line starts.
 */
export function insertTabIndentation(
  state: EditorState,
  dispatch?: (tr: Transaction) => void
): boolean {
  const { selection } = state;
  const { from, to, empty, $from } = selection;

  if (empty) {
    if (!$from.parent.isTextblock) return false;

    const lineInfo = findCurrentLineStartPos(state.doc, from);
    if (lineInfo && isIndentableTopBlock(lineInfo.blockNode)) {
      const textBeforeCursor = readCharsInBlockRange(state.doc, lineInfo.lineStartPos, from);
      const isOnFirstLine = lineInfo.lineStartPos === lineInfo.blockStartPos;
      const hasHardBreaks = nodeHasHardBreakOrNewline(lineInfo.blockNode);

      // At start of paragraph (or in leading whitespace on a single-line paragraph):
      // use persistent block-level `indent` so bullets/lists respect it seamlessly.
      if (isOnFirstLine && !hasHardBreaks && /^[\t \u00A0]*$/.test(textBeforeCursor)) {
        return adjustBlockIndentation(state, 1, dispatch);
      }
    }

    // Mid-line tab or hardBreak sub-line: insert literal '\t' at cursor preserving active marks
    if (dispatch) {
      const tr = state.tr;
      const marks =
        state.storedMarks || ($from.parentOffset > 0 ? $from.marks() : state.storedMarks);
      tr.insertText('\t', from, to);
      if (marks && marks.length > 0) {
        tr.setStoredMarks(marks);
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  }

  // Non-empty selection: if every touched top-level block has NO hardBreak/newlines,
  // apply clean block-level `indent` across selected paragraphs/headings/listItems.
  const targets = collectTouchedIndentTargets(state.doc, from, to);
  const allSimpleBlocks =
    targets.length > 0 &&
    targets.every((t) => isIndentableListItem(t.node) || !nodeHasHardBreakOrNewline(t.node));

  if (allSimpleBlocks) {
    return adjustBlockIndentation(state, 1, dispatch);
  }

  const lines = collectSelectedLineSpans(state.doc, from, to);
  if (lines.length === 0) return false;

  if (dispatch) {
    const tr = state.tr;
    for (let i = lines.length - 1; i >= 0; i--) {
      const lineStart = lines[i].startPos;
      const $line = tr.doc.resolve(lineStart);
      const marks = $line.marks();
      tr.insertText('\t', lineStart, lineStart);
      if (marks && marks.length > 0) {
        for (const mark of marks) {
          tr.addMark(lineStart, lineStart + 1, mark);
        }
      }
    }
    const mappedFrom = tr.mapping.map(from, -1);
    const mappedTo = tr.mapping.map(to, 1);
    try {
      tr.setSelection(TextSelection.create(tr.doc, mappedFrom, mappedTo));
    } catch {
      // keep default mapped selection
    }
    dispatch(tr.scrollIntoView());
  }

  return true;
}

/**
 * Reverses indentation ('\t' / spaces before cursor or block-level `indent` attribute).
 * Returns true if any indentation was removed, false otherwise.
 */
export function reverseTabIndentation(
  state: EditorState,
  dispatch?: (tr: Transaction) => void
): boolean {
  const { selection } = state;
  const { from, to, empty } = selection;

  if (empty) {
    const lineInfo = findCurrentLineStartPos(state.doc, from);
    if (!lineInfo) return false;

    const { lineStartPos, lineEndPos } = lineInfo;
    const textBeforeCursor = readCharsInBlockRange(state.doc, lineStartPos, from);
    const trailingLen = getTrailingIndentLength(textBeforeCursor);

    // 1. If cursor is right after an inline '\t' or space indent, remove that first
    if (trailingLen > 0) {
      if (dispatch) {
        const tr = state.tr.delete(from - trailingLen, from);
        dispatch(tr.scrollIntoView());
      }
      return true;
    }

    // 2. If target block (or enclosing listItem/taskItem) has persistent `indent > 0`, decrement indent
    const indentTargets = collectTouchedIndentTargets(state.doc, from, from);
    if (indentTargets.some((t) => getNodeIndentLevel(t.node) > 0)) {
      return adjustBlockIndentation(state, -1, dispatch);
    }

    // 3. Fallback: remove leading '\t' or up to 4 spaces at start of the current line
    const lineText = readCharsInBlockRange(state.doc, lineStartPos, lineEndPos);
    const leadingLen = getLeadingIndentLength(lineText);
    if (leadingLen > 0) {
      if (dispatch) {
        const tr = state.tr.delete(lineStartPos, lineStartPos + leadingLen);
        dispatch(tr.scrollIntoView());
      }
      return true;
    }

    return false;
  }

  // Non-empty selection: remove leading inline '\t'/spaces if present, else decrement block indent
  const lines = collectSelectedLineSpans(state.doc, from, to);
  const deletions: Array<{ delFrom: number; delTo: number }> = [];
  for (const line of lines) {
    const leadingText = readCharsInBlockRange(
      state.doc,
      line.startPos,
      Math.min(line.endPos, line.startPos + 4)
    );
    const len = getLeadingIndentLength(leadingText);
    if (len > 0) {
      deletions.push({ delFrom: line.startPos, delTo: line.startPos + len });
    }
  }

  if (deletions.length > 0) {
    if (dispatch) {
      const tr = state.tr;
      for (let i = deletions.length - 1; i >= 0; i--) {
        tr.delete(deletions[i].delFrom, deletions[i].delTo);
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  }

  return adjustBlockIndentation(state, -1, dispatch);
}

/**
 * Splits any paragraph or heading overlapping [from, to] that contains hardBreak (<br>)
 * nodes or '\n' characters into individual block nodes, preserving all inline marks,
 * block attributes (including indent and textAlign), and mapping selection onto ONLY touched line(s).
 */
export function splitHardBreaksInSelection(
  tr: Transaction,
  origFrom: number,
  origTo: number
): { from: number; to: number } {
  const schema = tr.doc.type.schema;
  const paragraphType = schema.nodes.paragraph;
  if (!paragraphType) return { from: origFrom, to: origTo };

  let selFrom = origFrom;
  let selTo = origTo;

  const blocksToSplit: Array<{ pos: number; node: PMNode }> = [];
  tr.doc.nodesBetween(origFrom, origTo, (node, pos) => {
    if (node.type.name !== 'paragraph' && node.type.name !== 'heading') {
      return true;
    }

    if (nodeHasHardBreakOrNewline(node)) {
      blocksToSplit.push({ pos, node });
    }
    return false;
  });

  if (blocksToSplit.length === 0) {
    return { from: selFrom, to: selTo };
  }

  for (let i = blocksToSplit.length - 1; i >= 0; i--) {
    const { pos, node } = blocksToSplit[i];
    const blockStart = pos + 1;
    const blockEnd = pos + node.nodeSize - 1;

    interface Segment {
      relStart: number;
      relEnd: number;
      fragment: Fragment;
    }

    const segments: Segment[] = [];
    let segRelStart = 0;
    let relCursor = 0;
    const extraLineParts: Array<{ relStart: number; relEnd: number }> = [];

    node.content.forEach((child) => {
      if (child.type.name === 'hardBreak') {
        extraLineParts.push({ relStart: segRelStart, relEnd: relCursor });
        relCursor += child.nodeSize;
        segRelStart = relCursor;
      } else if (child.isText && child.text && child.text.includes('\n')) {
        let textIdx = 0;
        while (textIdx < child.text.length) {
          const nlIdx = child.text.indexOf('\n', textIdx);
          if (nlIdx === -1) break;
          extraLineParts.push({ relStart: segRelStart, relEnd: relCursor + nlIdx });
          segRelStart = relCursor + nlIdx + 1;
          textIdx = nlIdx + 1;
        }
        relCursor += child.nodeSize;
      } else {
        relCursor += child.nodeSize;
      }
    });
    extraLineParts.push({ relStart: segRelStart, relEnd: node.content.size });

    for (const part of extraLineParts) {
      const frag =
        part.relEnd > part.relStart
          ? node.content.cut(part.relStart, part.relEnd)
          : Fragment.empty;
      segments.push({
        relStart: part.relStart,
        relEnd: part.relEnd,
        fragment: frag,
      });
    }

    if (segments.length <= 1) continue;

    const blockLocalFrom = Math.max(0, Math.min(node.content.size, selFrom - blockStart));
    const blockLocalTo = Math.max(0, Math.min(node.content.size, selTo - blockStart));
    const isCollapsedInBlock = selFrom === selTo && selFrom >= blockStart && selFrom <= blockEnd;

    let firstTouched = -1;
    let lastTouched = -1;

    segments.forEach((seg, idx) => {
      if (isCollapsedInBlock) {
        if (blockLocalFrom >= seg.relStart && blockLocalFrom <= seg.relEnd) {
          if (firstTouched === -1) {
            firstTouched = idx;
            lastTouched = idx;
          }
        }
      } else {
        const startsInOrBefore = selFrom <= blockStart + seg.relEnd;
        const endsInOrAfter = selTo >= blockStart + seg.relStart;
        const touchesSegment =
          seg.relStart === seg.relEnd
            ? startsInOrBefore &&
              endsInOrAfter &&
              (selFrom < blockStart + seg.relStart || selTo > blockStart + seg.relStart)
            : selFrom < blockStart + seg.relEnd && selTo > blockStart + seg.relStart;

        if (touchesSegment) {
          if (firstTouched === -1) firstTouched = idx;
          lastTouched = idx;
        }
      }
    });

    const newNodes = segments.map((seg) => node.type.create(node.attrs, seg.fragment));

    let offsetInReplacement = 0;
    const segDocBounds: Array<{ contentStart: number; contentEnd: number }> = [];
    for (const created of newNodes) {
      const cStart = pos + offsetInReplacement + 1;
      const cEnd = cStart + created.content.size;
      segDocBounds.push({ contentStart: cStart, contentEnd: cEnd });
      offsetInReplacement += created.nodeSize;
    }

    const oldNodeSize = node.nodeSize;
    const newFrag = Fragment.from(newNodes);
    const sizeDelta = newFrag.size - oldNodeSize;

    tr.replaceWith(pos, pos + oldNodeSize, newFrag);

    if (selFrom > blockEnd) {
      selFrom += sizeDelta;
    } else if (selFrom >= blockStart && firstTouched !== -1) {
      const seg = segments[firstTouched];
      const relOffset = Math.max(0, Math.min(seg.relEnd - seg.relStart, blockLocalFrom - seg.relStart));
      selFrom = segDocBounds[firstTouched].contentStart + relOffset;
    }

    if (selTo > blockEnd) {
      selTo += sizeDelta;
    } else if (selTo >= blockStart && lastTouched !== -1) {
      const seg = segments[lastTouched];
      const relOffset = Math.max(0, Math.min(seg.relEnd - seg.relStart, blockLocalTo - seg.relStart));
      selTo = segDocBounds[lastTouched].contentStart + relOffset;
    }
  }

  return {
    from: Math.max(0, Math.min(tr.doc.content.size, selFrom)),
    to: Math.max(0, Math.min(tr.doc.content.size, selTo)),
  };
}

function areListTypesCompatibleForJoin(typeA: unknown, typeB: unknown): boolean {
  const normA = !typeA || typeA === '1' ? null : typeA;
  const normB = !typeB || typeB === '1' ? null : typeB;
  return normA === normB;
}

function joinListBackwardsInTr(tr: Transaction, listTypeName: TargetListName): void {
  const listType = getNodeType(listTypeName, tr.doc.type.schema);
  const list = findParentNode((node) => node.type === listType)(tr.selection);
  if (!list) return;
  const before = tr.doc.resolve(Math.max(0, list.pos - 1)).before(list.depth);
  if (before === undefined) return;
  const nodeBefore = tr.doc.nodeAt(before);
  if (
    list.node.type === nodeBefore?.type &&
    canJoin(tr.doc, list.pos) &&
    areListTypesCompatibleForJoin(list.node.attrs.type, nodeBefore?.attrs.type)
  ) {
    tr.join(list.pos);
  }
}

function joinListForwardsInTr(tr: Transaction, listTypeName: TargetListName): void {
  const listType = getNodeType(listTypeName, tr.doc.type.schema);
  const list = findParentNode((node) => node.type === listType)(tr.selection);
  if (!list) return;
  const after = tr.doc.resolve(list.start).after(list.depth);
  if (after === undefined) return;
  const nodeAfter = tr.doc.nodeAt(after);
  if (
    list.node.type === nodeAfter?.type &&
    canJoin(tr.doc, after) &&
    areListTypesCompatibleForJoin(list.node.attrs.type, nodeAfter?.attrs.type)
  ) {
    tr.join(after);
  }
}

/**
 * Counts how many listItem/taskItem wrappers enclose $pos and returns their summed indent.
 */
function getAncestorListInfo(doc: PMNode, pos: number): {
  itemNestDepth: number;
  summedIndent: number;
  deepestItemPos: number | null;
  deepestItemNode: PMNode | null;
  enclosingParentItemIndent: number;
} {
  const $pos = doc.resolve(pos);
  let itemNestDepth = 0;
  let summedIndent = 0;
  let deepestItemPos: number | null = null;
  let deepestItemNode: PMNode | null = null;
  let enclosingParentItemIndent = 0;

  for (let d = 1; d <= $pos.depth; d++) {
    const n = $pos.node(d);
    if (isIndentableListItem(n)) {
      if (deepestItemNode !== null) {
        enclosingParentItemIndent += getNodeIndentLevel(deepestItemNode);
      }
      itemNestDepth += 1;
      summedIndent += getNodeIndentLevel(n);
      deepestItemPos = $pos.before(d);
      deepestItemNode = n;
    }
  }

  return {
    itemNestDepth,
    summedIndent,
    deepestItemPos,
    deepestItemNode,
    enclosingParentItemIndent,
  };
}

/**
 * Toggles a bulletList or orderedList strictly on the current paragraph or selected lines/blocks,
 * preserving paragraph/list indentation across normal text <-> bullets <-> numbered lists,
 * never converting the entire document, and cleanly restoring normal paragraphs when toggled off.
 */
export function toggleTargetedList(
  props: CommandProps,
  listTypeName: TargetListName
): boolean {
  const { editor, state, chain, commands } = props;
  const { extensionManager } = editor;
  const { extensions, splittableMarks } = extensionManager;
  const { selection } = state;
  const listType = getNodeType(listTypeName, state.schema);
  const itemType = getNodeType('listItem', state.schema);
  const paragraphType = getNodeType('paragraph', state.schema);
  const headingType = state.schema.nodes.heading;
  const listItemAllowsHeading = Boolean(
    headingType && itemType.contentMatch.matchType(headingType)
  );
  const preservedStoredMarks =
    state.storedMarks ||
    (selection.empty && selection.$to.parentOffset > 0 ? selection.$from.marks() : null);

  const restorePreservedMarks = (tr: Transaction) => {
    if (tr.selection.empty && preservedStoredMarks && preservedStoredMarks.length > 0) {
      const validMarks = preservedStoredMarks.filter((mark) => splittableMarks.includes(mark.type.name));
      if (validMarks.length > 0) {
        tr.setStoredMarks(validMarks);
      }
    }
  };

  const range = selection.$from.blockRange(selection.$to);
  if (!range) return false;

  const parentList = findParentNode((node) => isList(node.type.name, extensions))(selection);
  const isAllSelection =
    selection instanceof AllSelection ||
    (selection.from === 0 && selection.to === state.doc.content.size);
  const topLevelNodes = state.doc.content.content;
  const soleTopLevelNode = topLevelNodes.length === 1 ? topLevelNodes[0] : null;
  const allSelectionList =
    isAllSelection && soleTopLevelNode && isList(soleTopLevelNode.type.name, extensions)
      ? { node: soleTopLevelNode, pos: 0, depth: 0 }
      : null;
  const currentList = parentList ?? allSelectionList;
  const isInsideExistingList =
    !!parentList && range.depth >= 1 && range.depth - parentList.depth <= 1;
  const hasWholeDocSelectedList = !!allSelectionList;

  // Case 1: Already inside a list -> either toggle OFF (back to normal paragraphs) or switch list type
  if ((isInsideExistingList || hasWholeDocSelectedList) && currentList) {
    if (currentList.node.type === listType) {
      // Toggling OFF -> lift back to normal blocks, transferring item/ancestor indent onto the lifted block(s)
      const nestInfo = getAncestorListInfo(state.doc, selection.from);
      const liftSteps = Math.max(1, nestInfo.itemNestDepth);

      const c = chain();
      if (isAllSelection && hasWholeDocSelectedList) {
        c.command(({ tr }) => {
          const list = tr.doc.firstChild;
          if (!list) return false;
          const $start = tr.doc.resolve(1);
          const $end = tr.doc.resolve(list.nodeSize - 1);
          tr.setSelection(TextSelection.between($start, $end));
          return true;
        });
      }

      // Copy each touched listItem's effective indent onto its inner paragraph/heading BEFORE lifting
      c.command(({ tr }) => {
        const curSel = tr.selection;
        const touchedItems: Array<{ itemPos: number; itemNode: PMNode; effectiveIndent: number }> = [];
        const seenItems = new Set<number>();

        tr.doc.nodesBetween(curSel.from, curSel.to, (node, pos) => {
          if (isIndentableListItem(node)) {
            if (!seenItems.has(pos)) {
              const info = getAncestorListInfo(tr.doc, pos + 1);
              const extraNest = Math.max(0, info.itemNestDepth - 1);
              const effectiveIndent = clampIndentLevel(
                info.enclosingParentItemIndent + getNodeIndentLevel(node) + extraNest
              );
              seenItems.add(pos);
              touchedItems.push({ itemPos: pos, itemNode: node, effectiveIndent });
            }
            return true;
          }
          return true;
        });

        for (const { itemPos, itemNode, effectiveIndent } of touchedItems) {
          if (effectiveIndent <= 0) continue;
          let childOffset = itemPos + 1;
          itemNode.content.forEach((child) => {
            if (isIndentableTopBlock(child)) {
              tr.setNodeMarkup(childOffset, undefined, {
                ...child.attrs,
                indent: effectiveIndent,
              });
            }
            childOffset += child.nodeSize;
          });
          tr.setNodeMarkup(itemPos, undefined, {
            ...itemNode.attrs,
            indent: 0,
          });
        }
        return true;
      });

      for (let step = 0; step < liftSteps; step++) {
        c.liftListItem(itemType);
      }

      c.command(({ tr }) => {
        restorePreservedMarks(tr);
        return true;
      });

      return c.run();
    }

    // Switching list type (e.g. bulletList <-> orderedList or taskList -> bulletList):
    // Preserve every item's `indent` attribute and active empty-line marks explicitly across the switch!
    const snapshotIndents: number[] = [];
    currentList.node.forEach((itemNode) => {
      snapshotIndents.push(getNodeIndentLevel(itemNode));
    });

    return chain()
      .command(({ commands: innerCommands }) =>
        innerCommands.toggleList(listTypeName, 'listItem', true)
      )
      .command(({ tr }) => {
        const switchedList = findParentNode((n) => n.type === listType)(tr.selection);
        if (switchedList) {
          let idx = 0;
          let childPos = switchedList.pos + 1;
          switchedList.node.forEach((itemNode) => {
            const savedIndent = snapshotIndents[idx] ?? 0;
            if (savedIndent > 0 && getNodeIndentLevel(itemNode) !== savedIndent) {
              tr.setNodeMarkup(childPos, undefined, {
                ...itemNode.attrs,
                indent: savedIndent,
              });
            }
            idx += 1;
            childPos += itemNode.nodeSize;
          });
        }
        restorePreservedMarks(tr);
        return true;
      })
      .run();
  }

  // Case 2: Selection is outside a list (or spans mixed blocks) -> wrap ONLY targeted lines/blocks
  return chain()
    .command(({ tr, state: curState }) => {
      const { from, to } = curState.selection;
      const marks =
        curState.storedMarks ||
        (curState.selection.$to.parentOffset > 0 ? curState.selection.$from.marks() : null);

      const splitResult = splitHardBreaksInSelection(tr, from, to);

      try {
        tr.setSelection(TextSelection.create(tr.doc, splitResult.from, splitResult.to));
      } catch {
        // ignore if doc boundary
      }

      // Convert overlapping codeBlocks cleanly into paragraphs
      const codeBlocks: Array<{ pos: number; node: PMNode }> = [];
      tr.doc.nodesBetween(tr.selection.from, tr.selection.to, (node, pos) => {
        if (node.type.name === 'codeBlock') {
          codeBlocks.push({ pos, node });
          return false;
        }
        return true;
      });
      for (let i = codeBlocks.length - 1; i >= 0; i--) {
        const { pos, node } = codeBlocks[i];
        const lines = node.textContent.split('\n');
        const paraNodes = lines.map((line) =>
          paragraphType.create(null, line ? tr.doc.type.schema.text(line) : null)
        );
        const oldEnd = pos + node.nodeSize;
        const frag = Fragment.from(paraNodes);
        const curSelFrom = tr.selection.from;
        const curSelTo = tr.selection.to;
        const sizeDelta = frag.size - node.nodeSize;
        tr.replaceWith(pos, oldEnd, frag);

        const nextFrom =
          curSelFrom > oldEnd
            ? curSelFrom + sizeDelta
            : curSelFrom >= pos
            ? Math.max(pos + 1, Math.min(pos + frag.size - 1, curSelFrom))
            : curSelFrom;
        const nextTo =
          curSelTo > oldEnd
            ? curSelTo + sizeDelta
            : curSelTo >= pos
            ? Math.max(nextFrom, Math.min(pos + frag.size - 1, curSelTo))
            : curSelTo;

        try {
          tr.setSelection(TextSelection.create(tr.doc, nextFrom, nextTo));
        } catch {
          // ignore
        }
      }

      // Normalize leading '\t' characters into persistent `indent` and convert headings -> paragraphs
      // in descending position order so deletions don't shift earlier block positions.
      const selRange = tr.selection.$from.blockRange(tr.selection.$to);
      if (selRange) {
        const blocksToPrep: Array<{ pos: number; node: PMNode }> = [];
        tr.doc.nodesBetween(selRange.start, selRange.end, (node, pos) => {
          if (isIndentableTopBlock(node)) {
            blocksToPrep.push({ pos, node });
            return false;
          }
          return true;
        });

        for (let i = blocksToPrep.length - 1; i >= 0; i--) {
          const { pos, node } = blocksToPrep[i];
          const existingIndent = getNodeIndentLevel(node);
          const leadingTabs = countLeadingTabChars(node);
          const effectiveIndent = clampIndentLevel(existingIndent + leadingTabs);

          if (leadingTabs > 0) {
            tr.delete(pos + 1, pos + 1 + leadingTabs);
          }

          if (node.type.name === 'heading' && !listItemAllowsHeading) {
            // Fallback when schema's listItem only permits paragraph: preserve visual font size and weight
            const level = Number(node.attrs?.level || 1);
            const fallbackFontSize = level === 1 ? '30px' : level === 2 ? '22px' : '18px';
            const textStyleType = tr.doc.type.schema.marks.textStyle;
            const boldType = tr.doc.type.schema.marks.bold;
            const blockStart = pos + 1;
            const blockEnd = blockStart + node.content.size;
            if (textStyleType && blockEnd > blockStart) {
              tr.addMark(blockStart, blockEnd, textStyleType.create({ fontSize: fallbackFontSize }));
            }
            if (boldType && blockEnd > blockStart) {
              tr.addMark(blockStart, blockEnd, boldType.create());
            }
            const preservedAttrs: Record<string, unknown> = { indent: effectiveIndent };
            if (node.attrs && typeof node.attrs.textAlign === 'string') {
              preservedAttrs.textAlign = node.attrs.textAlign;
            }
            tr.setNodeMarkup(pos, paragraphType, preservedAttrs);
          } else if (effectiveIndent !== existingIndent) {
            tr.setNodeMarkup(pos, undefined, {
              ...node.attrs,
              indent: effectiveIndent,
            });
          }
        }
      }

      if (marks && marks.length > 0) {
        const filteredMarks = marks.filter((mark) => splittableMarks.includes(mark.type.name));
        if (filteredMarks.length > 0) {
          tr.ensureMarks(filteredMarks);
        }
      }

      return true;
    })
    .command(({ can, commands: innerCommands }) => {
      if (can().wrapInList(listTypeName)) return true;
      return innerCommands.clearNodes();
    })
    .wrapInList(listTypeName)
    .command(({ tr }) => {
      // Transfer `indent` from each wrapped <p>/<h1..6> up onto its owning <listItem>
      // so the bullet/number marker and text move together seamlessly!
      const selRange = tr.selection.$from.blockRange(tr.selection.$to);
      if (selRange) {
        const itemsToFix: Array<{ itemPos: number; itemNode: PMNode }> = [];
        tr.doc.nodesBetween(selRange.start, selRange.end, (node, pos) => {
          if (node.type.name === 'listItem') {
            itemsToFix.push({ itemPos: pos, itemNode: node });
            return true;
          }
          return true;
        });

        for (const { itemPos, itemNode } of itemsToFix) {
          let maxChildIndent = 0;
          let childOffset = itemPos + 1;
          itemNode.content.forEach((child) => {
            if (isIndentableTopBlock(child)) {
              const cIndent = getNodeIndentLevel(child);
              if (cIndent > 0) {
                maxChildIndent = Math.max(maxChildIndent, cIndent);
                tr.setNodeMarkup(childOffset, undefined, {
                  ...child.attrs,
                  indent: 0,
                });
              }
            }
            childOffset += child.nodeSize;
          });

          if (maxChildIndent > 0) {
            tr.setNodeMarkup(itemPos, undefined, {
              ...itemNode.attrs,
              indent: clampIndentLevel(getNodeIndentLevel(itemNode) + maxChildIndent),
            });
          }
        }
      }

      joinListBackwardsInTr(tr, listTypeName);
      joinListForwardsInTr(tr, listTypeName);
      restorePreservedMarks(tr);
      return true;
    })
    .run();
}

const NotesListCommandsExtension = Extension.create({
  name: 'notesListCommands',
  // Lower priority places this extension AFTER bulletList/orderedList (priority 100) in
  // ExtensionManager.extensions so our targeted commands win in ExtensionManager.commands.reduce().
  priority: 50,

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading', 'listItem', 'taskItem'],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => parseIndentFromHtmlElement(element),
            renderHTML: (attributes) => {
              const indent = clampIndentLevel(attributes.indent);
              if (indent <= 0) return {};
              return {
                'data-indent': String(indent),
                style: `margin-left: ${indent * INDENT_STEP_REM}rem`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      toggleBulletList:
        () =>
        (props) =>
          toggleTargetedList(props, 'bulletList'),
      toggleOrderedList:
        () =>
        (props) =>
          toggleTargetedList(props, 'orderedList'),
    };
  },
});

/**
 * Finds the listItem immediately preceding the active listItem at depth `d`, if any.
 */
function findPreviousSiblingListItemIndent(doc: PMNode, pos: number, itemTypeName: string): number {
  const $pos = doc.resolve(pos);
  for (let d = $pos.depth; d >= 1; d--) {
    if ($pos.node(d).type.name === itemTypeName) {
      const idxInParent = $pos.index(d - 1);
      if (idxInParent > 0) {
        const prevSibling = $pos.node(d - 1).child(idxInParent - 1);
        return getNodeIndentLevel(prevSibling);
      }
      return 0;
    }
  }
  return 0;
}

/**
 * Tiptap extension providing:
 * 1. Persistent `indent` attribute on paragraphs, headings, and list items.
 * 2. Scoped Tab / Shift+Tab indentation inside the editor (without affecting navigation outside).
 * 3. Targeted, indent- and formatting-preserving bullet and numbered list toggling.
 */
export const NotesEditorBehaviorExtension = Extension.create({
  name: 'notesEditorBehavior',
  // Higher priority lets Tab / Shift-Tab / Backspace / list shortcuts run BEFORE ListKeymap (priority 100).
  priority: 1000,

  addExtensions() {
    return [NotesListCommandsExtension];
  },

  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        const { state, view } = editor;
        const { selection } = state;
        const { $from, $to } = selection;

        // 1. Inside a table -> keep standard cell navigation
        if (editor.isActive('table')) {
          editor.commands.goToNextCell();
          return true;
        }

        // 2. Inside a taskItem -> sink if possible, else indent taskItem together with checkbox
        const inTaskItem =
          Boolean(findParentNode((n) => n.type.name === 'taskItem')(selection)) &&
          Boolean(findParentNode((n) => n.type.name === 'taskItem')(Selection.near($to)));

        if (editor.isActive('taskItem') || inTaskItem) {
          const item = findParentNode((n) => n.type.name === 'taskItem')(selection);
          const childIndent = getNodeIndentLevel(item?.node);
          const prevIndent = item
            ? findPreviousSiblingListItemIndent(state.doc, $from.pos, 'taskItem')
            : 0;
          if (editor.commands.sinkListItem('taskItem')) {
            const nextChildIndent = Math.max(0, childIndent - prevIndent);
            const sunk = findParentNode((n) => n.type.name === 'taskItem')(editor.state.selection);
            if (sunk && getNodeIndentLevel(sunk.node) !== nextChildIndent) {
              view.dispatch(
                editor.state.tr.setNodeMarkup(sunk.pos, undefined, {
                  ...sunk.node.attrs,
                  indent: nextChildIndent,
                })
              );
            }
            return true;
          }
          adjustBlockIndentation(editor.state, 1, view.dispatch);
          return true;
        }

        // 3. Inside a listItem -> sink into nested sub-list if possible,
        //    or increase listItem.attrs.indent so bullet marker + text move together!
        const inListItem =
          Boolean(findParentNode((n) => n.type.name === 'listItem')(selection)) &&
          Boolean(findParentNode((n) => n.type.name === 'listItem')(Selection.near($to)));

        if (editor.isActive('listItem') || inListItem) {
          const item = findParentNode((n) => n.type.name === 'listItem')(selection);
          const childIndent = getNodeIndentLevel(item?.node);
          const prevIndent = item
            ? findPreviousSiblingListItemIndent(state.doc, $from.pos, 'listItem')
            : 0;
          if (editor.commands.sinkListItem('listItem')) {
            const nextChildIndent = Math.max(0, childIndent - prevIndent);
            const sunk = findParentNode((n) => n.type.name === 'listItem')(editor.state.selection);
            if (sunk && getNodeIndentLevel(sunk.node) !== nextChildIndent) {
              view.dispatch(
                editor.state.tr.setNodeMarkup(sunk.pos, undefined, {
                  ...sunk.node.attrs,
                  indent: nextChildIndent,
                })
              );
            }
            return true;
          }
          adjustBlockIndentation(editor.state, 1, view.dispatch);
          return true;
        }

        // 4. Normal paragraph / heading / blockquote / codeBlock -> indent block or insert tab at cursor
        return insertTabIndentation(state, view.dispatch);
      },

      'Shift-Tab': ({ editor }) => {
        const { state, view } = editor;
        const { selection } = state;

        // 1. Inside a table -> move to previous cell
        if (editor.isActive('table')) {
          editor.commands.goToPreviousCell();
          return true;
        }

        // 2. Inside a taskItem -> decrease taskItem indent first, else lift out one level
        if (editor.isActive('taskItem')) {
          if (reverseTabIndentation(state, view.dispatch)) return true;
          const nestInfo = getAncestorListInfo(state.doc, selection.from);
          const inheritedIndent = nestInfo.enclosingParentItemIndent;
          if (editor.commands.liftListItem('taskItem') && inheritedIndent > 0) {
            const liftedItem = findParentNode((n) => n.type.name === 'taskItem')(
              editor.state.selection
            );
            if (liftedItem) {
              view.dispatch(
                editor.state.tr.setNodeMarkup(liftedItem.pos, undefined, {
                  ...liftedItem.node.attrs,
                  indent: clampIndentLevel(
                    getNodeIndentLevel(liftedItem.node) + inheritedIndent
                  ),
                })
              );
            }
          }
          return true;
        }

        // 3. Inside a listItem:
        //    - If listItem itself has indent > 0 (or inline tab), reverse that first (bullet + text move left together).
        //    - Else if nested inside a parent listItem, lift up one level (inheriting parent item's indent).
        //    - Else if top-level at indent 0, lift out to normal paragraph.
        if (editor.isActive('listItem')) {
          if (reverseTabIndentation(state, view.dispatch)) return true;
          const nestInfo = getAncestorListInfo(state.doc, selection.from);
          const inheritedIndent = nestInfo.enclosingParentItemIndent;
          if (editor.commands.liftListItem('listItem') && inheritedIndent > 0) {
            const liftedItem = findParentNode((n) => n.type.name === 'listItem')(
              editor.state.selection
            );
            if (liftedItem) {
              view.dispatch(
                editor.state.tr.setNodeMarkup(liftedItem.pos, undefined, {
                  ...liftedItem.node.attrs,
                  indent: clampIndentLevel(
                    getNodeIndentLevel(liftedItem.node) + inheritedIndent
                  ),
                })
              );
            }
          }
          return true;
        }

        // 4. Normal paragraph / heading / blockquote / codeBlock -> reverse indentation cleanly
        reverseTabIndentation(state, view.dispatch);
        return true;
      },

      Backspace: ({ editor }) => {
        const { state, view } = editor;
        const { selection } = state;
        const { empty, $from } = selection;
        if (!empty || $from.parentOffset !== 0) return false;
        if (editor.isActive('listItem') || editor.isActive('taskItem') || editor.isActive('table')) {
          return false;
        }
        if (isIndentableTopBlock($from.parent) && getNodeIndentLevel($from.parent) > 0) {
          return adjustBlockIndentation(state, -1, view.dispatch);
        }
        return false;
      },

      'Mod-Shift-8': ({ editor }) => editor.commands.toggleBulletList(),
      'Mod-Shift-7': ({ editor }) => editor.commands.toggleOrderedList(),
    };
  },
});

export function createReplaceAllTransaction(
  state: EditorState,
  findQuery: string,
  replaceText: string
): { tr: Transaction; count: number } | null {
  if (!findQuery) return null;
  const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, 'gi');
  const tr = state.tr;
  let count = 0;

  const replacements: Array<{ from: number; to: number; marks: readonly PMNode['marks'][number][] }> =
    [];

  state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(node.text)) !== null) {
      if (match[0].length === 0) break;
      replacements.push({
        from: pos + match.index,
        to: pos + match.index + match[0].length,
        marks: node.marks,
      });
      count += 1;
    }
  });

  if (count === 0) return null;

  for (let i = replacements.length - 1; i >= 0; i--) {
    const { from, to, marks } = replacements[i];
    if (replaceText.length > 0) {
      const textNode = state.schema.text(replaceText, marks);
      tr.replaceWith(from, to, textNode);
    } else {
      tr.delete(from, to);
    }
  }

  return { tr, count };
}
