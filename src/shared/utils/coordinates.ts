import type { Point, Viewport, WhiteboardObject } from '../types';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 5.0;
export const GRID_SIZE = 24;

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function screenToWorld(screen: Point, viewport: Viewport): Point {
  return {
    x: (screen.x - viewport.x) / viewport.zoom,
    y: (screen.y - viewport.y) / viewport.zoom,
  };
}

export function worldToScreen(world: Point, viewport: Viewport): Point {
  return {
    x: world.x * viewport.zoom + viewport.x,
    y: world.y * viewport.zoom + viewport.y,
  };
}

export function zoomAtScreenPoint(
  viewport: Viewport,
  screenPoint: Point,
  nextZoomRaw: number
): Viewport {
  const nextZoom = clampZoom(nextZoomRaw);
  const worldBefore = screenToWorld(screenPoint, viewport);
  return {
    x: screenPoint.x - worldBefore.x * nextZoom,
    y: screenPoint.y - worldBefore.y * nextZoom,
    zoom: nextZoom,
  };
}

export function snapValue(value: number, gridSize: number = GRID_SIZE): number {
  return Math.round(value / gridSize) * gridSize;
}

export function getObjectBounds(obj: WhiteboardObject): BoundingBox {
  if (obj.type === 'line' || obj.type === 'arrow') {
    const [p1, p2] = obj.points;
    const minX = Math.min(p1.x, p2.x);
    const minY = Math.min(p1.y, p2.y);
    const maxX = Math.max(p1.x, p2.x);
    const maxY = Math.max(p1.y, p2.y);
    return {
      x: minX,
      y: minY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    };
  }
  return {
    x: obj.x,
    y: obj.y,
    width: obj.width,
    height: obj.height,
  };
}

export function getCombinedBounds(objects: WhiteboardObject[]): BoundingBox | null {
  if (objects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const obj of objects) {
    const b = getObjectBounds(obj);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export function computeZoomToFit(
  objects: WhiteboardObject[],
  viewportWidth: number,
  viewportHeight: number,
  padding: number = 64
): Viewport {
  const bounds = getCombinedBounds(objects);
  if (!bounds || viewportWidth <= 0 || viewportHeight <= 0) {
    return { x: viewportWidth / 2, y: viewportHeight / 2, zoom: 1 };
  }
  const availW = Math.max(100, viewportWidth - padding * 2);
  const availH = Math.max(100, viewportHeight - padding * 2);
  const zoom = clampZoom(Math.min(availW / bounds.width, availH / bounds.height, 1.5));
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  return {
    x: viewportWidth / 2 - cx * zoom,
    y: viewportHeight / 2 - cy * zoom,
    zoom,
  };
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

function rotatePointAround(p: Point, center: Point, angleDeg: number): Point {
  if (!angleDeg) return p;
  const rad = (-angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

export function hitTestObject(
  worldPoint: Point,
  obj: WhiteboardObject,
  tolerance: number = 8
): boolean {
  if (obj.type === 'line' || obj.type === 'arrow') {
    const [p1, p2] = obj.points;
    return distanceToSegment(worldPoint, p1, p2) <= Math.max(tolerance, obj.style.strokeWidth + 4);
  }

  if (obj.type === 'pen') {
    const b = getObjectBounds(obj);
    if (
      worldPoint.x < b.x - tolerance ||
      worldPoint.x > b.x + b.width + tolerance ||
      worldPoint.y < b.y - tolerance ||
      worldPoint.y > b.y + b.height + tolerance
    ) {
      return false;
    }
    if (obj.points.length === 1) {
      const pt = { x: obj.x + obj.points[0].x, y: obj.y + obj.points[0].y };
      return Math.hypot(worldPoint.x - pt.x, worldPoint.y - pt.y) <= tolerance;
    }
    for (let i = 0; i < obj.points.length - 1; i++) {
      const a = { x: obj.x + obj.points[i].x, y: obj.y + obj.points[i].y };
      const p = { x: obj.x + obj.points[i + 1].x, y: obj.y + obj.points[i + 1].y };
      if (distanceToSegment(worldPoint, a, p) <= Math.max(tolerance, obj.style.strokeWidth + 4)) {
        return true;
      }
    }
    return false;
  }

  const center = { x: obj.x + obj.width / 2, y: obj.y + obj.height / 2 };
  const local = rotatePointAround(worldPoint, center, obj.rotation);

  if (obj.type === 'ellipse') {
    const rx = Math.max(1, obj.width / 2 + tolerance);
    const ry = Math.max(1, obj.height / 2 + tolerance);
    const nx = (local.x - center.x) / rx;
    const ny = (local.y - center.y) / ry;
    return nx * nx + ny * ny <= 1;
  }

  if (obj.type === 'frame') {
    // Allow clicking frame header bar or border
    const inHeader =
      local.x >= obj.x - tolerance &&
      local.x <= obj.x + Math.min(obj.width, 220) + tolerance &&
      local.y >= obj.y - 28 - tolerance &&
      local.y <= obj.y + 8;
    const onBorder =
      local.x >= obj.x - tolerance &&
      local.x <= obj.x + obj.width + tolerance &&
      local.y >= obj.y - tolerance &&
      local.y <= obj.y + obj.height + tolerance &&
      (local.x <= obj.x + tolerance * 1.5 ||
        local.x >= obj.x + obj.width - tolerance * 1.5 ||
        local.y <= obj.y + tolerance * 1.5 ||
        local.y >= obj.y + obj.height - tolerance * 1.5);
    return inHeader || onBorder;
  }

  return (
    local.x >= obj.x - tolerance &&
    local.x <= obj.x + obj.width + tolerance &&
    local.y >= obj.y - tolerance &&
    local.y <= obj.y + obj.height + tolerance
  );
}

export function hitTestTopObject(
  worldPoint: Point,
  objects: WhiteboardObject[],
  tolerance: number = 8
): WhiteboardObject | null {
  const sorted = [...objects].sort((a, b) => b.zIndex - a.zIndex);
  // Check non-frame objects first so clicking inside a frame selects inner objects cleanly
  for (const obj of sorted) {
    if (obj.type !== 'frame' && hitTestObject(worldPoint, obj, tolerance)) {
      return obj;
    }
  }
  for (const obj of sorted) {
    if (obj.type === 'frame' && hitTestObject(worldPoint, obj, tolerance)) {
      return obj;
    }
  }
  return null;
}

export function rectsIntersect(a: BoundingBox, b: BoundingBox): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function getShapeAnchorPoint(obj: WhiteboardObject, targetPoint: Point): Point {
  const bounds = getObjectBounds(obj);
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const anchors: Point[] = [
    { x: cx, y: bounds.y },
    { x: bounds.x + bounds.width, y: cy },
    { x: cx, y: bounds.y + bounds.height },
    { x: bounds.x, y: cy },
  ];
  let best = anchors[0];
  let bestDist = Infinity;
  for (const a of anchors) {
    const d = Math.hypot(targetPoint.x - a.x, targetPoint.y - a.y);
    if (d < bestDist) {
      bestDist = d;
      best = a;
    }
  }
  return best;
}
