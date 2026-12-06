import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Circle,
  Copy,
  Diamond,
  Download,
  Eraser,
  Frame,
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
  Square,
  StickyNote,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Unlock,
} from 'lucide-react';
import { workspaceApi } from '../../services/api';
import { SaveQueueCoordinator, type SaveStatus } from '../../services/save-coordinator';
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
} from '../../shared/utils/coordinates';
import { HistoryManager } from '../../shared/utils/history';
import { useAppStore } from '../../stores/useAppStore';
import {
  WhiteboardCanvasCore,
  type ActiveToolStyle,
  type WhiteboardTool,
} from './components/WhiteboardCanvasCore';
import { WhiteboardExportModal } from './components/WhiteboardExportModal';

const STROKE_SWATCHES = ['#0f172a', '#2563eb', '#0d9488', '#dc2626', '#d97706', '#7c3aed'];
const FILL_SWATCHES = ['transparent', '#eff6ff', '#f0fdfa', '#fef2f2', '#fef9c3', '#f3e8ff'];
const STICKY_SWATCHES = ['#fef08a', '#dcfce7', '#dbeafe', '#fce7f3', '#fed7aa'];
const CANVAS_BG_SWATCHES = ['#ffffff', '#f8fafc', '#fefce8', '#0f172a'];

export const WhiteboardWorkspace: React.FC = () => {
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
  const canvasWrapperRef = useRef<HTMLDivElement>(null);

  boardRef.current = board;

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
        navigator.sendBeacon?.(
          '/api/checkpoints',
          new Blob(
            [
              JSON.stringify({
                documentId: current.id,
                documentType: 'whiteboard',
                revision: current.revision,
                title: current.name,
                contentJson: JSON.stringify(current),
              }),
            ],
            { type: 'application/json' }
          )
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
        f: 'frame',
      };
      const lower = e.key.toLowerCase();
      if (!e.ctrlKey && !e.metaKey && !e.altKey && map[lower]) {
        setTool(map[lower]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDeleteSelected, handleDuplicateSelected, handleRedo, handleUndo]);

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
      <div className="flex-1 flex items-center justify-center bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-canvas text-sm text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
        Loading whiteboard...
      </div>
    );
  }

  if (!board) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-canvas p-6">
        <p className="text-sm text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
          No whiteboard selected yet.
        </p>
        <button
          type="button"
          onClick={() => void createAndOpenBoard('New Board')}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate cursor-pointer"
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
    { id: 'frame', label: 'Frame (F)', icon: <Frame className="w-4 h-4" /> },
  ];

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-canvas">
      {/* Whiteboard Top Toolbar */}
      <div className="h-12 px-4 border-b border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <select
            aria-label="Switch board"
            value={board.id}
            onChange={(e) => openBoard(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-800 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/50 text-slate-800 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink max-w-44 truncate"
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
            className="px-2 py-1 text-sm font-semibold bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 aesthetic:hover:border-mustard/30 blush:hover:border-blush-rose linen:hover:border-linen-taupe/60 focus:border-blue-600 aesthetic:focus:border-copper blush:focus:border-blush-accent linen:focus:border-linen-ink rounded-md text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink focus:outline-none w-56"
          />

          <button
            type="button"
            onClick={() => void createAndOpenBoard(`Board ${boards.length + 1}`)}
            aria-label="Create another board"
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand aesthetic:hover:text-eggnog blush:hover:text-blush-ink linen:hover:text-linen-ink cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            data-testid="whiteboard-save-status"
            className="text-xs text-slate-500 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate tabular-nums mr-1"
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
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>

          <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 aesthetic:bg-mustard/20 blush:bg-blush-rose linen:bg-linen-taupe/45 mx-1" />

          <button
            type="button"
            onClick={handleUndo}
            disabled={!historyRef.current.canUndo()}
            aria-label="Undo"
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!historyRef.current.canRedo()}
            aria-label="Redo"
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 aesthetic:bg-mustard/20 blush:bg-blush-rose linen:bg-linen-taupe/45 mx-1" />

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
                ? 'bg-slate-100 dark:bg-slate-800 aesthetic:bg-forest-raised blush:bg-blush-soft linen:bg-linen-sand text-blue-600 dark:text-blue-400 aesthetic:text-copper blush:text-blush-accent linen:text-linen-ink'
                : 'text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate'
            }`}
          >
            <Grid className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleZoomToFit}
            aria-label="Zoom to fit"
            className="flex items-center gap-1 px-2 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>{Math.round(board.viewport.zoom * 100)}%</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white dark:bg-blue-600 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate hover:opacity-90 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export / Import</span>
          </button>
        </div>
      </div>

      {/* Main Canvas Area */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Tool Dock */}
        <aside
          aria-label="Whiteboard tools"
          className="w-12 border-r border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream py-2 flex flex-col items-center gap-1 overflow-y-auto shrink-0 z-10"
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
                    ? 'bg-blue-600 text-white aesthetic:bg-copper aesthetic:text-forest-deep blush:bg-blush-accent blush:text-white linen:bg-linen-ink linen:text-linen-cream'
                    : 'text-slate-600 dark:text-slate-300 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand aesthetic:hover:text-eggnog blush:hover:text-blush-ink linen:hover:text-linen-ink'
                }`}
              >
                {t.icon}
              </button>
            );
          })}

          <div className="w-6 h-px bg-slate-200 dark:bg-slate-800 aesthetic:bg-mustard/20 blush:bg-blush-rose linen:bg-linen-taupe/45 my-1" />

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
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand aesthetic:hover:text-eggnog blush:hover:text-blush-ink linen:hover:text-linen-ink cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
          </button>
        </aside>

        {/* Infinite Canvas */}
        <div ref={canvasWrapperRef} className="flex-1 relative overflow-hidden">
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
          />

          {/* Zoom Controls Bottom Left */}
          <div className="absolute bottom-4 left-4 flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-white/95 dark:bg-slate-900/95 aesthetic:bg-forest/95 blush:bg-white/95 linen:bg-linen-cream/95 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink shadow-sm z-10">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() =>
                handleViewportChange(
                  { ...board.viewport, zoom: clampZoom(board.viewport.zoom * 0.85) },
                  true
                )
              }
              className="px-2 py-1 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand rounded cursor-pointer"
            >
              -
            </button>
            <button
              type="button"
              aria-label="Reset zoom to 100%"
              onClick={() => handleViewportChange({ ...board.viewport, zoom: 1 }, true)}
              className="px-2 py-1 text-xs font-mono tabular-nums hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand rounded cursor-pointer"
            >
              {Math.round(board.viewport.zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() =>
                handleViewportChange(
                  { ...board.viewport, zoom: clampZoom(board.viewport.zoom * 1.15) },
                  true
                )
              }
              className="px-2 py-1 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand rounded cursor-pointer"
            >
              +
            </button>
          </div>

          {/* Minimap Bottom Right */}
          <div
            aria-label="Canvas minimap"
            className="hidden md:block absolute bottom-4 right-4 w-44 h-28 rounded-lg border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-white/90 dark:bg-slate-900/90 aesthetic:bg-forest/95 blush:bg-white/95 linen:bg-linen-cream/95 shadow-sm overflow-hidden z-10"
          >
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
              {canvasWrapperRef.current && (
                <rect
                  x={-board.viewport.x / board.viewport.zoom}
                  y={-board.viewport.y / board.viewport.zoom}
                  width={canvasWrapperRef.current.clientWidth / board.viewport.zoom}
                  height={canvasWrapperRef.current.clientHeight / board.viewport.zoom}
                  fill="rgba(37,99,235,0.08)"
                  stroke="#2563eb"
                  strokeWidth={Math.max(6, minimapBounds.width * 0.01)}
                />
              )}
            </svg>
          </div>
        </div>

        {/* Right Inspector Sidebar */}
        <aside
          aria-label="Object and canvas inspector"
          className="w-60 border-l border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream p-4 space-y-5 overflow-y-auto shrink-0 z-10 hidden lg:block"
        >
          {selectedObjects.length > 0 ? (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
                  Selection ({selectedObjects.length})
                </h3>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Duplicate"
                    aria-label="Duplicate selection"
                    onClick={handleDuplicateSelected}
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink cursor-pointer"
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
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink cursor-pointer"
                  >
                    {selectedObjects[0].locked ? (
                      <Lock className="w-3.5 h-3.5 text-amber-600 aesthetic:text-copper blush:text-blush-accent linen:text-linen-ink" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    aria-label="Delete selection"
                    onClick={handleDeleteSelected}
                    className="p-1.5 rounded text-red-600 aesthetic:text-copper blush:text-blush-accent-hover linen:text-linen-ink hover:bg-red-50 dark:hover:bg-red-950/30 aesthetic:hover:bg-garnet/50 blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                  Stroke Color
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {STROKE_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Stroke ${c}`}
                      onClick={() => {
                        setToolStyle((s) => ({ ...s, stroke: c }));
                        updateSelectedObjects((o) => ({ ...o, style: { ...o.style, stroke: c } }), 'Change stroke');
                      }}
                      style={{ backgroundColor: c }}
                      className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-700 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60 cursor-pointer"
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                  Fill Color
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FILL_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Fill ${c}`}
                      onClick={() => {
                        setToolStyle((s) => ({ ...s, fill: c }));
                        updateSelectedObjects((o) => ({ ...o, style: { ...o.style, fill: c } }), 'Change fill');
                      }}
                      style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
                      className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-700 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60 cursor-pointer relative overflow-hidden"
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
                  <div className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                    Sticky Note Color
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STICKY_SWATCHES.map((c) => (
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
                        className="w-6 h-6 rounded-md border border-slate-300 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60 cursor-pointer"
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label
                  htmlFor="wb-stroke-width"
                  className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate block"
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
                      className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate block"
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
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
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
                      className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate block"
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
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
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
                <div className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                  Layers & Grouping
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleLayerMove('front')}
                    className="flex items-center justify-center gap-1 px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Front</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLayerMove('back')}
                    className="flex items-center justify-center gap-1 px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                </div>
                {selectedObjects.length >= 2 && (
                  <button
                    type="button"
                    onClick={handleGroupToggle}
                    className="w-full px-2 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink hover:bg-slate-100 dark:hover:bg-slate-800 aesthetic:hover:bg-forest-raised blush:hover:bg-blush-soft linen:hover:bg-linen-sand cursor-pointer"
                  >
                    Group / Ungroup
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink">
                Canvas & Tool Defaults
              </h3>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                  Canvas Background
                </div>
                <div className="flex gap-1.5">
                  {CANVAS_BG_SWATCHES.map((bg) => (
                    <button
                      key={bg}
                      type="button"
                      aria-label={`Canvas background ${bg}`}
                      onClick={() =>
                        scheduleBoardSave({
                          ...board,
                          canvas: { ...board.canvas, background: bg },
                        })
                      }
                      style={{ backgroundColor: bg }}
                      className={`w-7 h-7 rounded-md border cursor-pointer ${
                        board.canvas.background === bg
                          ? 'border-blue-600 ring-2 ring-blue-600/30 aesthetic:border-copper aesthetic:ring-copper/40 blush:border-blush-accent blush:ring-blush-accent/35 linen:border-linen-ink linen:ring-linen-ink/30'
                          : 'border-slate-300 dark:border-slate-700 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="wb-grid-type"
                  className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate block"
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
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
                >
                  <option value="dots">Dots</option>
                  <option value="lines">Lines</option>
                  <option value="none">None</option>
                </select>
              </div>

              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink cursor-pointer">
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

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 aesthetic:border-mustard/15 blush:border-blush-warm linen:border-linen-sand space-y-2">
                <div className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate">
                  Active Stroke Color
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {STROKE_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Tool stroke ${c}`}
                      onClick={() => setToolStyle((s) => ({ ...s, stroke: c }))}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-md border cursor-pointer ${
                        toolStyle.stroke === c
                          ? 'border-blue-600 ring-2 ring-blue-600/30 aesthetic:border-copper aesthetic:ring-copper/40 blush:border-blush-accent blush:ring-blush-accent/35 linen:border-linen-ink linen:ring-linen-ink/30'
                          : 'border-slate-300 dark:border-slate-700 aesthetic:border-mustard/30 blush:border-blush-rose linen:border-linen-taupe/60'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wb-default-font"
                  className="text-xs font-medium text-slate-500 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate block"
                >
                  Text Font
                </label>
                <select
                  id="wb-default-font"
                  aria-label="Default text font"
                  value={resolveFontCssFamily(toolStyle.fontFamily)}
                  onChange={(e) => setToolStyle((s) => ({ ...s, fontFamily: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 aesthetic:border-mustard/25 blush:border-blush-rose linen:border-linen-taupe/60 bg-slate-50 dark:bg-slate-950 aesthetic:bg-forest-deep blush:bg-blush-mist linen:bg-linen-sand/45 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink"
                >
                  {WORKSPACE_FONTS.map((font) => (
                    <option key={font.id} value={font.cssFamily}>
                      {font.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 aesthetic:text-mustard/75 blush:text-blush-muted/80 linen:text-linen-slate/80">
                  Tip: Double-tap anywhere on the canvas to start writing text.
                </p>
              </div>
            </div>
          )}
        </aside>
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
          onClose={() => setShowExportModal(false)}
        />
      )}
    </div>
  );
};
