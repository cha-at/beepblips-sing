import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { AppSession } from '../../src/app/session';
import { ProjectPersistence } from '../../src/persistence/db';
import { importUstBytes } from '../../src/domain/ust/importUst';
import { makeProject, sequenceNotes } from '../fixtures/projects';
import { fixtureF1 } from '../fixtures/ust';

function makeSession() {
  const persistence = new ProjectPersistence(new IDBFactory());
  const session = new AppSession({
    persistence,
    project: makeProject({ title: '旧工程', notes: sequenceNotes([{ id: 'a' }]) }),
  });
  return { session, persistence };
}

function importResult(voicebank = 'bibi') {
  return importUstBytes(fixtureF1(), { voicebank, fileName: 'demo.ust' });
}

describe('会话层：导入、备份与自动保存', () => {
  let cleanup: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await cleanup?.();
    cleanup = null;
  });

  it('导入前把当前工程写入备份槽，导入后可恢复', async () => {
    const { session, persistence } = makeSession();
    cleanup = async () => {
      session.dispose();
      await persistence.close();
    };

    const result = importResult();
    const { backupOk } = await session.applyImport(result);
    expect(backupOk).toBe(true);
    expect(session.store.getState().project.notes).toHaveLength(5);
    expect(session.store.getState().selection).toEqual(['n-0']);
    expect(session.lastImport?.report.fileName).toBe('demo.ust');

    const backup = await persistence.load('backup');
    expect(backup.status).toBe('ok');
    if (backup.status === 'ok') expect(backup.record.project.title).toBe('旧工程');

    expect(await session.restoreBackup()).toBe(true);
    expect(session.store.getState().project.title).toBe('旧工程');
    session.dispose();
    await persistence.close();
    cleanup = null;
  });

  it('工程变化后 flush 写入自动保存，restore 能恢复', async () => {
    const persistence = new ProjectPersistence(new IDBFactory());
    const session = new AppSession({ persistence, project: makeProject({ title: '初始' }) });
    cleanup = async () => {
      session.dispose();
      await persistence.close();
    };

    session.store.dispatch({
      type: 'updateProject',
      label: '改标题',
      recipe: (project) => ({ ...project, title: '改过的标题' }),
    });
    expect(await session.flush()).toBe(true);

    const fresh = new AppSession({ persistence, project: makeProject({ title: '另一个' }) });
    const restored = await fresh.restore();
    expect(restored.status).toBe('restored');
    expect(fresh.store.getState().project.title).toBe('改过的标题');
    fresh.dispose();
  });

  it('警告随工程变化重新派生（空歌词 → 修复后消失）', async () => {
    const { session, persistence } = makeSession();
    cleanup = async () => {
      session.dispose();
      await persistence.close();
    };

    session.store.dispatch({
      type: 'updateProject',
      label: '空歌词',
      recipe: (project) => ({
        ...project,
        notes: project.notes.map((note) => ({ ...note, lyric: '' })),
      }),
    });
    expect(session.store.getState().warnings.map((warning) => warning.code)).toContain(
      'LYRIC_EMPTY',
    );

    session.store.dispatch({
      type: 'updateProject',
      label: '填词',
      recipe: (project) => ({
        ...project,
        notes: project.notes.map((note) => ({ ...note, lyric: 'か' })),
      }),
    });
    expect(session.store.getState().warnings).toEqual([]);
  });

  it('没有持久化时也能导入（隐私模式/测试）', async () => {
    const session = new AppSession({ persistence: null, project: makeProject() });
    const { backupOk } = await session.applyImport(importResult());
    expect(backupOk).toBe(true);
    expect(await session.hasBackup()).toBe(false);
    expect(session.storageAvailable).toBe(false);
    session.dispose();
  });
});
