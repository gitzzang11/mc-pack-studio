interface HistoryEntry<T> {
  /** 여러 텍스처를 한 번에 바꾼 작업은 같은 번호를 공유 */
  step: number;
  state: T;
  bytes: number;
}

interface PathHistory<T> {
  entries: HistoryEntry<T>[];
  index: number;
}

export interface PathState<T> {
  path: string;
  state: T;
}

export interface LayerHistoryOptions<T> {
  clone: (state: T) => T;
  sizeOf: (state: T) => number;
  maxSteps: number;
  maxBytes: number;
}

/**
 * 텍스처별 편집 기록. 단일 면과 전개도가 같은 기록을 공유하며,
 * 전개도에서는 보이는 면들 중 가장 최근 작업부터 되돌립니다.
 */
export class LayerHistory<T> {
  private readonly paths = new Map<string, PathHistory<T>>();
  private nextStep = 1;
  private totalBytes = 0;

  constructor(private readonly options: LayerHistoryOptions<T>) {}

  clear(): void {
    this.paths.clear();
    this.totalBytes = 0;
  }

  /** 기록을 버리고 state를 되돌릴 수 없는 시작점으로 둡니다. */
  reset(path: string, state: T): void {
    const previous = this.paths.get(path);
    if (previous) this.release(previous.entries);
    this.paths.set(path, { entries: [this.createEntry(0, state)], index: 0 });
    this.enforceMemoryLimit();
  }

  commit(changes: readonly PathState<T>[]): void {
    if (changes.length === 0) return;
    const step = this.nextStep++;
    for (const { path, state } of changes) {
      const history = this.paths.get(path);
      if (!history) {
        this.paths.set(path, { entries: [this.createEntry(0, state)], index: 0 });
        continue;
      }
      this.release(history.entries.splice(history.index + 1));
      history.entries.push(this.createEntry(step, state));
      if (history.entries.length > this.options.maxSteps) {
        this.release(history.entries.splice(0, 1));
      }
      history.index = history.entries.length - 1;
    }
    this.enforceMemoryLimit();
  }

  canUndo(paths: readonly string[]): boolean {
    return this.latestUndoStep(paths) !== null;
  }

  canRedo(paths: readonly string[]): boolean {
    return this.earliestRedoStep(paths) !== null;
  }

  undo(paths: readonly string[]): PathState<T>[] {
    const step = this.latestUndoStep(paths);
    if (step === null) return [];
    return this.move(paths, -1, (history) =>
      history.index > 0 && history.entries[history.index].step === step
    );
  }

  redo(paths: readonly string[]): PathState<T>[] {
    const step = this.earliestRedoStep(paths);
    if (step === null) return [];
    return this.move(paths, 1, (history) =>
      history.entries[history.index + 1]?.step === step
    );
  }

  private move(
    paths: readonly string[],
    offset: 1 | -1,
    matches: (history: PathHistory<T>) => boolean
  ): PathState<T>[] {
    const restored: PathState<T>[] = [];
    for (const path of new Set(paths)) {
      const history = this.paths.get(path);
      if (!history || !matches(history)) continue;
      history.index += offset;
      restored.push({
        path,
        state: this.options.clone(history.entries[history.index].state),
      });
    }
    return restored;
  }

  private latestUndoStep(paths: readonly string[]): number | null {
    let latest: number | null = null;
    for (const path of paths) {
      const history = this.paths.get(path);
      if (!history || history.index <= 0) continue;
      const { step } = history.entries[history.index];
      if (latest === null || step > latest) latest = step;
    }
    return latest;
  }

  private earliestRedoStep(paths: readonly string[]): number | null {
    let earliest: number | null = null;
    for (const path of paths) {
      const history = this.paths.get(path);
      const next = history?.entries[history.index + 1];
      if (next && (earliest === null || next.step < earliest)) {
        earliest = next.step;
      }
    }
    return earliest;
  }

  private createEntry(step: number, state: T): HistoryEntry<T> {
    const bytes = this.options.sizeOf(state);
    this.totalBytes += bytes;
    return { step, state: this.options.clone(state), bytes };
  }

  private release(entries: readonly HistoryEntry<T>[]): void {
    for (const entry of entries) this.totalBytes -= entry.bytes;
  }

  /** 현재 상태는 남기고 가장 오래된 작업부터 제거합니다. */
  private enforceMemoryLimit(): void {
    while (this.totalBytes > this.options.maxBytes) {
      let oldest: number | null = null;
      for (const history of this.paths.values()) {
        if (history.index <= 0) continue;
        const { step } = history.entries[1];
        if (oldest === null || step < oldest) oldest = step;
      }
      if (oldest === null) return;
      for (const history of this.paths.values()) {
        if (history.index > 0 && history.entries[1].step === oldest) {
          this.release(history.entries.splice(0, 1));
          history.index -= 1;
        }
      }
    }
  }
}
