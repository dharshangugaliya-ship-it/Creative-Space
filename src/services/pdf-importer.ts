import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  groupPdfTextItemsIntoParagraphs,
  type PdfTextItemInput,
} from '../shared/utils/pdf-import';

export const MAX_PDF_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_CANVAS_SIDE_PX = 2800;
const MAX_ENCODED_DATA_URL_BYTES = 8 * 1024 * 1024;

let pdfJsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function getPdfJs(): Promise<typeof import('pdfjs-dist')> {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      const [pdfjs, workerModule] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
      return pdfjs;
    })();
  }
  return pdfJsPromise;
}

export interface InspectedPdfHandle {
  fileName: string;
  fileSize: number;
  numPages: number;
  title?: string;
  previewDataUrl: string | null;
  doc: PDFDocumentProxy;
  destroy: () => Promise<void>;
}

export interface ImportedPdfPageOutput {
  pageNumber: number;
  width: number;
  height: number;
  paragraphs: string[];
  dataUrl?: string;
  mimeType?: 'image/png' | 'image/jpeg';
}

function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  const scanLen = Math.min(bytes.length, 1024);
  if (scanLen < 5) return false;
  let header = '';
  for (let i = 0; i < scanLen; i++) {
    header += String.fromCharCode(bytes[i]);
  }
  return header.includes('%PDF-');
}

export async function openPdfFileForImport(file: File): Promise<InspectedPdfHandle> {
  const isPdfName = file.name.toLowerCase().endsWith('.pdf');
  const isPdfMime = !file.type || file.type === 'application/pdf';
  if (!isPdfName && !isPdfMime) {
    throw new Error('Please choose a valid .pdf file.');
  }
  if (file.size <= 0) {
    throw new Error('Selected PDF file is empty.');
  }
  if (file.size > MAX_PDF_FILE_BYTES) {
    throw new Error('PDF file exceeds the 50 MB import limit.');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (!hasPdfMagicHeader(bytes)) {
    throw new Error('File does not appear to be a valid PDF document.');
  }

  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: bytes,
    useSystemFonts: true,
  });

  let doc: PDFDocumentProxy;
  try {
    doc = await loadingTask.promise;
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === 'PasswordException') {
      throw new Error('Password-protected PDFs cannot be imported.');
    }
    throw new Error(
      `Unable to open PDF: ${(err as Error)?.message || 'Invalid PDF structure'}`
    );
  }

  let title: string | undefined;
  try {
    const meta = await doc.getMetadata();
    const rawTitle = (meta.info as Record<string, unknown> | undefined)?.Title;
    if (typeof rawTitle === 'string' && rawTitle.trim()) {
      title = rawTitle.trim();
    }
  } catch {
    // ignore missing metadata
  }

  let previewDataUrl: string | null = null;
  try {
    const preview = await renderPdfPageToDataUrl(doc, 1, 0.75, 420);
    previewDataUrl = preview.dataUrl;
  } catch {
    previewDataUrl = null;
  }

  return {
    fileName: file.name,
    fileSize: file.size,
    numPages: doc.numPages,
    title,
    previewDataUrl,
    doc,
    destroy: () => loadingTask.destroy(),
  };
}

export async function renderPdfPageToDataUrl(
  doc: PDFDocumentProxy,
  pageNumber: number,
  requestedScale: number = 2,
  maxSidePx: number = MAX_CANVAS_SIDE_PX
): Promise<{
  width: number;
  height: number;
  dataUrl: string;
  mimeType: 'image/png' | 'image/jpeg';
}> {
  const page = await doc.getPage(pageNumber);
  try {
    const baseViewport = page.getViewport({ scale: 1 });
    const longestSide = Math.max(baseViewport.width, baseViewport.height, 1);
    const cappedScale = Math.min(requestedScale, maxSidePx / longestSide);
    const finalScale = Math.max(0.25, cappedScale);
    const viewport = page.getViewport({ scale: finalScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context for PDF rendering.');
    }

    // Paint opaque white paper background before rendering PDF content
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      canvasContext: ctx,
      viewport,
    }).promise;

    let mimeType: 'image/png' | 'image/jpeg' = 'image/png';
    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > MAX_ENCODED_DATA_URL_BYTES) {
      mimeType = 'image/jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    }

    return {
      width: baseViewport.width,
      height: baseViewport.height,
      dataUrl,
      mimeType,
    };
  } finally {
    page.cleanup();
  }
}

export async function extractPdfPageParagraphs(
  doc: PDFDocumentProxy,
  pageNumber: number
): Promise<{ width: number; height: number; paragraphs: string[] }> {
  const page = await doc.getPage(pageNumber);
  try {
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const items: PdfTextItemInput[] = [];

    for (const item of textContent.items) {
      if ('str' in item && typeof item.str === 'string') {
        const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 12, 0, 0];
        items.push({
          str: item.str,
          x: Number(transform[4]) || 0,
          y: Number(transform[5]) || 0,
          height: Math.max(8, Math.abs(Number(transform[3]) || item.height || 12)),
          hasEOL: Boolean(item.hasEOL),
        });
      }
    }

    return {
      width: viewport.width,
      height: viewport.height,
      paragraphs: groupPdfTextItemsIntoParagraphs(items),
    };
  } finally {
    page.cleanup();
  }
}

export async function processPdfPagesForImport(
  doc: PDFDocumentProxy,
  options: {
    pages: number[];
    renderImages: boolean;
    extractText: boolean;
    scale?: number;
    onProgress?: (completed: number, total: number) => void;
  }
): Promise<ImportedPdfPageOutput[]> {
  const results: ImportedPdfPageOutput[] = [];
  const total = options.pages.length;

  for (let i = 0; i < total; i++) {
    const pageNumber = options.pages[i];
    let width = 595;
    let height = 842;
    let paragraphs: string[] = [];
    let dataUrl: string | undefined;
    let mimeType: 'image/png' | 'image/jpeg' | undefined;

    if (options.extractText) {
      const extracted = await extractPdfPageParagraphs(doc, pageNumber);
      width = extracted.width;
      height = extracted.height;
      paragraphs = extracted.paragraphs;
    }

    if (options.renderImages) {
      const rendered = await renderPdfPageToDataUrl(
        doc,
        pageNumber,
        options.scale ?? 2
      );
      width = rendered.width;
      height = rendered.height;
      dataUrl = rendered.dataUrl;
      mimeType = rendered.mimeType;
    }

    results.push({
      pageNumber,
      width,
      height,
      paragraphs,
      dataUrl,
      mimeType,
    });

    options.onProgress?.(i + 1, total);
  }

  return results;
}
