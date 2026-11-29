import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { AppSession } from '../../src/app/session';
import { EditorShell } from '../../src/components/editor/EditorShell';
import { ProjectPersistence } from '../../src/persistence/db';
import { serializeProject } from '../../src/domain/project/projectFile';
import { makeNote, makeProject } from '../fixtures/projects';
import { createDefaultProject } from '../../src/domain/project/defaults';
import { clickHeaderMenu } from '../helpers/menu';

let persistence: ProjectPersistence;

function setup(project = makeProject({ title: '我的工程', notes: [makeNote({ id: 'a' })] })) {
  persistence = new ProjectPersistence(new IDBFactory());
  const session = new AppSession({ persistence, project });
  const utils = render(<EditorShell session={session} autoRestore={false} />);
  return { session, ...utils };
}

describe('工程生命周期', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();
  });

  it('新建工程前确认，确认后备份并重置', async () => {
    const { session } = setup();
    fireEvent.click(screen.getByRole('button', { name: '新建' }));
    const dialog = await screen.findByRole('dialog', { name: '新建工程' });
    expect(within(dialog).getByText(/备份/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '新建' }));
    await waitFor(() => expect(session.store.getState().project.notes).toHaveLength(0));
    expect(session.store.getState().project.title).toBe('未命名工程');

    const backup = await persistence.load('backup');
    expect(backup.status).toBe('ok');
    if (backup.status === 'ok') expect(backup.record.project.title).toBe('我的工程');
    await persistence.close();
  });

  it('取消新建不改变工程', async () => {
    const { session } = setup();
    fireEvent.click(screen.getByRole('button', { name: '新建' }));
    const dialog = await screen.findByRole('dialog', { name: '新建工程' });
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '新建工程' })).toBeNull());
    expect(session.store.getState().project.title).toBe('我的工程');
    await persistence.close();
  });

  it('空工程新建不再二次确认', async () => {
    const { session } = setup(createDefaultProject());
    fireEvent.click(screen.getByRole('button', { name: '新建' }));
    expect(screen.queryByRole('dialog', { name: '新建工程' })).toBeNull();
    expect(session.store.getState().project.title).toBe('未命名工程');
    await persistence.close();
  });

  it('保存工程导出 .bbsong 文件', async () => {
    const { session } = setup();
    const clicks: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicks.push(this.download);
    });

    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(clicks.length).toBe(1));
    expect(clicks[0]).toMatch(/\.bbsong$/);
    expect(screen.getByText('已导出工程文件')).toBeTruthy();
    void session;
    await persistence.close();
  });

  it('打开合法 .bbsong 前确认并替换', async () => {
    const { session, container } = setup();
    const fileProject = makeProject({ title: '导入的工程', notes: [makeNote({ id: 'x' })] });
    const text = serializeProject(fileProject);
    const buffer = new TextEncoder().encode(text);
    const copy = new ArrayBuffer(buffer.byteLength);
    new Uint8Array(copy).set(buffer);

    const input = container.querySelector(
      'input[accept=".bbsong,application/json"]',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([copy], 'song.bbsong')] } });

    const dialog = await screen.findByRole('dialog', { name: '打开工程' });
    fireEvent.click(within(dialog).getByRole('button', { name: '打开' }));
    await waitFor(() => expect(session.store.getState().project.title).toBe('导入的工程'));
    await persistence.close();
  });

  it('损坏文件被拒绝且工程不变', async () => {
    const { session, container } = setup();
    const copy = new ArrayBuffer(8);
    new Uint8Array(copy).set(new TextEncoder().encode('{ bad }'));
    const input = container.querySelector(
      'input[accept=".bbsong,application/json"]',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([copy], 'bad.bbsong')] } });

    await waitFor(() => expect(screen.getByText(/无法打开工程/)).toBeTruthy());
    expect(session.store.getState().project.title).toBe('我的工程');
    expect(screen.queryByRole('dialog', { name: '打开工程' })).toBeNull();
    await persistence.close();
  });

  it('恢复备份需要确认并替换当前工程', async () => {
    const { session } = setup();
    await persistence.save('backup', makeProject({ title: '备份的工程' }));

    clickHeaderMenu('恢复上一个工程…');
    const dialog = await screen.findByRole('dialog', { name: '恢复上一个工程' });
    fireEvent.click(within(dialog).getByRole('button', { name: '恢复' }));
    await waitFor(() => expect(session.store.getState().project.title).toBe('备份的工程'));
    await persistence.close();
  });

  it('没有备份时给出提示', async () => {
    const { session } = setup();
    clickHeaderMenu('恢复上一个工程…');
    const dialog = await screen.findByRole('dialog', { name: '恢复上一个工程' });
    fireEvent.click(within(dialog).getByRole('button', { name: '恢复' }));
    await waitFor(() => expect(screen.getByText('没有可恢复的备份。')).toBeTruthy());
    expect(session.store.getState().project.title).toBe('我的工程');
    await persistence.close();
  });
});
