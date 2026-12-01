import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppSession } from '../../src/app/session';
import { EditorShell } from '../../src/components/editor/EditorShell';
import { withEngine } from '../../src/domain/project/settings';
import { makeNote, makeProject } from '../fixtures/projects';

function setup() {
  const project = makeProject({
    notes: [
      makeNote({
        id: 'a',
        midi: 60,
        pitchCurve: [
          [0, 0],
          [1, 0],
        ],
      }),
    ],
  });
  const session = new AppSession({ persistence: null, project });
  const utils = render(<EditorShell session={session} autoRestore={false} />);
  return { session, ...utils };
}

describe('编辑器：引擎与曲线模式联动', () => {
  it('单选后可开启曲线模式；切到 classic 自动关闭并保留数据', async () => {
    const { session } = setup();
    act(() => session.store.dispatch({ type: 'setSelection', ids: ['a'] }));

    const button = screen.getByRole('button', { name: '音高曲线' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    expect(session.store.getState().curveMode).toBe(true);
    expect(button).toHaveAttribute('aria-pressed', 'true');

    act(() =>
      session.store.dispatch({
        type: 'updateProject',
        label: '切换合成引擎',
        recipe: (current) => withEngine(current, 'beepblips'),
      }),
    );

    await waitFor(() => expect(session.store.getState().curveMode).toBe(false));
    expect(screen.getByRole('button', { name: '音高曲线' })).toBeDisabled();
    expect(screen.getAllByText(/当前引擎 beepblips 不支持音高曲线/).length).toBeGreaterThan(0);
    expect(session.store.getState().project.notes[0]?.pitchCurve).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });

  it('多选时可开启曲线模式只读查看；清空选择后关闭', async () => {
    const project = makeProject({
      notes: [
        makeNote({
          id: 'a',
          midi: 60,
          pitchCurve: [
            [0, 0],
            [1, 0],
          ],
        }),
        makeNote({
          id: 'b',
          start: 480,
          midi: 62,
          pitchCurve: [
            [0, 0],
            [1, 1],
          ],
        }),
      ],
    });
    const session = new AppSession({ persistence: null, project });
    render(<EditorShell session={session} autoRestore={false} />);

    act(() => session.store.dispatch({ type: 'selectAll' }));
    const button = screen.getByRole('button', { name: '音高曲线' });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(session.store.getState().curveMode).toBe(true);
    expect(screen.getByTestId('piano-roll-canvas').getAttribute('aria-label')).toContain(
      '音高曲线查看中',
    );

    act(() => session.store.dispatch({ type: 'clearSelection' }));
    await waitFor(() => expect(session.store.getState().curveMode).toBe(false));
    expect(screen.getByRole('button', { name: '音高曲线' })).toBeDisabled();
    expect(screen.getByTestId('piano-roll-canvas').getAttribute('aria-label')).not.toContain(
      '音高曲线',
    );
  });

  it('状态栏显示默认引擎 beepblips-ext', () => {
    setup();
    expect(screen.getByTestId('statusbar-engine').textContent).toContain('beepblips-ext');
  });
});
