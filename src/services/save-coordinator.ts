export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export interface SaveTask<T> {
  documentId: string;
  payload: T;
  expectedRevision: number;
}

export class SaveQueueCoordinator<T extends { revision: number }> {
  private debounceMs: number;
  private maxIntervalMs: number;
  private executor: (task: SaveTask<T>) => Promise<T>;
  private onStatusChange?: (status: SaveStatus, savedDoc?: T, error?: Error) => void;

  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private activePromise: Promise<void> | null = null;
  private pendingPayload: T | null = null;
  private knownRevision: number = 1;
  private documentId: string = '';

  constructor(options: {
    debounceMs?: number;
    maxIntervalMs?: number;
    executor: (task: SaveTask<T>) => Promise<T>;
    onStatusChange?: (status: SaveStatus, savedDoc?: T, error?: Error) => void;
  }) {
    this.debounceMs = options.debounceMs ?? 650;
    this.maxIntervalMs = options.maxIntervalMs ?? 3000;
    this.executor = options.executor;
    this.onStatusChange = options.onStatusChange;
  }

  public setConfig(debounceMs: number, maxIntervalMs: number): void {
    this.debounceMs = debounceMs;
    this.maxIntervalMs = maxIntervalMs;
  }

  public syncRevision(documentId: string, revision: number): void {
    this.documentId = documentId;
    this.knownRevision = revision;
  }

  public schedule(documentId: string, payload: T): void {
    if (this.documentId !== documentId) {
      this.documentId = documentId;
      this.knownRevision = payload.revision;
    }

    this.pendingPayload = payload;
    this.onStatusChange?.('pending');

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      void this.flush();
    }, this.debounceMs);

    if (!this.maxTimer) {
      this.maxTimer = setTimeout(() => {
        void this.flush();
      }, this.maxIntervalMs);
    }
  }

  public async flush(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.maxTimer) {
      clearTimeout(this.maxTimer);
      this.maxTimer = null;
    }

    if (this.activePromise) {
      await this.activePromise;
      if (this.pendingPayload) {
        return this.flush();
      }
      return;
    }

    if (!this.pendingPayload) return;

    const payloadToSave = this.pendingPayload;
    const docId = this.documentId;
    const expectedRevision = this.knownRevision;
    this.pendingPayload = null;

    this.onStatusChange?.('saving');

    this.activePromise = (async () => {
      try {
        const saved = await this.executor({
          documentId: docId,
          payload: payloadToSave,
          expectedRevision,
        });
        this.knownRevision = saved.revision;
        this.onStatusChange?.('saved', saved);
      } catch (err) {
        this.onStatusChange?.('error', undefined, err as Error);
      } finally {
        this.activePromise = null;
      }
    })();

    await this.activePromise;

    if (this.pendingPayload) {
      await this.flush();
    }
  }

  public cancel(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (this.maxTimer) clearTimeout(this.maxTimer);
    this.debounceTimer = null;
    this.maxTimer = null;
    this.pendingPayload = null;
  }

  public hasPending(): boolean {
    return this.pendingPayload !== null || this.activePromise !== null;
  }
}
