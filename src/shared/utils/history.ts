import type { WhiteboardObject } from '../types';

export interface HistoryEntry {
  id: string;
  label: string;
  coalesceKey?: string;
  timestamp: number;
  before: WhiteboardObject[];
  after: WhiteboardObject[];
}

export class HistoryManager {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private maxEntries: number;

  constructor(maxEntries: number = 120) {
    this.maxEntries = maxEntries;
  }

  public record(
    label: string,
    before: WhiteboardObject[],
    after: WhiteboardObject[],
    coalesceKey?: string
  ): void {
    const now = Date.now();
    const clonedBefore = structuredClone(before);
    const clonedAfter = structuredClone(after);

    if (
      coalesceKey &&
      this.undoStack.length > 0 &&
      this.undoStack[this.undoStack.length - 1].coalesceKey === coalesceKey &&
      now - this.undoStack[this.undoStack.length - 1].timestamp < 800
    ) {
      const top = this.undoStack[this.undoStack.length - 1];
      top.after = clonedAfter;
      top.timestamp = now;
      this.redoStack = [];
      return;
    }

    this.undoStack.push({
      id: `hist_${now}_${Math.random().toString(36).slice(2, 7)}`,
      label,
      coalesceKey,
      timestamp: now,
      before: clonedBefore,
      after: clonedAfter,
    });

    if (this.undoStack.length > this.maxEntries) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  public undo(): WhiteboardObject[] | null {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    this.redoStack.push(entry);
    return structuredClone(entry.before);
  }

  public redo(): WhiteboardObject[] | null {
    const entry = this.redoStack.pop();
    if (!entry) return null;
    this.undoStack.push(entry);
    return structuredClone(entry.after);
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  public getStats(): { undoCount: number; redoCount: number } {
    return {
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
    };
  }
}
