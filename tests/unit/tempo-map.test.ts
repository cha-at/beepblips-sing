import { describe, expect, it } from 'vitest';
import {
  TempoMapError,
  assertValidTempoMap,
  durationBetween,
  secondsAtTick,
  tickAtSeconds,
} from '../../src/domain/time/tempoMap';

const map120 = [{ tick: 0, bpm: 120 }];

describe('tempo map', () => {
  it('120 BPM 下 480 ticks = 0.5 秒', () => {
    expect(secondsAtTick(0, map120)).toBe(0);
    expect(secondsAtTick(480, map120)).toBeCloseTo(0.5, 12);
    expect(secondsAtTick(1920, map120)).toBeCloseTo(2, 12);
  });

  it('跨 tempo 分段累加', () => {
    const map = [
      { tick: 0, bpm: 120 },
      { tick: 960, bpm: 60 },
    ];
    expect(secondsAtTick(960, map)).toBeCloseTo(1, 12);
    expect(secondsAtTick(1440, map)).toBeCloseTo(2, 12);
    expect(secondsAtTick(1920, map)).toBeCloseTo(3, 12);
  });

  it('tickAtSeconds 是 secondsAtTick 的逆函数', () => {
    const map = [
      { tick: 0, bpm: 120 },
      { tick: 960, bpm: 90 },
      { tick: 2880, bpm: 200 },
    ];
    for (const tick of [0, 1, 479, 960, 961, 2000, 2880, 4000]) {
      const seconds = secondsAtTick(tick, map);
      expect(tickAtSeconds(seconds, map)).toBeCloseTo(tick, 6);
    }
  });

  it('durationBetween 计算区间时长', () => {
    const map = [
      { tick: 0, bpm: 120 },
      { tick: 960, bpm: 60 },
    ];
    expect(durationBetween(480, 1440, map)).toBeCloseTo(1.5, 12);
    expect(durationBetween(960, 960, map)).toBe(0);
    expect(() => durationBetween(960, 480, map)).toThrowError(TempoMapError);
  });

  it('tempo map 边界：tick 0 事件前缀、末尾事件无限延伸', () => {
    const map = [
      { tick: 0, bpm: 60 },
      { tick: 480, bpm: 240 },
    ];
    expect(secondsAtTick(480, map)).toBeCloseTo(1, 12);
    // 240 BPM：480 ticks = 0.25 秒
    expect(secondsAtTick(960, map)).toBeCloseTo(1.25, 12);
    expect(secondsAtTick(48_000, map)).toBeCloseTo(1 + (48_000 - 480) / 1920, 12);
  });

  it('非法 map 抛 TempoMapError', () => {
    expect(() => assertValidTempoMap([])).toThrowError(TempoMapError);
    expect(() => assertValidTempoMap([{ tick: 1, bpm: 120 }])).toThrowError(TempoMapError);
    expect(() =>
      assertValidTempoMap([
        { tick: 0, bpm: 120 },
        { tick: 0, bpm: 100 },
      ]),
    ).toThrowError(TempoMapError);
    expect(() =>
      assertValidTempoMap([
        { tick: 0, bpm: 120 },
        { tick: 480, bpm: 500 },
      ]),
    ).toThrowError(TempoMapError);
    expect(() => assertValidTempoMap([{ tick: 0, bpm: Number.NaN }])).toThrowError(TempoMapError);
    expect(() => secondsAtTick(-1, map120)).toThrowError(TempoMapError);
    expect(() => secondsAtTick(Number.NaN, map120)).toThrowError(TempoMapError);
    expect(() => tickAtSeconds(-1, map120)).toThrowError(TempoMapError);
  });
});
