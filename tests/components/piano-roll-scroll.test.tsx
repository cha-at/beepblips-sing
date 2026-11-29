import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PianoRoll } from '../../src/components/editor/PianoRoll';
import type { RollAction } from '../../src/domain/roll/interaction';
import type { RollViewport } from '../../src/domain/roll/geometry';
import { makeNote, makeProject } from '../fixtures/projects';

const viewport: RollViewport = {
  scrollTick: 0,
  topMidi: 84,
  pxPerBeat: 96,
  rowHeight: 18,
  width: 800,
  height: 360,
};

const project = makeProject({
  notes: [makeNote({ id: 'a', start: 0, length: 480, midi: 60 })],
});

function stubLayout(element: HTMLElement, width = 800, height = 360) {
  element.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width,
      height,
      right: width,
      bottom: height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

function setup(overrides: Partial<Parameters<typeof PianoRoll>[0]> = {}) {
  const onActions = vi.fn<(actions: RollAction[]) => void>();
  const props = {
    project,
    selection: [],
    viewport,
    playheadTick: null,
    onActions,
    ...overrides,
  } as Parameters<typeof PianoRoll>[0];
  const utils = render(<PianoRoll {...props} />);
  const canvas = screen.getByTestId('piano-roll-canvas') as HTMLCanvasElement;
  stubLayout(canvas);
  return { onActions, canvas, utils, props };
}

function viewportPatch(onActions: ReturnType<typeof vi.fn>): Partial<RollViewport> | undefined {
  const call = onActions.mock.calls.at(-1)?.[0] as RollAction[] | undefined;
  const action = call?.find((entry) => entry.type === 'setViewport');
  return action?.type === 'setViewport' ? action.viewport : undefined;
}

describe('卷帘滚动与缩放', () => {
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

  it('滚轮竖向滚动 → setViewport(topMidi)', async () => {
    const { onActions, canvas } = setup();
    fireEvent.wheel(canvas, { deltaY: 180 });
    await waitFor(() => expect(onActions).toHaveBeenCalled());
    expect(viewportPatch(onActions)?.topMidi).toBe(74);
  });

  it('滚轮横向滚动 → setViewport(scrollTick)', async () => {
    const { onActions, canvas } = setup();
    fireEvent.wheel(canvas, { deltaX: 96 });
    await waitFor(() => expect(onActions).toHaveBeenCalled());
    expect(viewportPatch(onActions)?.scrollTick).toBe(480);
  });

  it('Ctrl+滚轮水平缩放', async () => {
    const { onActions, canvas } = setup();
    fireEvent.wheel(canvas, { deltaY: -200, ctrlKey: true });
    await waitFor(() => expect(onActions).toHaveBeenCalled());
    expect(viewportPatch(onActions)?.pxPerBeat).toBeGreaterThan(viewport.pxPerBeat);
  });

  it('同一帧内的多个滚轮事件合并为一次 dispatch', async () => {
    const { onActions, canvas } = setup();
    fireEvent.wheel(canvas, { deltaY: 36 });
    fireEvent.wheel(canvas, { deltaY: 36 });
    await waitFor(() => expect(onActions).toHaveBeenCalled());
    expect(onActions).toHaveBeenCalledTimes(1);
    expect(viewportPatch(onActions)?.topMidi).toBe(80);
  });

  it('未提供 onActions 时不监听滚轮', async () => {
    const utils = render(
      <PianoRoll project={project} selection={[]} viewport={viewport} playheadTick={null} />,
    );
    const canvas = screen.getByTestId('piano-roll-canvas');
    stubLayout(canvas);
    fireEvent.wheel(canvas, { deltaY: 180 });
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(utils.container.querySelector('.roll')).toBeTruthy();
  });

  it('滚动条拖拽/点击改为 setViewport(scrollTick)', async () => {
    const { onActions } = setup();
    const hscroll = screen.getByTestId('piano-roll-hscroll');
    fireEvent.pointerDown(hscroll, { clientX: 700, clientY: 6, button: 0 });
    expect(viewportPatch(onActions)?.scrollTick).toBeGreaterThan(0);
  });

  it('跟随播放头关闭时不会因为播放头位置而滚动', async () => {
    const { onActions } = setup({ playheadTick: 20000, followPlayhead: false });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onActions).not.toHaveBeenCalled();
  });

  it('跟随播放头在越界时滚到播放头附近', () => {
    const { onActions } = setup({ playheadTick: 20000, followPlayhead: true });
    const patch = viewportPatch(onActions);
    expect(patch?.scrollTick).toBeGreaterThan(0);
    expect(patch?.scrollTick).toBeLessThan(20000);
  });

  it('fitRequest 自增触发“适应窗口”', () => {
    const onActions = vi.fn<(actions: RollAction[]) => void>();
    const base = {
      project,
      selection: [],
      viewport,
      playheadTick: null,
      onActions,
    } as Parameters<typeof PianoRoll>[0];
    const utils = render(<PianoRoll {...base} fitRequest={0} />);
    stubLayout(screen.getByTestId('piano-roll-canvas'));
    expect(onActions).not.toHaveBeenCalled();
    utils.rerender(<PianoRoll {...base} fitRequest={1} />);
    const patch = viewportPatch(onActions);
    expect(patch?.pxPerBeat).toBeGreaterThan(0);
    expect(patch?.scrollTick).toBe(0);
  });

  it('平滑滚动后左侧琴键仍区分黑白键并标注八度', () => {
    const props = {
      project,
      selection: [],
      viewport,
      playheadTick: null,
      onActions: vi.fn<(actions: RollAction[]) => void>(),
    } as Parameters<typeof PianoRoll>[0];
    const utils = render(<PianoRoll {...props} />);
    const keyboard = utils.container.querySelector('.roll__keyboard') as HTMLCanvasElement;
    expect(keyboard).not.toBeNull();
    const styles: string[] = [];
    const texts: string[] = [];
    let style = '';
    const recorder = {
      setTransform: () => {},
      clearRect: () => {},
      fillRect: () => {},
      fillText: (text: string) => texts.push(text),
      font: '',
      textBaseline: '',
    };
    Object.defineProperty(recorder, 'fillStyle', {
      get: () => style,
      set: (value: string) => {
        style = value;
        styles.push(value);
      },
    });
    keyboard.getContext = (() => recorder) as unknown as typeof keyboard.getContext;

    // 模拟一次平滑竖向滚动后的视口（topMidi 带小数）
    utils.rerender(<PianoRoll {...props} viewport={{ ...viewport, topMidi: 70.4 }} />);
    expect(styles).toContain('#1b1f26'); // 黑键行
    expect(styles).toContain('#d7dbe2'); // 白键行
    expect(texts.some((text) => /^C\d$/.test(text))).toBe(true); // 八度标记
  });

  it('悬停音符显示移动光标、边缘显示缩放光标', () => {
    const { canvas } = setup();
    const xOf = (tick: number) => tick * (viewport.pxPerBeat / 480);
    const yOf = (midi: number) => (viewport.topMidi - midi) * viewport.rowHeight + 4;
    fireEvent.pointerMove(canvas, { clientX: xOf(200), clientY: yOf(60) });
    expect(canvas.style.cursor).toBe('move');
    fireEvent.pointerMove(canvas, { clientX: xOf(478), clientY: yOf(60) });
    expect(canvas.style.cursor).toBe('ew-resize');
    fireEvent.pointerMove(canvas, { clientX: xOf(2000), clientY: yOf(72) });
    expect(canvas.style.cursor).toBe('crosshair');
  });
});
