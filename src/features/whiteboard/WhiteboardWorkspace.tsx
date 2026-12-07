import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Circle,
  Copy,
  Diamond,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileUp,
  Grid,
  Hand,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize2,
  Minus,
  MousePointer2,
  Pen,
  Plus,
  Redo2,
  Save,
  SlidersHorizontal,
  Square,
  StickyNote,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import {
  PdfImportModal,
  type PdfImportConfirmedPayload,
} from '../../components/common/PdfImportModal';
import { isUsingBrowserStorage, workspaceApi } from '../../services/api';
import { SaveQueueCoordinator, type SaveStatus } from '../../services/save-coordinator';
import {
  WHITEBOARD_CANVAS_BG_SWATCHES,
  WHITEBOARD_FILL_SWATCHES,
  WHITEBOARD_STICKY_SWATCHES,
  WHITEBOARD_STROKE_SWATCHES,
} from '../../shared/constants/colors';
import {
  DEFAULT_FONT_CSS,
  resolveFontCssFamily,
  WORKSPACE_FONTS,
} from '../../shared/constants/fonts';
import type {
  GridType,
  Viewport,
  WhiteboardDocument,
  WhiteboardObject,
} from '../../shared/types';
import {
  clampZoom,
  computeZoomToFit,
  getCombinedBounds,
  getObjectBounds,
  zoomAtScreenPoint,
} from '../../shared/utils/coordinates';
import { HistoryManager } from '../../shared/utils/history';
import {
  computeWhiteboardPdfLayout,
  deriveTitleFromPdfFileName,
} from '../../shared/utils/pdf-import';
import { useAppStore } from '../../stores/useAppStore';
import {
  WhiteboardCanvasCore,
  type ActiveToolStyle,
  type WhiteboardTool,
} from './components/WhiteboardCanvasCore';
import { WhiteboardExportModal } from './components/WhiteboardExportModal';

export interface WhiteboardWorkspaceProps {
  isSplitPane?: boolean;
  shortcutsEnabled?: boolean;
  onPaneFocus?: () => void;
}

export const WhiteboardWorkspace: React.FC<WhiteboardWorkspaceProps> = ({
  isSplitPane = false,
  shortcutsEnabled = true,
  onPaneFocus,
}) => {
  const {
    activeBoardId,
    boards,
    settings,
    openBoard,
    createAndOpenBoard,
    refreshLists,
    showToast,
  } = useAppStore();

  const [board, setBoard] = useState<WhiteboardDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [tool, setTool] = useState<WhiteboardTool>('select');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showPdfImportModal, setShowPdfImportModal] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(!isSplitPane);
  const [showTopBar, setShowTopBar] = useState(true);
  const [showToolDock, setShowToolDock] = useState(true);
  const [showZoomControls, setShowZoomControls] = useState(true);
  const [showMinimap, setShowMinimap] = useState(true);
  const [showPanelsMenu, setShowPanelsMenu] = useState(false);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 800,
    height: 600,
  });

  const [toolStyle, setToolStyle] = useState<ActiveToolStyle>({
    stroke: '#0f172a',
    fill: '#eff6ff',
    strokeWidth: 2,
    opacity: 1,
    stickyColor: '#fef08a',
    fontSize: 16,
    fontFamily: DEFAULT_FONT_CSS,
    dashed: false,
  });

  const historyRef = useRef(new HistoryManager(120));
  const boardRef = useRef<WhiteboardDocument | null>(null);
  const imageUploadRef = useRef<HTMLInputElement>(null);
  const workspaceRootRef = useRef<HTMLDivElement>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const shortcutsEnabledRef = useRef(shortcutsEnabled);

  boardRef.current = board;
  shortcutsEnabledRef.current = shortcutsEnabled;

  useEffect(() => {
    setInspectorOpen(!isSplitPane);
  }, [isSplitPane]);

  useEffect(() => {
    const wrapper = canvasWrapperRef.current;
    if (!wrapper) return;
    const updateSize = () => {
      const rect = wrapper.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateSize);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [loading, board?.id]);

  const saveCoordinatorRef = useRef<SaveQueueCoordinator<WhiteboardDocument> | null>(null);
  if (!saveCoordinatorRef.current) {
    saveCoordinatorRef.current = new SaveQueueCoordinator<WhiteboardDocument>({
      debounceMs: settings.autosaveDebounceMs,
      maxIntervalMs: settings.autosaveMaxIntervalMs,
      executor: async ({ documentId, payload, expectedRevision }) => {
        return workspaceApi.saveBoard(documentId, payload, expectedRevision);
      },
      onStatusChange: (status, savedDoc, error) => {
        setSaveStatus(status);
        if (status === 'saved' && savedDoc) {
          setBoard((prev) =>
            prev && prev.id === savedDoc.id
              ? { ...prev, revision: savedDoc.revision, updatedAt: savedDoc.updatedAt }
              : prev
          );
          void refreshLists();
        } else if (status === 'error' && error) {
          // Persist emergency recovery checkpoint on failure
          const current = boardRef.current;
          if (current) {
            void workspaceApi.saveCheckpoint({
              documentId: current.id,
              documentType: 'whiteboard',
              revision: current.revision,
              title: current.name,
              contentJson: JSON.stringify(current),
            });
          }
          showToast(`Autosave paused: ${error.message}`, 'error');
        }
      },
    });
  }

  useEffect(() => {
    saveCoordinatorRef.current?.setConfig(
      settings.autosaveDebounceMs,
      settings.autosaveMaxIntervalMs
    );
  }, [settings.autosaveDebounceMs, settings.autosaveMaxIntervalMs]);

  useEffect(() => {
    const coordinator = saveCoordinatorRef.current;
    const onBeforeUnload = () => {
      if (coordinator?.hasPending() && boardRef.current) {
        const current = boardRef.current;
        const checkpointPayload = {
          documentId: current.id,
          documentType: 'whiteboard' as const,
          revision: current.revision,
          title: current.name,
          contentJson: JSON.stringify(current),
        };
        if (isUsingBrowserStorage()) {
          void workspaceApi.saveCheckpoint(checkpointPayload);
          return;
        }
        navigator.sendBeacon?.(
          '/api/checkpoints',
          new Blob([JSON.stringify(checkpointPayload)], { type: 'application/json' })
        );
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      void coordinator?.flush();
    };
  }, []);

  // Load active board
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!activeBoardId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      await saveCoordinatorRef.current?.flush();
      try {
        const loaded = await workspaceApi.getBoard(activeBoardId);
        if (!cancelled) {
          historyRef.current.clear();
          saveCoordinatorRef.current?.syncRevision(loaded.id, loaded.revision);
          setBoard(loaded);
          setSelectedIds([]);
          setSaveStatus('saved');
        }
      } catch (err) {
        if (!cancelled) showToast((err as Error).message, 'error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [activeBoardId, showToast]);

  const scheduleBoardSave = useCallback((nextBoard: WhiteboardDocument) => {
    setBoard(nextBoard);
    saveCoordinatorRef.current?.schedule(nextBoard.id, nextBoard);
  }, []);

  const commitObjects = useCallback(
    (nextObjects: WhiteboardObject[], label: string, coalesceKey?: string) => {
      const current = boardRef.current;
      if (!current) return;
      historyRef.current.record(label, current.objects, nextObjects, coalesceKey);
      const assetIds = Array.from(
        new Set(
          nextObjects
            .filter((o): o is Extract<WhiteboardObject, { type: 'image' }> => o.type === 'image')
            .map((o) => o.assetId)
        )
      );
      scheduleBoardSave({
        ...current,
        objects: nextObjects,
        assets: assetIds,
        updatedAt: Date.now(),
      });
    },
    [scheduleBoardSave]
  );

  const handleViewportChange = useCallback(
    (viewport: Viewport, commit: boolean = false) => {
      setBoard((prev) => {
        if (!prev) return prev;
        const next = { ...prev, viewport };
        if (commit) {
          saveCoordinatorRef.current?.schedule(next.id, next);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    const current = boardRef.current;
    if (!current) return;
    const prevObjs = historyRef.current.undo();
    if (prevObjs) {
      scheduleBoardSave({ ...current, objects: prevObjs, updatedAt: Date.now() });
      setSelectedIds([]);
    }
  }, [scheduleBoardSave]);

  const handleRedo = useCallback(() => {
    const current = boardRef.current;
    if (!current) return;
    const nextObjs = historyRef.current.redo();
    if (nextObjs) {
      scheduleBoardSave({ ...current, objects: nextObjs, updatedAt: Date.now() });
      setSelectedIds([]);
    }
  }, [scheduleBoardSave]);

  const handleDeleteSelected = useCallback(() => {
    const current = boardRef.current;
    if (!current || selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const nextObjs = current.objects.filter((o) => !set.has(o.id) || o.locked);
    if (nextObjs.length !== current.objects.length) {
      commitObjects(nextObjs, 'Delete selected');
      setSelectedIds([]);
    }
  }, [commitObjects, selectedIds]);

  const handleDuplicateSelected = useCallback(() => {
    const current = boardRef.current;
    if (!current || selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    let maxZ = current.objects.reduce((m, o) => Math.max(m, o.zIndex), 0);
    const clones: WhiteboardObject[] = [];
    const newIds: string[] = [];
    for (const obj of current.objects) {
      if (!set.has(obj.id)) continue;
      maxZ += 1;
      const newId = `${obj.type}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      newIds.push(newId);
      if (obj.type === 'line' || obj.type === 'arrow') {
        clones.push({
          ...obj,
          id: newId,
          x: obj.x + 24,
          y: obj.y + 24,
          zIndex: maxZ,
          locked: false,
          points: [
            { x: obj.points[0].x + 24, y: obj.points[0].y + 24 },
            { x: obj.points[1].x + 24, y: obj.points[1].y + 24 },
          ],
        });
      } else {
        clones.push({
          ...obj,
          id: newId,
          x: obj.x + 24,
          y: obj.y + 24,
          zIndex: maxZ,
          locked: false,
        });
      }
    }
    if (clones.length > 0) {
      commitObjects([...current.objects, ...clones], 'Duplicate');
      setSelectedIds(newIds);
    }
  }, [commitObjects, selectedIds]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!shortcutsEnabledRef.current) return;
      const activeEl = document.activeElement;
      if (
        activeEl &&
        activeEl !== document.body &&
        workspaceRootRef.current &&
        !workspaceRootRef.current.contains(activeEl)
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        const current = boardRef.current;
        if (current) {
          const rect = canvasWrapperRef.current?.getBoundingClientRect();
          const centerPt = rect ? { x: rect.width / 2, y: rect.height / 2 } : { x: 400, y: 300 };
          handleViewportChange(
            zoomAtScreenPoint(current.viewport, centerPt, current.viewport.zoom * 1.25),
            true
          );
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        const current = boardRef.current;
        if (current) {
          const rect = canvasWrapperRef.current?.getBoundingClientRect();
          const centerPt = rect ? { x: rect.width / 2, y: rect.height / 2 } : { x: 400, y: 300 };
          handleViewportChange(
            zoomAtScreenPoint(current.viewport, centerPt, current.viewport.zoom * 0.8),
            true
          );
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        const current = boardRef.current;
        if (current) {
          const rect = canvasWrapperRef.current?.getBoundingClientRect();
          const centerPt = rect ? { x: rect.width / 2, y: rect.height / 2 } : { x: 400, y: 300 };
          handleViewportChange(zoomAtScreenPoint(current.viewport, centerPt, 1), true);
        }
        return;
      }

      const tag = document.activeElement?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        document.activeElement?.getAttribute('contenteditable')
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveCoordinatorRef.current?.flush();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }

      const map: Record<string, WhiteboardTool> = {
        v: 'select',
        h: 'hand',
        p: 'pen',
        e: 'eraser',
        r: 'rect',
        o: 'ellipse',
        l: 'line',
        a: 'arrow',
        s: 'sticky',
        t: 'text',
      };
      const lower = e.key.toLowerCase();
      if (!e.ctrlKey && !e.metaKey && !e.altKey && map[lower]) {
        setTool(map[lower]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDeleteSelected, handleDuplicateSelected, handleRedo, handleUndo, handleViewportChange]);

  const handleImageFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !boardRef.current) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const asset = await workspaceApi.uploadAsset(file.name, file.type, dataUrl);
      const current = boardRef.current;
      const rect = canvasWrapperRef.current?.getBoundingClientRect();
      const centerWorldX =
        ((rect?.width || 800) / 2 - current.viewport.x) / current.viewport.zoom - 140;
      const centerWorldY =
        ((rect?.height || 600) / 2 - current.viewport.y) / current.viewport.zoom - 100;

      const maxZ = current.objects.reduce((m, o) => Math.max(m, o.zIndex), 0) + 1;
      const newObj: WhiteboardObject = {
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'image',
        x: centerWorldX,
        y: centerWorldY,
        width: 280,
        height: 200,
        rotation: 0,
        zIndex: maxZ,
        locked: false,
        assetId: asset.id,
        src: asset.url,
        alt: file.name,
        style: { stroke: 'transparent', fill: 'transparent', strokeWidth: 0, opacity: 1 },
      };
      commitObjects([...current.objects, newObj], 'Insert image');
      setSelectedIds([newObj.id]);
      setTool('select');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      if (imageUploadRef.current) imageUploadRef.current.value = '';
    }
  };

  const handlePdfImportConfirm = async (payload: PdfImportConfirmedPayload) => {
    const current = boardRef.current;
    if (!current) return;

    const rect = canvasWrapperRef.current?.getBoundingClientRect();
    const viewW = rect?.width || 800;
    const viewH = rect?.height || 600;
    const originX = (80 - current.viewport.x) / current.viewport.zoom;
    const originY = (80 - current.viewport.y) / current.viewport.zoom;

    const placements = computeWhiteboardPdfLayout(
      payload.pages.map((p) => ({
        pageNumber: p.pageNumber,
        width: p.width,
        height: p.height,
      })),
      { x: originX, y: originY },
      payload.whiteboardLayout,
      560,
      48
    );

    const placementByPage = new Map(placements.map((pl) => [pl.pageNumber, pl]));
    const docLabel = deriveTitleFromPdfFileName(payload.fileName);
    let nextZ = current.objects.reduce((m, o) => Math.max(m, o.zIndex), 0);
    const addedObjects: WhiteboardObject[] = [];
    const addedAssetIds: string[] = [];

    for (const page of payload.pages) {
      if (!page.dataUrl) continue;
      const mime = page.mimeType || 'image/png';
      const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
      const asset = await workspaceApi.uploadAsset(
        `${docLabel}-page-${page.pageNumber}.${ext}`,
        mime,
        page.dataUrl
      );
      addedAssetIds.push(asset.id);
      const pos = placementByPage.get(page.pageNumber);
      if (!pos) continue;

      if (payload.whiteboardIncludeLabels) {
        nextZ += 1;
        addedObjects.push({
          id: `pdf_lbl_${Date.now()}_${page.pageNumber}_${Math.random().toString(36).slice(2, 5)}`,
          type: 'text',
          x: pos.x,
          y: pos.y - 28,
          width: 240,
          height: 24,
          rotation: 0,
          zIndex: nextZ,
          locked: payload.whiteboardLockPages,
          text: `${docLabel} — Page ${page.pageNumber}`,
          style: {
            stroke: '#475569',
            fill: 'transparent',
            strokeWidth: 1,
            opacity: 0.9,
            fontSize: 13,
            fontFamily: toolStyle.fontFamily || DEFAULT_FONT_CSS,
          },
        });
      }

      nextZ += 1;
      addedObjects.push({
        id: `pdf_pg_${Date.now()}_${page.pageNumber}_${Math.random().toString(36).slice(2, 5)}`,
        type: 'image',
        x: pos.x,
        y: pos.y,
        width: pos.width,
        height: pos.height,
        rotation: 0,
        zIndex: nextZ,
        locked: payload.whiteboardLockPages,
        assetId: asset.id,
        src: asset.url,
        alt: `${docLabel} Page ${page.pageNumber}`,
        style: {
          stroke: '#cbd5e1',
          fill: 'transparent',
          strokeWidth: 1.5,
          opacity: 1,
        },
      });
    }

    if (addedObjects.length === 0) return;

    const latest = boardRef.current ?? current;
    const nextBoard: WhiteboardDocument = {
      ...latest,
      objects: [...latest.objects, ...addedObjects],
      assets: Array.from(new Set([...(latest.assets || []), ...addedAssetIds])),
      viewport: computeZoomToFit(addedObjects, viewW, viewH, 48),
      updatedAt: Date.now(),
    };
    historyRef.current.record(
      `Import PDF (${payload.pages.length} pages)`,
      latest.objects,
      nextBoard.objects
    );
    scheduleBoardSave(nextBoard);
    if (!payload.whiteboardLockPages) {
      setSelectedIds(addedObjects.filter((o) => o.type === 'image').map((o) => o.id));
    }
    setTool(payload.whiteboardLockPages ? 'pen' : 'select');
    showToast(
      `Imported ${payload.pages.length} PDF ${payload.pages.length === 1 ? 'page' : 'pages'} to board`,
      'success'
    );
  };

  const selectedObjects = useMemo(
    () => (board ? board.objects.filter((o) => selectedIds.includes(o.id)) : []),
    [board, selectedIds]
  );

  const updateSelectedObjects = (updater: (obj: WhiteboardObject) => WhiteboardObject, label: string) => {
    if (!board || selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const next = board.objects.map((o) => (set.has(o.id) ? updater(o) : o));
    commitObjects(next, label);
  };

  const handleGroupToggle = () => {
    if (!board || selectedIds.length < 2) return;
    const allGrouped =
      selectedObjects.every((o) => o.groupId) &&
      new Set(selectedObjects.map((o) => o.groupId)).size === 1;
    if (allGrouped) {
      updateSelectedObjects((o) => ({ ...o, groupId: undefined }), 'Ungroup');
    } else {
      const gid = `grp_${Date.now()}`;
      updateSelectedObjects((o) => ({ ...o, groupId: gid }), 'Group');
    }
  };

  const handleLayerMove = (dir: 'front' | 'back') => {
    if (!board || selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const maxZ = board.objects.reduce((m, o) => Math.max(m, o.zIndex), 0);
    const minZ = board.objects.reduce((m, o) => Math.min(m, o.zIndex), 1);
    const next = board.objects.map((o) => {
      if (!set.has(o.id)) return o;
      return { ...o, zIndex: dir === 'front' ? maxZ + 1 : Math.max(0, minZ - 1) };
    });
    commitObjects(next, dir === 'front' ? 'Bring forward' : 'Send backward');
  };

  const applyCenterZoom = useCallback(
    (nextZoomRaw: number) => {
      const current = boardRef.current;
      if (!current) return;
      const rect = canvasWrapperRef.current?.getBoundingClientRect();
      const centerPt = rect
        ? { x: rect.width / 2, y: rect.height / 2 }
        : { x: 400, y: 300 };
      handleViewportChange(
        zoomAtScreenPoint(current.viewport, centerPt, clampZoom(nextZoomRaw)),
        true
      );
    },
    [handleViewportChange]
  );

  const handleZoomToFit = () => {
    if (!board || !canvasWrapperRef.current) return;
    const rect = canvasWrapperRef.current.getBoundingClientRect();
    const fitted = computeZoomToFit(board.objects, rect.width, rect.height, 64);
    handleViewportChange(fitted, true);
  };

  // Minimap calculations
  const minimapBounds = useMemo(() => {
    if (!board || board.objects.length === 0) {
      return { x: -400, y: -300, width: 1200, height: 800 };
    }
    const b = getCombinedBounds(board.objects) || { x: 0, y: 0, width: 800, height: 600 };
    return {
      x: b.x - 200,
      y: b.y - 200,
      width: Math.max(800, b.width + 400),
      height: Math.max(600, b.height + 400),
    };
  }, [board]);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-canvas lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-mist text-sm text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
        Loading whiteboard...
      </div>
    );
  }

  if (!board) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-canvas lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-mist p-6">
        <p className="text-sm text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
          No whiteboard selected yet.
        </p>
        <button
          type="button"
          onClick={() => void createAndOpenBoard('New Board')}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-plum lavender:text-white lavender:hover:bg-lavender-royal velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen cursor-pointer"
        >
          Create New Board
        </button>
      </div>
    );
  }

  const tools: Array<{ id: WhiteboardTool; label: string; icon: React.ReactNode }> = [
    { id: 'select', label: 'Select (V)', icon: <MousePointer2 className="w-4 h-4" /> },
    { id: 'hand', label: 'Pan (H)', icon: <Hand className="w-4 h-4" /> },
    { id: 'pen', label: 'Pen (P)', icon: <Pen className="w-4 h-4" /> },
    { id: 'eraser', label: 'Eraser (E)', icon: <Eraser className="w-4 h-4" /> },
    { id: 'rect', label: 'Rectangle (R)', icon: <Square className="w-4 h-4" /> },
    { id: 'ellipse', label: 'Ellipse (O)', icon: <Circle className="w-4 h-4" /> },
    { id: 'diamond', label: 'Diamond', icon: <Diamond className="w-4 h-4" /> },
    { id: 'triangle', label: 'Triangle', icon: <Triangle className="w-4 h-4" /> },
    { id: 'line', label: 'Line (L)', icon: <Minus className="w-4 h-4" /> },
    { id: 'arrow', label: 'Arrow (A)', icon: <ArrowRight className="w-4 h-4" /> },
    { id: 'sticky', label: 'Sticky Note (S)', icon: <StickyNote className="w-4 h-4" /> },
    { id: 'text', label: 'Text (T)', icon: <Type className="w-4 h-4" /> },
  ];

  return (
    <div
      ref={workspaceRootRef}
      onPointerDownCapture={onPaneFocus}
      onFocusCapture={onPaneFocus}
      className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-canvas lavender:bg-lavender-mist velvet:bg-velvet-deep botanical:bg-botanical-mist"
    >
      {/* Whiteboard Top Toolbar */}
      {showTopBar && (
      <div className="min-h-12 px-3 sm:px-4 py-1.5 border-b border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <select
            aria-label="Switch board"
            value={board.id}
            onChange={(e) => openBoard(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-800 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/50 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 text-slate-800 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen max-w-36 sm:max-w-44 truncate"
          >
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            aria-label="Board name"
            value={board.name}
            onChange={(e) => scheduleBoardSave({ ...board, name: e.target.value })}
            className={`px-2 py-1 text-sm font-semibold bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 amethyst:hover:border-amethyst-soft/30 tiramisu:hover:border-tiramisu-border aurora:hover:border-aurora-jade/50 blush:hover:border-blush-rose linen:hover:border-linen-taupe/60 lavender:hover:border-lavender-petal velvet:hover:border-velvet-mustard/50 botanical:hover:border-botanical-sage focus:border-blue-600 amethyst:focus:border-amethyst-bright tiramisu:focus:border-tiramisu-coffee aurora:focus:border-aurora-glow blush:focus:border-blush-accent linen:focus:border-linen-ink lavender:focus:border-lavender-plum velvet:focus:border-velvet-copper botanical:focus:border-botanical-forest rounded-md text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen focus:outline-none min-w-0 ${
              isSplitPane ? 'w-32 sm:w-40' : 'w-40 sm:w-56'
            }`}
          />

          <button
            type="button"
            onClick={() => void createAndOpenBoard(`Board ${boards.length + 1}`)}
            aria-label="Create another board"
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-cocoa aurora:hover:text-aurora-ink blush:hover:text-blush-ink linen:hover:text-linen-ink lavender:hover:text-lavender-ink velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <span
            data-testid="whiteboard-save-status"
            className="text-xs text-slate-500 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted tabular-nums mr-1"
          >
            {saveStatus === 'saving'
              ? 'Saving...'
              : saveStatus === 'pending'
              ? 'Unsaved...'
              : saveStatus === 'error'
              ? 'Save error'
              : `Saved · Rev ${board.revision}`}
          </span>

          <button
            type="button"
            onClick={() => void saveCoordinatorRef.current?.flush()}
            aria-label="Save board now"
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>

          <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 amethyst:bg-amethyst-soft/20 tiramisu:bg-tiramisu-border aurora:bg-aurora-teal blush:bg-blush-rose linen:bg-linen-taupe/45 lavender:bg-lavender-petal velvet:bg-velvet-raised botanical:bg-botanical-sage mx-1" />

          <button
            type="button"
            onClick={handleUndo}
            disabled={!historyRef.current.canUndo()}
            aria-label="Undo"
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!historyRef.current.canRedo()}
            aria-label="Redo"
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 amethyst:bg-amethyst-soft/20 tiramisu:bg-tiramisu-border aurora:bg-aurora-teal blush:bg-blush-rose linen:bg-linen-taupe/45 lavender:bg-lavender-petal velvet:bg-velvet-raised botanical:bg-botanical-sage mx-1" />

          <button
            type="button"
            onClick={() =>
              scheduleBoardSave({
                ...board,
                canvas: { ...board.canvas, gridVisible: !board.canvas.gridVisible },
              })
            }
            aria-label="Toggle grid"
            aria-pressed={board.canvas.gridVisible}
            className={`p-1.5 rounded-md cursor-pointer ${
              board.canvas.gridVisible
                ? 'bg-slate-100 dark:bg-slate-800 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-soft velvet:bg-velvet-raised botanical:bg-botanical-seafoam text-blue-600 dark:text-blue-400 amethyst:text-amethyst-bright tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest'
                : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted'
            }`}
          >
            <Grid className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleZoomToFit}
            aria-label="Zoom to fit"
            className="flex items-center gap-1 px-2 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>{Math.round(board.viewport.zoom * 100)}%</span>
          </button>

          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            aria-label="Toggle inspector"
            aria-pressed={inspectorOpen}
            title="Toggle Inspector"
            className={`p-1.5 rounded-md cursor-pointer ${
              inspectorOpen
                ? 'bg-slate-100 dark:bg-slate-800 amethyst:bg-amethyst-raised tiramisu:bg-tiramisu-mascarpone aurora:bg-aurora-pine blush:bg-blush-soft linen:bg-linen-sand lavender:bg-lavender-soft velvet:bg-velvet-raised botanical:bg-botanical-seafoam text-blue-600 dark:text-blue-400 amethyst:text-amethyst-bright tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest'
                : 'text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            aria-label="Export or Import board"
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white dark:bg-blue-600 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate lavender:bg-lavender-plum lavender:text-white lavender:hover:bg-lavender-royal velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen hover:opacity-90 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isSplitPane ? 'Export' : 'Export / Import'}</span>
          </button>

          {/* Panels / Toggles Visibility Dropdown */}
          <div className="relative">
            <button
              type="button"
              data-testid="whiteboard-panels-toggle"
              aria-label="Toggle whiteboard panels and toolbars"
              aria-expanded={showPanelsMenu}
              title="Show or hide toolbars & toggles"
              onClick={() => setShowPanelsMenu((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                showPanelsMenu
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 amethyst:border-amethyst-bright amethyst:bg-amethyst-raised amethyst:text-amethyst-ink tiramisu:border-tiramisu-coffee tiramisu:bg-tiramisu-mascarpone tiramisu:text-tiramisu-cocoa aurora:border-aurora-glow aurora:bg-aurora-pine aurora:text-aurora-ink blush:border-blush-accent blush:bg-blush-soft blush:text-blush-ink linen:border-linen-ink linen:bg-linen-sand linen:text-linen-ink lavender:border-lavender-plum lavender:bg-lavender-soft lavender:text-lavender-ink velvet:border-velvet-copper velvet:bg-velvet-raised velvet:text-velvet-eggnog botanical:border-botanical-forest botanical:bg-botanical-seafoam botanical:text-botanical-evergreen'
                  : 'border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Toggles</span>
            </button>

            {showPanelsMenu && (
              <div className="absolute right-0 top-9 z-40 w-56 rounded-xl border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen p-3 shadow-xl space-y-2 text-xs">
                <div className="flex items-center justify-between font-semibold pb-1 border-b border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-petal/60 velvet:border-velvet-raised botanical:border-botanical-sage/60">
                  <span>Visible Toggles & Bars</span>
                  <button
                    type="button"
                    aria-label="Close visibility menu"
                    onClick={() => setShowPanelsMenu(false)}
                    className="cursor-pointer opacity-70 hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Top Toolbar</span>
                  <input
                    type="checkbox"
                    checked={showTopBar}
                    onChange={(e) => setShowTopBar(e.target.checked)}
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Tool Dock</span>
                  <input
                    type="checkbox"
                    checked={showToolDock}
                    onChange={(e) => setShowToolDock(e.target.checked)}
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Inspector Panel</span>
                  <input
                    type="checkbox"
                    checked={inspectorOpen}
                    onChange={(e) => setInspectorOpen(e.target.checked)}
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Zoom Controls</span>
                  <input
                    type="checkbox"
                    checked={showZoomControls}
                    onChange={(e) => setShowZoomControls(e.target.checked)}
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Minimap</span>
                  <input
                    type="checkbox"
                    checked={showMinimap}
                    onChange={(e) => setShowMinimap(e.target.checked)}
                  />
                </label>
                <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-petal/60 velvet:border-velvet-raised botanical:border-botanical-sage/60 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowTopBar(true);
                      setShowToolDock(true);
                      setInspectorOpen(true);
                      setShowZoomControls(true);
                      setShowMinimap(true);
                      setShowPanelsMenu(false);
                    }}
                    className="flex-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer text-[11px] font-medium"
                  >
                    Show All
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTopBar(false);
                      setShowToolDock(false);
                      setInspectorOpen(false);
                      setShowZoomControls(false);
                      setShowMinimap(false);
                      setShowPanelsMenu(false);
                    }}
                    className="flex-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer text-[11px] font-medium"
                  >
                    Hide All
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Main Canvas Area */}
      <div className="flex-1 min-w-0 min-h-0 flex overflow-hidden relative">
        {/* Left Tool Dock */}
        {showToolDock && (
        <aside
          aria-label="Whiteboard tools"
          className="w-12 border-r border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white py-2 flex flex-col items-center gap-1 overflow-y-auto shrink-0 z-10"
        >
          {tools.map((t) => {
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                title={t.label}
                aria-label={t.label}
                aria-pressed={active}
                onClick={() => setTool(t.id)}
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white amethyst:bg-amethyst-bright amethyst:text-white tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream aurora:bg-aurora-glow aurora:text-aurora-abyss blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream lavender:bg-lavender-plum lavender:text-white velvet:bg-velvet-copper velvet:text-velvet-deep botanical:bg-botanical-forest botanical:text-white'
                    : 'text-slate-600 dark:text-slate-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-cocoa aurora:hover:text-aurora-ink blush:hover:text-blush-ink linen:hover:text-linen-ink lavender:hover:text-lavender-ink velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen'
                }`}
              >
                {t.icon}
              </button>
            );
          })}

          <div className="w-6 h-px bg-slate-200 dark:bg-slate-800 amethyst:bg-amethyst-soft/20 tiramisu:bg-tiramisu-border aurora:bg-aurora-teal blush:bg-blush-rose linen:bg-linen-taupe/45 lavender:bg-lavender-petal velvet:bg-velvet-raised botanical:bg-botanical-sage my-1" />

          <input
            ref={imageUploadRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
            onChange={(e) => void handleImageFileSelected(e)}
            className="hidden"
          />
          <button
            type="button"
            title="Insert Image"
            aria-label="Insert Image"
            onClick={() => imageUploadRef.current?.click()}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-cocoa aurora:hover:text-aurora-ink blush:hover:text-blush-ink linen:hover:text-linen-ink lavender:hover:text-lavender-ink velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="whiteboard-import-pdf-btn"
            title="Import PDF Pages"
            aria-label="Import PDF Pages"
            onClick={() => setShowPdfImportModal(true)}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-cocoa aurora:hover:text-aurora-ink blush:hover:text-blush-ink linen:hover:text-linen-ink lavender:hover:text-lavender-ink velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen cursor-pointer"
          >
            <FileUp className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Hide tool dock"
            aria-label="Hide tool dock"
            onClick={() => setShowToolDock(false)}
            className="mt-auto w-9 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:text-amethyst-muted amethyst:hover:text-amethyst-ink amethyst:hover:bg-amethyst-raised tiramisu:text-tiramisu-muted tiramisu:hover:text-tiramisu-cocoa tiramisu:hover:bg-tiramisu-mascarpone aurora:text-aurora-muted aurora:hover:text-aurora-ink aurora:hover:bg-aurora-pine blush:text-blush-muted blush:hover:text-blush-ink blush:hover:bg-blush-soft linen:text-linen-slate linen:hover:text-linen-ink linen:hover:bg-linen-sand lavender:text-lavender-muted lavender:hover:text-lavender-ink lavender:hover:bg-lavender-soft velvet:text-velvet-mustard velvet:hover:text-velvet-eggnog velvet:hover:bg-velvet-raised botanical:text-botanical-muted botanical:hover:text-botanical-evergreen botanical:hover:bg-botanical-seafoam cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </aside>
        )}

        {/* Infinite Canvas */}
        <div ref={canvasWrapperRef} className="flex-1 min-w-0 min-h-0 relative overflow-hidden">
          <WhiteboardCanvasCore
            objects={board.objects}
            viewport={board.viewport}
            background={board.canvas.background}
            gridType={board.canvas.gridType}
            gridVisible={board.canvas.gridVisible}
            snapToGrid={board.canvas.snapToGrid}
            tool={tool}
            toolStyle={toolStyle}
            selectedIds={selectedIds}
            onSelectIds={setSelectedIds}
            onChangeTool={setTool}
            onViewportChange={handleViewportChange}
            onCommitObjects={commitObjects}
            shortcutsEnabled={shortcutsEnabled}
          />

          {/* Floating Restore Button when Top Toolbar is hidden */}
          {!showTopBar && (
            <div className="absolute top-3 left-3 z-30 flex items-center gap-1.5">
              <button
                type="button"
                data-testid="whiteboard-restore-controls"
                aria-label="Show hidden toolbars and toggles"
                onClick={() => {
                  setShowTopBar(true);
                  setShowPanelsMenu(true);
                }}
                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white/95 dark:bg-slate-900/95 amethyst:bg-amethyst-surface/95 tiramisu:bg-tiramisu-cream/95 aurora:bg-aurora-fjord/95 blush:bg-white/95 linen:bg-linen-cream/95 lavender:bg-lavender-surface/95 velvet:bg-velvet-forest/95 botanical:bg-white/95 text-slate-700 dark:text-slate-200 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen shadow-md hover:opacity-95 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Show Toggles</span>
              </button>
            </div>
          )}

          {/* Zoom Controls Bottom Left */}
          {showZoomControls && (
          <div className="absolute bottom-4 left-4 flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white/95 dark:bg-slate-900/95 amethyst:bg-amethyst-surface/95 tiramisu:bg-tiramisu-cream/95 aurora:bg-aurora-fjord/95 blush:bg-white/95 linen:bg-linen-cream/95 lavender:bg-lavender-surface/95 velvet:bg-velvet-forest/95 botanical:bg-white/95 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen shadow-sm z-10">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => applyCenterZoom(board.viewport.zoom * 0.8)}
              className="px-2 py-1 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam rounded cursor-pointer"
            >
              -
            </button>
            <button
              type="button"
              aria-label="Reset zoom to 100%"
              onClick={() => applyCenterZoom(1)}
              className="px-2 py-1 text-xs font-mono tabular-nums hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam rounded cursor-pointer"
            >
              {Math.round(board.viewport.zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => applyCenterZoom(board.viewport.zoom * 1.25)}
              className="px-2 py-1 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam rounded cursor-pointer"
            >
              +
            </button>
            <button
              type="button"
              aria-label="Hide zoom controls"
              title="Hide zoom controls"
              onClick={() => setShowZoomControls(false)}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
            >
              <EyeOff className="w-3 h-3" />
            </button>
          </div>
          )}

          {/* Minimap Bottom Right (hidden when pane is too narrow to avoid overlapping zoom controls) */}
          {showMinimap && canvasSize.width >= 440 && (
            <div
              aria-label="Canvas minimap"
              className="group hidden md:block absolute bottom-4 right-4 w-44 h-28 rounded-lg border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-white/90 dark:bg-slate-900/90 amethyst:bg-amethyst-surface/95 tiramisu:bg-tiramisu-cream/95 aurora:bg-aurora-fjord/95 blush:bg-white/95 linen:bg-linen-cream/95 lavender:bg-lavender-surface/95 velvet:bg-velvet-forest/95 botanical:bg-white/95 shadow-sm overflow-hidden z-10"
            >
              <button
                type="button"
                aria-label="Hide minimap"
                title="Hide minimap"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMinimap(false);
                }}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute top-1 right-1 z-20 p-1 rounded bg-white/90 dark:bg-slate-900/90 text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 shadow-xs cursor-pointer"
              >
                <EyeOff className="w-3 h-3" />
              </button>
              <svg
                viewBox={`${minimapBounds.x} ${minimapBounds.y} ${minimapBounds.width} ${minimapBounds.height}`}
                className="w-full h-full cursor-pointer"
                onClick={(e) => {
                  const svgRect = e.currentTarget.getBoundingClientRect();
                  const nx = (e.clientX - svgRect.left) / svgRect.width;
                  const ny = (e.clientY - svgRect.top) / svgRect.height;
                  const targetWorldX = minimapBounds.x + nx * minimapBounds.width;
                  const targetWorldY = minimapBounds.y + ny * minimapBounds.height;
                  const canvasRect = canvasWrapperRef.current?.getBoundingClientRect();
                  if (canvasRect) {
                    handleViewportChange(
                      {
                        ...board.viewport,
                        x: canvasRect.width / 2 - targetWorldX * board.viewport.zoom,
                        y: canvasRect.height / 2 - targetWorldY * board.viewport.zoom,
                      },
                      true
                    );
                  }
                }}
              >
                {board.objects.map((o) => {
                  const b = getObjectBounds(o);
                  return (
                    <rect
                      key={o.id}
                      x={b.x}
                      y={b.y}
                      width={Math.max(8, b.width)}
                      height={Math.max(8, b.height)}
                      fill={o.type === 'sticky' ? o.stickyColor : o.style.stroke || '#64748b'}
                      fillOpacity={0.5}
                    />
                  );
                })}
                <rect
                  x={-board.viewport.x / board.viewport.zoom}
                  y={-board.viewport.y / board.viewport.zoom}
                  width={canvasSize.width / board.viewport.zoom}
                  height={canvasSize.height / board.viewport.zoom}
                  fill="rgba(37,99,235,0.08)"
                  stroke="#2563eb"
                  strokeWidth={Math.max(6, minimapBounds.width * 0.01)}
                />
              </svg>
            </div>
          )}
        </div>

        {/* Right Inspector Sidebar */}
        {inspectorOpen && (
          <aside
            aria-label="Object and canvas inspector"
            className={`${
              isSplitPane
                ? 'w-56 absolute top-0 right-0 bottom-0 shadow-xl z-20'
                : 'w-60 shrink-0 z-10'
            } border-l border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/20 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-raised botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-forest botanical:bg-white p-4 space-y-5 overflow-y-auto`}
          >
          {selectedObjects.length > 0 ? (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                  Selection ({selectedObjects.length})
                </h3>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Duplicate"
                    aria-label="Duplicate selection"
                    onClick={handleDuplicateSelected}
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title={selectedObjects[0].locked ? 'Unlock' : 'Lock'}
                    aria-label={selectedObjects[0].locked ? 'Unlock selection' : 'Lock selection'}
                    onClick={() =>
                      updateSelectedObjects(
                        (o) => ({ ...o, locked: !selectedObjects[0].locked }),
                        'Toggle lock'
                      )
                    }
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen cursor-pointer"
                  >
                    {selectedObjects[0].locked ? (
                      <Lock className="w-3.5 h-3.5 text-amber-600 amethyst:text-amethyst-bright tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    aria-label="Delete selection"
                    onClick={handleDeleteSelected}
                    className="p-1.5 rounded text-red-600 amethyst:text-amethyst-soft tiramisu:text-tiramisu-coffee aurora:text-aurora-glow blush:text-blush-accent-hover linen:text-linen-ink lavender:text-lavender-plum velvet:text-velvet-copper botanical:text-botanical-forest hover:bg-red-50 dark:hover:bg-red-950/30 amethyst:hover:bg-amethyst-plum/50 tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-spruce/50 blush:hover:bg-blush-warm linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Hide inspector"
                    aria-label="Hide inspector"
                    onClick={() => setInspectorOpen(false)}
                    className="p-1.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                  <span>Stroke Color</span>
                  <input
                    type="color"
                    aria-label="Custom selection stroke color"
                    value={/^#[0-9a-fA-F]{6}$/.test(selectedObjects[0].style.stroke || '') ? selectedObjects[0].style.stroke : '#0f172a'}
                    onChange={(e) => {
                      const c = e.target.value;
                      setToolStyle((s) => ({ ...s, stroke: c }));
                      updateSelectedObjects((o) => ({ ...o, style: { ...o.style, stroke: c } }), 'Change stroke');
                    }}
                    className="w-5 h-5 p-0 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WHITEBOARD_STROKE_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Stroke ${c}`}
                      onClick={() => {
                        setToolStyle((s) => ({ ...s, stroke: c }));
                        updateSelectedObjects((o) => ({ ...o, style: { ...o.style, stroke: c } }), 'Change stroke');
                      }}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-md border cursor-pointer ${
                        selectedObjects[0].style.stroke === c
                          ? 'border-blue-600 ring-2 ring-blue-600/30 amethyst:border-amethyst-bright tiramisu:border-tiramisu-coffee aurora:border-aurora-glow blush:border-blush-accent linen:border-linen-ink lavender:border-lavender-plum velvet:border-velvet-copper botanical:border-botanical-forest'
                          : 'border-slate-300 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                  <span>Fill Color</span>
                  <input
                    type="color"
                    aria-label="Custom selection fill color"
                    value={/^#[0-9a-fA-F]{6}$/.test(selectedObjects[0].style.fill || '') ? selectedObjects[0].style.fill : '#ffffff'}
                    onChange={(e) => {
                      const c = e.target.value;
                      setToolStyle((s) => ({ ...s, fill: c }));
                      updateSelectedObjects((o) => ({ ...o, style: { ...o.style, fill: c } }), 'Change fill');
                    }}
                    className="w-5 h-5 p-0 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WHITEBOARD_FILL_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Fill ${c}`}
                      onClick={() => {
                        setToolStyle((s) => ({ ...s, fill: c }));
                        updateSelectedObjects((o) => ({ ...o, style: { ...o.style, fill: c } }), 'Change fill');
                      }}
                      style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
                      className={`w-6 h-6 rounded-md border cursor-pointer relative overflow-hidden ${
                        selectedObjects[0].style.fill === c
                          ? 'border-blue-600 ring-2 ring-blue-600/30 amethyst:border-amethyst-bright tiramisu:border-tiramisu-coffee aurora:border-aurora-glow blush:border-blush-accent linen:border-linen-ink lavender:border-lavender-plum velvet:border-velvet-copper botanical:border-botanical-forest'
                          : 'border-slate-300 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage'
                      }`}
                    >
                      {c === 'transparent' && (
                        <span className="absolute inset-0 border-t-2 border-red-400 rotate-45 translate-y-2.5" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {selectedObjects.some((o) => o.type === 'sticky') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                    <span>Sticky Note Color</span>
                    <input
                      type="color"
                      aria-label="Custom selection sticky color"
                      value={
                        (() => {
                          const st = selectedObjects.find((o) => o.type === 'sticky');
                          return st && st.type === 'sticky' && /^#[0-9a-fA-F]{6}$/.test(st.stickyColor)
                            ? st.stickyColor
                            : '#fef08a';
                        })()
                      }
                      onChange={(e) => {
                        const c = e.target.value;
                        setToolStyle((s) => ({ ...s, stickyColor: c }));
                        updateSelectedObjects(
                          (o) => (o.type === 'sticky' ? { ...o, stickyColor: c } : o),
                          'Change sticky color'
                        );
                      }}
                      className="w-5 h-5 p-0 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {WHITEBOARD_STICKY_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Sticky ${c}`}
                        onClick={() => {
                          setToolStyle((s) => ({ ...s, stickyColor: c }));
                          updateSelectedObjects(
                            (o) => (o.type === 'sticky' ? { ...o, stickyColor: c } : o),
                            'Change sticky color'
                          );
                        }}
                        style={{ backgroundColor: c }}
                        className="w-6 h-6 rounded-md border border-slate-300 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage cursor-pointer"
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label
                  htmlFor="wb-stroke-width"
                  className="text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted block"
                >
                  Stroke Width ({selectedObjects[0].style.strokeWidth}px)
                </label>
                <input
                  id="wb-stroke-width"
                  type="range"
                  min={1}
                  max={16}
                  value={selectedObjects[0].style.strokeWidth}
                  onChange={(e) => {
                    const sw = Number(e.target.value);
                    setToolStyle((s) => ({ ...s, strokeWidth: sw }));
                    updateSelectedObjects(
                      (o) => ({ ...o, style: { ...o.style, strokeWidth: sw } }),
                      'Change stroke width'
                    );
                  }}
                  className="w-full"
                />
              </div>

              {selectedObjects.some(
                (o) =>
                  o.type === 'text' ||
                  o.type === 'sticky' ||
                  o.type === 'rect' ||
                  o.type === 'ellipse' ||
                  o.type === 'diamond' ||
                  o.type === 'triangle'
              ) && (
                <div className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="wb-object-font"
                      className="text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted block"
                    >
                      Font Family
                    </label>
                    <select
                      id="wb-object-font"
                      aria-label="Object font family"
                      value={resolveFontCssFamily(selectedObjects[0].style.fontFamily)}
                      onChange={(e) => {
                        const ff = e.target.value;
                        setToolStyle((s) => ({ ...s, fontFamily: ff }));
                        updateSelectedObjects(
                          (o) => ({ ...o, style: { ...o.style, fontFamily: ff } }),
                          'Change font family'
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                    >
                      {WORKSPACE_FONTS.map((font) => (
                        <option key={font.id} value={font.cssFamily}>
                          {font.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="wb-object-font-size"
                      className="text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted block"
                    >
                      Font Size
                    </label>
                    <select
                      id="wb-object-font-size"
                      aria-label="Object font size"
                      value={selectedObjects[0].style.fontSize || 16}
                      onChange={(e) => {
                        const fs = Number(e.target.value);
                        setToolStyle((s) => ({ ...s, fontSize: fs }));
                        updateSelectedObjects(
                          (o) => ({ ...o, style: { ...o.style, fontSize: fs } }),
                          'Change font size'
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                    >
                      {[12, 14, 16, 18, 22, 28, 36, 48].map((size) => (
                        <option key={size} value={size}>
                          {size}px
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                  Layers & Grouping
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleLayerMove('front')}
                    className="flex items-center justify-center gap-1 px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Front</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLayerMove('back')}
                    className="flex items-center justify-center gap-1 px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                </div>
                {selectedObjects.length >= 2 && (
                  <button
                    type="button"
                    onClick={handleGroupToggle}
                    className="w-full px-2 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen hover:bg-slate-100 dark:hover:bg-slate-800 amethyst:hover:bg-amethyst-raised tiramisu:hover:bg-tiramisu-mascarpone aurora:hover:bg-aurora-pine blush:hover:bg-blush-soft linen:hover:bg-linen-sand lavender:hover:bg-lavender-soft velvet:hover:bg-velvet-raised botanical:hover:bg-botanical-seafoam cursor-pointer"
                  >
                    Group / Ungroup
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen">
                  Canvas & Tool Defaults
                </h3>
                <button
                  type="button"
                  title="Hide inspector"
                  aria-label="Hide inspector"
                  onClick={() => setInspectorOpen(false)}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                  <span>Canvas Background</span>
                  <input
                    type="color"
                    aria-label="Custom canvas background color"
                    title="Pick any canvas background color"
                    value={/^#[0-9a-fA-F]{6}$/.test(board.canvas.background) ? board.canvas.background : '#ffffff'}
                    onChange={(e) =>
                      scheduleBoardSave({
                        ...board,
                        canvas: { ...board.canvas, background: e.target.value },
                      })
                    }
                    className="w-5 h-5 p-0 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WHITEBOARD_CANVAS_BG_SWATCHES.map((bg) => (
                    <button
                      key={bg.hex}
                      type="button"
                      title={bg.label}
                      aria-label={`Canvas background ${bg.hex}`}
                      onClick={() =>
                        scheduleBoardSave({
                          ...board,
                          canvas: { ...board.canvas, background: bg.hex },
                        })
                      }
                      style={{ backgroundColor: bg.hex }}
                      className={`w-6 h-6 rounded-md border cursor-pointer ${
                        board.canvas.background.toLowerCase() === bg.hex.toLowerCase()
                          ? 'border-blue-600 ring-2 ring-blue-600/30 amethyst:border-amethyst-bright amethyst:ring-amethyst-bright/40 tiramisu:border-tiramisu-coffee tiramisu:ring-tiramisu-coffee/35 aurora:border-aurora-glow aurora:ring-aurora-glow/40 blush:border-blush-accent blush:ring-blush-accent/35 linen:border-linen-ink linen:ring-linen-ink/30 lavender:border-lavender-plum lavender:ring-lavender-plum/35 velvet:border-velvet-copper velvet:ring-velvet-copper/45 botanical:border-botanical-forest botanical:ring-botanical-forest/35'
                          : 'border-slate-300 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="wb-grid-type"
                  className="text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted block"
                >
                  Grid Style
                </label>
                <select
                  id="wb-grid-type"
                  value={board.canvas.gridType}
                  onChange={(e) =>
                    scheduleBoardSave({
                      ...board,
                      canvas: { ...board.canvas, gridType: e.target.value as GridType },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  <option value="dots">Dots</option>
                  <option value="lines">Lines</option>
                  <option value="none">None</option>
                </select>
              </div>

              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen cursor-pointer">
                <span>Snap to Grid</span>
                <input
                  type="checkbox"
                  checked={Boolean(board.canvas.snapToGrid)}
                  onChange={(e) =>
                    scheduleBoardSave({
                      ...board,
                      canvas: { ...board.canvas, snapToGrid: e.target.checked },
                    })
                  }
                />
              </label>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 amethyst:border-amethyst-soft/15 tiramisu:border-tiramisu-border/55 aurora:border-aurora-teal/55 blush:border-blush-warm linen:border-linen-sand lavender:border-lavender-petal/60 velvet:border-velvet-raised botanical:border-botanical-sage/60 space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                  <span>Active Stroke Color</span>
                  <input
                    type="color"
                    aria-label="Custom default stroke color"
                    value={/^#[0-9a-fA-F]{6}$/.test(toolStyle.stroke) ? toolStyle.stroke : '#0f172a'}
                    onChange={(e) => setToolStyle((s) => ({ ...s, stroke: e.target.value }))}
                    className="w-5 h-5 p-0 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WHITEBOARD_STROKE_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Tool stroke ${c}`}
                      onClick={() => setToolStyle((s) => ({ ...s, stroke: c }))}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-md border cursor-pointer ${
                        toolStyle.stroke === c
                          ? 'border-blue-600 ring-2 ring-blue-600/30 amethyst:border-amethyst-bright amethyst:ring-amethyst-bright/40 tiramisu:border-tiramisu-coffee tiramisu:ring-tiramisu-coffee/35 aurora:border-aurora-glow aurora:ring-aurora-glow/40 blush:border-blush-accent blush:ring-blush-accent/35 linen:border-linen-ink linen:ring-linen-ink/30 lavender:border-lavender-plum lavender:ring-lavender-plum/35 velvet:border-velvet-copper velvet:ring-velvet-copper/45 botanical:border-botanical-forest botanical:ring-botanical-forest/35'
                          : 'border-slate-300 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                  <span>Shape Fill Color</span>
                  <input
                    type="color"
                    aria-label="Custom default fill color"
                    value={/^#[0-9a-fA-F]{6}$/.test(toolStyle.fill) ? toolStyle.fill : '#eff6ff'}
                    onChange={(e) => setToolStyle((s) => ({ ...s, fill: e.target.value }))}
                    className="w-5 h-5 p-0 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WHITEBOARD_FILL_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Tool fill ${c}`}
                      onClick={() => setToolStyle((s) => ({ ...s, fill: c }))}
                      style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
                      className={`w-6 h-6 rounded-md border cursor-pointer relative overflow-hidden ${
                        toolStyle.fill === c
                          ? 'border-blue-600 ring-2 ring-blue-600/30 amethyst:border-amethyst-bright amethyst:ring-amethyst-bright/40 tiramisu:border-tiramisu-coffee tiramisu:ring-tiramisu-coffee/35 aurora:border-aurora-glow aurora:ring-aurora-glow/40 blush:border-blush-accent blush:ring-blush-accent/35 linen:border-linen-ink linen:ring-linen-ink/30 lavender:border-lavender-plum lavender:ring-lavender-plum/35 velvet:border-velvet-copper velvet:ring-velvet-copper/45 botanical:border-botanical-forest botanical:ring-botanical-forest/35'
                          : 'border-slate-300 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage'
                      }`}
                    >
                      {c === 'transparent' && (
                        <span className="absolute inset-0 border-t-2 border-red-400 rotate-45 translate-y-2.5" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted">
                  <span>Sticky Note Color</span>
                  <input
                    type="color"
                    aria-label="Custom default sticky color"
                    value={/^#[0-9a-fA-F]{6}$/.test(toolStyle.stickyColor) ? toolStyle.stickyColor : '#fef08a'}
                    onChange={(e) => setToolStyle((s) => ({ ...s, stickyColor: e.target.value }))}
                    className="w-5 h-5 p-0 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WHITEBOARD_STICKY_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Default sticky ${c}`}
                      onClick={() => setToolStyle((s) => ({ ...s, stickyColor: c }))}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-md border cursor-pointer ${
                        toolStyle.stickyColor === c
                          ? 'border-blue-600 ring-2 ring-blue-600/30 amethyst:border-amethyst-bright amethyst:ring-amethyst-bright/40 tiramisu:border-tiramisu-coffee tiramisu:ring-tiramisu-coffee/35 aurora:border-aurora-glow aurora:ring-aurora-glow/40 blush:border-blush-accent blush:ring-blush-accent/35 linen:border-linen-ink linen:ring-linen-ink/30 lavender:border-lavender-plum lavender:ring-lavender-plum/35 velvet:border-velvet-copper velvet:ring-velvet-copper/45 botanical:border-botanical-forest botanical:ring-botanical-forest/35'
                          : 'border-slate-300 dark:border-slate-700 amethyst:border-amethyst-soft/30 tiramisu:border-tiramisu-border aurora:border-aurora-jade/50 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wb-default-font"
                  className="text-xs font-medium text-slate-500 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted block"
                >
                  Text Font
                </label>
                <select
                  id="wb-default-font"
                  aria-label="Default text font"
                  value={resolveFontCssFamily(toolStyle.fontFamily)}
                  onChange={(e) => setToolStyle((s) => ({ ...s, fontFamily: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-jade/45 blush:border-blush-rose linen:border-linen-taupe/60 lavender:border-lavender-petal velvet:border-velvet-mustard/40 botanical:border-botanical-sage bg-slate-50 dark:bg-slate-950 amethyst:bg-amethyst-void tiramisu:bg-tiramisu-mascarpone/60 aurora:bg-aurora-abyss blush:bg-blush-mist linen:bg-linen-sand/45 lavender:bg-lavender-mist/70 velvet:bg-velvet-deep botanical:bg-botanical-mist/60 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen"
                >
                  {WORKSPACE_FONTS.map((font) => (
                    <option key={font.id} value={font.cssFamily}>
                      {font.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 amethyst:text-amethyst-muted/75 tiramisu:text-tiramisu-muted/75 aurora:text-aurora-muted/75 blush:text-blush-muted/80 linen:text-linen-slate/80 lavender:text-lavender-muted/80 velvet:text-velvet-mustard/80 botanical:text-botanical-muted/80">
                  Tip: Double-tap anywhere on the canvas to start writing text.
                </p>
              </div>
            </div>
          )}
          </aside>
        )}
      </div>

      {showExportModal && (
        <WhiteboardExportModal
          board={board}
          selectedIds={selectedIds}
          onImportBoard={async (rawJson) => {
            const res = await workspaceApi.importBoard(rawJson);
            await refreshLists();
            openBoard(res.board.id);
            showToast(`Imported board "${res.board.name}"`, 'success');
          }}
          onOpenPdfImport={() => setShowPdfImportModal(true)}
          onClose={() => setShowExportModal(false)}
        />
      )}

      {showPdfImportModal && (
        <PdfImportModal
          target="whiteboard"
          onConfirm={handlePdfImportConfirm}
          onClose={() => setShowPdfImportModal(false)}
        />
      )}
    </div>
  );
};
