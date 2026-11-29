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

/** 测试里把画布铺在 (0,0)，让指针坐标直接落进几何计算。 */
function stubLayout(canvas: HTMLCanvasElement) {
  canvas.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: 800,
      height: 360,
      right: 800,
      bottom: 360,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

function setup(notes = [makeNote({ id: 'a', start: 0, length: 480, midi: 60 })]) {
  const store = new EditorStore(makeProject({ notes }));
  const handle = createRollActionHandler(store);
  const view = render(
    <PianoRoll
      project={store.getState().project}
      selection={store.getState().selection}
      viewport={viewport}
      playheadTick={null}
      onActions={handle}
    />,
  );
  const canvas = screen.getByTestId('piano-roll-canvas') as HTMLCanvasElement;
  stubLayout(canvas);
  const xOf = (tick: number) => tick * (viewport.pxPerBeat / 480);
  const yOf = (midi: number) => (viewport.topMidi - midi) * viewport.rowHeight + 4;
  return { store, canvas, xOf, yOf, view };
}

describe('卷帘指针交互接线', () => {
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

  it('点击音符选中它（不产生撤销步骤）', () => {
    const { store, canvas, xOf, yOf } = setup();
    fireEvent.pointerDown(canvas, { clientX: xOf(100), clientY: yOf(60), button: 0 });
    fireEvent.pointerUp(canvas, { clientX: xOf(100), clientY: yOf(60), button: 0 });

    expect(store.getState().selection).toEqual(['a']);
    expect(store.canUndo()).toBe(false);
  });

  it('拖动音符移动并作为一步撤销', () => {
    const { store, canvas, xOf, yOf } = setup();
    fireEvent.pointerDown(canvas, { clientX: xOf(100), clientY: yOf(60), button: 0 });
    fireEvent.pointerMove(canvas, { clientX: xOf(580), clientY: yOf(62), button: 0 });
    fireEvent.pointerUp(canvas, { clientX: xOf(580), clientY: yOf(62), button: 0 });

    const note = store.getState().project.notes[0];
    expect(note?.start).toBe(480);
    expect(note?.midi).toBe(62);
    expect(store.getSnapshot().undoDepth).toBe(1);

    store.dispatch({ type: 'undo' });
    expect(store.getState().project.notes[0]?.start).toBe(0);
  });

  it('双击空白创建音符并选中', () => {
    const { store, canvas, xOf, yOf } = setup();
    fireEvent.doubleClick(canvas, { clientX: xOf(960), clientY: yOf(72) });

    const notes = store.getState().project.notes;
    expect(notes).toHaveLength(2);
    const created = notes.find((note) => note.id !== 'a');
    expect(created).toMatchObject({ start: 960, midi: 72, length: 480, lyric: 'a' });
    expect(store.getState().selection).toEqual([created?.id]);
  });

  it('标尺点击定位播放头', () => {
    const { store } = setup();
    const ruler = screen.getByTestId('piano-roll-ruler') as HTMLCanvasElement;
    stubLayout(ruler);
    fireEvent.pointerDown(ruler, { clientX: 96, clientY: 4, button: 0 });
    fireEvent.pointerUp(ruler, { clientX: 96, clientY: 4, button: 0 });
    expect(store.getState().playheadTick).toBe(480);
  });

  it('Esc 取消拖动会回滚工程', () => {
    const { store, canvas, xOf, yOf } = setup();
    fireEvent.pointerDown(canvas, { clientX: xOf(100), clientY: yOf(60), button: 0 });
    fireEvent.pointerMove(canvas, { clientX: xOf(580), clientY: yOf(60), button: 0 });
    expect(store.getState().project.notes[0]?.start).toBe(480);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(store.getState().project.notes[0]?.start).toBe(0);
    expect(store.canUndo()).toBe(false);
  });
});
