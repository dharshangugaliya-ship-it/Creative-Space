import { resolveFontCssFamily } from '../constants/fonts';
import type { WhiteboardObject } from '../types';
import { getCombinedBounds } from './coordinates';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapSvgTextLines(text: string, maxWidthPx: number, fontSize: number): string[] {
  const approxCharWidth = fontSize * 0.56;
  const maxChars = Math.max(8, Math.floor(maxWidthPx / approxCharWidth));
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length > maxChars && current) {
        out.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    out.push(current);
  }
  return out;
}

function renderObjectToSvg(obj: WhiteboardObject): string {
  const opacity = obj.style.opacity ?? 1;
  const stroke = escapeXml(obj.style.stroke || '#0f172a');
  const fill = escapeXml(obj.style.fill || 'transparent');
  const sw = obj.style.strokeWidth ?? 2;
  const dashAttr = obj.style.dashed ? ' stroke-dasharray="6 4"' : '';

  const cx = obj.x + obj.width / 2;
  const cy = obj.y + obj.height / 2;
  const transformAttr =
    obj.rotation && obj.type !== 'line' && obj.type !== 'arrow'
      ? ` transform="rotate(${obj.rotation} ${cx} ${cy})"`
      : '';

  if (obj.type === 'pen') {
    if (obj.points.length === 0) return '';
    if (obj.points.length === 1) {
      const p = obj.points[0];
      return `<circle cx="${obj.x + p.x}" cy="${obj.y + p.y}" r="${Math.max(1, sw / 2)}" fill="${stroke}" opacity="${opacity}" />`;
    }
    let d = `M ${obj.x + obj.points[0].x} ${obj.y + obj.points[0].y}`;
    for (let i = 1; i < obj.points.length - 1; i++) {
      const xc = obj.x + (obj.points[i].x + obj.points[i + 1].x) / 2;
      const yc = obj.y + (obj.points[i].y + obj.points[i + 1].y) / 2;
      d += ` Q ${obj.x + obj.points[i].x} ${obj.y + obj.points[i].y} ${xc} ${yc}`;
    }
    const last = obj.points[obj.points.length - 1];
    d += ` L ${obj.x + last.x} ${obj.y + last.y}`;
    return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"${dashAttr} />`;
  }

  const fontFamily = escapeXml(resolveFontCssFamily(obj.style.fontFamily));

  if (obj.type === 'rect') {
    const label = obj.text
      ? `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-family="${fontFamily}" font-size="${obj.style.fontSize || 14}" fill="${escapeXml(obj.style.textColor || '#0f172a')}">${escapeXml(obj.text)}</text>`
      : '';
    return `<g opacity="${opacity}"${transformAttr}><rect x="${obj.x}" y="${obj.y}" width="${obj.width}" height="${obj.height}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dashAttr} />${label}</g>`;
  }

  if (obj.type === 'ellipse') {
    const label = obj.text
      ? `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-family="${fontFamily}" font-size="${obj.style.fontSize || 14}" fill="${escapeXml(obj.style.textColor || '#0f172a')}">${escapeXml(obj.text)}</text>`
      : '';
    return `<g opacity="${opacity}"${transformAttr}><ellipse cx="${cx}" cy="${cy}" rx="${obj.width / 2}" ry="${obj.height / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dashAttr} />${label}</g>`;
  }

  if (obj.type === 'diamond') {
    const pts = `${cx},${obj.y} ${obj.x + obj.width},${cy} ${cx},${obj.y + obj.height} ${obj.x},${cy}`;
    const label = obj.text
      ? `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-family="${fontFamily}" font-size="${obj.style.fontSize || 14}" fill="${escapeXml(obj.style.textColor || '#0f172a')}">${escapeXml(obj.text)}</text>`
      : '';
    return `<g opacity="${opacity}"${transformAttr}><polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"${dashAttr} />${label}</g>`;
  }

  if (obj.type === 'triangle') {
    const pts = `${cx},${obj.y} ${obj.x + obj.width},${obj.y + obj.height} ${obj.x},${obj.y + obj.height}`;
    const label = obj.text
      ? `<text x="${cx}" y="${obj.y + obj.height * 0.65}" text-anchor="middle" dominant-baseline="central" font-family="${fontFamily}" font-size="${obj.style.fontSize || 14}" fill="${escapeXml(obj.style.textColor || '#0f172a')}">${escapeXml(obj.text)}</text>`
      : '';
    return `<g opacity="${opacity}"${transformAttr}><polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"${dashAttr} />${label}</g>`;
  }

  if (obj.type === 'line' || obj.type === 'arrow') {
    const [p1, p2] = obj.points;
    let arrowHead = '';
    if (obj.type === 'arrow') {
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const headLen = Math.max(10, sw * 3.5);
      const a1x = p2.x - headLen * Math.cos(angle - Math.PI / 6);
      const a1y = p2.y - headLen * Math.sin(angle - Math.PI / 6);
      const a2x = p2.x - headLen * Math.cos(angle + Math.PI / 6);
      const a2y = p2.y - headLen * Math.sin(angle + Math.PI / 6);
      arrowHead = `<polygon points="${p2.x},${p2.y} ${a1x},${a1y} ${a2x},${a2y}" fill="${stroke}" />`;
    }
    return `<g opacity="${opacity}"><line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"${dashAttr} />${arrowHead}</g>`;
  }

  if (obj.type === 'sticky') {
    const bg = escapeXml(obj.stickyColor || '#fef08a');
    const fs = obj.style.fontSize || 15;
    const lines = wrapSvgTextLines(obj.text || '', Math.max(40, obj.width - 24), fs);
    const tspans = lines
      .map(
        (line, idx) =>
          `<tspan x="${obj.x + 12}" dy="${idx === 0 ? 0 : fs * 1.35}">${escapeXml(line)}</tspan>`
      )
      .join('');
    return `<g opacity="${opacity}"${transformAttr}><rect x="${obj.x}" y="${obj.y}" width="${obj.width}" height="${obj.height}" rx="6" fill="${bg}" stroke="rgba(15,23,42,0.14)" stroke-width="1" /><text x="${obj.x + 12}" y="${obj.y + 24}" font-family="${fontFamily}" font-size="${fs}" fill="#0f172a">${tspans}</text></g>`;
  }

  if (obj.type === 'text') {
    const fs = obj.style.fontSize || 18;
    const color = escapeXml(obj.style.textColor || obj.style.stroke || '#0f172a');
    const lines = obj.text.split('\n');
    const tspans = lines
      .map(
        (line, idx) =>
          `<tspan x="${obj.x + 4}" dy="${idx === 0 ? 0 : fs * 1.35}">${escapeXml(line)}</tspan>`
      )
      .join('');
    return `<g opacity="${opacity}"${transformAttr}><text x="${obj.x + 4}" y="${obj.y + fs}" font-family="${fontFamily}" font-size="${fs}" fill="${color}">${tspans}</text></g>`;
  }

  if (obj.type === 'frame') {
    return `<g opacity="${opacity}"${transformAttr}><rect x="${obj.x}" y="${obj.y}" width="${obj.width}" height="${obj.height}" rx="8" fill="rgba(148,163,184,0.06)" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="6 4" /><text x="${obj.x + 8}" y="${obj.y - 8}" font-family="Plus Jakarta Sans, sans-serif" font-size="13" font-weight="600" fill="#475569">${escapeXml(obj.title)}</text></g>`;
  }

  if (obj.type === 'image') {
    const safeSrc = escapeXml(obj.src);
    return `<g opacity="${opacity}"${transformAttr}><image href="${safeSrc}" x="${obj.x}" y="${obj.y}" width="${obj.width}" height="${obj.height}" preserveAspectRatio="xMidYMid slice" /></g>`;
  }

  return '';
}

export function buildWhiteboardSvg(
  objects: WhiteboardObject[],
  options: {
    background?: string | null;
    padding?: number;
    fixedBox?: { x: number; y: number; width: number; height: number };
  } = {}
): string {
  const padding = options.padding ?? 32;
  const sorted = [...objects].sort((a, b) => a.zIndex - b.zIndex);
  const bounds = options.fixedBox ?? getCombinedBounds(sorted) ?? { x: 0, y: 0, width: 640, height: 360 };
  const vx = bounds.x - (options.fixedBox ? 0 : padding);
  const vy = bounds.y - (options.fixedBox ? 0 : padding);
  const vw = Math.max(100, bounds.width + (options.fixedBox ? 0 : padding * 2));
  const vh = Math.max(80, bounds.height + (options.fixedBox ? 0 : padding * 2));

  const bgRect = options.background
    ? `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${escapeXml(options.background)}" />`
    : '';

  const content = sorted.map(renderObjectToSvg).join('\n  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}">\n  ${bgRect}\n  ${content}\n</svg>`;
}
