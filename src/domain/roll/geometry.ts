import { PPQ, type Note } from '../project/types';

/** 卷帘视口。 */
export interface RollViewport {
  scrollTick: number;
  /** 最上方可见音高（该行完整显示）；向下音高递减。 */
  topMidi: number;
  pxPerBeat: number;
  rowHeight: number;
  width: number;
  height: number;
}

export const MIN_PX_PER_BEAT = 20;
export const MAX_PX_PER_BEAT = 400;
export const MIN_ROW_HEIGHT = 12;
export const MAX_ROW_HEIGHT = 32;
/** 默认水平缩放：1 拍 96px（也是缩放百分比的基准）。 */
export const DEFAULT_PX_PER_BEAT = 96;
/** 默认行高（每个半音的像素高度）。 */
export const DEFAULT_ROW_HEIGHT = 18;
/** 音符左右缩放热区宽度（CSS px）。 */
export const RESIZE_HANDLE_PX = 6;
/** 默认吸附：1/4 音符。 */
export const DEFAULT_SNAP_TICKS = 480;
/** 允许的吸附值（tick）。 */
export const SNAP_TICKS = [2400, 1920, 960, 480, 240, 120, 60] as const;
/** MIDI 音高上下限（含）。 */
export const MIN_MIDI = 0;
export const MAX_MIDI = 127;
/** 卷帘音高总行数（MIDI 0–127）。 */
export const TOTAL_MIDI_ROWS = MAX_MIDI - MIN_MIDI + 1;

export type SnapTicks = (typeof SNAP_TICKS)[number] | number;

export interface Point {
  x: number;
  y: number;
}

export type Hit =
  | { kind: 'note'; id: string; zone: 'body' | 'left' | 'right' }
  | { kind: 'empty'; tick: number; midi: number }
  | { kind: 'none' };

export interface NoteRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function pxPerTick(pxPerBeat: number, ppq: number = PPQ): number {
  return pxPerBeat / ppq;
}

export function tickToX(tick: number, viewport: RollViewport, ppq: number = PPQ): number {
  return (tick - viewport.scrollTick) * pxPerTick(viewport.pxPerBeat, ppq);
}

export function xToTick(x: number, viewport: RollViewport, ppq: number = PPQ): number {
  return viewport.scrollTick + x / pxPerTick(viewport.pxPerBeat, ppq);
}

export function midiToY(midi: number, viewport: RollViewport): number {
  return (viewport.topMidi - midi) * viewport.rowHeight;
}

export function yToMidi(y: number, viewport: RollViewport): number {
  return viewport.topMidi - Math.floor(y / viewport.rowHeight);
}

/** 音符矩形；宽度至少 1px，方便极小音符仍可点击。 */
export function noteRect(note: Note, viewport: RollViewport, ppq: number = PPQ): NoteRect {
  return {
    x: tickToX(note.start, viewport, ppq),
    y: midiToY(note.midi, viewport),
    width: Math.max(1, note.length * pxPerTick(viewport.pxPerBeat, ppq)),
    height: viewport.rowHeight,
  };
}

export function pointInRect(point: Point, rect: NoteRect): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y < rect.y + rect.height
  );
}

/** 吸附到最近的网格（向最近的倍数取整，最小 0）。 */
export function snapTick(tick: number, snapTicks: SnapTicks): number {
  const step = Math.max(1, Math.round(snapTicks));
  return Math.max(0, Math.round(tick / step) * step);
}

/** 向下取整的吸附（拖动改长度时避免越界）。 */
export function floorTick(tick: number, snapTicks: SnapTicks): number {
  const step = Math.max(1, Math.round(snapTicks));
  return Math.max(0, Math.floor(tick / step) * step);
}

export function clampMidi(midi: number): number {
  return clamp(Math.round(midi), 0, 127);
}

export function clampPxPerBeat(value: number): number {
  return clamp(value, MIN_PX_PER_BEAT, MAX_PX_PER_BEAT);
}

export function clampRowHeight(value: number): number {
  return clamp(value, MIN_ROW_HEIGHT, MAX_ROW_HEIGHT);
}

/** 可见 tick 范围（含一屏余量）。 */
export function visibleTickRange(
  viewport: RollViewport,
  ppq: number = PPQ,
): {
  startTick: number;
  endTick: number;
} {
  const widthInTicks = viewport.width / pxPerTick(viewport.pxPerBeat, ppq);
  return {
    startTick: Math.max(0, viewport.scrollTick - widthInTicks),
    endTick: viewport.scrollTick + widthInTicks * 2,
  };
}

/**
 * 可见音高范围（bottom ≤ midi ≤ top，含一屏余量）。
 *
 * 返回值必须是整数：滚轮滚动允许 `topMidi` 带小数（平滑滚动），
 * 但绘制循环直接用 midi 判断黑白键/音名，小数会让 `isBlackKey` 与
 * `midiToName` 全部落空（表现为黑键行与八度标记消失）。
 */
export function visibleMidiRange(viewport: RollViewport): { bottomMidi: number; topMidi: number } {
  const rows = Math.ceil(viewport.height / viewport.rowHeight);
  return {
    bottomMidi: Math.max(MIN_MIDI, Math.floor(viewport.topMidi - rows - 1)),
    topMidi: Math.min(MAX_MIDI, Math.ceil(viewport.topMidi + 1)),
  };
}

/**
 * 命中测试：先测选中音符（z-order 优先），再测其余音符，
 * 空白处返回吸附后的 tick/midi。
 */
export function hitTest(
  point: Point,
  notes: readonly Note[],
  viewport: RollViewport,
  options: { ppq?: number; snap?: SnapTicks; selection?: readonly string[] } = {},
): Hit {
  const ppq = options.ppq ?? PPQ;
  const snap = options.snap ?? DEFAULT_SNAP_TICKS;
  const selection = new Set(options.selection ?? []);
  const ordered = [...notes].sort((a, b) => {
    const selectedA = selection.has(a.id) ? 0 : 1;
    const selectedB = selection.has(b.id) ? 0 : 1;
    return selectedA - selectedB;
  });

  for (const note of ordered) {
    const rect = noteRect(note, viewport, ppq);
    if (!pointInRect(point, rect)) continue;
    const handle = Math.min(RESIZE_HANDLE_PX, rect.width / 2);
    if (point.x <= rect.x + handle) return { kind: 'note', id: note.id, zone: 'left' };
    if (point.x >= rect.x + rect.width - handle)
      return { kind: 'note', id: note.id, zone: 'right' };
    return { kind: 'note', id: note.id, zone: 'body' };
  }

  if (point.y < 0 || point.y >= viewport.height) return { kind: 'none' };
  const midi = yToMidi(point.y, viewport);
  const tick = xToTick(point.x, viewport, ppq);
  if (midi < 0 || midi > 127) return { kind: 'none' };
  return { kind: 'empty', tick: snapTick(tick, snap), midi };
}

/** 在给定音符集合中找出不与目标区间冲突的最大长度。 */
export function maxLengthAt(
  notes: readonly Note[],
  start: number,
  limit: number,
  ignoreId?: string,
): number {
  let end = limit;
  for (const note of notes) {
    if (note.id === ignoreId) continue;
    const noteEnd = note.start + note.length;
    if (noteEnd <= start) continue;
    if (note.start >= limit) continue;
    end = Math.min(end, note.start);
  }
  return Math.max(0, end - start);
}

export interface MoveResult {
  deltaTicks: number;
  deltaMidi: number;
}

/**
 * 多选移动的钳制：
 * 单声部意味着**任意音高**都不允许时间重叠；沿拖动方向遇到第一个静止音符就停下
 * （不会"跳过"邻居），音高只受 0–127 限制。
 */
export function clampMove(
  notes: readonly Note[],
  ids: ReadonlySet<string>,
  desiredTicks: number,
  desiredMidi: number,
): MoveResult {
  const moving = notes.filter((note) => ids.has(note.id));
  if (moving.length === 0) return { deltaTicks: 0, deltaMidi: 0 };
  const stationary = notes.filter((note) => !ids.has(note.id));

  const minStart = Math.min(...moving.map((note) => note.start));
  const minMidi = Math.min(...moving.map((note) => note.midi));
  const maxMidi = Math.max(...moving.map((note) => note.midi));

  let deltaTicks = Math.max(Math.round(desiredTicks), -minStart);
  const deltaMidi = clamp(Math.round(desiredMidi), -minMidi, 127 - maxMidi);

  if (deltaTicks > 0) {
    let limit = Number.POSITIVE_INFINITY;
    for (const note of moving) {
      const end = note.start + note.length;
      for (const other of stationary) {
        if (other.start >= end) limit = Math.min(limit, other.start - end);
      }
    }
    deltaTicks = Math.min(deltaTicks, limit);
  } else if (deltaTicks < 0) {
    let limit = Number.POSITIVE_INFINITY;
    for (const note of moving) {
      for (const other of stationary) {
        const otherEnd = other.start + other.length;
        if (otherEnd <= note.start) limit = Math.min(limit, note.start - otherEnd);
      }
    }
    deltaTicks = -Math.min(-deltaTicks, limit);
  }

  return { deltaTicks, deltaMidi };
}

export type ResizeEdge = 'left' | 'right';

export interface ResizeResult {
  start: number;
  length: number;
}

/**
 * 缩放钳制：最短 1 tick，左侧不得越过前一个音符，
 * 右侧不得压到后一个音符。
 */
export function clampResize(
  notes: readonly Note[],
  note: Note,
  edge: ResizeEdge,
  targetTick: number,
  snap: SnapTicks,
): ResizeResult {
  const others = notes.filter((other) => other.id !== note.id);
  const previousEnd = others.reduce((max, other) => {
    const end = other.start + other.length;
    return end <= note.start ? Math.max(max, end) : max;
  }, 0);
  const nextStart = others.reduce((min, other) => {
    return other.start >= note.start + note.length ? Math.min(min, other.start) : min;
  }, Number.POSITIVE_INFINITY);

  if (edge === 'right') {
    const snapped = snapTick(targetTick, snap);
    const end = clamp(
      snapped,
      note.start + 1,
      nextStart === Number.POSITIVE_INFINITY ? Number.MAX_SAFE_INTEGER : nextStart,
    );
    return { start: note.start, length: Math.max(1, end - note.start) };
  }

  const end = note.start + note.length;
  const snappedStart = snapTick(targetTick, snap);
  const start = clamp(snappedStart, previousEnd, end - 1);
  return { start, length: end - start };
}

/** 新建音符时的长度：默认吸附值，并裁剪到下一个音符之前。 */
export function createLength(
  notes: readonly Note[],
  start: number,
  desiredLength: number,
  snap: SnapTicks,
): number {
  const limit = start + Math.max(1, Math.round(desiredLength));
  const maxLength = maxLengthAt(notes, start, limit);
  const snapped = floorTick(maxLength, snap);
  return Math.max(1, snapped);
}

/** tick → "bar:beat:tick"（1 基小节/拍）。 */
export function formatPosition(tick: number, numerator: number, ppq: number = PPQ): string {
  const ticksPerBar = numerator * ppq;
  const bar = Math.floor(tick / ticksPerBar) + 1;
  const beat = Math.floor((tick % ticksPerBar) / ppq) + 1;
  const rest = Math.floor(tick % ppq);
  return `${bar}:${beat}:${rest}`;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export function midiToName(midi: number): string {
  const rounded = Math.round(midi);
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12] as string;
  return `${name}${Math.floor(rounded / 12) - 1}`;
}

export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(((Math.round(midi) % 12) + 12) % 12);
}
