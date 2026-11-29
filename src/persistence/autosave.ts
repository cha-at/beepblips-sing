import type { Project } from '../domain/project/types';
import type { SaveState } from '../store/editorStore';
import { describeStorageError, type ProjectPersistence } from './db';

export interface AutosaveOptions {
  persistence: ProjectPersistence;
  /** 防抖间隔，默认 500 ms（≤1 秒写入）。 */
  debounceMs?: number;
  onStateChange?: (state: SaveState, error: string | null) => void;
}

/**
 * 自动保存控制器：
 * 工程变化 → 500 ms 防抖写 `autosave`；失败进入 error 状态并保留原因。
 */
export class AutosaveController {
  private readonly debounceMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pendingProject: Project | null = null;
  private disposed = false;
  private lastSavedAt: Date | null = null;

  constructor(private readonly options: AutosaveOptions) {
    this.debounceMs = options.debounceMs ?? 500;
  }

  get hasPending(): boolean {
    return this.pendingProject !== null;
  }

  get savedAt(): Date | null {
    return this.lastSavedAt;
  }

  /** 记录一次工程变更；多次调用合并为一次写入。 */
  schedule(project: Project): void {
    if (this.disposed) return;
    this.pendingProject = project;
    this.options.onStateChange?.('saving', null);
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.debounceMs);
  }

  /** 立即写入（用于 visibilitychange/pagehide）。 */
  async flush(): Promise<boolean> {
    if (this.disposed) return false;
    const project = this.pendingProject;
    if (!project) return true;
    this.pendingProject = null;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      await this.options.persistence.save('autosave', project);
      this.lastSavedAt = new Date();
      this.options.onStateChange?.('saved', null);
      return true;
    } catch (error) {
      const message = describeStorageError(error);
      this.pendingProject = project;
      this.options.onStateChange?.('error', message);
      return false;
    }
  }

  /** 把当前工程写入备份槽（新建/打开/导入 UST 之前调用）。 */
  async backup(project: Project): Promise<boolean> {
    try {
      await this.options.persistence.save('backup', project);
      return true;
    } catch (error) {
      this.options.onStateChange?.('error', describeStorageError(error));
      return false;
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.pendingProject = null;
  }
}
