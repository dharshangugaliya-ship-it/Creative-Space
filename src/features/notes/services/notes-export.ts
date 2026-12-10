import {
  AlignmentType,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import DOMPurify from 'dompurify';
import { jsPDF } from 'jspdf';
import { marked } from 'marked';
import { isDarkHexColor } from '../../../shared/constants/colors';
import { findWorkspaceFont } from '../../../shared/constants/fonts';
import type {
  EmbeddedDrawingDocument,
  NoteDocument,
  TiptapJSONNode,
} from '../../../shared/types';
import { renderBoardToRasterDataUrl } from '../../whiteboard/rendering/canvas-renderer';

async function svgOrDrawingToPngBytes(
  drawing: EmbeddedDrawingDocument
): Promise<{ dataUrl: string; bytes: Uint8Array; width: number; height: number }> {
  const { dataUrl, width, height } = await renderBoardToRasterDataUrl(drawing.objects, {
    format: 'png',
    background: drawing.background || '#ffffff',
    padding: 20,
    scale: 2,
  });
  const base64 = dataUrl.split(',')[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { dataUrl, bytes, width, height };
}

function collectPlainText(node?: TiptapJSONNode): string {
  if (!node) return '';
  if (node.text) return node.text.replace(/\t/g, '    ');
  return (node.content || []).map(collectPlainText).join('');
}

function buildTextRuns(nodes?: TiptapJSONNode[]): TextRun[] {
  if (!nodes) return [];
  const runs: TextRun[] = [];
  for (const n of nodes) {
    if (n.type === 'text') {
      const marks = n.marks || [];
      const bold = marks.some((m) => m.type === 'bold');
      const italics = marks.some((m) => m.type === 'italic');
      const strike = marks.some((m) => m.type === 'strike');
      const underline = marks.some((m) => m.type === 'underline') ? {} : undefined;
      const superScript = marks.some((m) => m.type === 'superscript');
      const subScript = marks.some((m) => m.type === 'subscript');
      const textStyleMark = marks.find((m) => m.type === 'textStyle');
      const color =
        typeof textStyleMark?.attrs?.color === 'string'
          ? textStyleMark.attrs.color.replace('#', '')
          : undefined;
      const font =
        typeof textStyleMark?.attrs?.fontFamily === 'string'
          ? findWorkspaceFont(textStyleMark.attrs.fontFamily)?.primaryName
          : undefined;

      runs.push(
        new TextRun({
          text: (n.text || '').replace(/\t/g, '    '),
          bold,
          italics,
          strike,
          underline,
          superScript,
          subScript,
          font,
          color: color && /^[0-9a-fA-F]{6}$/.test(color) ? color : undefined,
        })
      );
    } else if (n.type === 'hardBreak') {
      runs.push(new TextRun({ break: 1 }));
    } else if (n.content) {
      runs.push(...buildTextRuns(n.content));
    }
  }
  return runs;
}

function getAlignment(node: TiptapJSONNode) {
  const align = node.attrs?.textAlign;
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  if (align === 'justify') return AlignmentType.JUSTIFIED;
  return AlignmentType.LEFT;
}

export async function exportNoteToDocxBlob(
  note: NoteDocument,
  drawingsById: Record<string, EmbeddedDrawingDocument>
): Promise<Blob> {
  const children: Array<Paragraph | Table> = [];

  const getIndentLevel = (node?: TiptapJSONNode): number => {
    const raw = Number(node?.attrs?.indent ?? 0);
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Math.min(8, Math.round(raw));
  };

  const pushDocxList = (listNode: TiptapJSONNode, nestDepth: number, inheritedIndent: number) => {
    (listNode.content || []).forEach((item, idx) => {
      const itemIndent = getIndentLevel(item) + inheritedIndent;
      const effectiveLevel = Math.min(12, 1 + itemIndent + nestDepth);
      const prefix =
        listNode.type === 'orderedList'
          ? `${idx + 1}. `
          : listNode.type === 'taskList'
          ? item.attrs?.checked
            ? '[x] '
            : '[ ] '
          : '• ';

      const itemChildren = item.content || [];
      let emittedFirstText = false;
      for (const child of itemChildren) {
        if (child.type === 'bulletList' || child.type === 'orderedList' || child.type === 'taskList') {
          pushDocxList(child, nestDepth + 1, itemIndent);
        } else {
          const innerRuns = buildTextRuns(child.content || (child.text ? [child] : []));
          const headingLevel =
            child.type === 'heading'
              ? Number(child.attrs?.level || 1) === 1
                ? HeadingLevel.HEADING_1
                : Number(child.attrs?.level || 1) === 2
                ? HeadingLevel.HEADING_2
                : HeadingLevel.HEADING_3
              : undefined;
          children.push(
            new Paragraph({
              heading: headingLevel,
              alignment: getAlignment(child),
              indent: { left: effectiveLevel * 360 },
              children: emittedFirstText
                ? innerRuns
                : [new TextRun({ text: prefix }), ...innerRuns],
            })
          );
          emittedFirstText = true;
        }
      }
      if (!emittedFirstText) {
        children.push(
          new Paragraph({
            indent: { left: effectiveLevel * 360 },
            children: [new TextRun({ text: prefix })],
          })
        );
      }
    });
  };

  for (const node of note.content.content || []) {
    if (node.type === 'heading') {
      const levelNum = Number(node.attrs?.level || 1);
      const indentLvl = getIndentLevel(node);
      const heading =
        levelNum === 1
          ? HeadingLevel.HEADING_1
          : levelNum === 2
          ? HeadingLevel.HEADING_2
          : HeadingLevel.HEADING_3;
      children.push(
        new Paragraph({
          heading,
          alignment: getAlignment(node),
          indent: indentLvl > 0 ? { left: indentLvl * 360 } : undefined,
          children: buildTextRuns(node.content),
        })
      );
    } else if (node.type === 'paragraph') {
      const indentLvl = getIndentLevel(node);
      children.push(
        new Paragraph({
          alignment: getAlignment(node),
          indent: indentLvl > 0 ? { left: indentLvl * 360 } : undefined,
          children: buildTextRuns(node.content),
        })
      );
    } else if (node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList') {
      pushDocxList(node, 0, 0);
    } else if (node.type === 'blockquote') {
      children.push(
        new Paragraph({
          indent: { left: 480 },
          children: buildTextRuns(node.content?.[0]?.content || node.content),
        })
      );
    } else if (node.type === 'codeBlock') {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: collectPlainText(node),
              font: 'Courier New',
            }),
          ],
        })
      );
    } else if (node.type === 'pageBreak') {
      children.push(new Paragraph({ pageBreakBefore: true }));
    } else if (node.type === 'table') {
      const rows = (node.content || []).map(
        (r) =>
          new TableRow({
            children: (r.content || []).map(
              (cell) =>
                new TableCell({
                  children: [
                    new Paragraph({
                      children: buildTextRuns(cell.content?.[0]?.content || cell.content),
                    }),
                  ],
                })
            ),
          })
      );
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows,
        })
      );
    } else if (node.type === 'embeddedDrawing') {
      const drawingId = String(node.attrs?.drawingId || '');
      const drawing = drawingsById[drawingId];
      if (drawing) {
        const { bytes, width, height } = await svgOrDrawingToPngBytes(drawing);
        const maxW = 540;
        const scale = Math.min(1, maxW / width);
        children.push(
          new Paragraph({
            children: [
              new ImageRun({
                data: bytes,
                transformation: {
                  width: Math.round(width * scale),
                  height: Math.round(height * scale),
                },
                type: 'png',
              }),
            ],
          })
        );
      }
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function exportNoteToPdf(
  note: NoteDocument,
  drawingsById: Record<string, EmbeddedDrawingDocument>
): Promise<void> {
  const pdf = new jsPDF({
    orientation: note.pageConfig.orientation,
    unit: 'pt',
    format: note.pageConfig.pageSize.toLowerCase() as 'a4' | 'letter',
  });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = note.pageConfig.margins === 'narrow' ? 36 : note.pageConfig.margins === 'wide' ? 68 : 52;
  const maxW = pageW - margin * 2;
  let y = margin + (note.pageConfig.showHeader ? 20 : 0);

  const rawBg = note.pageConfig.backgroundColor;
  const validBgHex =
    rawBg && rawBg !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(rawBg.trim()) ? rawBg.trim() : null;
  const bgRgb = validBgHex
    ? ([
        parseInt(validBgHex.slice(1, 3), 16),
        parseInt(validBgHex.slice(3, 5), 16),
        parseInt(validBgHex.slice(5, 7), 16),
      ] as const)
    : null;
  const darkBg = validBgHex ? isDarkHexColor(validBgHex) : false;

  const paintPageBackground = () => {
    if (!bgRgb) return;
    pdf.setFillColor(bgRgb[0], bgRgb[1], bgRgb[2]);
    pdf.rect(0, 0, pageW, pageH, 'F');
  };

  const drawHeaderFooter = (pageNumber: number) => {
    paintPageBackground();
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    if (darkBg) pdf.setTextColor(215, 222, 232);
    else pdf.setTextColor(120, 130, 145);
    if (note.pageConfig.showHeader && note.pageConfig.headerText) {
      pdf.text(note.pageConfig.headerText, margin, 26);
    }
    if (note.pageConfig.showFooter && note.pageConfig.footerText) {
      pdf.text(note.pageConfig.footerText, margin, pageH - 22);
    }
    if (note.pageConfig.showPageNumbers) {
      pdf.text(`Page ${pageNumber}`, pageW - margin - 40, pageH - 22);
    }
  };

  let pageNumber = 1;
  drawHeaderFooter(pageNumber);

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - margin - 20) {
      pdf.addPage();
      pageNumber += 1;
      drawHeaderFooter(pageNumber);
      y = margin + (note.pageConfig.showHeader ? 20 : 0);
    }
  };

  const getPdfIndent = (n?: TiptapJSONNode): number => {
    const raw = Number(n?.attrs?.indent ?? 0);
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Math.min(8, Math.round(raw));
  };

  const renderPdfList = (listNode: TiptapJSONNode, nestDepth: number, inheritedIndent: number) => {
    (listNode.content || []).forEach((item, idx) => {
      const itemIndent = getPdfIndent(item) + inheritedIndent;
      const offsetPx = 14 + Math.min(10, itemIndent + nestDepth) * 18;
      const prefix =
        listNode.type === 'orderedList'
          ? `${idx + 1}. `
          : listNode.type === 'taskList'
          ? item.attrs?.checked
            ? '[x] '
            : '[ ] '
          : '• ';

      const itemChildren = item.content || [];
      let emittedPrefix = false;
      for (const child of itemChildren) {
        if (child.type === 'bulletList' || child.type === 'orderedList' || child.type === 'taskList') {
          renderPdfList(child, nestDepth + 1, itemIndent);
        } else {
          const isHeading = child.type === 'heading';
          const level = isHeading ? Number(child.attrs?.level || 1) : 0;
          const fontSize = isHeading ? (level === 1 ? 20 : level === 2 ? 15 : 13) : 11;
          const lineH = isHeading ? fontSize * 1.35 : 15;
          pdf.setFont('helvetica', isHeading ? 'bold' : 'normal');
          pdf.setFontSize(fontSize);
          const textVal = `${emittedPrefix ? '' : prefix}${collectPlainText(child)}`;
          const lines = pdf.splitTextToSize(textVal, Math.max(80, maxW - offsetPx)) as string[];
          ensureSpace(lines.length * lineH + 4);
          pdf.text(lines, margin + offsetPx, y);
          y += lines.length * lineH + 4;
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(11);
          emittedPrefix = true;
        }
      }
      if (!emittedPrefix) {
        ensureSpace(19);
        pdf.text(prefix, margin + offsetPx, y);
        y += 19;
      }
    });
  };

  for (const node of note.content.content || []) {
    if (node.type === 'pageBreak') {
      pdf.addPage();
      pageNumber += 1;
      drawHeaderFooter(pageNumber);
      y = margin + (note.pageConfig.showHeader ? 20 : 0);
      continue;
    }

    if (node.type === 'heading') {
      const level = Number(node.attrs?.level || 1);
      const size = level === 1 ? 20 : level === 2 ? 15 : 13;
      const indentPx = getPdfIndent(node) * 18;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(size);
      if (darkBg) pdf.setTextColor(250, 247, 242);
      else pdf.setTextColor(15, 23, 42);
      const lines = pdf.splitTextToSize(collectPlainText(node), Math.max(80, maxW - indentPx)) as string[];
      ensureSpace(lines.length * (size * 1.35) + 10);
      pdf.text(lines, margin + indentPx, y);
      y += lines.length * (size * 1.35) + 8;
    } else if (node.type === 'paragraph' || node.type === 'blockquote') {
      const txt = collectPlainText(node).trim();
      if (!txt) {
        y += 10;
        continue;
      }
      const indentPx = node.type === 'blockquote' ? 16 : getPdfIndent(node) * 18;
      pdf.setFont('helvetica', node.type === 'blockquote' ? 'italic' : 'normal');
      pdf.setFontSize(11);
      if (darkBg) pdf.setTextColor(242, 238, 230);
      else pdf.setTextColor(30, 41, 59);
      const lines = pdf.splitTextToSize(txt, Math.max(80, maxW - indentPx)) as string[];
      ensureSpace(lines.length * 16 + 6);
      pdf.text(lines, margin + indentPx, y);
      y += lines.length * 16 + 6;
    } else if (node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList') {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(11);
      if (darkBg) pdf.setTextColor(242, 238, 230);
      else pdf.setTextColor(30, 41, 59);
      renderPdfList(node, 0, 0);
      y += 4;
    } else if (node.type === 'table') {
      const rows = node.content || [];
      pdf.setFontSize(10);
      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const cells = rows[rIdx].content || [];
        const colW = maxW / Math.max(1, cells.length);
        ensureSpace(24);
        cells.forEach((cell, cIdx) => {
          const cx = margin + cIdx * colW;
          if (darkBg) pdf.setDrawColor(148, 163, 184);
          else pdf.setDrawColor(203, 213, 225);
          pdf.rect(cx, y - 12, colW, 20);
          pdf.setFont('helvetica', rIdx === 0 ? 'bold' : 'normal');
          if (darkBg) pdf.setTextColor(250, 247, 242);
          else pdf.setTextColor(15, 23, 42);
          pdf.text(collectPlainText(cell).slice(0, 32), cx + 5, y + 2);
        });
        y += 20;
      }
      y += 10;
    } else if (node.type === 'embeddedDrawing') {
      const drawingId = String(node.attrs?.drawingId || '');
      const drawing = drawingsById[drawingId];
      if (drawing) {
        const { dataUrl, width, height } = await svgOrDrawingToPngBytes(drawing);
        const ratio = Math.min(maxW / width, 280 / height, 1);
        const drawW = width * ratio;
        const drawH = height * ratio;
        ensureSpace(drawH + 16);
        pdf.addImage(dataUrl, 'PNG', margin, y, drawW, drawH);
        y += drawH + 14;
      }
    }
  }

  const slug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'note';
  pdf.save(`${slug}.pdf`);
}

export function sanitizeImportedHtml(rawHtml: string): string {
  return DOMPurify.sanitize(rawHtml, {
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'style'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
  });
}

export async function markdownToSafeHtml(markdownText: string): Promise<string> {
  const rendered = await marked.parse(markdownText);
  return sanitizeImportedHtml(rendered);
}
