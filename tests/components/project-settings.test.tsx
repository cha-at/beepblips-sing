import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProjectSettings } from '../../src/components/editor/ProjectSettings';
import { makeNote, makeProject } from '../fixtures/projects';
import type { Project } from '../../src/domain/project/types';

function setup(options: { project?: Project; playheadTick?: number } = {}) {
  let current = options.project ?? makeProject();
  const onChange = vi.fn((recipe: (project: Project) => Project) => {
    current = recipe(current);
  });
  const view = render(
    <ProjectSettings
      project={current}
      playheadTick={options.playheadTick ?? 0}
      onChange={onChange}
    />,
  );
  return {
    get project() {
      return current;
    },
    onChange,
    rerender: () =>
      view.rerender(
        <ProjectSettings
          project={current}
          playheadTick={options.playheadTick ?? 0}
          onChange={onChange}
        />,
      ),
  };
}

describe('工程设置', () => {
  it('修改基础 BPM', () => {
    const harness = setup();
    const bpm = screen.getByLabelText('BPM') as HTMLInputElement;
    expect(bpm.value).toBe('120');
    fireEvent.change(bpm, { target: { value: '140' } });
    fireEvent.keyDown(bpm, { key: 'Enter' });
    expect(harness.project.tempoMap[0]?.bpm).toBe(140);
  });

  it('BPM 越界不写入', () => {
    const harness = setup();
    const bpm = screen.getByLabelText('BPM') as HTMLInputElement;
    fireEvent.change(bpm, { target: { value: '10' } });
    fireEvent.keyDown(bpm, { key: 'Enter' });
    expect(harness.project.tempoMap[0]?.bpm).toBe(120);
    expect(bpm).toHaveAttribute('aria-invalid', 'true');
  });

  it('在播放头添加局部 BPM 标记并可删除', () => {
    const harness = setup({ playheadTick: 960 });
    fireEvent.click(screen.getByRole('button', { name: /在播放头添加 BPM 标记/ }));
    expect(harness.project.tempoMap).toEqual([
      { tick: 0, bpm: 120 },
      { tick: 960, bpm: 120 },
    ]);
    harness.rerender();

    fireEvent.click(screen.getByRole('button', { name: '删除 960 处的速度标记' }));
    expect(harness.project.tempoMap).toHaveLength(1);
  });

  it('拍号分子/分母可改', () => {
    const harness = setup();
    fireEvent.change(screen.getByLabelText('拍号分子'), { target: { value: '3' } });
    expect(harness.project.timeSignature).toEqual({ numerator: 3, denominator: 4 });

    fireEvent.change(screen.getByLabelText('拍号分母'), { target: { value: '8' } });
    expect(harness.project.timeSignature).toEqual({ numerator: 3, denominator: 8 });
  });

  it('endTick 不得小于最后音符结束', () => {
    const project = makeProject({
      notes: [makeNote({ id: 'a', start: 0, length: 960 })],
      endTick: 3840,
    });
    const harness = setup({ project });
    const endTick = screen.getByLabelText('终点（ticks）') as HTMLInputElement;

    fireEvent.change(endTick, { target: { value: '1920' } });
    fireEvent.keyDown(endTick, { key: 'Enter' });
    expect(harness.project.endTick).toBe(1920);

    fireEvent.change(endTick, { target: { value: '480' } });
    fireEvent.keyDown(endTick, { key: 'Enter' });
    expect(harness.project.endTick).toBe(1920);
  });

  it('采样率/归一化/主增益', () => {
    const harness = setup();
    fireEvent.change(screen.getByLabelText('采样率'), { target: { value: '48000' } });
    expect(harness.project.settings.sampleRate).toBe(48000);

    fireEvent.click(screen.getByLabelText('峰值归一化'));
    expect(harness.project.settings.normalize).toBe(false);

    const gain = screen.getByLabelText('主增益') as HTMLInputElement;
    fireEvent.change(gain, { target: { value: '50' } });
    fireEvent.keyDown(gain, { key: 'Enter' });
    expect(harness.project.settings.masterGain).toBe(0.5);
  });

  it('歌词语言切换', () => {
    const harness = setup();
    fireEvent.change(screen.getByLabelText('歌词语言'), { target: { value: 'zh' } });
    expect(harness.project.settings.lyricLanguage).toBe('zh');
  });

  it('只渲染一个基础 BPM 字段时没有速度列表', () => {
    setup();
    const list = screen.queryByRole('list', { name: '速度标记' });
    expect(list).toBeNull();
  });
});
