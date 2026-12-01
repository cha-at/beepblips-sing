/** 音符内音高曲线：progress 0..1，semitones 相对音符 MIDI。 */

import type { PitchPoint } from '../../engine/types';

export type CurvePoint = [progress: number, semitones: number];

export const MIN_CURVE_POINTS = 2;
export const MAX_CURVE_POINTS = 32;
export const MAX_CURVE_SEMITONES = 24;
/** 相邻控制点最小 progress 间隔。 */
const MIN_PROGRESS_GAP = 0.001;
/** 认为两个 progress 相同（用于加点去重）。 */
const PROGRESS_EPSILON = 0.005;

export type CurveIssueCode = 'CURVE_SHAPE' | 'CURVE_COUNT' | 'CURVE_RANGE' | 'CURVE_ORDER';

export interface CurveIssue {
  code: CurveIssueCode;
  message: string;
  /** 出问题的点下标（如果有）。 */
  index?: number;
}

export function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isCurvePoint(value: unknown): value is CurvePoint {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    isFiniteNumber(value[0]) &&
    isFiniteNumber(value[1])
  );
}

/** 结构/范围/顺序校验；不要求端点存在（normalizeCurve 会补齐）。 */
export function validateCurve(value: unknown): CurveIssue | null {
  if (!Array.isArray(value)) {
    return { code: 'CURVE_SHAPE', message: '音高曲线必须是数组' };
  }
  if (value.length < MIN_CURVE_POINTS || value.length > MAX_CURVE_POINTS) {
    return {
      code: 'CURVE_COUNT',
      message: `音高曲线必须有 ${MIN_CURVE_POINTS}–${MAX_CURVE_POINTS} 个控制点`,
    };
  }
  let previous = -Infinity;
  for (let index = 0; index < value.length; index += 1) {
    const point: unknown = value[index];
    if (!isCurvePoint(point)) {
      return {
        code: 'CURVE_SHAPE',
        message: '控制点必须是 [progress, semitones] 两个有限数',
        index,
      };
    }
    const [progress, semitones] = point;
    if (progress < 0 || progress > 1) {
      return { code: 'CURVE_RANGE', message: '控制点 progress 必须在 0–1 之间', index };
    }
    if (semitones < -MAX_CURVE_SEMITONES || semitones > MAX_CURVE_SEMITONES) {
      return {
        code: 'CURVE_RANGE',
        message: `控制点半音偏移必须在 ±${MAX_CURVE_SEMITONES} 之间`,
        index,
      };
    }
    if (progress <= previous) {
      return { code: 'CURVE_ORDER', message: '控制点必须按 progress 严格升序', index };
    }
    previous = progress;
  }
  return null;
}

export function isValidCurve(value: unknown): value is CurvePoint[] {
  return validateCurve(value) === null;
}

function isCanonical(points: readonly CurvePoint[]): boolean {
  if (points.length < MIN_CURVE_POINTS) return false;
  if (points[0]?.[0] !== 0 || points[points.length - 1]?.[0] !== 1) return false;
  for (let index = 1; index < points.length; index += 1) {
    if ((points[index]?.[0] ?? 0) <= (points[index - 1]?.[0] ?? 0)) return false;
  }
  return true;
}

/**
 * 规范化：排序、补齐 progress=0/1 端点。输入已规范时返回同一引用。
 * 调用前应通过 validateCurve；空数组表示“没有曲线”。
 */
export function normalizeCurve(points: readonly CurvePoint[]): CurvePoint[] {
  if (points.length === 0) return [];
  if (isCanonical(points)) return points as CurvePoint[];

  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const first = sorted[0];
  if (!first) return [];
  if (first[0] > 0) sorted.unshift([0, first[1]]);
  const last = sorted[sorted.length - 1];
  if (last && last[0] < 1) sorted.push([1, last[1]]);
  return sorted;
}

/** 线性插值取样；没有曲线时返回 0。 */
export function sampleCurve(points: readonly CurvePoint[], progress: number): number {
  if (points.length === 0) return 0;
  if (!Number.isFinite(progress)) return 0;
  const clamped = Math.min(1, Math.max(0, progress));
  const first = points[0];
  if (!first) return 0;
  if (clamped <= first[0]) return first[1];
  const last = points[points.length - 1];
  if (!last) return first[1];
  if (clamped >= last[0]) return last[1];
  for (let index = 1; index < points.length; index += 1) {
    const right = points[index];
    const left = points[index - 1];
    if (!right || !left) continue;
    if (clamped > right[0]) continue;
    const span = right[0] - left[0];
    if (span <= 0) return right[1];
    const ratio = (clamped - left[0]) / span;
    return left[1] + (right[1] - left[1]) * ratio;
  }
  return last[1];
}

function clampSemitones(value: number): number {
  return roundTo(Math.min(MAX_CURVE_SEMITONES, Math.max(-MAX_CURVE_SEMITONES, value)), 1);
}

/** 在指定位置插入控制点；与已有点过近或超过上限时返回 null。 */
export function addCurvePoint(
  points: readonly CurvePoint[],
  progress: number,
  semitones: number,
): CurvePoint[] | null {
  const base = normalizeCurve(points);
  if (base.length >= MAX_CURVE_POINTS) return null;
  const nextProgress = roundTo(Math.min(1, Math.max(0, progress)), 3);
  if (base.some((point) => Math.abs(point[0] - nextProgress) < PROGRESS_EPSILON)) return null;
  const next: CurvePoint[] = [...base, [nextProgress, clampSemitones(semitones)]];
  next.sort((a, b) => a[0] - b[0]);
  return next;
}

/** 移动控制点：端点 progress 固定，中间点夹在相邻点之间。 */
export function moveCurvePoint(
  points: readonly CurvePoint[],
  index: number,
  progress: number,
  semitones: number,
): CurvePoint[] {
  const base = normalizeCurve(points);
  if (index < 0 || index >= base.length) return base;
  const current = base[index];
  if (!current) return base;

  let nextProgress = current[0];
  if (index > 0 && index < base.length - 1) {
    const before = base[index - 1]?.[0] ?? 0;
    const after = base[index + 1]?.[0] ?? 1;
    nextProgress = roundTo(
      Math.min(after - MIN_PROGRESS_GAP, Math.max(before + MIN_PROGRESS_GAP, progress)),
      3,
    );
  }

  const next = base.map((point, position): CurvePoint =>
    position === index ? [nextProgress, clampSemitones(semitones)] : point,
  );
  return next;
}

/** 删除中间控制点；端点不可删，至少保留两个点。 */
export function removeCurvePoint(
  points: readonly CurvePoint[],
  index: number,
): CurvePoint[] | null {
  const base = normalizeCurve(points);
  if (index <= 0 || index >= base.length - 1) return null;
  return base.filter((_, position) => position !== index);
}

/** 转成引擎 Plan v2 的 pitchCurve：semitones 叠加到 register 基准上。 */
export function curveToPlan(points: readonly CurvePoint[], baseSemitones: number): PitchPoint[] {
  return normalizeCurve(points).map(([progress, semitones]) => [
    progress,
    baseSemitones + semitones,
  ]);
}

/** 简化容差序列（半音），从细到粗逐次尝试。 */
const SIMPLIFY_TOLERANCES = [0.05, 0.1, 0.2, 0.4, 0.8, 1.6, 3.2, 6.4, 12.8] as const;

/** 单次垂距 RDP：保留与折线垂距大于 tolerance 的点，端点始终保留。 */
function simplifyPass(points: readonly CurvePoint[], tolerance: number): CurvePoint[] {
  const count = points.length;
  if (count <= 2) return points as CurvePoint[];
  const keep = new Array<boolean>(count).fill(false);
  keep[0] = true;
  keep[count - 1] = true;
  const stack: Array<[number, number]> = [[0, count - 1]];
  while (stack.length > 0) {
    const range = stack.pop();
    if (!range) break;
    const [first, last] = range;
    const left = points[first];
    const right = points[last];
    if (!left || !right) continue;
    const span = right[0] - left[0];
    let bestIndex = -1;
    let bestDistance = tolerance;
    for (let index = first + 1; index < last; index += 1) {
      const point = points[index];
      if (!point) continue;
      const ratio = span > 0 ? (point[0] - left[0]) / span : 0;
      const baseline = left[1] + (right[1] - left[1]) * ratio;
      const distance = Math.abs(point[1] - baseline);
      if (distance > bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    if (bestIndex >= 0) {
      keep[bestIndex] = true;
      stack.push([first, bestIndex], [bestIndex, last]);
    }
  }
  return points.filter((_, index) => keep[index]);
}

/**
 * 把曲线压缩到 maxPoints 以内（用于导入外部音高数据）。
 * 输入应为已规范化的曲线（progress 0..1 严格升序）；未超过上限时返回同一引用。
 * 端点保留；先按 0.05–12.8 半音的容差做垂距简化，极端数据退化为按索引均匀取样。
 */
export function simplifyCurve(
  points: readonly CurvePoint[],
  maxPoints: number = MAX_CURVE_POINTS,
): CurvePoint[] {
  const limit = Math.max(MIN_CURVE_POINTS, Math.floor(maxPoints));
  if (points.length <= limit) return points as CurvePoint[];
  for (const tolerance of SIMPLIFY_TOLERANCES) {
    const simplified = simplifyPass(points, tolerance);
    if (simplified.length <= limit) return simplified;
  }
  const sampled: CurvePoint[] = [];
  for (let index = 0; index < limit; index += 1) {
    const position = Math.round((index * (points.length - 1)) / (limit - 1));
    const point = points[position];
    if (point) sampled.push(point);
  }
  return sampled;
}

export function curvePointsEqual(
  a: readonly CurvePoint[] | undefined,
  b: readonly CurvePoint[] | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((point, index) => {
    const other = b[index];
    return other !== undefined && point[0] === other[0] && point[1] === other[1];
  });
}
