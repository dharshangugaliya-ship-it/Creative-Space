import {
  EmbeddedDrawingSchema,
  NoteDocumentSchema,
  WhiteboardDocumentSchema,
} from '../schemas/documents';
import type {
  EmbeddedDrawingDocument,
  NoteDocument,
  WhiteboardDocument,
} from '../types';

export const CURRENT_WHITEBOARD_SCHEMA_VERSION = 1;
export const CURRENT_NOTE_SCHEMA_VERSION = 1;
export const CURRENT_EMBEDDED_DRAWING_VERSION = 1;

export interface MigrationResult<T> {
  ok: true;
  document: T;
  migrated: boolean;
  warnings: string[];
}

export interface MigrationError {
  ok: false;
  error: string;
}

export function migrateAndValidateWhiteboard(
  raw: unknown
): MigrationResult<WhiteboardDocument> | MigrationError {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid whiteboard payload: expected a JSON object.' };
  }

  const obj = raw as Record<string, unknown>;
  const warnings: string[] = [];
  let migrated = false;

  const schemaVersion = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1;
  if (schemaVersion > CURRENT_WHITEBOARD_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported whiteboard schema version ${schemaVersion}. Maximum supported version is ${CURRENT_WHITEBOARD_SCHEMA_VERSION}.`,
    };
  }

  // Preserve any unknown top-level fields in `extra`
  const knownKeys = new Set([
    'documentType',
    'schemaVersion',
    'id',
    'name',
    'description',
    'canvas',
    'viewport',
    'objects',
    'assets',
    'revision',
    'updatedAt',
    'extra',
  ]);
  const preservedExtra: Record<string, unknown> =
    obj.extra && typeof obj.extra === 'object' ? { ...(obj.extra as Record<string, unknown>) } : {};

  for (const key of Object.keys(obj)) {
    if (!knownKeys.has(key)) {
      preservedExtra[key] = obj[key];
      warnings.push(`Preserved unrecognized field "${key}".`);
    }
  }

  const rawObjects = Array.isArray(obj.objects) ? obj.objects : [];
  const filteredObjects = rawObjects.filter(
    (item) => !(item && typeof item === 'object' && (item as Record<string, unknown>).type === 'frame')
  );
  if (filteredObjects.length !== rawObjects.length) {
    migrated = true;
    warnings.push('Removed unsupported legacy frame objects.');
  }

  const normalized = {
    documentType: 'whiteboard',
    schemaVersion: CURRENT_WHITEBOARD_SCHEMA_VERSION,
    id: typeof obj.id === 'string' && obj.id ? obj.id : `board_${Date.now()}`,
    name: typeof obj.name === 'string' && obj.name ? obj.name : 'Imported Board',
    description: typeof obj.description === 'string' ? obj.description : undefined,
    canvas:
      obj.canvas && typeof obj.canvas === 'object'
        ? {
            background: '#ffffff',
            gridType: 'dots',
            gridVisible: true,
            ...(obj.canvas as Record<string, unknown>),
          }
        : {
            background: '#ffffff',
            gridType: 'dots',
            gridVisible: true,
          },
    viewport:
      obj.viewport && typeof obj.viewport === 'object'
        ? obj.viewport
        : { x: 0, y: 0, zoom: 1 },
    objects: filteredObjects,
    assets: Array.isArray(obj.assets) ? obj.assets : [],
    revision: typeof obj.revision === 'number' ? obj.revision : 1,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
    extra: Object.keys(preservedExtra).length > 0 ? preservedExtra : undefined,
  };

  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion < CURRENT_WHITEBOARD_SCHEMA_VERSION) {
    migrated = true;
  }

  const parsed = WhiteboardDocumentSchema.safeParse(normalized);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Whiteboard validation failed: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
    };
  }

  return {
    ok: true,
    document: parsed.data as WhiteboardDocument,
    migrated,
    warnings,
  };
}

export function migrateAndValidateNote(
  raw: unknown
): MigrationResult<NoteDocument> | MigrationError {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid note payload: expected a JSON object.' };
  }

  const obj = raw as Record<string, unknown>;
  const warnings: string[] = [];
  const schemaVersion = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1;

  if (schemaVersion > CURRENT_NOTE_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported note schema version ${schemaVersion}. Maximum supported version is ${CURRENT_NOTE_SCHEMA_VERSION}.`,
    };
  }

  const normalized = {
    documentType: 'note',
    schemaVersion: CURRENT_NOTE_SCHEMA_VERSION,
    id: typeof obj.id === 'string' && obj.id ? obj.id : `note_${Date.now()}`,
    notebookId: typeof obj.notebookId === 'string' ? obj.notebookId : null,
    title: typeof obj.title === 'string' && obj.title ? obj.title : 'Untitled Note',
    layoutMode: obj.layoutMode === 'page' ? 'page' : 'continuous',
    pageConfig:
      obj.pageConfig && typeof obj.pageConfig === 'object'
        ? obj.pageConfig
        : {
            pageSize: 'A4',
            orientation: 'portrait',
            margins: 'normal',
            showHeader: true,
            headerText: '',
            showFooter: true,
            footerText: 'Creative Space',
            showPageNumbers: true,
            continuousWidth: 'standard',
          },
    content:
      obj.content && typeof obj.content === 'object'
        ? obj.content
        : { type: 'doc', content: [{ type: 'paragraph' }] },
    wordCount: typeof obj.wordCount === 'number' ? obj.wordCount : 0,
    revision: typeof obj.revision === 'number' ? obj.revision : 1,
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
  };

  const parsed = NoteDocumentSchema.safeParse(normalized);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Note validation failed: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
    };
  }

  return {
    ok: true,
    document: parsed.data as NoteDocument,
    migrated: schemaVersion < CURRENT_NOTE_SCHEMA_VERSION,
    warnings,
  };
}

export function validateEmbeddedDrawing(
  raw: unknown
): MigrationResult<EmbeddedDrawingDocument> | MigrationError {
  const parsed = EmbeddedDrawingSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Embedded drawing validation failed: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
    };
  }
  return {
    ok: true,
    document: parsed.data as EmbeddedDrawingDocument,
    migrated: false,
    warnings: [],
  };
}
