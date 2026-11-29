import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PianoRoll } from '../../src/components/editor/PianoRoll';
import { makeProject, sequenceNotes } from '../fixtures/projects';

function createStubContext(calls: string[]) {
  const record = (name: string) => () => {
    calls.push(name);
  };
  return {
    setTransform: record('setTransform'),
    clearRect: record('clearRect'),
    fillRect: record('fillRect'),
    strokeRect: record('strokeRect'),
    fillText: record('fillText'),
    measureText: (text: string) => ({ width: text.length * 6 }),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: '',
  } as unknown as CanvasRenderingContext2D;
}

describe('钢琴卷帘组件', () => {
  let calls: string[];

  beforeEach(() => {
    calls = [];
    const stub = createStubContext(calls);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => stub as unknown as ReturnType<HTMLCanvasElement['getContext']>,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('渲染键盘/标尺/卷帘三个 canvas，并完成绘制', () => {
    const project = makeProject({
      notes: sequenceNotes([
        { id: 'a', start: 0, length: 480, midi: 72, lyric: 'か' },
        { id: 'b', start: 480, length: 480, midi: 74, lyric: 'き' },
      ]),
    });
    const { container } = render(
      <PianoRoll
        project={project}
        selection={['a']}
        viewport={{ scrollTick: 0, topMidi: 84, pxPerBeat: 96, rowHeight: 18, width: 0, height: 0 }}
        playheadTick={0}
      />,
    );

    expect(container.querySelectorAll('canvas')).toHaveLength(3);
    expect(calls).toContain('setTransform');
    expect(calls).toContain('fillRect');
    expect(calls).toContain('fillText');
    expect(calls).toContain('strokeRect');
  });

  it('canvas 有可读的 aria-label（音符合计 + 可见数 + 操作提示）', () => {
    const project = makeProject({
      notes: sequenceNotes([
        { id: 'a', start: 0, length: 480, midi: 72, lyric: 'か' },
        { id: 'b', start: 480, length: 480, midi: 74, lyric: 'き' },
      ]),
    });
    render(
      <PianoRoll
        project={project}
        selection={[]}
        viewport={{ scrollTick: 0, topMidi: 84, pxPerBeat: 96, rowHeight: 18, width: 0, height: 0 }}
        playheadTick={null}
      />,
    );
    const canvas = screen.getByTestId('piano-roll-canvas');
    const label = canvas.getAttribute('aria-label') ?? '';
    expect(label).toContain('2 个音符');
    expect(label).toContain('双击空白添加音符');
  });

  it('空工程也能渲染（无音符）', () => {
    render(
      <PianoRoll
        project={makeProject()}
        selection={[]}
        viewport={{ scrollTick: 0, topMidi: 84, pxPerBeat: 96, rowHeight: 18, width: 0, height: 0 }}
        playheadTick={null}
      />,
    );
    expect(screen.getByTestId('piano-roll-canvas').getAttribute('aria-label')).toContain(
      '0 个音符',
    );
  });
});
