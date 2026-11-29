export interface SceneLoadProgress {
  progress: number; // 0..100 integer
  stageLabel: string;
  loadedItems: number;
  totalItems: number;
}

interface TrackedTask {
  id: string;
  label: string;
  weight: number;
  fraction: number; // 0..1
  done: boolean;
}

type ModelByteListener = (url: string, loaded: number, total: number, done: boolean) => void;

const byteListeners = new Set<ModelByteListener>();

export function subscribeModelByteProgress(listener: ModelByteListener): () => void {
  byteListeners.add(listener);
  return () => {
    byteListeners.delete(listener);
  };
}

export function notifyModelByteProgress(
  url: string,
  loaded: number,
  total: number,
  done: boolean
): void {
  for (const listener of byteListeners) {
    listener(url, loaded, total, done);
  }
}

export class SceneLoadTracker {
  private tasks = new Map<string, TrackedTask>();
  private lastEmittedPct = 0;
  private finished = false;
  private unsubBytes: (() => void) | null = null;
  private urlToTaskId = new Map<string, string>();

  constructor(
    private onProgress?: (info: SceneLoadProgress) => void,
    private onReady?: () => void
  ) {
    this.unsubBytes = subscribeModelByteProgress((url, loaded, total, done) => {
      const taskId = this.urlToTaskId.get(url);
      if (!taskId) return;
      const frac = done
        ? 1
        : total > 0
          ? Math.min(0.98, loaded / total)
          : Math.min(0.85, loaded / (4 * 1024 * 1024));
      this.updateTask(taskId, frac, done);
    });
  }

  public registerTask(id: string, label: string, weight = 1, bindUrl?: string) {
    if (this.finished) return;
    if (!this.tasks.has(id)) {
      this.tasks.set(id, { id, label, weight, fraction: 0, done: false });
    }
    if (bindUrl) {
      this.urlToTaskId.set(bindUrl, id);
    }
    this.emit();
  }

  public updateTask(id: string, fraction: number, done = false, label?: string) {
    if (this.finished) return;
    const task = this.tasks.get(id);
    if (!task) return;
    if (label) task.label = label;
    task.fraction = Math.max(task.fraction, Math.min(1, done ? 1 : fraction));
    if (done) {
      task.done = true;
      task.fraction = 1;
    }
    this.emit();
  }

  public completeTask(id: string) {
    this.updateTask(id, 1, true);
  }

  public trackPromise<T>(
    id: string,
    label: string,
    promise: Promise<T>,
    weight = 1,
    bindUrl?: string
  ): Promise<T> {
    this.registerTask(id, label, weight, bindUrl);
    return promise.then(
      (res) => {
        this.completeTask(id);
        return res;
      },
      (err) => {
        this.completeTask(id);
        throw err;
      }
    );
  }

  public finish() {
    if (this.finished) return;
    this.finished = true;
    for (const t of this.tasks.values()) {
      t.fraction = 1;
      t.done = true;
    }
    this.lastEmittedPct = 100;
    const total = Math.max(1, this.tasks.size);
    this.onProgress?.({
      progress: 100,
      stageLabel: 'Courtyard Ready',
      loadedItems: total,
      totalItems: total,
    });
    this.onReady?.();
    this.dispose();
  }

  private emit() {
    if (this.finished) return;
    let totalWeight = 0;
    let weightedDone = 0;
    let doneCount = 0;
    let activeLabel = 'Preparing Courtyard';

    for (const task of this.tasks.values()) {
      totalWeight += task.weight;
      weightedDone += task.weight * task.fraction;
      if (task.done) {
        doneCount += 1;
      } else {
        activeLabel = task.label;
      }
    }

    const rawPct = totalWeight > 0 ? Math.round((weightedDone / totalWeight) * 98) : 0;
    this.lastEmittedPct = Math.max(this.lastEmittedPct, Math.min(99, rawPct));
    this.onProgress?.({
      progress: this.lastEmittedPct,
      stageLabel: activeLabel,
      loadedItems: doneCount,
      totalItems: this.tasks.size,
    });
  }

  public dispose() {
    this.unsubBytes?.();
    this.unsubBytes = null;
  }
}
