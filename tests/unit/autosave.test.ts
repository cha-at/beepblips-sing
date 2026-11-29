import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ProjectPersistence } from '../../src/persistence/db';
import { AutosaveController } from '../../src/persistence/autosave';
import type { SaveState } from '../../src/store/editorStore';
import { makeProject, sequenceNotes } from '../fixtures/projects';

function freshFactory(): IDBFactory {
  // 每个用例独立的 IndexedDB 实例，避免相互污染。
  const factory = new IDBFactory();
  return factory;
}

describe('自动保存与备份', () => {
  let persistence: ProjectPersistence;

  beforeEach(() => {
    persistence = new ProjectPersistence(freshFactory());
  });

  afterEach(async () => {
    await persistence.close();
    vi.useRealTimers();
  });

  it('保存并读回工程', async () => {
    const project = makeProject({ notes: sequenceNotes([{ id: 'a' }]) });
    await persistence.save('autosave', project, new Date('2026-01-02T03:04:05.000Z'));
    const loaded = await persistence.load('autosave');
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.record.project.notes).toEqual(project.notes);
      expect(loaded.record.savedAt).toBe('2026-01-02T03:04:05.000Z');
    }
  });

  it('空槽返回 empty', async () => {
    expect(await persistence.load('autosave')).toEqual({ status: 'empty' });
  });

  it('损坏记录返回 corrupt 而不是抛错', async () => {
    const db = await persistence.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite');
      tx.objectStore('projects').put({ project: { format: 'bbsong', version: 1 } }, 'autosave');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    const loaded = await persistence.load('autosave');
    expect(loaded.status).toBe('corrupt');
  });

  it('防抖：窗口内多次变更只写最后一次', async () => {
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const states: SaveState[] = [];
    const controller = new AutosaveController({
      persistence,
      debounceMs: 40,
      onStateChange: (state) => states.push(state),
    });
    const project = makeProject({ notes: sequenceNotes([{ id: 'a' }]) });

    controller.schedule(project);
    controller.schedule({ ...project, title: '第二次' });
    controller.schedule({ ...project, title: '第三次' });
    expect(controller.hasPending).toBe(true);
    expect(states).toEqual(['saving', 'saving', 'saving']);

    await sleep(15);
    expect(controller.hasPending).toBe(true);

    await sleep(80);
    expect(states.at(-1)).toBe('saved');
    const loaded = await persistence.load('autosave');
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') expect(loaded.record.project.title).toBe('第三次');
    controller.dispose();
  });

  it('flush 立即写入（pagehide/visibilitychange）', async () => {
    const states: SaveState[] = [];
    const controller = new AutosaveController({
      persistence,
      debounceMs: 5000,
      onStateChange: (state) => states.push(state),
    });
    const project = makeProject({ title: '立即保存' });
    controller.schedule(project);
    const ok = await controller.flush();
    expect(ok).toBe(true);
    expect(controller.hasPending).toBe(false);
    expect(states.at(-1)).toBe('saved');
    const loaded = await persistence.load('autosave');
    if (loaded.status === 'ok') expect(loaded.record.project.title).toBe('立即保存');
    controller.dispose();
  });

  it('配额失败进入 error 状态并保留待写工程', async () => {
    const failing = {
      save: async () => {
        throw new DOMException('quota', 'QuotaExceededError');
      },
    } as unknown as ProjectPersistence;
    const states: Array<{ state: SaveState; error: string | null }> = [];
    const controller = new AutosaveController({
      persistence: failing,
      debounceMs: 10,
      onStateChange: (state, error) => states.push({ state, error }),
    });
    controller.schedule(makeProject());
    const ok = await controller.flush();
    expect(ok).toBe(false);
    expect(states.at(-1)?.state).toBe('error');
    expect(states.at(-1)?.error).toContain('空间不足');
    expect(controller.hasPending).toBe(true);
    controller.dispose();
  });

  it('备份槽与自动保存槽互不影响', async () => {
    const autosaveProject = makeProject({ title: '当前' });
    const backupProject = makeProject({ title: '上一个' });
    const controller = new AutosaveController({ persistence });
    await persistence.save('autosave', autosaveProject);
    expect(await controller.backup(backupProject)).toBe(true);

    const autosave = await persistence.load('autosave');
    const backup = await persistence.load('backup');
    if (autosave.status === 'ok') expect(autosave.record.project.title).toBe('当前');
    if (backup.status === 'ok') expect(backup.record.project.title).toBe('上一个');

    await persistence.delete('backup');
    expect(await persistence.has('backup')).toBe(false);
    controller.dispose();
  });
});
