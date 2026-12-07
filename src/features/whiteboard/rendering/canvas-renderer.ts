import { resolveFontCssFamily } from '../../../shared/constants/fonts';
import type {
  GridType,
  Point,
  Viewport,
  WhiteboardObject,
} from '../../../shared/types';
import {
  getCombinedBounds,
  getObjectBounds,
  GRID_SIZE,
  rectsIntersect,
  type BoundingBox,
} from '../../../shared/utils/coordinates';

const imageCache = new Map<string, HTMLImageElement>();

export function getOrLoadImage(
  src: string,
  onLoadCallback?: () => void
): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const cached = imageCache.get(src);
  if (cached) {
    return cached.complete && cached.naturalWidth > 0 ? cached : null;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    onLoadCallback?.();
  };
  img.src = src;
  imageCache.set(src, img);
  return null;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text) return [];
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    lines.push(current);
  }
  return lines;
}

export function drawGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  viewport: Viewport,
  gridType: GridType,
  isDarkBackground: boolean
): void {
  if (gridType === 'none') return;
  const spacing = GRID_SIZE;
  const scaled = spacing * viewport.zoom;
  if (scaled < 6) return; // Avoid grid clutter at extreme zoom-out

  const startWorldX = Math.floor(-viewport.x / viewport.zoom / spacing) * spacing;
  const startWorldY = Math.floor(-viewport.y / viewport.zoom / spacing) * spacing;
  const endWorldX = startWorldX + width / viewport.zoom + spacing * 2;
  const endWorldY = startWorldY + height / viewport.zoom + spacing * 2;

  ctx.save();
  ctx.translate(viewport.x, viewport.y);
  ctx.scale(viewport.zoom, viewport.zoom);

  if (gridType === 'dots') {
    ctx.fillStyle = isDarkBackground ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.28)';
    const r = Math.max(0.8, 1.2 / viewport.zoom);
    for (let x = startWorldX; x <= endWorldX; x += spacing) {
      for (let y = startWorldY; y <= endWorldY; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (gridType === 'lines') {
    ctx.strokeStyle = isDarkBackground ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1 / viewport.zoom;
    ctx.beginPath();
    for (let x = startWorldX; x <= endWorldX; x += spacing) {
      ctx.moveTo(x, startWorldY);
      ctx.lineTo(x, endWorldY);
    }
    for (let y = startWorldY; y <= endWorldY; y += spacing) {
      ctx.moveTo(startWorldX, y);
      ctx.lineTo(endWorldX, y);
    }
    ctx.stroke();
  }

  ctx.restore();
}

export function drawObject(
  ctx: CanvasRenderingContext2D,
  obj: WhiteboardObject,
  onImageLoad?: () => void
): void {
  ctx.save();
  ctx.globalAlpha = obj.style.opacity ?? 1;

  const stroke = obj.style.stroke || '#0f172a';
  const fill = obj.style.fill || 'transparent';
  const sw = obj.style.strokeWidth ?? 2;

  if (obj.style.dashed) {
    ctx.setLineDash([6, 4]);
  }

  if (obj.type !== 'line' && obj.type !== 'arrow' && obj.rotation) {
    const cx = obj.x + obj.width / 2;
    const cy = obj.y + obj.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((obj.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  if (obj.type === 'pen') {
    if (obj.points.length === 0) {
      ctx.restore();
      return;
    }
    ctx.strokeStyle = stroke;
    ctx.fillStyle = stroke;
    ctx.lineWidth = sw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (obj.points.length === 1) {
      ctx.beginPath();
      ctx.arc(obj.x + obj.points[0].x, obj.y + obj.points[0].y, Math.max(1, sw / 2), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(obj.x + obj.points[0].x, obj.y + obj.points[0].y);
      for (let i = 1; i < obj.points.length - 1; i++) {
        const xc = obj.x + (obj.points[i].x + obj.points[i + 1].x) / 2;
        const yc = obj.y + (obj.points[i].y + obj.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(obj.x + obj.points[i].x, obj.y + obj.points[i].y, xc, yc);
      }
      const last = obj.points[obj.points.length - 1];
      ctx.lineTo(obj.x + last.x, obj.y + last.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (obj.type === 'rect') {
    ctx.beginPath();
    ctx.roundRect(obj.x, obj.y, obj.width, obj.height, 8);
    if (fill && fill !== 'transparent') {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (sw > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = sw;
      ctx.stroke();
    }
    if (obj.text) {
      drawCenteredText(
        ctx,
        obj.text,
        obj.x,
        obj.y,
        obj.width,
        obj.height,
        obj.style.fontSize || 14,
        obj.style.textColor || '#0f172a',
        resolveFontCssFamily(obj.style.fontFamily)
      );
    }
    ctx.restore();
    return;
  }

  if (obj.type === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(
      obj.x + obj.width / 2,
      obj.y + obj.height / 2,
      Math.max(1, obj.width / 2),
      Math.max(1, obj.height / 2),
      0,
      0,
      Math.PI * 2
    );
    if (fill && fill !== 'transparent') {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (sw > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = sw;
      ctx.stroke();
    }
    if (obj.text) {
      drawCenteredText(
        ctx,
        obj.text,
        obj.x,
        obj.y,
        obj.width,
        obj.height,
        obj.style.fontSize || 14,
        obj.style.textColor || '#0f172a',
        resolveFontCssFamily(obj.style.fontFamily)
      );
    }
    ctx.restore();
    return;
  }

  if (obj.type === 'diamond') {
    const cx = obj.x + obj.width / 2;
    const cy = obj.y + obj.height / 2;
    ctx.beginPath();
    ctx.moveTo(cx, obj.y);
    ctx.lineTo(obj.x + obj.width, cy);
    ctx.lineTo(cx, obj.y + obj.height);
    ctx.lineTo(obj.x, cy);
    ctx.closePath();
    if (fill && fill !== 'transparent') {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (sw > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = sw;
      ctx.stroke();
    }
    if (obj.text) {
      drawCenteredText(
        ctx,
        obj.text,
        obj.x + obj.width * 0.15,
        obj.y + obj.height * 0.15,
        obj.width * 0.7,
        obj.height * 0.7,
        obj.style.fontSize || 14,
        obj.style.textColor || '#0f172a',
        resolveFontCssFamily(obj.style.fontFamily)
      );
    }
    ctx.restore();
    return;
  }

  if (obj.type === 'triangle') {
    const cx = obj.x + obj.width / 2;
    ctx.beginPath();
    ctx.moveTo(cx, obj.y);
    ctx.lineTo(obj.x + obj.width, obj.y + obj.height);
    ctx.lineTo(obj.x, obj.y + obj.height);
    ctx.closePath();
    if (fill && fill !== 'transparent') {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (sw > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = sw;
      ctx.stroke();
    }
    if (obj.text) {
      drawCenteredText(
        ctx,
        obj.text,
        obj.x + obj.width * 0.15,
        obj.y + obj.height * 0.35,
        obj.width * 0.7,
        obj.height * 0.55,
        obj.style.fontSize || 14,
        obj.style.textColor || '#0f172a',
        resolveFontCssFamily(obj.style.fontFamily)
      );
    }
    ctx.restore();
    return;
  }

  if (obj.type === 'line' || obj.type === 'arrow') {
    const [p1, p2] = obj.points;
    ctx.strokeStyle = stroke;
    ctx.fillStyle = stroke;
    ctx.lineWidth = sw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    if (obj.type === 'arrow') {
      ctx.setLineDash([]);
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const headLen = Math.max(10, sw * 3.5);
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle - Math.PI / 6),
        p2.y - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle + Math.PI / 6),
        p2.y - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (obj.type === 'sticky') {
    ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = obj.stickyColor || '#fef08a';
    ctx.beginPath();
    ctx.roundRect(obj.x, obj.y, obj.width, obj.height, 6);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const fs = obj.style.fontSize || 15;
    const fontFamily = resolveFontCssFamily(obj.style.fontFamily);
    ctx.font = `400 ${fs}px ${fontFamily}`;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = wrapTextLines(ctx, obj.text || '', Math.max(40, obj.width - 24));
    lines.forEach((line, i) => {
      const ly = obj.y + 14 + i * (fs * 1.35);
      if (ly + fs <= obj.y + obj.height - 8) {
        ctx.fillText(line, obj.x + 12, ly);
      }
    });
    ctx.restore();
    return;
  }

  if (obj.type === 'text') {
    const fs = obj.style.fontSize || 18;
    const fontFamily = resolveFontCssFamily(obj.style.fontFamily);
    ctx.font = `500 ${fs}px ${fontFamily}`;
    ctx.fillStyle = obj.style.textColor || obj.style.stroke || '#0f172a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = (obj.text || '').split('\n');
    lines.forEach((line, i) => {
      ctx.fillText(line, obj.x + 4, obj.y + 4 + i * (fs * 1.35));
    });
    ctx.restore();
    return;
  }

  if (obj.type === 'image') {
    const img = getOrLoadImage(obj.src, onImageLoad);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(obj.x, obj.y, obj.width, obj.height, 6);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, obj.x, obj.y, obj.width, obj.height);
    } else {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
      ctx.fillStyle = '#64748b';
      ctx.font = '500 13px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Loading image...', obj.x + obj.width / 2, obj.y + obj.height / 2);
    }
    ctx.restore();
    if (sw > 0 && stroke !== 'transparent') {
      ctx.beginPath();
      ctx.roundRect(obj.x, obj.y, obj.width, obj.height, 6);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = sw;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.restore();
}

function drawCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fontSize: number,
  color: string,
  fontFamily: string
): void {
  ctx.font = `500 ${fontSize}px ${fontFamily}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrapTextLines(ctx, text, Math.max(40, w - 16));
  const lineH = fontSize * 1.3;
  const totalH = lines.length * lineH;
  const startY = y + h / 2 - totalH / 2 + lineH / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, x + w / 2, startY + i * lineH);
  });
}

export function drawSelectionOverlay(
  ctx: CanvasRenderingContext2D,
  selectedObjects: WhiteboardObject[],
  viewport: Viewport
): void {
  if (selectedObjects.length === 0) return;

  ctx.save();
  ctx.translate(viewport.x, viewport.y);
  ctx.scale(viewport.zoom, viewport.zoom);

  const invZoom = 1 / viewport.zoom;
  const accent = '#2563eb';

  if (selectedObjects.length === 1 && (selectedObjects[0].type === 'line' || selectedObjects[0].type === 'arrow')) {
    const [p1, p2] = selectedObjects[0].points;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5 * invZoom;
    ctx.setLineDash([4 * invZoom, 3 * invZoom]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const pt of [p1, p2]) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2 * invZoom;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5 * invZoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const bounds = getCombinedBounds(selectedObjects);
  if (!bounds) {
    ctx.restore();
    return;
  }

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5 * invZoom;
  ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);

  // 8 resize handles
  const hs = 8 * invZoom;
  const handles: Point[] = [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + bounds.width / 2, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height / 2 },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height },
    { x: bounds.x, y: bounds.y + bounds.height },
    { x: bounds.x, y: bounds.y + bounds.height / 2 },
  ];

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5 * invZoom;
  for (const h of handles) {
    ctx.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
    ctx.strokeRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
  }

  // Rotation handle (single object)
  if (selectedObjects.length === 1 && !selectedObjects[0].locked) {
    const rx = bounds.x + bounds.width / 2;
    const ry = bounds.y - 24 * invZoom;
    ctx.beginPath();
    ctx.moveTo(rx, bounds.y);
    ctx.lineTo(rx, ry);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rx, ry, 5 * invZoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

export function renderWhiteboardScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  objects: WhiteboardObject[],
  viewport: Viewport,
  options: {
    background: string;
    gridType: GridType;
    gridVisible: boolean;
    selectedIds: Set<string>;
    marqueeBox?: BoundingBox | null;
    onImageLoad?: () => void;
  }
): void {
  ctx.save();
  ctx.fillStyle = options.background || '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const isDarkBg = (() => {
    const raw = (options.background || '').trim().replace(/^#/, '');
    const hex =
      raw.length === 3
        ? raw
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : raw;
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return false;
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.48;
  })();

  if (options.gridVisible) {
    drawGrid(ctx, width, height, viewport, options.gridType, isDarkBg);
  }

  // Viewport culling box in world coordinates
  const viewWorldBox: BoundingBox = {
    x: -viewport.x / viewport.zoom - 100,
    y: -viewport.y / viewport.zoom - 100,
    width: width / viewport.zoom + 200,
    height: height / viewport.zoom + 200,
  };

  ctx.save();
  ctx.translate(viewport.x, viewport.y);
  ctx.scale(viewport.zoom, viewport.zoom);

  const sorted = [...objects].sort((a, b) => a.zIndex - b.zIndex);
  for (const obj of sorted) {
    const b = getObjectBounds(obj);
    if (rectsIntersect(b, viewWorldBox)) {
      drawObject(ctx, obj, options.onImageLoad);
    }
  }
  ctx.restore();

  const selectedObjects = objects.filter((o) => options.selectedIds.has(o.id));
  drawSelectionOverlay(ctx, selectedObjects, viewport);

  if (options.marqueeBox) {
    ctx.save();
    ctx.translate(viewport.x, viewport.y);
    ctx.scale(viewport.zoom, viewport.zoom);
    ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.5 / viewport.zoom;
    ctx.fillRect(
      options.marqueeBox.x,
      options.marqueeBox.y,
      options.marqueeBox.width,
      options.marqueeBox.height
    );
    ctx.strokeRect(
      options.marqueeBox.x,
      options.marqueeBox.y,
      options.marqueeBox.width,
      options.marqueeBox.height
    );
    ctx.restore();
  }

  ctx.restore();
}

export async function renderBoardToRasterDataUrl(
  objects: WhiteboardObject[],
  options: {
    format: 'png' | 'jpeg';
    background: string | null;
    padding?: number;
    scale?: number;
  }
): Promise<{ dataUrl: string; width: number; height: number }> {
  const padding = options.padding ?? 40;
  const scale = options.scale ?? 2;
  const sorted = [...objects].sort((a, b) => a.zIndex - b.zIndex);
  const bounds = getCombinedBounds(sorted) ?? { x: 0, y: 0, width: 800, height: 500 };

  const width = Math.max(200, Math.ceil(bounds.width + padding * 2));
  const height = Math.max(150, Math.ceil(bounds.height + padding * 2));

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D export context.');

  ctx.scale(scale, scale);

  if (options.format === 'jpeg' || options.background) {
    ctx.fillStyle = options.background || '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.translate(-bounds.x + padding, -bounds.y + padding);
  for (const obj of sorted) {
    drawObject(ctx, obj);
  }

  const mime = options.format === 'jpeg' ? 'image/jpeg' : 'image/png';
  return {
    dataUrl: canvas.toDataURL(mime, 0.94),
    width,
    height,
  };
}
