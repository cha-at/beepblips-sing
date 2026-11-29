import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PianoRoll } from '../../src/components/editor/PianoRoll';
import { createRollActionHandler } from '../../src/app/rollActions';
import { EditorStore } from '../../src/store/editorStore';
import { makeNote, makeProject } from '../fixtures/projects';
import type { RollViewport } from '../../src/domain/roll/geometry';

const viewport: RollViewport = {
  scrollTick: 0,
  topMidi: 84,
  pxPerBeat: 96,
  rowHeight: 18,
  width: 800,
  height: 360,
};

function setup() {
  const store = new EditorStore(
    makeProject({
      notes: [
        makeNote({ id: 'a', start: 0, length: 480, midi: 60, lyric: 'か' }),
        makeNote({ id: 'b', start: 480, length: 480, midi: 62, lyric: 'き' }),
      ],
    }),
  );
  const handle = createRollActionHandler(store);
  const renderResult = render(
    <PianoRoll
      project={store.getState().project}
      selection={store.getState().selection}
      viewport={viewport}
      playheadTick={null}
      onActions={(actions) => {
        handle(actions);
        renderResult.rerender(
          <PianoRoll
            project={store.getState().project}
            selection={store.getState().selection}
            viewport={viewport}
            playheadTick={null}
            onActions={(next) => {
              handle(next);
              renderResult.rerender(
                <PianoRoll
                  project={store.getState().project}
                  selection={store.getState().selection}
                  viewport={viewport}
                  playheadTick={null}
                  onActions={handle}
                />,
              );
            }}
          />,
        );
      }}
    />,
  );
  const canvas = screen.getByTestId('piano-roll-canvas') as HTMLCanvasElement;
  canvas.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: 754,
      height: 338,
      right: 754,
      bottom: 338,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  const xOf = (tick: number) => tick * (viewport.pxPerBeat / 480);
  const yOf = (midi: number) => (viewport.topMidi - midi) * viewport.rowHeight + 4;
  return { store, canvas, xOf, yOf };
}

describe('卷帘内联歌词', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () =>
        ({
          setTransform: () => {},
          clearRect: () => {},
          fillRect: () => {},
          strokeRect: () => {},
          fillText: () => {},
          measureText: (text: string) => ({ width: text.length * 6 }),
          fillStyle: '',
          strokeStyle: '',
          lineWidth: 1,
          font: '',
          textBaseline: '',
        }) as unknown as CanvasRenderingContext2D,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('双击音符打开歌词输入层，Enter 提交并跳到下一个音符', () => {
    const { store, canvas, xOf, yOf } = setup();
    fireEvent.doubleClick(canvas, { clientX: xOf(100), clientY: yOf(60) });

    const input = screen.getByLabelText('歌词') as HTMLInputElement;
    expect(input.value).toBe('か');

    fireEvent.change(input, { target: { value: 'さ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(store.getState().project.notes[0]?.lyric).toBe('さ');
    expect(store.getSnapshot().undoDepth).toBe(1);
    // 跳到下一个音符继续编辑
    expect((screen.getByLabelText('歌词') as HTMLInputElement).value).toBe('き');
  });

  it('Esc 关闭输入层且不修改工程', () => {
    const { store, canvas, xOf, yOf } = setup();
    fireEvent.doubleClick(canvas, { clientX: xOf(100), clientY: yOf(60) });
    const input = screen.getByLabelText('歌词') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'さ' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(screen.queryByLabelText('歌词')).toBeNull();
    expect(store.getState().project.notes[0]?.lyric).toBe('か');
  });
});
