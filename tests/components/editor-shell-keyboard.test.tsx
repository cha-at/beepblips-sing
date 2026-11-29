import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppSession } from '../../src/app/session';
import { EditorShell } from '../../src/components/editor/EditorShell';
import { makeNote, makeProject } from '../fixtures/projects';
import { clickHeaderMenu } from '../helpers/menu';

function setup() {
  const session = new AppSession({
    persistence: null,
    project: makeProject({
      notes: [
        makeNote({ id: 'a', start: 0, length: 480, midi: 60 }),
        makeNote({ id: 'b', start: 960, length: 480, midi: 62 }),
      ],
    }),
  });
  const utils = render(<EditorShell session={session} autoRestore={false} />);
  return { session, ...utils };
}

describe('外壳快捷键', () => {
  it('方向键移动选中音符', () => {
    const { session } = setup();
    session.store.dispatch({ type: 'setSelection', ids: ['a'] });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(session.store.getState().project.notes[0]?.start).toBe(480);

    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(session.store.getState().project.notes[0]?.midi).toBe(61);
  });

  it('Ctrl+Z 撤销、Ctrl+A 全选、Delete 删除', () => {
    const { session } = setup();
    session.store.dispatch({ type: 'setSelection', ids: ['a'] });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(session.store.getState().project.notes[0]?.start).toBe(0);

    fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
    expect(session.store.getState().selection).toEqual(['a', 'b']);

    fireEvent.keyDown(window, { key: 'Delete' });
    expect(session.store.getState().project.notes).toHaveLength(0);
  });

  it('输入框内不劫持快捷键', () => {
    const { session, container } = setup();
    session.store.dispatch({ type: 'setSelection', ids: ['a'] });
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.keyDown(fileInput, { key: 'ArrowRight' });
    expect(session.store.getState().project.notes[0]?.start).toBe(0);
  });

  it('音符列表可从顶栏打开并跳回卷帘', async () => {
    const { session } = setup();
    clickHeaderMenu('音符列表');
    const dialog = await screen.findByRole('dialog', { name: '音符列表' });

    fireEvent.click(screen.getByRole('button', { name: '编辑歌词' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '音符列表' })).toBeNull());
    expect(session.store.getState().selection).toEqual(['a']);
    // 请求打开的内联输入层会出现在卷帘上
    await waitFor(() => expect(document.querySelector('.lyric-overlay')).not.toBeNull());
    void dialog;
  });
});
