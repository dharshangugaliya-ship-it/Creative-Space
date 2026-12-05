import React, { useEffect, useMemo, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Pencil, Trash2 } from 'lucide-react';
import { workspaceApi } from '../../../services/api';
import type { EmbeddedDrawingDocument } from '../../../shared/types';
import { buildWhiteboardSvg } from '../../../shared/utils/export-svg';

export interface DrawingBridgeContextValue {
  noteId: string;
  drawingsCache: Record<string, EmbeddedDrawingDocument>;
  onOpenDrawingEditor: (drawingId: string) => void;
}

export const DrawingBridgeContext = React.createContext<DrawingBridgeContextValue>({
  noteId: '',
  drawingsCache: {},
  onOpenDrawingEditor: () => {},
});

const EmbeddedDrawingView: React.FC<NodeViewProps> = ({ node, deleteNode, selected }) => {
  const drawingId = String(node.attrs.drawingId || '');
  const width = Number(node.attrs.width || 640);
  const height = Number(node.attrs.height || 300);

  const { drawingsCache, onOpenDrawingEditor } = React.useContext(DrawingBridgeContext);
  const cached = drawingsCache[drawingId];
  const [fetched, setFetched] = useState<EmbeddedDrawingDocument | null>(null);
  const [loading, setLoading] = useState(!cached);

  const drawing = cached || fetched;

  useEffect(() => {
    if (cached || !drawingId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    workspaceApi
      .getDrawing(drawingId)
      .then((d) => {
        if (!cancelled) {
          setFetched(d);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cached, drawingId]);

  const svgMarkup = useMemo(() => {
    if (!drawing) return '';
    return buildWhiteboardSvg(drawing.objects, {
      background: drawing.background || '#ffffff',
      padding: 24,
    });
  }, [drawing]);

  return (
    <NodeViewWrapper
      as="div"
      data-testid={`embedded-drawing-${drawingId}`}
      className={`my-4 rounded-xl border bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream overflow-hidden transition-shadow ${
        selected
          ? 'border-blue-600 ring-2 ring-blue-600/20 aesthetic:border-copper aesthetic:ring-copper/30 blush:border-blush-accent blush:ring-blush-accent/25 linen:border-linen-ink linen:ring-linen-ink/20'
          : 'border-slate-200 dark:border-slate-700 aesthetic:border-mustard/35 blush:border-blush-rose linen:border-linen-taupe/60'
      }`}
    >
      <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-warm linen:border-linen-sand bg-slate-50 dark:bg-slate-800/60 aesthetic:bg-forest blush:bg-blush-mist linen:bg-linen-sand/45 flex items-center justify-between gap-2 select-none">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink tabular-nums">
          Editable Diagram · {drawing ? `${drawing.objects.length} objects` : 'Loading...'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenDrawingEditor(drawingId)}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate transition-colors cursor-pointer"
          >
            <Pencil className="w-3 h-3" />
            <span>Edit Drawing</span>
          </button>
          <button
            type="button"
            onClick={() => deleteNode()}
            aria-label={`Remove embedded drawing ${drawingId}`}
            className="p-1 rounded-md text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:text-red-600 aesthetic:hover:text-eggnog blush:hover:text-blush-accent-hover linen:hover:text-linen-ink hover:bg-slate-200/60 dark:hover:bg-slate-700 aesthetic:hover:bg-garnet/60 blush:hover:bg-blush-warm linen:hover:bg-linen-sand cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div
        onDoubleClick={() => onOpenDrawingEditor(drawingId)}
        style={{ minHeight: `${Math.min(height, 320)}px` }}
        className="w-full p-2 flex items-center justify-center bg-white cursor-pointer"
        title="Double-click to edit drawing"
      >
        {loading ? (
          <div className="text-xs text-slate-400 py-12">Loading diagram...</div>
        ) : !drawing ? (
          <div className="text-xs text-slate-500 py-12">
            Empty diagram — click Edit Drawing to draw shapes and arrows.
          </div>
        ) : (
          <div
            className="w-full flex items-center justify-center [&>svg]:w-full [&>svg]:max-w-full [&>svg]:h-auto [&>svg]:max-h-72"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        )}
      </div>
    </NodeViewWrapper>
  );
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    embeddedDrawing: {
      insertEmbeddedDrawing: (attrs: {
        drawingId: string;
        width?: number;
        height?: number;
      }) => ReturnType;
    };
  }
}

export const EmbeddedDrawingNode = Node.create({
  name: 'embeddedDrawing',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      drawingId: {
        default: '',
      },
      width: {
        default: 640,
      },
      height: {
        default: 320,
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-embedded-drawing]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-embedded-drawing': HTMLAttributes.drawingId,
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EmbeddedDrawingView);
  },

  addCommands() {
    return {
      insertEmbeddedDrawing:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs,
          });
        },
    };
  },
});
