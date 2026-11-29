import { describe, expect, it } from 'vitest';
import {
  isSilentVelocity,
  noteAtTick,
  velocityBarHeight,
  velocityBarRect,
  velocityFromY,
  velocityRatio,
} from '../../src/domain/roll/velocity';
import type { RollViewport } from '../../src/domain/roll/geometry';
import { makeNote } from '../fixtures/projects';

const viewport: RollViewport = {
  scrollTick: 0,
  topMidi: 84,
  pxPerBeat: 96,
  rowHeight: 18,
  width: 800,
  height: 360,
};

describe('力度换算', () => {
  it('velocity 0–2 映射到 0–1', () => {
    expect(velocityRatio(0)).toBe(0);
    expect(velocityRatio(1)).toBe(0.5);
    expect(velocityRatio(2)).toBe(1);
    expect(velocityRatio(5)).toBe(1);
  });

  it('y 坐标换算力度（顶部最大）', () => {
    expect(velocityFromY(0, 100)).toBe(2);
    expect(velocityFromY(50, 100)).toBe(1);
    expect(velocityFromY(100, 100)).toBe(0);
    expect(velocityFromY(200, 100)).toBe(0);
    expect(velocityFromY(10, 0)).toBe(1);
  });

  it('条高至少 1px', () => {
    expect(velocityBarHeight(1, 100)).toBe(50);
    expect(velocityBarHeight(0, 100)).toBe(1);
  });

  it('按 tick 命中音符', () => {
    const notes = [
      makeNote({ id: 'a', start: 0, length: 480 }),
      makeNote({ id: 'b', start: 480, length: 480 }),
    ];
    expect(noteAtTick(notes, 100)?.id).toBe('a');
    expect(noteAtTick(notes, 480)?.id).toBe('b');
    expect(noteAtTick(notes, 2000)).toBeNull();
  });

  it('力度条矩形与卷帘对齐', () => {
    const note = makeNote({ id: 'a', start: 480, length: 480, velocity: 1 });
    const rect = velocityBarRect(note, viewport, 56);
    expect(rect.x).toBeCloseTo(96, 9);
    expect(rect.width).toBeCloseTo(96, 9);
    expect(rect.height).toBe(28);
    expect(rect.top).toBe(28);
  });

  it('0 力度视为静音', () => {
    expect(isSilentVelocity(0)).toBe(true);
    expect(isSilentVelocity(0.5)).toBe(false);
  });
});
