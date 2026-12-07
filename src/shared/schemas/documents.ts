import { z } from 'zod';
import type { TiptapJSONNode } from '../types';

export const PointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const ViewportSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  zoom: z.number().finite().min(0.05).max(10),
});

export const ObjectStyleSchema = z.object({
  stroke: z.string().min(1).max(64),
  fill: z.string().min(1).max(64),
  strokeWidth: z.number().finite().min(0).max(64),
  opacity: z.number().finite().min(0).max(1),
  fontSize: z.number().finite().min(8).max(128).optional(),
  fontFamily: z.string().max(128).optional(),
  textColor: z.string().max(64).optional(),
  dashed: z.boolean().optional(),
});

const BaseObjectFields = {
  id: z.string().min(1).max(128),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().min(0),
  height: z.number().finite().min(0),
  rotation: z.number().finite(),
  zIndex: z.number().int(),
  locked: z.boolean(),
  groupId: z.string().max(128).optional(),
  style: ObjectStyleSchema,
};

export const PenObjectSchema = z.object({
  ...BaseObjectFields,
  type: z.literal('pen'),
  points: z.array(PointSchema).max(50000),
});

export const ShapeObjectSchema = z.object({
  ...BaseObjectFields,
  type: z.enum(['rect', 'ellipse', 'diamond', 'triangle']),
  text: z.string().max(10000).optional(),
});

export const ConnectorObjectSchema = z.object({
  ...BaseObjectFields,
  type: z.enum(['line', 'arrow']),
  points: z.tuple([PointSchema, PointSchema]),
  startObjectId: z.string().max(128).optional(),
  endObjectId: z.string().max(128).optional(),
});

export const TextObjectSchema = z.object({
  ...BaseObjectFields,
  type: z.literal('text'),
  text: z.string().max(50000),
});

export const StickyObjectSchema = z.object({
  ...BaseObjectFields,
  type: z.literal('sticky'),
  text: z.string().max(10000),
  stickyColor: z.string().min(1).max(64),
});

export const ImageObjectSchema = z.object({
  ...BaseObjectFields,
  type: z.literal('image'),
  assetId: z.string().min(1).max(256),
  src: z
    .string()
    .min(1)
    .max(15_000_000)
    .refine(
      (v) => !v.trim().toLowerCase().startsWith('javascript:'),
      'Unsafe image URL'
    ),
  alt: z.string().max(512).optional(),
});

export const WhiteboardObjectSchema = z.discriminatedUnion('type', [
  PenObjectSchema,
  ShapeObjectSchema,
  ConnectorObjectSchema,
  TextObjectSchema,
  StickyObjectSchema,
  ImageObjectSchema,
]);

export const WhiteboardDocumentSchema = z.object({
  documentType: z.literal('whiteboard'),
  schemaVersion: z.number().int().min(1),
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(256),
  description: z.string().max(2000).optional(),
  canvas: z.object({
    background: z.string().min(1).max(64),
    gridType: z.enum(['dots', 'lines', 'none']),
    gridVisible: z.boolean(),
    snapToGrid: z.boolean().optional(),
  }),
  viewport: ViewportSchema,
  objects: z.array(WhiteboardObjectSchema).max(20000),
  assets: z.array(z.string().max(256)),
  revision: z.number().int().min(0).default(1),
  updatedAt: z.number().finite(),
  extra: z.record(z.string(), z.unknown()).optional(),
});

export const EmbeddedDrawingSchema = z.object({
  documentType: z.literal('embedded-drawing').default('embedded-drawing'),
  drawingVersion: z.number().int().min(1).default(1),
  id: z.string().min(1).max(128),
  noteId: z.string().min(1).max(128),
  width: z.number().finite().min(120).max(2400).default(640),
  height: z.number().finite().min(100).max(1800).default(360),
  background: z.string().min(1).max(64).default('#ffffff'),
  objects: z.array(WhiteboardObjectSchema).max(5000),
  assets: z.array(z.string().max(256)).default([]),
  updatedAt: z.number().finite(),
});

export const NotePageConfigSchema = z.object({
  pageSize: z.enum(['A4', 'Letter']),
  orientation: z.enum(['portrait', 'landscape']),
  margins: z.enum(['narrow', 'normal', 'wide']),
  showHeader: z.boolean(),
  headerText: z.string().max(256),
  showFooter: z.boolean(),
  footerText: z.string().max(256),
  showPageNumbers: z.boolean(),
  continuousWidth: z.enum(['narrow', 'standard', 'wide']),
  backgroundColor: z.string().max(64).optional(),
});

export const TiptapNodeSchema: z.ZodType<TiptapJSONNode> = z.lazy(() =>
  z.object({
    type: z.string().min(1).max(64),
    attrs: z.record(z.string(), z.unknown()).optional(),
    content: z.array(TiptapNodeSchema).optional(),
    marks: z
      .array(
        z.object({
          type: z.string().min(1).max(64),
          attrs: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .optional(),
    text: z.string().optional(),
  })
);

export const NoteDocumentSchema = z.object({
  documentType: z.literal('note'),
  schemaVersion: z.number().int().min(1),
  id: z.string().min(1).max(128),
  notebookId: z.string().max(128).nullable(),
  title: z.string().min(1).max(256),
  layoutMode: z.enum(['continuous', 'page']),
  pageConfig: NotePageConfigSchema,
  content: TiptapNodeSchema,
  wordCount: z.number().int().min(0).default(0),
  revision: z.number().int().min(0).default(1),
  createdAt: z.number().finite(),
  updatedAt: z.number().finite(),
  extra: z.record(z.string(), z.unknown()).optional(),
});

export const AppSettingsSchema = z.object({
  theme: z.enum([
    'light',
    'dark',
    'system',
    'amethyst',
    'tiramisu',
    'aurora',
    'blush',
    'linen',
    'lavender',
    'velvet',
    'botanical',
  ]),
  autosaveDebounceMs: z.number().int().min(200).max(10000),
  autosaveMaxIntervalMs: z.number().int().min(1000).max(30000),
  defaultGridType: z.enum(['dots', 'lines', 'none']),
  defaultNoteLayout: z.enum(['continuous', 'page']),
  defaultPageSize: z.enum(['A4', 'Letter']),
  defaultLineSpacing: z.number().min(1).max(3),
  backupRetentionCount: z.number().int().min(1).max(100),
});
