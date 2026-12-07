import type { TiptapJSONNode } from '../types';

export type PdfWhiteboardLayout = 'grid' | 'row' | 'column';
export type PdfNoteImportMode = 'text' | 'images' | 'both';

export interface PdfPageDimensions {
  pageNumber: number;
  width: number;
  height: number;
}

export interface PdfWhiteboardPlacement {
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfTextItemInput {
  str: string;
  x: number;
  y: number;
  height: number;
  hasEOL?: boolean;
}

export interface ImportedPdfNotePage {
  pageNumber: number;
  paragraphs: string[];
  imageUrl?: string;
}

export function deriveTitleFromPdfFileName(fileName: string): string {
  const cleaned = fileName.replace(/\.pdf$/i, '').trim();
  return cleaned || 'Imported PDF';
}

export function deriveTitleFromImportedFileName(fileName: string): string {
  const trimmed = fileName.trim();
  if (!trimmed) return 'Imported Note';
  const cleaned = trimmed.replace(/\.(pdf|md|markdown|txt|html|htm)$/i, '').trim();
  return cleaned || 'Imported Note';
}

export function parsePdfPageSelection(spec: string, totalPages: number): number[] {
  if (!Number.isInteger(totalPages) || totalPages < 1) {
    throw new Error('PDF document contains no pages.');
  }

  const normalized = spec.trim().toLowerCase();
  if (!normalized || normalized === 'all') {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const chosen = new Set<number>();
  const tokens = normalized
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  for (const token of tokens) {
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end > totalPages || start > end) {
        throw new Error(
          `Invalid page range "${token}". Valid pages are 1–${totalPages}.`
        );
      }
      for (let p = start; p <= end; p++) {
        chosen.add(p);
      }
      continue;
    }

    if (/^\d+$/.test(token)) {
      const page = Number(token);
      if (page < 1 || page > totalPages) {
        throw new Error(
          `Page ${page} is out of range. Valid pages are 1–${totalPages}.`
        );
      }
      chosen.add(page);
      continue;
    }

    throw new Error(
      `Invalid page selection "${token}". Use numbers and ranges like "1-3, 5".`
    );
  }

  return Array.from(chosen).sort((a, b) => a - b);
}

export function computeWhiteboardPdfLayout(
  pages: PdfPageDimensions[],
  origin: { x: number; y: number },
  layout: PdfWhiteboardLayout,
  targetPageWidth: number = 560,
  gap: number = 40
): PdfWhiteboardPlacement[] {
  if (pages.length === 0) return [];

  const safeWidth = Math.max(160, targetPageWidth);
  const sized = pages.map((p) => {
    const aspect = p.width > 0 ? p.height / p.width : 1.414;
    return {
      pageNumber: p.pageNumber,
      width: Math.round(safeWidth),
      height: Math.round(safeWidth * aspect),
    };
  });

  if (layout === 'row') {
    let cursorX = origin.x;
    return sized.map((item) => {
      const placement: PdfWhiteboardPlacement = {
        pageNumber: item.pageNumber,
        x: cursorX,
        y: origin.y,
        width: item.width,
        height: item.height,
      };
      cursorX += item.width + gap;
      return placement;
    });
  }

  if (layout === 'column') {
    let cursorY = origin.y;
    return sized.map((item) => {
      const placement: PdfWhiteboardPlacement = {
        pageNumber: item.pageNumber,
        x: origin.x,
        y: cursorY,
        width: item.width,
        height: item.height,
      };
      cursorY += item.height + gap;
      return placement;
    });
  }

  // Grid layout (up to 3 columns)
  const columns = sized.length <= 2 ? sized.length : 3;
  const placements: PdfWhiteboardPlacement[] = [];
  let cursorY = origin.y;

  for (let i = 0; i < sized.length; i += columns) {
    const rowItems = sized.slice(i, i + columns);
    let cursorX = origin.x;
    let rowMaxH = 0;
    for (const item of rowItems) {
      placements.push({
        pageNumber: item.pageNumber,
        x: cursorX,
        y: cursorY,
        width: item.width,
        height: item.height,
      });
      cursorX += item.width + gap;
      rowMaxH = Math.max(rowMaxH, item.height);
    }
    cursorY += rowMaxH + gap;
  }

  return placements;
}

export function groupPdfTextItemsIntoParagraphs(
  items: PdfTextItemInput[]
): string[] {
  const nonEmpty = items.filter((item) => item.str && item.str.trim().length > 0);
  if (nonEmpty.length === 0) return [];

  interface TextLine {
    y: number;
    height: number;
    segments: Array<{ x: number; str: string }>;
  }

  // Group into visual lines by baseline Y (PDF coordinates increase upward)
  const sorted = [...nonEmpty].sort((a, b) => {
    const yDiff = b.y - a.y;
    const avgH = Math.max(8, (a.height + b.height) / 2);
    if (Math.abs(yDiff) > avgH * 0.45) {
      return yDiff;
    }
    return a.x - b.x;
  });

  const lines: TextLine[] = [];
  for (const item of sorted) {
    const lastLine = lines[lines.length - 1];
    const tol = Math.max(4, (item.height || 12) * 0.45);
    if (lastLine && Math.abs(lastLine.y - item.y) <= tol) {
      lastLine.segments.push({ x: item.x, str: item.str });
      lastLine.height = Math.max(lastLine.height, item.height || 12);
    } else {
      lines.push({
        y: item.y,
        height: item.height || 12,
        segments: [{ x: item.x, str: item.str }],
      });
    }
  }

  const formattedLines = lines
    .map((line) => {
      line.segments.sort((a, b) => a.x - b.x);
      const joined = line.segments
        .map((seg) => seg.str.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      return {
        y: line.y,
        height: line.height,
        text: joined,
      };
    })
    .filter((l) => l.text.length > 0);

  if (formattedLines.length === 0) return [];

  const paragraphs: string[] = [];
  let currentLines: string[] = [formattedLines[0].text];

  for (let i = 1; i < formattedLines.length; i++) {
    const prev = formattedLines[i - 1];
    const curr = formattedLines[i];
    const verticalGap = prev.y - curr.y;
    const baseHeight = Math.max(10, (prev.height + curr.height) / 2);
    const startsBullet = /^([•●◦▪\-*]|\d+[.)])\s+/.test(curr.text);
    const largeGap = verticalGap > baseHeight * 1.75 || verticalGap < -baseHeight;

    if (largeGap || startsBullet) {
      paragraphs.push(currentLines.join(' ').trim());
      currentLines = [curr.text];
    } else {
      currentLines.push(curr.text);
    }
  }

  if (currentLines.length > 0) {
    paragraphs.push(currentLines.join(' ').trim());
  }

  return paragraphs.filter(Boolean);
}

export function buildNoteTiptapNodesFromPdf(
  pages: ImportedPdfNotePage[],
  options: {
    fileName: string;
    mode: PdfNoteImportMode;
    insertPageBreaks: boolean;
    includePageHeadings: boolean;
  }
): TiptapJSONNode[] {
  const nodes: TiptapJSONNode[] = [];
  const docTitle = deriveTitleFromPdfFileName(options.fileName);

  pages.forEach((page, idx) => {
    if (idx > 0 && options.insertPageBreaks) {
      nodes.push({ type: 'pageBreak' });
    }

    if (options.includePageHeadings) {
      nodes.push({
        type: 'heading',
        attrs: { level: pages.length > 1 ? 3 : 2 },
        content: [
          {
            type: 'text',
            text:
              pages.length > 1
                ? `${docTitle} — Page ${page.pageNumber}`
                : docTitle,
          },
        ],
      });
    }

    if ((options.mode === 'images' || options.mode === 'both') && page.imageUrl) {
      nodes.push({
        type: 'image',
        attrs: {
          src: page.imageUrl,
          alt: `${docTitle} - Page ${page.pageNumber}`,
        },
      });
    }

    if (options.mode === 'text' || options.mode === 'both') {
      if (page.paragraphs.length > 0) {
        for (const para of page.paragraphs) {
          nodes.push({
            type: 'paragraph',
            content: [{ type: 'text', text: para }],
          });
        }
      } else if (options.mode === 'text') {
        nodes.push({
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: `[Page ${page.pageNumber} contains no extractable text — try Page Images mode for scanned PDFs.]`,
            },
          ],
        });
      }
    }
  });

  if (nodes.length === 0) {
    nodes.push({ type: 'paragraph' });
  }

  return nodes;
}
