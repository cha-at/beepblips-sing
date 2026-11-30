import {
  MAX_CURVE_SEMITONES,
  normalizeCurve,
  roundTo,
  sampleCurve,
  type CurvePoint,
} from '../pitch/curve';
import type { Note } from '../project/types';
import { PPQ } from '../project/types';
import { midiToY, noteRect, type Point, type RollViewport } from './geometry';

/** 控制点命中半径（CSS px）。 */
export const CURVE_HANDLE_HIT_PX = 7;

export interface CurvePointPosition {
  x: number;
  y: number;
}

/** 音符的曲线点；没有曲线时返回隐式平直两点（不写入工程）。 */
export function curvePointsForNote(note: Note): CurvePoint[] {
  if (note.pitchCurve && note.pitchCurve.length > 0) return normalizeCurve(note.pitchCurve);
  return [
    [0, 0],
    [1, 0],
  ];
}

/** 第 index 个控制点的画布坐标。 */
export function curvePointPosition(
  note: Note,
  index: number,
  viewport: RollViewport,
  ppq: number = PPQ,
): CurvePointPosition | null {
  const points = curvePointsForNote(note);
  const point = points[index];
  if (!point) return null;
  const rect = noteRect(note, viewport, ppq);
  return {
    x: rect.x + point[0] * rect.width,
    y: midiToY(note.midi + point[1], viewport) + viewport.rowHeight / 2,
  };
}

/** 画布 y → 相对音符的半音偏移（0.1 精度，夹在 ±MAX 内）。 */
export function semitonesAtY(note: Note, y: number, viewport: RollViewport): number {
  const centerY = midiToY(note.midi, viewport) + viewport.rowHeight / 2;
  const semitones = (centerY - y) / viewport.rowHeight;
  return roundTo(Math.min(MAX_CURVE_SEMITONES, Math.max(-MAX_CURVE_SEMITONES, semitones)), 1);
}

/** 画布 x → 音符内 progress（0..1，0.001 精度）。 */
export function progressAtX(
  note: Note,
  x: number,
  viewport: RollViewport,
  ppq: number = PPQ,
): number {
  const rect = noteRect(note, viewport, ppq);
  if (rect.width <= 0) return 0;
  return roundTo(Math.min(1, Math.max(0, (x - rect.x) / rect.width)), 3);
}

/** 命中某个控制点；返回下标。 */
export function hitCurvePoint(
  point: Point,
  note: Note,
  viewport: RollViewport,
  ppq: number = PPQ,
): number | null {
  const points = curvePointsForNote(note);
  const rect = noteRect(note, viewport, ppq);
  for (let index = 0; index < points.length; index += 1) {
    const entry = points[index];
    if (!entry) continue;
    const x = rect.x + entry[0] * rect.width;
    const y = midiToY(note.midi + entry[1], viewport) + viewport.rowHeight / 2;
    if (
      Math.abs(point.x - x) <= CURVE_HANDLE_HIT_PX &&
      Math.abs(point.y - y) <= CURVE_HANDLE_HIT_PX
    ) {
      return index;
    }
  }
  return null;
}

export interface CurveBandHit {
  progress: number;
  semitones: number;
}

/**
 * 命中音符的曲线参考带（用于双击加点）。
 * 水平方向允许 4px 余量；纵向限制在 ±MAX 半音内。
 */
export function hitCurveBand(
  point: Point,
  note: Note,
  viewport: RollViewport,
  ppq: number = PPQ,
): CurveBandHit | null {
  const rect = noteRect(note, viewport, ppq);
  if (point.x < rect.x - 4 || point.x > rect.x + rect.width + 4) return null;
  const centerY = midiToY(note.midi, viewport) + viewport.rowHeight / 2;
  if (
    Math.abs(point.y - centerY) >
    MAX_CURVE_SEMITONES * viewport.rowHeight + viewport.rowHeight / 2
  ) {
    return null;
  }
  return {
    progress: progressAtX(note, point.x, viewport, ppq),
    semitones: semitonesAtY(note, point.y, viewport),
  };
}

/** 曲线在该 progress 处的半音值（加点时用）。 */
export function curveSemitonesAt(note: Note, progress: number): number {
  return roundTo(sampleCurve(curvePointsForNote(note), progress), 1);
}
