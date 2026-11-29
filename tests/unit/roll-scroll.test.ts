import { describe, expect, it } from 'vitest';
import {
  clampViewport,
  contentTicks,
  fitPxPerBeat,
  maxScrollTick,
  scrollbarGeometry,
  valueFromThumbOffset,
  verticalRange,
  visibleTicks,
  wheelViewport,
} from '../../src/domain/roll/scroll';
import type { RollViewport } from '../../src/domain/roll/geometry';
import { makeProject } from '../fixtures/projects';

const viewport: RollViewport = {
  scrollTick: 0,
  topMidi: 84,
  pxPerBeat: 96,
  rowHeight: 18,
  width: 800,
  height: 360,
};

/** deltaMode 0 的滚轮输入。 */
function wheel(overrides: Partial<Parameters<typeof wheelViewport>[0]> = {}) {
  return wheelViewport({
    deltaX: 0,
    deltaY: 0,
    deltaMode: 0,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    x: 400,
    y: 180,
    viewport,
    content: 17280,
    ...overrides,
  });
}

describe('卷帘滚动模型', () => {
  it('内容长度 = max(endTick, 末音符结束) + 一小节', () => {
    expect(contentTicks(makeProject())).toBe(15360 + 1920);
    expect(
      contentTicks(
        makeProject({
          notes: [{ id: 'a', start: 0, length: 480, midi: 60, lyric: 'a', velocity: 1 }],
        }),
      ),
    ).toBe(17280);
    expect(
      contentTicks(
        makeProject({
          notes: [{ id: 'a', start: 18000, length: 480, midi: 60, lyric: 'a', velocity: 1 }],
          endTick: 19200,
        }),
      ),
    ).toBe(19200 + 1920);
    expect(contentTicks(makeProject({ endTick: 3840 }))).toBe(5760);
  });

  it('可见 tick 数与最大滚动位置', () => {
    expect(visibleTicks(viewport)).toBeCloseTo(4000, 6);
    expect(maxScrollTick(viewport, 17280)).toBeCloseTo(13280, 6);
    // 内容比一屏还短时不滚
    expect(maxScrollTick(viewport, 1000)).toBe(0);
  });

  it('垂直范围保证 MIDI 0 行不会滚过底边', () => {
    expect(verticalRange(viewport)).toEqual({ minTopMidi: 19, maxTopMidi: 127 });
    expect(verticalRange({ ...viewport, height: 0 }).minTopMidi).toBe(0);
    expect(verticalRange({ ...viewport, rowHeight: 0 }).minTopMidi).toBe(0);
  });

  it('clampViewport 夹紧边界，未变化时返回原对象', () => {
    expect(clampViewport(viewport, 17280)).toBe(viewport);
    const low = clampViewport({ ...viewport, topMidi: 0 }, 17280);
    expect(low.topMidi).toBe(19);
    const high = clampViewport({ ...viewport, topMidi: 500, scrollTick: -20 }, 17280);
    expect(high.topMidi).toBe(127);
    expect(high.scrollTick).toBe(0);
    const far = clampViewport({ ...viewport, scrollTick: 999999 }, 17280);
    expect(far.scrollTick).toBeCloseTo(13280, 6);
  });

  it('无宽高时不产生补丁', () => {
    expect(wheel({ viewport: { ...viewport, width: 0 } })).toBeNull();
    expect(wheel({ viewport: { ...viewport, height: 0 } })).toBeNull();
    expect(wheel()).toBeNull();
  });

  it('deltaY 垂直滚动、deltaX 水平滚动', () => {
    expect(wheel({ deltaY: 180 })).toEqual({ topMidi: 74 });
    expect(wheel({ deltaX: 96 })).toEqual({ scrollTick: 480 });
    const both = wheel({ deltaX: 48, deltaY: 36 });
    expect(both?.scrollTick).toBe(240);
    expect(both?.topMidi).toBe(82);
  });

  it('Shift 把竖向滚轮换成水平滚动', () => {
    expect(wheel({ deltaY: 96, shiftKey: true })).toEqual({ scrollTick: 480 });
  });

  it('deltaMode 行/页归一化为像素', () => {
    const line = wheel({ deltaY: 3, deltaMode: 1 });
    expect(line?.topMidi).toBeCloseTo(84 - 48 / 18, 6);
    const page = wheel({ deltaY: 1, deltaMode: 2 });
    expect(page?.topMidi).toBeCloseTo(84 - 360 / 18, 6);
  });

  it('边界处滚轮返回 null（不产生空 dispatch）', () => {
    expect(wheel({ deltaX: -96, viewport: { ...viewport, scrollTick: 0 } })).toBeNull();
    expect(wheel({ deltaY: -36, viewport: { ...viewport, topMidi: 127 } })).toBeNull();
  });

  it('Ctrl/⌘+滚轮水平缩放，指针下的 tick 保持不动', () => {
    const patch = wheel({ deltaY: -100, ctrlKey: true });
    expect(patch?.pxPerBeat).toBeGreaterThan(viewport.pxPerBeat);
    const ppq = 480;
    const anchorBefore = viewport.scrollTick + 400 / (viewport.pxPerBeat / ppq);
    const next = { ...viewport, ...patch } as RollViewport;
    const anchorAfter = next.scrollTick + 400 / (next.pxPerBeat / ppq);
    expect(anchorAfter).toBeCloseTo(anchorBefore, 6);
    expect(wheel({ deltaY: 100, metaKey: true })?.pxPerBeat).toBeLessThan(viewport.pxPerBeat);
  });

  it('缩放到达上下限后返回 null', () => {
    expect(
      wheel({ deltaY: -100, ctrlKey: true, viewport: { ...viewport, pxPerBeat: 400 } }),
    ).toBeNull();
    expect(
      wheel({ deltaY: 100, ctrlKey: true, viewport: { ...viewport, pxPerBeat: 20 } }),
    ).toBeNull();
  });

  it('Alt+滚轮垂直缩放，指针下的 midi 保持不动', () => {
    const patch = wheel({ deltaY: -100, altKey: true });
    expect(patch?.rowHeight).toBeGreaterThan(viewport.rowHeight);
    const next = { ...viewport, ...patch } as RollViewport;
    const anchorBefore = viewport.topMidi - 180 / viewport.rowHeight;
    const anchorAfter = next.topMidi - 180 / next.rowHeight;
    expect(anchorAfter).toBeCloseTo(anchorBefore, 6);
  });

  it('滚动条几何：比例、偏移与不可滚动状态', () => {
    const geo = scrollbarGeometry(17280, 4000, 0, 300);
    expect(geo.canScroll).toBe(true);
    expect(geo.max).toBe(13280);
    expect(geo.thumbPx).toBeCloseTo((4000 / 17280) * 300, 6);
    expect(geo.offsetPx).toBeCloseTo(0, 6);

    const end = scrollbarGeometry(17280, 4000, 13280, 300);
    expect(end.offsetPx).toBeCloseTo(300 - end.thumbPx, 6);

    const clampHigh = scrollbarGeometry(17280, 4000, 99999, 300);
    expect(clampHigh.offsetPx).toBeCloseTo(300 - clampHigh.thumbPx, 6);

    expect(scrollbarGeometry(100, 200, 0, 300)).toEqual({
      max: 0,
      canScroll: false,
      thumbPx: 300,
      offsetPx: 0,
    });
    expect(scrollbarGeometry(17280, 4000, 0, 0).canScroll).toBe(false);
    // 最小滑块长度
    expect(scrollbarGeometry(1_000_000, 10, 0, 300).thumbPx).toBe(12);
  });

  it('滑块偏移换算滚动值', () => {
    expect(valueFromThumbOffset(0, 300, 100, 100)).toBe(0);
    expect(valueFromThumbOffset(200, 300, 100, 100)).toBe(100);
    expect(valueFromThumbOffset(100, 300, 300, 100)).toBe(0);
    expect(valueFromThumbOffset(50, 0, 0, 0)).toBe(0);
  });

  it('适应窗口的缩放值在允许范围内', () => {
    expect(fitPxPerBeat(17280, 800)).toBeCloseTo((800 / 17280) * 480, 6);
    expect(fitPxPerBeat(1_000_000, 800)).toBe(20);
    expect(fitPxPerBeat(0, 800)).toBe(0);
    expect(fitPxPerBeat(17280, 0)).toBe(0);
  });
});
