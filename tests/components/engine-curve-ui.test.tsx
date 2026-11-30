import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ProjectSettings } from '../../src/components/editor/ProjectSettings';
import { Inspector } from '../../src/components/editor/Inspector';
import { Transport } from '../../src/components/editor/Transport';
import { StatusBar } from '../../src/components/editor/StatusBar';
import { makeNote, makeProject } from '../fixtures/projects';

describe('引擎与音高曲线界面', () => {
  it('工程设置显示引擎并可切换', () => {
    const project = makeProject();
    const onChange = vi.fn();
    render(<ProjectSettings project={project} playheadTick={0} onChange={onChange} />);
    const select = screen.getByLabelText('合成引擎') as HTMLSelectElement;
    expect(select.value).toBe('beepblips-ext');
    fireEvent.change(select, { target: { value: 'beepblips' } });
    expect(onChange).toHaveBeenCalled();
    const recipe = onChange.mock.calls[0]?.[0] as (current: typeof project) => typeof project;
    expect(recipe(project).settings.engine).toBe('beepblips');
  });

  it('ext 检查器显示音素并允许添加曲线控制点', () => {
    const project = makeProject({ notes: [makeNote({ id: 'a', midi: 60 })] });
    const onChangeNote = vi.fn();
    render(
      <Inspector project={project} selection={['a']} warnings={[]} onChangeNote={onChangeNote} />,
    );
    expect(screen.getByText('音素细节')).toBeTruthy();
    expect(screen.getAllByText('塞音').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '添加控制点' }));
    expect(onChangeNote).toHaveBeenCalled();
    const change = onChangeNote.mock.calls[0]?.[0] as { pitchCurve?: unknown };
    expect(Array.isArray(change.pitchCurve)).toBe(true);
    expect((change.pitchCurve as unknown[]).length).toBe(3);
  });

  it('classic 下曲线数据只读并提示切换引擎', () => {
    const project = makeProject({
      engine: 'beepblips',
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
    render(<Inspector project={project} selection={['a']} warnings={[]} onChangeNote={vi.fn()} />);
    expect(screen.queryByText('音素细节')).toBeNull();
    expect(screen.getByText(/当前引擎 beepblips 不支持音高曲线/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '添加控制点' })).toBeNull();
  });

  it('运输条曲线按钮反映可用状态与按下状态', () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <Transport
        playing={false}
        busy={false}
        canPlay
        positionSec={0}
        durationSec={10}
        loopEnabled={false}
        followPlayhead
        onPlay={vi.fn()}
        onStop={vi.fn()}
        onToggleLoop={vi.fn()}
        onToggleFollow={vi.fn()}
        onHome={vi.fn()}
        curveMode={false}
        curveAvailable
        onToggleCurveMode={onToggle}
      />,
    );
    const button = screen.getByRole('button', { name: '音高曲线' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalled();

    rerender(
      <Transport
        playing={false}
        busy={false}
        canPlay
        positionSec={0}
        durationSec={10}
        loopEnabled={false}
        followPlayhead
        onPlay={vi.fn()}
        onStop={vi.fn()}
        onToggleLoop={vi.fn()}
        onToggleFollow={vi.fn()}
        onHome={vi.fn()}
        curveMode
        curveAvailable={false}
        curveDisabledReason="当前引擎不支持音高曲线"
        onToggleCurveMode={onToggle}
      />,
    );
    expect(screen.getByRole('button', { name: '音高曲线' })).toBeDisabled();
  });

  it('状态栏显示当前引擎', () => {
    render(
      <StatusBar
        noteCount={1}
        durationLabel="0:01"
        problemCount={0}
        voicebank="reso"
        engine="beepblips-ext"
        saveState="saved"
      />,
    );
    expect(screen.getByTestId('statusbar-engine').textContent).toContain('beepblips-ext');
  });
});
