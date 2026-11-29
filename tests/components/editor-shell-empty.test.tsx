import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppSession } from '../../src/app/session';
import { EditorShell } from '../../src/components/editor/EditorShell';
import { makeProject } from '../fixtures/projects';

function setup() {
  const session = new AppSession({ persistence: null, project: makeProject({ title: '空工程' }) });
  render(<EditorShell session={session} autoRestore={false} />);
  return { session };
}

describe('空状态与示例工程', () => {
  it('空状态提供添加音符/载入示例/导入 UST', () => {
    setup();
    expect(screen.getByRole('heading', { name: '还没有音符' })).toBeTruthy();
    const main = within(screen.getByRole('main'));
    for (const name of ['添加音符', '载入示例', '导入 UST']) {
      expect(main.getByRole('button', { name })).toBeEnabled();
    }
  });

  it('添加音符在播放头创建默认音符并选中', () => {
    const { session } = setup();
    fireEvent.click(screen.getByRole('button', { name: '添加音符' }));

    const notes = session.store.getState().project.notes;
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ start: 0, length: 480, midi: 60, lyric: 'a', velocity: 1 });
    expect(session.store.getState().selection).toEqual([notes[0]?.id]);
    expect(session.store.canUndo()).toBe(true);
  });

  it('载入示例：4 个音符、4 小节、可撤销', async () => {
    const { session } = setup();
    fireEvent.click(screen.getByRole('button', { name: '载入示例' }));

    await waitFor(() => expect(session.store.getState().project.notes).toHaveLength(4));
    const project = session.store.getState().project;
    expect(project.endTick).toBe(7680);
    expect(project.notes.map((note) => note.lyric)).toEqual(['き', 'ら', 'き', 'ら']);

    session.store.dispatch({ type: 'undo' });
    expect(session.store.getState().project.notes).toHaveLength(0);
  });
});
