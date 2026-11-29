import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppSession } from '../../src/app/session';
import { EditorShell } from '../../src/components/editor/EditorShell';
import { fixtureF1, fixtureF9NoNotes } from '../fixtures/ust';
import { makeProject } from '../fixtures/projects';
import { clickHeaderMenu } from '../helpers/menu';

/** 把 Uint8Array 复制到独立 ArrayBuffer，满足 BlobPart 的类型要求。 */
function fileOf(bytes: Uint8Array, name: string, type = 'text/plain'): File {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return new File([copy], name, { type });
}

function setup(project = makeProject({ title: '旧工程' })) {
  const session = new AppSession({ persistence: null, project });
  const utils = render(<EditorShell session={session} autoRestore={false} />);
  const fileInput = utils.container.querySelector('input[type="file"]') as HTMLInputElement;
  return { session, ...utils, fileInput };
}

describe('编辑器外壳的 UST 导入', () => {
  it('选择文件 → 报告 → 确认后替换工程并选中首音符', async () => {
    const { session, fileInput } = setup();
    const file = fileOf(fixtureF1(), 'demo.ust');
    fireEvent.change(fileInput, { target: { files: [file] } });

    const dialog = await screen.findByRole('dialog', { name: '导入 UST' });
    fireEvent.click(within(dialog).getByRole('button', { name: '导入并替换当前工程' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const state = session.store.getState();
    expect(state.project.notes).toHaveLength(5);
    expect(state.project.title).toBe('demo');
    expect(state.selection).toEqual(['n-0']);
    expect(state.project.settings.lyricLanguage).toBe('ja');
    expect(screen.getByRole('contentinfo').textContent).toContain('5');
  });

  it('拖放文件同样打开导入报告', async () => {
    const { container } = setup();
    const file = fileOf(fixtureF1(), 'dropped.ust');
    fireEvent.drop(container.querySelector('.shell') as HTMLElement, {
      dataTransfer: { files: [file] },
    });
    expect(await screen.findByRole('dialog', { name: '导入 UST' })).toBeTruthy();
  });

  it('取消导入不改变当前工程', async () => {
    const { session, fileInput } = setup();
    const before = session.store.getState().project;
    fireEvent.change(fileInput, { target: { files: [fileOf(fixtureF1(), 'demo.ust')] } });
    const dialog = await screen.findByRole('dialog', { name: '导入 UST' });
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(session.store.getState().project).toBe(before);
  });

  it('导入后可从“最近导入报告”再次查看（只读）', async () => {
    const { fileInput } = setup();
    fireEvent.change(fileInput, { target: { files: [fileOf(fixtureF1(), 'demo.ust')] } });
    const dialog = await screen.findByRole('dialog', { name: '导入 UST' });
    fireEvent.click(within(dialog).getByRole('button', { name: '导入并替换当前工程' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    clickHeaderMenu('最近导入报告');
    const reopened = await screen.findByRole('dialog', { name: '最近一次导入报告' });
    expect(within(reopened).getByText('demo.ust')).toBeTruthy();
    expect(within(reopened).queryByRole('button', { name: '导入并替换当前工程' })).toBeNull();
    fireEvent.click(within(reopened).getByRole('button', { name: '关闭' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('错误文件被拒绝：对话框禁用导入，工程不变', async () => {
    const { session, fileInput } = setup();
    const before = session.store.getState().project;
    fireEvent.change(fileInput, { target: { files: [fileOf(fixtureF9NoNotes(), 'empty.ust')] } });
    const dialog = await screen.findByRole('dialog', { name: '导入 UST' });
    expect(within(dialog).getByRole('button', { name: '导入并替换当前工程' })).toBeDisabled();
    expect(session.store.getState().project).toBe(before);
  });
});
