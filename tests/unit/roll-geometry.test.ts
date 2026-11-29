import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SNAP_TICKS,
  clampMove,
  clampPxPerBeat,
  clampResize,
  clampRowHeight,
  createLength,
  formatPosition,
  hitTest,
  isBlackKey,
  maxLengthAt,
  midiToName,
  midiToY,
  noteRect,
  snapTick,
  tickToX,
  visibleMidiRange,
  visibleTickRange,
  xToTick,
  yToMidi,
  type RollViewport,
} from '../../src/domain/roll/geometry';
import { makeNote } from '../fixtures/projects';

const viewport: RollViewport = {
  scrollTick: 0,
  topMidi: 84,
  pxPerBeat: 96,
  rowHeight: 18,
  width: 960,
  height: 540,
};

describe('卷帘几何与命中', () => {
  it('tick ↔ x 与 midi ↔ y 互逆', () => {
    expect(tickToX(0, viewport)).toBe(0);
    // pxPerTick = 96 / 480 = 0.2
    expect(tickToX(480, viewport)).toBeCloseTo(96, 9);
    expect(xToTick(96, viewport)).toBeCloseTo(480, 9);
    expect(midiToY(84, viewport)).toBe(0);
    expect(midiToY(83, viewport)).toBe(18);
    expect(yToMidi(18, viewport)).toBe(83);
    expect(yToMidi(0, viewport)).toBe(84);
  });

  it('滚动偏移参与换算', () => {
    const scrolled = { ...viewport, scrollTick: 1920 };
    expect(tickToX(1920, scrolled)).toBe(0);
    expect(xToTick(0, scrolled)).toBe(1920);
    expect(tickToX(2400, scrolled)).toBeCloseTo(96, 9);
  });

  it('音符矩形：位置、尺寸与最小 1px 宽度', () => {
    const rect = noteRect(makeNote({ id: 'a', start: 480, length: 480, midi: 60 }), viewport);
    expect(rect.x).toBeCloseTo(96, 9);
    expect(rect.y).toBe((84 - 60) * 18);
    expect(rect.width).toBeCloseTo(96, 9);
    expect(rect.height).toBe(18);

    const tiny = noteRect(makeNote({ id: 'b', start: 0, length: 1 }), viewport);
    expect(tiny.width).toBe(1);
  });

  it('吸附到网格', () => {
    expect(snapTick(470, 480)).toBe(480);
    expect(snapTick(100, 480)).toBe(0);
    expect(snapTick(241, 240)).toBe(240);
    expect(snapTick(360, DEFAULT_SNAP_TICKS)).toBe(480);
    expect(snapTick(-10, 480)).toBe(0);
  });

  it('命中：音符 body 与左右缩放区、空白、越界', () => {
    const note = makeNote({ id: 'n-0', start: 480, length: 480, midi: 60 });
    const notes = [note];
    const rect = noteRect(note, viewport);

    expect(hitTest({ x: rect.x + rect.width / 2, y: rect.y + 4 }, notes, viewport)).toEqual({
      kind: 'note',
      id: 'n-0',
      zone: 'body',
    });
    expect(hitTest({ x: rect.x + 2, y: rect.y + 4 }, notes, viewport)).toMatchObject({
      zone: 'left',
    });
    expect(hitTest({ x: rect.x + rect.width - 2, y: rect.y + 4 }, notes, viewport)).toMatchObject({
      zone: 'right',
    });

    const empty = hitTest({ x: 96 + 5, y: rect.y + 4 }, [], viewport);
    expect(empty).toEqual({ kind: 'empty', tick: 480, midi: 60 });

    expect(hitTest({ x: 100, y: -5 }, notes, viewport)).toEqual({ kind: 'none' });
    expect(hitTest({ x: 100, y: viewport.height + 5 }, notes, viewport)).toEqual({ kind: 'none' });
  });

  it('命中：选中音符优先', () => {
    const a = makeNote({ id: 'a', start: 0, length: 480, midi: 60 });
    const b = makeNote({ id: 'b', start: 0, length: 480, midi: 60 });
    const hit = hitTest({ x: 40, y: midiToY(60, viewport) + 4 }, [a, b], viewport, {
      selection: ['b'],
    });
    expect(hit).toMatchObject({ kind: 'note', id: 'b' });
  });

  it('平滑滚动后的可见音高范围仍是整数（黑键/音名判断依赖整数）', () => {
    const scrolled: RollViewport = { ...viewport, topMidi: 70.37 };
    const range = visibleMidiRange(scrolled);
    expect(Number.isInteger(range.bottomMidi)).toBe(true);
    expect(Number.isInteger(range.topMidi)).toBe(true);
    expect(range.bottomMidi).toBeLessThanOrEqual(70.37);
    expect(range.topMidi).toBeGreaterThanOrEqual(70.37);

    // 小数 midi 也必须能判断黑白键与音名（防御性取整）
    expect(isBlackKey(61.4)).toBe(true);
    expect(midiToName(60.2)).toBe('C4');
  });

  it('可见范围与缩放钳制', () => {
    const range = visibleTickRange(viewport);
    // 宽度 960px / 0.2 px per tick = 4800 ticks
    expect(range.endTick).toBeCloseTo(9600, 6);

    const midiRange = visibleMidiRange(viewport);
    expect(midiRange.topMidi).toBeLessThanOrEqual(127);
    expect(midiRange.bottomMidi).toBeGreaterThanOrEqual(0);

    expect(clampPxPerBeat(1)).toBe(20);
    expect(clampPxPerBeat(9999)).toBe(400);
    expect(clampRowHeight(1)).toBe(12);
    expect(clampRowHeight(100)).toBe(32);
  });

  it('移动钳制：负 start、MIDI 越界、与其他音符重叠', () => {
    const a = makeNote({ id: 'a', start: 480, length: 480, midi: 60 });
    const b = makeNote({ id: 'b', start: 1440, length: 480, midi: 62 });
    const notes = [a, b];

    // 向前越界
    const back = clampMove(notes, new Set(['a']), -960, 0);
    expect(back.deltaTicks).toBe(-480);

    // 撞到 b：a 最多移到 960（b 起点 1440 - a 长度 480）
    const forward = clampMove(notes, new Set(['a']), 960, 0);
    expect(forward.deltaTicks).toBe(480);

    // 音高上限
    const up = clampMove([makeNote({ id: 'c', midi: 127 })], new Set(['c']), 0, 5);
    expect(up.deltaMidi).toBe(0);

    // 同音高撞到 b → 音高方向被夹住，时间方向仍可动
    const both = clampMove(notes, new Set(['a']), 480, 2);
    expect(both.deltaTicks).toBe(480);
    expect(both.deltaMidi).toBe(2);
  });

  it('缩放钳制：最短 1 tick，不越过邻居', () => {
    const a = makeNote({ id: 'a', start: 480, length: 480, midi: 60 });
    const b = makeNote({ id: 'b', start: 1440, length: 480, midi: 60 });
    const notes = [a, b];

    const grow = clampResize(notes, a, 'right', 1920, 480);
    expect(grow.start).toBe(480);
    expect(grow.start + grow.length).toBe(1440);

    const shrink = clampResize(notes, a, 'right', 0, 480);
    expect(shrink.length).toBe(1); // 最短 1 tick，不吸附成 0

    // 左侧拖到 0：夹到前一个音符结束处（960），向左变长
    const left = clampResize(notes, b, 'left', 0, 480);
    expect(left.start).toBe(960);
    expect(left.length).toBe(960);
  });

  it('新建长度不越过下一个音符', () => {
    const b = makeNote({ id: 'b', start: 960, length: 480 });
    expect(createLength([b], 480, 480, 480)).toBe(480);
    expect(createLength([b], 480, 1920, 480)).toBe(480);
    expect(maxLengthAt([b], 480, 4000)).toBe(480);
  });

  it('位置与音名格式化', () => {
    expect(formatPosition(0, 4)).toBe('1:1:0');
    expect(formatPosition(480, 4)).toBe('1:2:0');
    expect(formatPosition(1920, 4)).toBe('2:1:0');
    expect(midiToName(60)).toBe('C4');
    expect(midiToName(69)).toBe('A4');
    expect(midiToName(0)).toBe('C-1');
    expect(isBlackKey(61)).toBe(true);
    expect(isBlackKey(60)).toBe(false);
  });
});
