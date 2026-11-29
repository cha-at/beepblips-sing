import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VelocityLane } from '../../src/components/editor/VelocityLane';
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

function stubLayout(element: HTMLCanvasElement) {
  element.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: 800,
      height: 56,
      right: 800,
      bottom: 56,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

describe('力度条', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () =>
        ({
          setTransform: () => {},
          clearRect: () => {},
          fillRect: () => {},
          fillText: () => {},
          measureText: () => ({ width: 10 }),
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

  it('拖动改变力度并区分 start/move/end 三个阶段', () => {
    const onVelocityChange = vi.fn();
    render(
      <VelocityLane
        project={makeProject({
          notes: [makeNote({ id: 'a', start: 0, length: 480, velocity: 1 })],
        })}
        viewport={viewport}
        selection={['a']}
        onVelocityChange={onVelocityChange}
      />,
    );
    const canvas = screen.getByTestId('velocity-lane-canvas') as HTMLCanvasElement;
    stubLayout(canvas);

    // x=48 → tick 240（落在音符内）；y=0 → 力度 2.0
    fireEvent.pointerDown(canvas, { clientX: 48, clientY: 0, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 48, clientY: 28, button: 0 });
    fireEvent.pointerUp(canvas, { clientX: 48, clientY: 56, button: 0 });

    expect(onVelocityChange.mock.calls.map((call) => call[2])).toEqual(['start', 'move', 'end']);
    expect(onVelocityChange).toHaveBeenNthCalledWith(1, 'a', 2, 'start');
    expect(onVelocityChange).toHaveBeenNthCalledWith(2, 'a', 1, 'move');
    expect(onVelocityChange).toHaveBeenNthCalledWith(3, 'a', 0, 'end');
  });

  it('空白处按下不触发力度修改', () => {
    const onVelocityChange = vi.fn();
    render(
      <VelocityLane
        project={makeProject({
          notes: [makeNote({ id: 'a', start: 0, length: 240, velocity: 1 })],
        })}
        viewport={viewport}
        selection={[]}
        onVelocityChange={onVelocityChange}
      />,
    );
    const canvas = screen.getByTestId('velocity-lane-canvas') as HTMLCanvasElement;
    stubLayout(canvas);
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 10, button: 0 });
    expect(onVelocityChange).not.toHaveBeenCalled();
  });

  it('canvas 有无障碍名称', () => {
    render(
      <VelocityLane
        project={makeProject()}
        viewport={viewport}
        selection={[]}
        onVelocityChange={() => {}}
      />,
    );
    expect(screen.getByRole('img', { name: /力度条/ })).toBeTruthy();
  });
});
