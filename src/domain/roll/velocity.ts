import type { Note } from '../project/types';
import { PPQ } from '../project/types';
import { noteRect, type RollViewport } from './geometry';

/** 力度条 0–2 映射到 0–1 的条高比例。 */
export function velocityRatio(velocity: number): number {
  return Math.min(1, Math.max(0, velocity / 2));
}

/** 力度条内 y 坐标 → 力度（顶部 2.0，底部 0）。 */
export function velocityFromY(y: number, height: number): number {
  if (height <= 0) return 1;
  const ratio = 1 - Math.min(1, Math.max(0, y / height));
  return Math.round(ratio * 200) / 100;
}

/** 条高（CSS px），最小 1px 以便 0 力度仍可见。 */
export function velocityBarHeight(velocity: number, height: number): number {
  return Math.max(1, Math.round(velocityRatio(velocity) * height));
}

/** 力度条中某个 x 位置命中的音符（单声部：取 start ≤ tick < end）。 */
export function noteAtTick(notes: readonly Note[], tick: number): Note | null {
  for (const note of notes) {
    if (tick >= note.start && tick < note.start + note.length) return note;
  }
  return null;
}

/** 与卷帘共享视口的力度条矩形。 */
export function velocityBarRect(
  note: Note,
  viewport: RollViewport,
  height: number,
  ppq: number = PPQ,
): { x: number; width: number; height: number; top: number } {
  const rect = noteRect(note, viewport, ppq);
  const barHeight = velocityBarHeight(note.velocity, height);
  return { x: rect.x, width: Math.max(2, rect.width), height: barHeight, top: height - barHeight };
}

/** 把音符按力度分成「0 静音」「正常」两类，供渲染着色。 */
export function isSilentVelocity(velocity: number): boolean {
  return velocity === 0;
}
