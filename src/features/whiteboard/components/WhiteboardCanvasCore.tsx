import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_FONT_CSS, resolveFontCssFamily } from '../../../shared/constants/fonts';
import type {
  GridType,
  Point,
  TextObject,
  Viewport,
  WhiteboardObject,
} from '../../../shared/types';
import {
  getCombinedBounds,
  getObjectBounds,
  getShapeAnchorPoint,
  hitTestTopObject,
  rectsIntersect,
  screenToWorld,
  snapValue,
  zoomAtScreenPoint,
  type BoundingBox,
} from '../../../shared/utils/coordinates';
import { renderWhiteboardScene } from '../rendering/canvas-renderer';

export type WhiteboardTool =
  | 'select'
  | 'hand'
  | 'pen'
  | 'eraser'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'line'
  | 'arrow'
  | 'sticky'
  | 'text'
  | 'frame';

export interface ActiveToolStyle {
  stroke: string;
  fill: string;
  strokeWidth: number;
  opacity: number;
  stickyColor: string;
  fontSize: number;
  fontFamily?: string;
  dashed: boolean;
}

interface WhiteboardCanvasCoreProps {
  objects: WhiteboardObject[];
  viewport: Viewport;
  background: string;
  gridType: GridType;
  gridVisible: boolean;
  snapToGrid?: boolean;
  tool: WhiteboardTool;
  toolStyle: ActiveToolStyle;
  selectedIds: string[];
  onSelectIds: (ids: string[]) => void;
  onChangeTool?: (tool: WhiteboardTool) => void;
  onViewportChange: (viewport: Viewport, commit?: boolean) => void;
  onCommitObjects: (
    nextObjects: WhiteboardObject[],
    historyLabel: string,
    coalesceKey?: string
  ) => void;
  testId?: string;
}

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'rotate' | 'p1' | 'p2';

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export const WhiteboardCanvasCore: React.FC<WhiteboardCanvasCoreProps> = ({
  objects,
  viewport,
  background,
  gridType,
  gridVisible,
  snapToGrid = false,
  tool,
  toolStyle,
  selectedIds,
  onSelectIds,
  onChangeTool,
  onViewportChange,
  onCommitObjects,
  testId = 'whiteboard-canvas',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Mutable refs for 60fps interaction without React re-renders
  const objectsRef = useRef(objects);
  const viewportRef = useRef(viewport);
  const selectedIdsRef = useRef(new Set(selectedIds));
  const marqueeRef = useRef<BoundingBox | null>(null);
  const previewObjectsRef = useRef<WhiteboardObject[] | null>(null);
  const dirtyRef = useRef(true);
  const spaceDownRef = useRef(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastTapRef = useRef<{ time: number; screenPt: Point; pointerType: string } | null>(null);
  const lastDblTriggerAtRef = useRef(0);
  const activeEditSessionRef = useRef<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [draftTextObject, setDraftTextObject] = useState<TextObject | null>(null);

  objectsRef.current = objects;
  viewportRef.current = viewport;
  selectedIdsRef.current = new Set(selectedIds);

  useEffect(() => {
    if (editingId && textareaRef.current) {
      textareaRef.current.focus();
      const len = textareaRef.current.value.length;
      textareaRef.current.setSelectionRange(len, len);
    }
  }, [editingId]);

  const requestDraw = useCallback(() => {
    dirtyRef.current = true;
  }, []);

  useEffect(() => {
    requestDraw();
  }, [objects, viewport, background, gridType, gridVisible, selectedIds, requestDraw]);

  // Ensure Google Fonts used by canvas objects/tool are fetched and trigger a redraw once loaded
  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    const fontsToLoad = new Set<string>();
    if (toolStyle.fontFamily) fontsToLoad.add(resolveFontCssFamily(toolStyle.fontFamily));
    for (const obj of objects) {
      if (obj.style.fontFamily) fontsToLoad.add(resolveFontCssFamily(obj.style.fontFamily));
    }
    let cancelled = false;
    Promise.allSettled(
      Array.from(fontsToLoad).map((ff) => document.fonts.load(`500 16px ${ff}`))
    ).then(() => {
      if (!cancelled) requestDraw();
    });
    const onFontsDone = () => requestDraw();
    document.fonts.addEventListener?.('loadingdone', onFontsDone);
    return () => {
      cancelled = true;
      document.fonts.removeEventListener?.('loadingdone', onFontsDone);
    };
  }, [objects, toolStyle.fontFamily, requestDraw]);

  // Animation loop for dirty-flag rendering
  useEffect(() => {
    let rafId = 0;
    const loop = () => {
      if (dirtyRef.current && canvasRef.current && containerRef.current) {
        dirtyRef.current = false;
        const rect = containerRef.current.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const targetW = Math.max(1, Math.floor(rect.width * dpr));
        const targetH = Math.max(1, Math.floor(rect.height * dpr));
        if (canvasRef.current.width !== targetW || canvasRef.current.height !== targetH) {
          canvasRef.current.width = targetW;
          canvasRef.current.height = targetH;
        }
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          renderWhiteboardScene(
            ctx,
            rect.width,
            rect.height,
            previewObjectsRef.current ?? objectsRef.current,
            viewportRef.current,
            {
              background,
              gridType,
              gridVisible,
              selectedIds: selectedIdsRef.current,
              marqueeBox: marqueeRef.current,
              onImageLoad: requestDraw,
            }
          );
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [background, gridType, gridVisible, requestDraw]);

  useEffect(() => {
    const onResize = () => requestDraw();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [requestDraw]);

  // Spacebar pan tracking
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !editingId) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA' && !document.activeElement?.getAttribute('contenteditable')) {
          spaceDownRef.current = true;
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceDownRef.current = false;
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [editingId]);

  const interactionRef = useRef<{
    mode:
      | 'none'
      | 'pan'
      | 'pen'
      | 'erase'
      | 'create-shape'
      | 'create-connector'
      | 'move'
      | 'resize'
      | 'marquee';
    startScreen: Point;
    startWorld: Point;
    startViewport: Viewport;
    initialObjects: WhiteboardObject[];
    activeHandle?: HandleDir;
    initialBounds?: BoundingBox;
    draftId?: string;
    penPoints?: Point[];
    moved?: boolean;
  }>({
    mode: 'none',
    startScreen: { x: 0, y: 0 },
    startWorld: { x: 0, y: 0 },
    startViewport: viewport,
    initialObjects: [],
  });

  const getLocalScreenPoint = (clientX: number, clientY: number): Point => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const hitTestHandle = (worldPt: Point, selected: WhiteboardObject[]): HandleDir | null => {
    if (selected.length === 0) return null;
    const tol = 10 / viewportRef.current.zoom;
    if (selected.length === 1 && (selected[0].type === 'line' || selected[0].type === 'arrow')) {
      const [p1, p2] = selected[0].points;
      if (Math.hypot(worldPt.x - p1.x, worldPt.y - p1.y) <= tol) return 'p1';
      if (Math.hypot(worldPt.x - p2.x, worldPt.y - p2.y) <= tol) return 'p2';
      return null;
    }
    const b = getCombinedBounds(selected);
    if (!b) return null;
    if (selected.length === 1 && !selected[0].locked) {
      const rx = b.x + b.width / 2;
      const ry = b.y - 24 / viewportRef.current.zoom;
      if (Math.hypot(worldPt.x - rx, worldPt.y - ry) <= tol) return 'rotate';
    }
    const map: Array<[HandleDir, Point]> = [
      ['nw', { x: b.x, y: b.y }],
      ['n', { x: b.x + b.width / 2, y: b.y }],
      ['ne', { x: b.x + b.width, y: b.y }],
      ['e', { x: b.x + b.width, y: b.y + b.height / 2 }],
      ['se', { x: b.x + b.width, y: b.y + b.height }],
      ['s', { x: b.x + b.width / 2, y: b.y + b.height }],
      ['sw', { x: b.x, y: b.y + b.height }],
      ['w', { x: b.x, y: b.y + b.height / 2 }],
    ];
    for (const [dir, pt] of map) {
      if (Math.abs(worldPt.x - pt.x) <= tol && Math.abs(worldPt.y - pt.y) <= tol) {
        return dir;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (editingId) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    const worldPt = screenToWorld(screenPt, viewportRef.current);

    if (e.button === 1 || tool === 'hand' || spaceDownRef.current) {
      interactionRef.current = {
        mode: 'pan',
        startScreen: screenPt,
        startWorld: worldPt,
        startViewport: { ...viewportRef.current },
        initialObjects: objectsRef.current,
      };
      return;
    }

    if (tool === 'pen') {
      const id = createId('pen');
      const startPt = { x: 0, y: 0 };
      const nextZ =
        objectsRef.current.reduce((max, o) => Math.max(max, o.zIndex), 0) + 1;
      const newObj: WhiteboardObject = {
        id,
        type: 'pen',
        x: worldPt.x,
        y: worldPt.y,
        width: 1,
        height: 1,
        rotation: 0,
        zIndex: nextZ,
        locked: false,
        points: [startPt],
        style: {
          stroke: toolStyle.stroke,
          fill: 'transparent',
          strokeWidth: toolStyle.strokeWidth,
          opacity: toolStyle.opacity,
          dashed: toolStyle.dashed,
        },
      };
      previewObjectsRef.current = [...objectsRef.current, newObj];
      interactionRef.current = {
        mode: 'pen',
        startScreen: screenPt,
        startWorld: worldPt,
        startViewport: viewportRef.current,
        initialObjects: objectsRef.current,
        draftId: id,
        penPoints: [worldPt],
      };
      requestDraw();
      return;
    }

    if (tool === 'eraser') {
      const hit = hitTestTopObject(worldPt, objectsRef.current, 10 / viewportRef.current.zoom);
      interactionRef.current = {
        mode: 'erase',
        startScreen: screenPt,
        startWorld: worldPt,
        startViewport: viewportRef.current,
        initialObjects: objectsRef.current,
        moved: false,
      };
      if (hit && !hit.locked) {
        previewObjectsRef.current = objectsRef.current.filter((o) => o.id !== hit.id);
        interactionRef.current.moved = true;
        requestDraw();
      }
      return;
    }

    if (tool === 'sticky') {
      const nextZ =
        objectsRef.current.reduce((max, o) => Math.max(max, o.zIndex), 0) + 1;
      const x = snapToGrid ? snapValue(worldPt.x) : worldPt.x;
      const y = snapToGrid ? snapValue(worldPt.y) : worldPt.y;
      const id = createId(tool);
      const newObj: WhiteboardObject = {
        id,
        type: 'sticky',
        x,
        y,
        width: 180,
        height: 150,
        rotation: 0,
        zIndex: nextZ,
        locked: false,
        stickyColor: toolStyle.stickyColor,
        text: 'Sticky Note',
        style: {
          stroke: '#eab308',
          fill: toolStyle.stickyColor,
          strokeWidth: 1,
          opacity: 1,
          fontSize: 15,
          fontFamily: resolveFontCssFamily(toolStyle.fontFamily),
        },
      };

      const updated = [...objectsRef.current, newObj];
      onCommitObjects(updated, 'Add sticky');
      onSelectIds([id]);
      onChangeTool?.('select');
      return;
    }

    if (tool === 'text') {
      startNewTextAtWorldPoint(worldPt);
      return;
    }

    if (
      tool === 'rect' ||
      tool === 'ellipse' ||
      tool === 'diamond' ||
      tool === 'triangle' ||
      tool === 'frame'
    ) {
      const id = createId(tool);
      const nextZ =
        tool === 'frame'
          ? 0
          : objectsRef.current.reduce((max, o) => Math.max(max, o.zIndex), 0) + 1;
      const sx = snapToGrid ? snapValue(worldPt.x) : worldPt.x;
      const sy = snapToGrid ? snapValue(worldPt.y) : worldPt.y;
      const draft: WhiteboardObject =
        tool === 'frame'
          ? {
              id,
              type: 'frame',
              title: 'Frame',
              x: sx,
              y: sy,
              width: 10,
              height: 10,
              rotation: 0,
              zIndex: nextZ,
              locked: false,
              style: {
                stroke: '#94a3b8',
                fill: 'transparent',
                strokeWidth: 1.5,
                opacity: 1,
              },
            }
          : {
              id,
              type: tool,
              x: sx,
              y: sy,
              width: 10,
              height: 10,
              rotation: 0,
              zIndex: nextZ,
              locked: false,
              text: '',
              style: {
                stroke: toolStyle.stroke,
                fill: toolStyle.fill,
                strokeWidth: toolStyle.strokeWidth,
                opacity: toolStyle.opacity,
                fontSize: toolStyle.fontSize,
                fontFamily: resolveFontCssFamily(toolStyle.fontFamily),
                dashed: toolStyle.dashed,
              },
            };
      previewObjectsRef.current = [...objectsRef.current, draft];
      interactionRef.current = {
        mode: 'create-shape',
        startScreen: screenPt,
        startWorld: { x: sx, y: sy },
        startViewport: viewportRef.current,
        initialObjects: objectsRef.current,
        draftId: id,
      };
      requestDraw();
      return;
    }

    if (tool === 'line' || tool === 'arrow') {
      const id = createId(tool);
      const nextZ =
        objectsRef.current.reduce((max, o) => Math.max(max, o.zIndex), 0) + 1;
      const hitStart = hitTestTopObject(worldPt, objectsRef.current, 12);
      const p1 =
        hitStart && hitStart.type !== 'line' && hitStart.type !== 'arrow' && hitStart.type !== 'pen'
          ? getShapeAnchorPoint(hitStart, worldPt)
          : worldPt;

      const draft: WhiteboardObject = {
        id,
        type: tool,
        x: p1.x,
        y: p1.y,
        width: 1,
        height: 1,
        rotation: 0,
        zIndex: nextZ,
        locked: false,
        points: [p1, p1],
        startObjectId: hitStart?.id,
        style: {
          stroke: toolStyle.stroke,
          fill: 'transparent',
          strokeWidth: toolStyle.strokeWidth,
          opacity: toolStyle.opacity,
          dashed: toolStyle.dashed,
        },
      };
      previewObjectsRef.current = [...objectsRef.current, draft];
      interactionRef.current = {
        mode: 'create-connector',
        startScreen: screenPt,
        startWorld: p1,
        startViewport: viewportRef.current,
        initialObjects: objectsRef.current,
        draftId: id,
      };
      requestDraw();
      return;
    }

    // Select mode
    const selectedObjs = objectsRef.current.filter((o) =>
      selectedIdsRef.current.has(o.id)
    );
    const handle = hitTestHandle(worldPt, selectedObjs);
    if (handle && selectedObjs.some((o) => !o.locked)) {
      interactionRef.current = {
        mode: 'resize',
        startScreen: screenPt,
        startWorld: worldPt,
        startViewport: viewportRef.current,
        initialObjects: objectsRef.current,
        activeHandle: handle,
        initialBounds: getCombinedBounds(selectedObjs) || undefined,
        moved: false,
      };
      return;
    }

    const hit = hitTestTopObject(worldPt, objectsRef.current, 8 / viewportRef.current.zoom);
    if (hit) {
      let nextSelection: string[];
      if (e.shiftKey) {
        const set = new Set(selectedIdsRef.current);
        if (set.has(hit.id)) set.delete(hit.id);
        else set.add(hit.id);
        nextSelection = Array.from(set);
      } else if (selectedIdsRef.current.has(hit.id)) {
        nextSelection = Array.from(selectedIdsRef.current);
      } else if (hit.groupId) {
        nextSelection = objectsRef.current
          .filter((o) => o.groupId === hit.groupId)
          .map((o) => o.id);
      } else {
        nextSelection = [hit.id];
      }
      onSelectIds(nextSelection);

      if (!hit.locked) {
        interactionRef.current = {
          mode: 'move',
          startScreen: screenPt,
          startWorld: worldPt,
          startViewport: viewportRef.current,
          initialObjects: objectsRef.current,
          moved: false,
        };
      }
      return;
    }

    if (!e.shiftKey) {
      onSelectIds([]);
    }
    marqueeRef.current = { x: worldPt.x, y: worldPt.y, width: 0, height: 0 };
    interactionRef.current = {
      mode: 'marquee',
      startScreen: screenPt,
      startWorld: worldPt,
      startViewport: viewportRef.current,
      initialObjects: objectsRef.current,
    };
    requestDraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const inter = interactionRef.current;
    if (inter.mode === 'none') return;

    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    const worldPt = screenToWorld(screenPt, viewportRef.current);

    if (inter.mode === 'pan') {
      const dx = screenPt.x - inter.startScreen.x;
      const dy = screenPt.y - inter.startScreen.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        inter.moved = true;
      }
      onViewportChange(
        {
          ...inter.startViewport,
          x: inter.startViewport.x + dx,
          y: inter.startViewport.y + dy,
        },
        false
      );
      return;
    }

    if (inter.mode === 'pen' && inter.draftId && inter.penPoints) {
      const last = inter.penPoints[inter.penPoints.length - 1];
      if (Math.hypot(worldPt.x - last.x, worldPt.y - last.y) < 2) return;
      inter.penPoints.push(worldPt);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of inter.penPoints) {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x);
        maxY = Math.max(maxY, p.y);
      }
      const relPts = inter.penPoints.map((p) => ({ x: p.x - minX, y: p.y - minY }));
      previewObjectsRef.current = (previewObjectsRef.current ?? inter.initialObjects).map((o) =>
        o.id === inter.draftId && o.type === 'pen'
          ? {
              ...o,
              x: minX,
              y: minY,
              width: Math.max(1, maxX - minX),
              height: Math.max(1, maxY - minY),
              points: relPts,
            }
          : o
      );
      requestDraw();
      return;
    }

    if (inter.mode === 'erase') {
      const current = previewObjectsRef.current ?? inter.initialObjects;
      const hit = hitTestTopObject(worldPt, current, 10 / viewportRef.current.zoom);
      if (hit && !hit.locked) {
        previewObjectsRef.current = current.filter((o) => o.id !== hit.id);
        inter.moved = true;
        requestDraw();
      }
      return;
    }

    if (inter.mode === 'create-shape' && inter.draftId) {
      const wx = snapToGrid ? snapValue(worldPt.x) : worldPt.x;
      const wy = snapToGrid ? snapValue(worldPt.y) : worldPt.y;
      const x = Math.min(inter.startWorld.x, wx);
      const y = Math.min(inter.startWorld.y, wy);
      const width = Math.max(12, Math.abs(wx - inter.startWorld.x));
      const height = Math.max(12, Math.abs(wy - inter.startWorld.y));
      previewObjectsRef.current = (previewObjectsRef.current ?? inter.initialObjects).map((o) =>
        o.id === inter.draftId ? { ...o, x, y, width, height } : o
      );
      requestDraw();
      return;
    }

    if (inter.mode === 'create-connector' && inter.draftId) {
      const hitEnd = hitTestTopObject(worldPt, inter.initialObjects, 12);
      const p2 =
        hitEnd && hitEnd.type !== 'line' && hitEnd.type !== 'arrow' && hitEnd.type !== 'pen'
          ? getShapeAnchorPoint(hitEnd, worldPt)
          : worldPt;

      previewObjectsRef.current = (previewObjectsRef.current ?? inter.initialObjects).map((o) =>
        o.id === inter.draftId && (o.type === 'line' || o.type === 'arrow')
          ? {
              ...o,
              points: [o.points[0], p2],
              endObjectId: hitEnd?.id,
              x: Math.min(o.points[0].x, p2.x),
              y: Math.min(o.points[0].y, p2.y),
              width: Math.max(1, Math.abs(p2.x - o.points[0].x)),
              height: Math.max(1, Math.abs(p2.y - o.points[0].y)),
            }
          : o
      );
      requestDraw();
      return;
    }

    if (inter.mode === 'move') {
      const dxRaw = worldPt.x - inter.startWorld.x;
      const dyRaw = worldPt.y - inter.startWorld.y;
      const dx = snapToGrid ? snapValue(dxRaw) : dxRaw;
      const dy = snapToGrid ? snapValue(dyRaw) : dyRaw;
      if (Math.abs(dxRaw) > 1 || Math.abs(dyRaw) > 1) {
        inter.moved = true;
      }

      const movedSet = new Set(selectedIdsRef.current);
      // If a frame is selected, also move objects whose center lies inside that frame
      for (const obj of inter.initialObjects) {
        if (obj.type === 'frame' && movedSet.has(obj.id)) {
          for (const inner of inter.initialObjects) {
            if (inner.id !== obj.id) {
              const b = getObjectBounds(inner);
              const cx = b.x + b.width / 2;
              const cy = b.y + b.height / 2;
              if (cx >= obj.x && cx <= obj.x + obj.width && cy >= obj.y && cy <= obj.y + obj.height) {
                movedSet.add(inner.id);
              }
            }
          }
        }
      }

      previewObjectsRef.current = inter.initialObjects.map((o) => {
        if (!movedSet.has(o.id) || o.locked) return o;
        if (o.type === 'line' || o.type === 'arrow') {
          return {
            ...o,
            x: o.x + dx,
            y: o.y + dy,
            points: [
              { x: o.points[0].x + dx, y: o.points[0].y + dy },
              { x: o.points[1].x + dx, y: o.points[1].y + dy },
            ],
          };
        }
        return { ...o, x: o.x + dx, y: o.y + dy };
      });
      requestDraw();
      return;
    }

    if (inter.mode === 'resize' && inter.activeHandle) {
      inter.moved = true;
      const handle = inter.activeHandle;

      if (handle === 'p1' || handle === 'p2') {
        const selectedId = Array.from(selectedIdsRef.current)[0];
        previewObjectsRef.current = inter.initialObjects.map((o) => {
          if (o.id !== selectedId || (o.type !== 'line' && o.type !== 'arrow')) return o;
          const pts: [Point, Point] =
            handle === 'p1' ? [worldPt, o.points[1]] : [o.points[0], worldPt];
          return {
            ...o,
            points: pts,
            x: Math.min(pts[0].x, pts[1].x),
            y: Math.min(pts[0].y, pts[1].y),
            width: Math.max(1, Math.abs(pts[1].x - pts[0].x)),
            height: Math.max(1, Math.abs(pts[1].y - pts[0].y)),
          };
        });
        requestDraw();
        return;
      }

      if (handle === 'rotate' && inter.initialBounds) {
        const b = inter.initialBounds;
        const cx = b.x + b.width / 2;
        const cy = b.y + b.height / 2;
        const angle = (Math.atan2(worldPt.y - cy, worldPt.x - cx) * 180) / Math.PI + 90;
        const selectedId = Array.from(selectedIdsRef.current)[0];
        previewObjectsRef.current = inter.initialObjects.map((o) =>
          o.id === selectedId && !o.locked ? { ...o, rotation: Math.round(angle) } : o
        );
        requestDraw();
        return;
      }

      if (inter.initialBounds) {
        const b = inter.initialBounds;
        let nx = b.x;
        let ny = b.y;
        let nw = b.width;
        let nh = b.height;

        if (handle.includes('e')) nw = Math.max(20, worldPt.x - b.x);
        if (handle.includes('s')) nh = Math.max(20, worldPt.y - b.y);
        if (handle.includes('w')) {
          const right = b.x + b.width;
          nx = Math.min(worldPt.x, right - 20);
          nw = right - nx;
        }
        if (handle.includes('n')) {
          const bottom = b.y + b.height;
          ny = Math.min(worldPt.y, bottom - 20);
          nh = bottom - ny;
        }

        const sx = nw / Math.max(1, b.width);
        const sy = nh / Math.max(1, b.height);

        previewObjectsRef.current = inter.initialObjects.map((o) => {
          if (!selectedIdsRef.current.has(o.id) || o.locked) return o;
          if (o.type === 'pen') {
            return {
              ...o,
              x: nx + (o.x - b.x) * sx,
              y: ny + (o.y - b.y) * sy,
              width: Math.max(1, o.width * sx),
              height: Math.max(1, o.height * sy),
              points: o.points.map((pt) => ({ x: pt.x * sx, y: pt.y * sy })),
            };
          }
          if (o.type === 'line' || o.type === 'arrow') return o;
          return {
            ...o,
            x: nx + (o.x - b.x) * sx,
            y: ny + (o.y - b.y) * sy,
            width: Math.max(16, o.width * sx),
            height: Math.max(16, o.height * sy),
          };
        });
        requestDraw();
      }
      return;
    }

    if (inter.mode === 'marquee') {
      marqueeRef.current = {
        x: Math.min(inter.startWorld.x, worldPt.x),
        y: Math.min(inter.startWorld.y, worldPt.y),
        width: Math.abs(worldPt.x - inter.startWorld.x),
        height: Math.abs(worldPt.y - inter.startWorld.y),
      };
      requestDraw();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const inter = interactionRef.current;
    const mode = inter.mode;
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    const tapDistance = Math.hypot(
      screenPt.x - inter.startScreen.x,
      screenPt.y - inter.startScreen.y
    );

    interactionRef.current = {
      mode: 'none',
      startScreen: { x: 0, y: 0 },
      startWorld: { x: 0, y: 0 },
      startViewport: viewportRef.current,
      initialObjects: objectsRef.current,
    };

    if (mode === 'pan') {
      onViewportChange(viewportRef.current, true);
      if (!inter.moved && tapDistance <= 16 && e.pointerType !== 'mouse') {
        const now = Date.now();
        const prev = lastTapRef.current;
        if (prev && now - prev.time < 350 && Math.hypot(screenPt.x - prev.screenPt.x, screenPt.y - prev.screenPt.y) <= 28) {
          lastTapRef.current = null;
          lastDblTriggerAtRef.current = now;
          openInlineTextAtScreenPoint(screenPt);
          return;
        }
        lastTapRef.current = { time: now, screenPt, pointerType: e.pointerType };
      }
      return;
    }

    if (mode === 'pen' && previewObjectsRef.current) {
      const committed = previewObjectsRef.current;
      previewObjectsRef.current = null;
      onCommitObjects(committed, 'Draw stroke');
      return;
    }

    if (mode === 'erase') {
      if (inter.moved && previewObjectsRef.current) {
        const committed = previewObjectsRef.current;
        previewObjectsRef.current = null;
        onCommitObjects(committed, 'Erase object');
      } else {
        previewObjectsRef.current = null;
      }
      return;
    }

    if ((mode === 'create-shape' || mode === 'create-connector') && previewObjectsRef.current && inter.draftId) {
      let committed = previewObjectsRef.current;
      const created = committed.find((o) => o.id === inter.draftId);
      if (created && (created.type === 'rect' || created.type === 'ellipse' || created.type === 'diamond' || created.type === 'triangle' || created.type === 'frame')) {
        if (created.width < 20 && created.height < 20) {
          committed = committed.map((o) =>
            o.id === inter.draftId
              ? {
                  ...o,
                  width: created.type === 'frame' ? 420 : 140,
                  height: created.type === 'frame' ? 280 : 90,
                }
              : o
          );
        }
      }
      previewObjectsRef.current = null;
      onCommitObjects(committed, `Add ${created?.type || 'shape'}`);
      onSelectIds([inter.draftId]);
      onChangeTool?.('select');
      return;
    }

    if ((mode === 'move' || mode === 'resize') && inter.moved && previewObjectsRef.current) {
      const committed = previewObjectsRef.current;
      previewObjectsRef.current = null;
      onCommitObjects(committed, mode === 'move' ? 'Move object' : 'Resize object');
      return;
    }

    if (mode === 'marquee') {
      const box = marqueeRef.current;
      marqueeRef.current = null;
      if (box && (box.width > 4 || box.height > 4)) {
        const hits = objectsRef.current
          .filter((o) => rectsIntersect(getObjectBounds(o), box))
          .map((o) => o.id);
        onSelectIds(hits);
      }
      requestDraw();
    }

    if (!inter.moved && tapDistance <= 16 && e.pointerType !== 'mouse') {
      const now = Date.now();
      const prev = lastTapRef.current;
      if (prev && now - prev.time < 350 && Math.hypot(screenPt.x - prev.screenPt.x, screenPt.y - prev.screenPt.y) <= 28) {
        lastTapRef.current = null;
        lastDblTriggerAtRef.current = now;
        openInlineTextAtScreenPoint(screenPt);
      } else {
        lastTapRef.current = { time: now, screenPt, pointerType: e.pointerType };
      }
    }

    previewObjectsRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    if (e.ctrlKey || e.metaKey) {
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      const next = zoomAtScreenPoint(viewportRef.current, screenPt, viewportRef.current.zoom * factor);
      onViewportChange(next, true);
    } else {
      onViewportChange(
        {
          ...viewportRef.current,
          x: viewportRef.current.x - e.deltaX,
          y: viewportRef.current.y - e.deltaY,
        },
        true
      );
    }
  };

  const startNewTextAtWorldPoint = (worldPt: Point) => {
    const nextZ = objectsRef.current.reduce((max, o) => Math.max(max, o.zIndex), 0) + 1;
    const x = snapToGrid ? snapValue(worldPt.x) : worldPt.x;
    const y = snapToGrid ? snapValue(worldPt.y - 12) : worldPt.y - 12;
    const id = createId('text');
    const newObj: TextObject = {
      id,
      type: 'text',
      x,
      y,
      width: 240,
      height: 48,
      rotation: 0,
      zIndex: nextZ,
      locked: false,
      text: '',
      style: {
        stroke: toolStyle.stroke,
        fill: 'transparent',
        strokeWidth: 1,
        opacity: 1,
        fontSize: toolStyle.fontSize || 18,
        fontFamily: resolveFontCssFamily(toolStyle.fontFamily),
        textColor: toolStyle.stroke,
      },
    };
    activeEditSessionRef.current = id;
    setDraftTextObject(newObj);
    setEditingId(id);
    setEditingText('');
    onSelectIds([id]);
    onChangeTool?.('select');
  };

  const openInlineTextAtScreenPoint = (screenPt: Point) => {
    const worldPt = screenToWorld(screenPt, viewportRef.current);
    const hit = hitTestTopObject(worldPt, objectsRef.current, 8 / viewportRef.current.zoom);
    if (hit) {
      if (hit.locked) return;
      if (
        hit.type === 'sticky' ||
        hit.type === 'text' ||
        hit.type === 'rect' ||
        hit.type === 'ellipse' ||
        hit.type === 'diamond' ||
        hit.type === 'triangle'
      ) {
        activeEditSessionRef.current = hit.id;
        setDraftTextObject(null);
        setEditingId(hit.id);
        setEditingText(hit.text || '');
      } else if (hit.type === 'frame') {
        activeEditSessionRef.current = hit.id;
        setDraftTextObject(null);
        setEditingId(hit.id);
        setEditingText(hit.title || '');
      }
      return;
    }

    if (tool !== 'eraser' && tool !== 'pen' && tool !== 'line' && tool !== 'arrow') {
      startNewTextAtWorldPoint(worldPt);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (Date.now() - lastDblTriggerAtRef.current < 150) return;
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    openInlineTextAtScreenPoint(screenPt);
  };

  const commitInlineText = () => {
    if (!editingId || activeEditSessionRef.current !== editingId) return;
    const currentId = editingId;
    activeEditSessionRef.current = null;
    setEditingId(null);

    if (draftTextObject && draftTextObject.id === currentId) {
      setDraftTextObject(null);
      if (!editingText.trim()) {
        onSelectIds([]);
        return;
      }
      const lines = editingText.split('\n');
      const fs = draftTextObject.style.fontSize || 18;
      const longestLine = Math.max(...lines.map((l) => l.length), 12);
      const committedObj: TextObject = {
        ...draftTextObject,
        text: editingText,
        width: Math.max(220, Math.min(560, longestLine * (fs * 0.62) + 24)),
        height: Math.max(44, lines.length * (fs * 1.35) + 14),
      };
      onCommitObjects([...objectsRef.current, committedObj], 'Add text');
      onSelectIds([committedObj.id]);
      return;
    }

    const updated = objectsRef.current.map((o) => {
      if (o.id !== currentId) return o;
      if (o.type === 'frame') return { ...o, title: editingText || 'Frame' };
      if (
        o.type === 'sticky' ||
        o.type === 'text' ||
        o.type === 'rect' ||
        o.type === 'ellipse' ||
        o.type === 'diamond' ||
        o.type === 'triangle'
      ) {
        return { ...o, text: editingText };
      }
      return o;
    });
    onCommitObjects(updated, 'Edit text');
  };

  const editingObject = editingId
    ? (draftTextObject && draftTextObject.id === editingId
        ? draftTextObject
        : objects.find((o) => o.id === editingId)) || null
    : null;

  const cursorClass =
    tool === 'hand' || spaceDownRef.current
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'select'
      ? 'cursor-default'
      : 'cursor-crosshair';

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      data-object-count={objects.length}
      data-zoom={Math.round(viewport.zoom * 100)}
      data-tool={tool}
      className="relative w-full h-full overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        onDoubleClick={handleDoubleClick}
        className={`w-full h-full block touch-none ${cursorClass}`}
      />

      {editingObject && (
        <textarea
          ref={textareaRef}
          autoFocus
          aria-label="Edit canvas object text"
          placeholder="Type text..."
          value={editingText}
          onChange={(e) => setEditingText(e.target.value)}
          onBlur={commitInlineText}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
              e.preventDefault();
              commitInlineText();
            }
          }}
          style={{
            position: 'absolute',
            left: `${editingObject.x * viewport.zoom + viewport.x}px`,
            top: `${(editingObject.type === 'frame' ? editingObject.y - 32 : editingObject.y) * viewport.zoom + viewport.y}px`,
            width: `${Math.max(180, editingObject.width * viewport.zoom)}px`,
            height: `${editingObject.type === 'frame' ? 32 : Math.max(48, editingObject.height * viewport.zoom)}px`,
            fontFamily: resolveFontCssFamily(editingObject.style.fontFamily || DEFAULT_FONT_CSS),
            fontSize: `${Math.max(12, (editingObject.style.fontSize || (editingObject.type === 'text' ? 18 : 15)) * viewport.zoom)}px`,
          }}
          className="p-2 rounded-md border-2 border-blue-600 bg-white text-slate-900 placeholder:text-slate-400 shadow-lg resize-none focus:outline-none z-20"
        />
      )}
    </div>
  );
};
