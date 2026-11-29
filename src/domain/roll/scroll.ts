import { PPQ, type Project } from '../project/types';
import {
  MAX_MIDI,
  clamp,
  clampPxPerBeat,
  clampRowHeight,
  pxPerTick,
  type RollViewport,
} from './geometry';

/**
 * 卷帘滚动/缩放数学。
 *
 * 画布每次重绘都基于逻辑视口，所以滚动不是浏览器的 scroll 事件，而是
 * 一组纯函数：内容长度 → 视口边界 → 滚轮增量 → 新的 `scrollTick/topMidi`。
 * 组件只负责把指针/滚轮输入翻译成这里的参数，便于用单测覆盖所有分支。
 */

/** 滚轮 deltaMode = 1（行）换算成像素的系数。 */
export const WHEEL_LINE_PX = 16;
/** 像素 delta 到缩放倍率的系数（指数缩放，手感接近 DAW）。 */
export const WHEEL_ZOOM_PER_PX = 0.002;
/** 单次滚轮事件允许的最大缩放倍率，避免鼠标滚一格就跳一大截。 */
export const MAX_ZOOM_STEP = 2;

/** 内容右边界（tick）：工程终点与最后一个音符结束取大，再多留一小节。 */
export function contentTicks(project: Project, ppq: number = PPQ): number {
  const lastNoteEnd = project.notes.reduce(
    (max, note) => Math.max(max, note.start + note.length),
    0,
  );
  const ticksPerBar = Math.max(1, project.timeSignature.numerator) * ppq;
  return Math.max(project.endTick, lastNoteEnd) + ticksPerBar;
}

/** 一屏可见的 tick 数。 */
export function visibleTicks(viewport: RollViewport, ppq: number = PPQ): number {
  return viewport.width / pxPerTick(viewport.pxPerBeat, ppq);
}

/** 垂直滚动范围：最上方可见音高允许的区间（MIDI 0 行不能滚过头）。 */
export function verticalRange(viewport: RollViewport): { minTopMidi: number; maxTopMidi: number } {
  if (!(viewport.rowHeight > 0) || !(viewport.height > 0)) {
    return { minTopMidi: 0, maxTopMidi: MAX_MIDI };
  }
  const rows = viewport.height / viewport.rowHeight;
  return {
    minTopMidi: clamp(rows - 1, 0, MAX_MIDI),
    maxTopMidi: MAX_MIDI,
  };
}

/** 水平方向的最大滚动位置。 */
export function maxScrollTick(viewport: RollViewport, content: number, ppq: number = PPQ): number {
  return Math.max(0, content - visibleTicks(viewport, ppq));
}

/**
 * 把视口夹到内容范围内。无变化时返回原对象，调用方可以据此避免多余 dispatch。
 */
export function clampViewport(
  viewport: RollViewport,
  content: number,
  ppq: number = PPQ,
): RollViewport {
  const { minTopMidi, maxTopMidi } = verticalRange(viewport);
  const scrollTick = clamp(viewport.scrollTick, 0, maxScrollTick(viewport, content, ppq));
  const topMidi = clamp(viewport.topMidi, minTopMidi, maxTopMidi);
  if (scrollTick === viewport.scrollTick && topMidi === viewport.topMidi) return viewport;
  return { ...viewport, scrollTick, topMidi };
}

export interface WheelInput {
  deltaX: number;
  deltaY: number;
  /** WheelEvent.deltaMode：0 像素、1 行、2 页。 */
  deltaMode: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  /** 指针在画布内的位置（CSS px），用于缩放锚点。 */
  x: number;
  y: number;
  viewport: RollViewport;
  /** `contentTicks(project)` 的结果。 */
  content: number;
  ppq?: number;
}

function toPixels(delta: number, mode: number, page: number): number {
  if (mode === 1) return delta * WHEEL_LINE_PX;
  if (mode === 2) return delta * page;
  return delta;
}

function zoomFactor(delta: number): number {
  const factor = Math.exp(-delta * WHEEL_ZOOM_PER_PX);
  return clamp(factor, 1 / MAX_ZOOM_STEP, MAX_ZOOM_STEP);
}

/** 滚轮缩放时取哪个轴：触控板捏合通常只有 deltaY，鼠标滚轮同理。 */
function zoomDelta(input: WheelInput): number {
  return Math.abs(input.deltaY) >= Math.abs(input.deltaX) ? input.deltaY : input.deltaX;
}

function horizontalZoom(input: WheelInput, ppq: number): Partial<RollViewport> | null {
  const { viewport } = input;
  const pxPerBeat = clampPxPerBeat(viewport.pxPerBeat * zoomFactor(zoomDelta(input)));
  if (pxPerBeat === viewport.pxPerBeat) return null;
  const anchorTick = viewport.scrollTick + input.x / pxPerTick(viewport.pxPerBeat, ppq);
  const next = clampViewport(
    { ...viewport, pxPerBeat, scrollTick: anchorTick - input.x / pxPerTick(pxPerBeat, ppq) },
    input.content,
    ppq,
  );
  return {
    pxPerBeat: next.pxPerBeat,
    scrollTick: next.scrollTick,
  };
}

function verticalZoom(input: WheelInput): Partial<RollViewport> | null {
  const { viewport } = input;
  const rowHeight = clampRowHeight(viewport.rowHeight * zoomFactor(zoomDelta(input)));
  if (rowHeight === viewport.rowHeight) return null;
  const anchorMidi = viewport.topMidi - input.y / viewport.rowHeight;
  const next = clampViewport(
    { ...viewport, rowHeight, topMidi: anchorMidi + input.y / rowHeight },
    input.content,
  );
  return {
    rowHeight: next.rowHeight,
    topMidi: next.topMidi,
  };
}

/**
 * 把一次滚轮事件翻译成视口补丁。
 *
 * - 无修饰键：deltaY 垂直滚动、deltaX 水平滚动（触控板双指）；
 * - Shift：把 deltaY 当作水平滚动（只有竖向滚轮的鼠标）；
 * - Ctrl/⌘：以指针为锚点水平缩放（触控板捏合也会走这里）；
 * - Alt：以指针为锚点垂直缩放。
 */
export function wheelViewport(input: WheelInput): Partial<RollViewport> | null {
  const ppq = input.ppq ?? PPQ;
  const { viewport } = input;
  if (!(viewport.width > 0) || !(viewport.height > 0)) return null;

  if (input.ctrlKey || input.metaKey) return horizontalZoom(input, ppq);
  if (input.altKey) return verticalZoom(input);

  let deltaX = toPixels(input.deltaX, input.deltaMode, viewport.width);
  let deltaY = toPixels(input.deltaY, input.deltaMode, viewport.height);
  if (input.shiftKey && deltaX === 0) {
    deltaX = deltaY;
    deltaY = 0;
  }
  if (deltaX === 0 && deltaY === 0) return null;

  const next = clampViewport(
    {
      ...viewport,
      scrollTick: viewport.scrollTick + deltaX / pxPerTick(viewport.pxPerBeat, ppq),
      topMidi: viewport.topMidi - deltaY / viewport.rowHeight,
    },
    input.content,
    ppq,
  );
  const patch: Partial<RollViewport> = {};
  if (next.scrollTick !== viewport.scrollTick) patch.scrollTick = next.scrollTick;
  if (next.topMidi !== viewport.topMidi) patch.topMidi = next.topMidi;
  return Object.keys(patch).length > 0 ? patch : null;
}

export interface ScrollbarGeometry {
  /** 可滚动的最大值（单位与传入的 total/page/value 一致）。 */
  max: number;
  canScroll: boolean;
  /** 滑块像素长度。 */
  thumbPx: number;
  /** 滑块相对轨道起点的像素偏移。 */
  offsetPx: number;
}

/** 把「内容长度 / 可见长度 / 当前位置 / 轨道像素长」换算成滑块几何。 */
export function scrollbarGeometry(
  total: number,
  page: number,
  value: number,
  trackPx: number,
  minThumbPx = 12,
): ScrollbarGeometry {
  const track = Math.max(0, trackPx);
  const max = Math.max(0, total - page);
  if (!(track > 0) || max <= 0 || !(total > 0) || page <= 0) {
    return { max: 0, canScroll: false, thumbPx: track, offsetPx: 0 };
  }
  const ratio = clamp(page / total, 0, 1);
  const thumbPx = Math.min(track, Math.max(Math.min(minThumbPx, track), ratio * track));
  const travel = Math.max(0, track - thumbPx);
  const offsetPx = travel * clamp(value / max, 0, 1);
  return { max, canScroll: true, thumbPx, offsetPx };
}

/** 滑块拖到某个偏移时对应的滚动值。 */
export function valueFromThumbOffset(
  offsetPx: number,
  trackPx: number,
  thumbPx: number,
  max: number,
): number {
  if (!(max > 0) || !(trackPx > thumbPx)) return 0;
  const travel = trackPx - thumbPx;
  return clamp(offsetPx / travel, 0, 1) * max;
}

/** 让整首曲子刚好铺满可视宽度的水平缩放值。 */
export function fitPxPerBeat(content: number, width: number, ppq: number = PPQ): number {
  if (!(content > 0) || !(width > 0)) return 0;
  return clampPxPerBeat((width / content) * ppq);
}
