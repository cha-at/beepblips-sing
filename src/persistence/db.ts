import type { Project } from '../domain/project/types';
import { validateProject, type ValidationIssue } from '../domain/project/validate';

export const DB_NAME = 'beepblips-sing';
export const DB_VERSION = 1;
export const PROJECTS_STORE = 'projects';
export const VOICEBANKS_STORE = 'voicebanks';
export const META_STORE = 'meta';

export type ProjectSlot = 'autosave' | 'backup';

export interface ProjectRecord {
  project: Project;
  savedAt: string;
}

export interface VoicebankRecord {
  barcode: string;
  record: unknown;
  importedAt: string;
}

/** 打开 IndexedDB；隐私模式/配额失败时抛出原始错误，由调用方转成 UI 状态。 */
export function openDatabase(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) db.createObjectStore(PROJECTS_STORE);
      if (!db.objectStoreNames.contains(VOICEBANKS_STORE)) db.createObjectStore(VOICEBANKS_STORE);
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本地数据库'));
    request.onblocked = () => reject(new Error('本地数据库被其他标签页占用'));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 操作失败'));
  });
}

/** 工程自动保存/备份的最小封装。 */
export class ProjectPersistence {
  private db: IDBDatabase | null = null;

  constructor(private readonly factory?: IDBFactory) {}

  async open(): Promise<IDBDatabase> {
    if (this.db) return this.db;
    this.db = await openDatabase(this.factory ?? indexedDB);
    return this.db;
  }

  async close(): Promise<void> {
    this.db?.close();
    this.db = null;
  }

  async save(
    slot: ProjectSlot,
    project: Project,
    savedAt: Date = new Date(),
  ): Promise<ProjectRecord> {
    const db = await this.open();
    const record: ProjectRecord = { project, savedAt: savedAt.toISOString() };
    const tx = db.transaction(PROJECTS_STORE, 'readwrite');
    tx.objectStore(PROJECTS_STORE).put(record, slot);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('保存失败'));
      tx.onabort = () => reject(tx.error ?? new Error('保存被中止'));
    });
    return record;
  }

  async loadRaw(slot: ProjectSlot): Promise<unknown> {
    const db = await this.open();
    const tx = db.transaction(PROJECTS_STORE, 'readonly');
    return requestToPromise(tx.objectStore(PROJECTS_STORE).get(slot));
  }

  /** 读取并校验；损坏数据返回 issues，不抛异常。 */
  async load(
    slot: ProjectSlot,
  ): Promise<
    | { status: 'empty' }
    | { status: 'ok'; record: ProjectRecord }
    | { status: 'corrupt'; issues: ValidationIssue[]; raw: unknown }
  > {
    const raw = await this.loadRaw(slot);
    if (!raw) return { status: 'empty' };
    const record = raw as Partial<ProjectRecord>;
    if (!record || typeof record !== 'object' || !record.project) {
      return {
        status: 'corrupt',
        issues: [
          {
            code: 'PROJECT_SHAPE',
            path: '',
            message: '自动保存记录缺少 project 字段',
            severity: 'error',
          },
        ],
        raw,
      };
    }
    const result = validateProject(record.project, { strict: true });
    if (!result.ok) {
      return { status: 'corrupt', issues: result.errors, raw };
    }
    return {
      status: 'ok',
      record: {
        project: result.project,
        savedAt: typeof record.savedAt === 'string' ? record.savedAt : new Date(0).toISOString(),
      },
    };
  }

  async delete(slot: ProjectSlot): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(PROJECTS_STORE, 'readwrite');
    tx.objectStore(PROJECTS_STORE).delete(slot);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('删除失败'));
    });
  }

  async has(slot: ProjectSlot): Promise<boolean> {
    return (await this.loadRaw(slot)) !== undefined;
  }
}

/** 把 IndexedDB 错误转成用户可读的中文说明（不吞掉原始信息）。 */
export function describeStorageError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'QuotaExceededError')
      return '本地存储空间不足，自动保存失败；请导出工程备份';
    if (error.name === 'SecurityError') return '浏览器禁止本地存储（隐私模式），请手动导出工程';
    return `本地存储失败：${error.name}`;
  }
  return error instanceof Error ? error.message : String(error);
}
