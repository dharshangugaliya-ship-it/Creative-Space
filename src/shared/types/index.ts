export type ThemeMode = 'light' | 'dark' | 'system' | 'aesthetic' | 'blush' | 'linen';

export type GridType = 'dots' | 'lines' | 'none';

export type WhiteboardObjectType =
  | 'pen'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'line'
  | 'arrow'
  | 'text'
  | 'sticky'
  | 'frame'
  | 'image';

export interface Point {
  x: number;
  y: number;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface ObjectStyle {
  stroke: string;
  fill: string;
  strokeWidth: number;
  opacity: number;
  fontSize?: number;
  fontFamily?: string;
  textColor?: string;
  dashed?: boolean;
}

export interface WhiteboardObjectBase {
  id: string;
  type: WhiteboardObjectType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  locked: boolean;
  groupId?: string;
  frameId?: string;
  style: ObjectStyle;
}

export interface PenObject extends WhiteboardObjectBase {
  type: 'pen';
  points: Point[]; // relative to object x,y or world coordinates; stored as world-relative offsets from (x,y)
}

export interface ShapeObject extends WhiteboardObjectBase {
  type: 'rect' | 'ellipse' | 'diamond' | 'triangle';
  text?: string;
}

export interface ConnectorObject extends WhiteboardObjectBase {
  type: 'line' | 'arrow';
  points: [Point, Point]; // [start, end] in world coordinates
  startObjectId?: string;
  endObjectId?: string;
}

export interface TextObject extends WhiteboardObjectBase {
  type: 'text';
  text: string;
}

export interface StickyObject extends WhiteboardObjectBase {
  type: 'sticky';
  text: string;
  stickyColor: string;
}

export interface FrameObject extends WhiteboardObjectBase {
  type: 'frame';
  title: string;
}

export interface ImageObject extends WhiteboardObjectBase {
  type: 'image';
  assetId: string;
  src: string;
  alt?: string;
}

export type WhiteboardObject =
  | PenObject
  | ShapeObject
  | ConnectorObject
  | TextObject
  | StickyObject
  | FrameObject
  | ImageObject;

export interface WhiteboardCanvasSettings {
  background: string;
  gridType: GridType;
  gridVisible: boolean;
  snapToGrid?: boolean;
}

export interface WhiteboardDocument {
  documentType: 'whiteboard';
  schemaVersion: number;
  id: string;
  name: string;
  description?: string;
  canvas: WhiteboardCanvasSettings;
  viewport: Viewport;
  objects: WhiteboardObject[];
  assets: string[];
  revision: number;
  updatedAt: number;
  extra?: Record<string, unknown>;
}

export interface EmbeddedDrawingDocument {
  documentType: 'embedded-drawing';
  drawingVersion: number;
  id: string;
  noteId: string;
  width: number;
  height: number;
  background: string;
  objects: WhiteboardObject[];
  assets: string[];
  updatedAt: number;
}

export type NoteLayoutMode = 'continuous' | 'page';
export type PageSize = 'A4' | 'Letter';
export type PageOrientation = 'portrait' | 'landscape';
export type PageMargins = 'narrow' | 'normal' | 'wide';
export type ContinuousWidth = 'narrow' | 'standard' | 'wide';

export interface NotePageConfig {
  pageSize: PageSize;
  orientation: PageOrientation;
  margins: PageMargins;
  showHeader: boolean;
  headerText: string;
  showFooter: boolean;
  footerText: string;
  showPageNumbers: boolean;
  continuousWidth: ContinuousWidth;
}

export interface TiptapJSONNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TiptapJSONNode[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

export interface NoteDocument {
  documentType: 'note';
  schemaVersion: number;
  id: string;
  notebookId: string | null;
  title: string;
  layoutMode: NoteLayoutMode;
  pageConfig: NotePageConfig;
  content: TiptapJSONNode;
  wordCount: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
  extra?: Record<string, unknown>;
}

export interface NotebookRecord {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface BoardSummary {
  id: string;
  name: string;
  description: string;
  documentVersion: number;
  objectCount: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface NoteSummary {
  id: string;
  notebookId: string | null;
  title: string;
  layoutMode: NoteLayoutMode;
  wordCount: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface AssetRecord {
  id: string;
  hash: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  storagePath: string;
  url: string;
  createdAt: number;
}

export interface AppSettings {
  theme: ThemeMode;
  autosaveDebounceMs: number;
  autosaveMaxIntervalMs: number;
  defaultGridType: GridType;
  defaultNoteLayout: NoteLayoutMode;
  defaultPageSize: PageSize;
  defaultLineSpacing: number;
  backupRetentionCount: number;
}

export interface RecoveryCheckpoint {
  id: string;
  documentId: string;
  documentType: 'whiteboard' | 'note';
  revision: number;
  title: string;
  contentJson: string;
  status: 'active' | 'restored' | 'discarded';
  createdAt: number;
}

export interface BackupRecord {
  id: string;
  label: string;
  fileName: string;
  fileSize: number;
  boardCount: number;
  noteCount: number;
  createdAt: number;
}

export interface DiagnosticLog {
  id: string;
  timestamp: number;
  severity: 'info' | 'warn' | 'error';
  category: string;
  operation: string;
  message: string;
}
