import { PPQ, type TempoEvent } from '../project/types';

const SECONDS_PER_MINUTE = 60;
const MIN_BPM = 20;
const MAX_BPM = 400;

export class TempoMapError extends Error {
  readonly code = 'TEMPO_MAP' as const;

  constructor(message: string) {
    super(message);
    this.name = 'TempoMapError';
  }
}

/** 校验 tempo map 的不变式：tick 0 存在、严格升序、BPM 20–400。 */
export function assertValidTempoMap(map: readonly TempoEvent[]): void {
  if (!Array.isArray(map) || map.length === 0) {
    throw new TempoMapError('tempo map 不能为空');
  }
  const first = map[0];
  if (!first) throw new TempoMapError('tempo map 不能为空');
  if (first.tick !== 0) {
    throw new TempoMapError('tempo map 第一条必须位于 tick 0');
  }
  let previousTick = -1;
  for (const event of map) {
    if (!Number.isInteger(event.tick) || event.tick < 0) {
      throw new TempoMapError(`非法 tick: ${String(event.tick)}`);
    }
    if (!Number.isFinite(event.bpm) || event.bpm < MIN_BPM || event.bpm > MAX_BPM) {
      throw new TempoMapError(`BPM 必须在 ${MIN_BPM}–${MAX_BPM}: ${String(event.bpm)}`);
    }
    if (event.tick <= previousTick) {
      throw new TempoMapError('tempo map 必须严格按 tick 升序且不重复');
    }
    previousTick = event.tick;
  }
}

function secondsPerTick(bpm: number, ppq: number): number {
  return SECONDS_PER_MINUTE / (bpm * ppq);
}

/** 找到最后一个 tick <= 目标 tick 的事件下标。 */
function indexAtTick(map: readonly TempoEvent[], tick: number): number {
  let low = 0;
  let high = map.length - 1;
  let found = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const event = map[mid];
    if (!event) break;
    if (event.tick <= tick) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

/** tick → 秒（分段累加，double）。 */
export function secondsAtTick(tick: number, map: readonly TempoEvent[], ppq: number = PPQ): number {
  if (!Number.isFinite(tick) || tick < 0) {
    throw new TempoMapError(`非法 tick: ${String(tick)}`);
  }
  assertValidTempoMap(map);
  let seconds = 0;
  let previousTick = 0;
  const lastIndex = indexAtTick(map, tick);
  for (let i = 1; i <= lastIndex; i += 1) {
    const previous = map[i - 1];
    const current = map[i];
    if (!previous || !current) break;
    seconds += (current.tick - previousTick) * secondsPerTick(previous.bpm, ppq);
    previousTick = current.tick;
  }
  const active = map[lastIndex];
  if (!active) throw new TempoMapError('tempo map 不能为空');
  seconds += (tick - previousTick) * secondsPerTick(active.bpm, ppq);
  return seconds;
}

/** 秒 → tick（secondsAtTick 的逆函数）。 */
export function tickAtSeconds(
  seconds: number,
  map: readonly TempoEvent[],
  ppq: number = PPQ,
): number {
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new TempoMapError(`非法秒数: ${String(seconds)}`);
  }
  assertValidTempoMap(map);
  let elapsed = 0;
  let elapsedTick = 0;
  for (let i = 0; i < map.length; i += 1) {
    const current = map[i];
    const next = map[i + 1];
    if (!current) break;
    const segmentSeconds = next
      ? (next.tick - current.tick) * secondsPerTick(current.bpm, ppq)
      : Number.POSITIVE_INFINITY;
    if (seconds < elapsed + segmentSeconds) {
      return elapsedTick + (seconds - elapsed) / secondsPerTick(current.bpm, ppq);
    }
    elapsed += segmentSeconds;
    if (next) {
      elapsedTick = next.tick;
    } else {
      return Number.POSITIVE_INFINITY;
    }
  }
  return Number.POSITIVE_INFINITY;
}

/** 两个 tick 之间的真实时长（秒）。 */
export function durationBetween(
  startTick: number,
  endTick: number,
  map: readonly TempoEvent[],
  ppq: number = PPQ,
): number {
  if (endTick < startTick) {
    throw new TempoMapError('endTick 不能小于 startTick');
  }
  return secondsAtTick(endTick, map, ppq) - secondsAtTick(startTick, map, ppq);
}
