import { describe, expect, it } from 'vitest';
import {
  MAX_UST_PITCH_VALUES,
  buildUstPitchCurve,
  readUstPitch,
  type UstPitchData,
  type UstPitchPoint,
} from '../../src/domain/ust/pitch';

/** 120 BPM、480 PPQ 时 1 tick = 60000 / (120 * 480) 毫秒。 */
const MS_PER_TICK = 60000 / (120 * 480);

function tickOf(ms: number): number {
  return ms / MS_PER_TICK;
}

function data(mode1: UstPitchPoint[], mode2: UstPitchPoint[] = []): UstPitchData {
  return { mode1, mode2, malformed: 0 };
}

describe('UST 音高解析', () => {
  it('没有任何音高字段时返回 null', () => {
    expect(readUstPitch({}, MS_PER_TICK)).toBeNull();
  });

  it('Mode 2：PBS 位置/高度、PBW 毫秒间隔、PBY 10 音分', () => {
    const pitch = readUstPitch({ pbs: '0;10', pbw: '240,240', pby: '-20,0' }, MS_PER_TICK);
    expect(pitch?.mode2).toEqual([
      { tick: 0, cents: 100 },
      { tick: tickOf(240), cents: -200 },
      { tick: tickOf(480), cents: 0 },
    ]);
    expect(pitch?.mode1).toEqual([]);
    expect(pitch?.malformed).toBe(0);
  });

  it('PBS 兼容逗号分隔、缺省高度为 0', () => {
    expect(readUstPitch({ pbs: '0,10' }, MS_PER_TICK)?.mode2).toEqual([{ tick: 0, cents: 100 }]);
    expect(readUstPitch({ pbs: '-25' }, MS_PER_TICK)?.mode2).toEqual([
      { tick: tickOf(-25), cents: 0 },
    ]);
  });

  it('PBY/PBW 忽略尾部空项、中间空项按 0', () => {
    const pitch = readUstPitch({ pbs: '0', pbw: '100,100,', pby: '-10,' }, MS_PER_TICK);
    expect(pitch?.mode2).toHaveLength(3);
    expect(pitch?.mode2[1]?.cents).toBe(-100);
    expect(pitch?.mode2[2]?.cents).toBe(0);

    const middle = readUstPitch({ pbs: '0', pbw: '100,100,100', pby: '-10,,5' }, MS_PER_TICK);
    expect(middle?.mode2.map((point) => point.cents)).toEqual([0, -100, 0, 50]);
  });

  it('Mode 1：PitchBend 音分、固定 5 tick 步进、PBStart 毫秒偏移', () => {
    const pitch = readUstPitch(
      { pitchBend: '0,-100,-200', pbStart: '10.416666666666666' },
      MS_PER_TICK,
    );
    expect(pitch?.mode1.map((point) => Math.round(point.tick))).toEqual([10, 15, 20]);
    expect(pitch?.mode1.map((point) => point.cents)).toEqual([0, -100, -200]);
    expect(pitch?.mode2).toEqual([]);
  });

  it('Mode 1 三种键名共用一套逻辑，优先 PitchBend', () => {
    expect(readUstPitch({ pitches: '0,-50' }, MS_PER_TICK)?.mode1).toHaveLength(2);
    expect(readUstPitch({ piches: '0,-50' }, MS_PER_TICK)?.mode1).toHaveLength(2);
    const both = readUstPitch({ pitchBend: '0', pitches: '0,-50' }, MS_PER_TICK);
    expect(both?.mode1).toHaveLength(1);
  });

  it('非法值被丢弃并计数，超长数组截断到上限', () => {
    const pitch = readUstPitch({ pbs: '0', pbw: 'abc,100', pby: '-10' }, MS_PER_TICK);
    expect(pitch?.malformed).toBe(1);
    expect(pitch?.mode2).toHaveLength(2);

    const huge = Array.from({ length: MAX_UST_PITCH_VALUES + 10 }, () => '1').join(',');
    const capped = readUstPitch({ pitchBend: huge }, MS_PER_TICK);
    expect(capped?.mode1).toHaveLength(MAX_UST_PITCH_VALUES);
    expect(capped?.malformed).toBe(10);
  });
});

describe('UST 音高曲线构建', () => {
  it('Mode 2 优先，换算 progress 与半音并补齐端点', () => {
    const result = buildUstPitchCurve(
      data(
        [],
        [
          { tick: 0, cents: 100 },
          { tick: 230.4, cents: -200 },
          { tick: 460.8, cents: 0 },
        ],
      ),
      480,
    );
    expect(result).toEqual({
      kind: 'curve',
      curve: [
        [0, 1],
        [0.48, -2],
        [0.96, 0],
        [1, 0],
      ],
      source: 'mode2',
      simplified: false,
      clamped: false,
    });
  });

  it('Mode 2 跨度超过时长 1.5 倍时回退 Mode 1', () => {
    const result = buildUstPitchCurve(
      data(
        [
          { tick: 0, cents: 0 },
          { tick: 5, cents: -100 },
        ],
        [
          { tick: 0, cents: 0 },
          { tick: 900, cents: -500 },
        ],
      ),
      240,
    );
    expect(result.kind).toBe('curve');
    if (result.kind !== 'curve') return;
    expect(result.source).toBe('mode1');
    expect(result.curve).toEqual([
      [0, 0],
      [0.021, -1],
      [1, -1],
    ]);
  });

  it('Mode 2 平直时继续尝试 Mode 1', () => {
    const result = buildUstPitchCurve(
      data(
        [
          { tick: 0, cents: 0 },
          { tick: 5, cents: -200 },
        ],
        [
          { tick: 0, cents: 0 },
          { tick: 200, cents: 0 },
        ],
      ),
      480,
    );
    expect(result.kind).toBe('curve');
    if (result.kind !== 'curve') return;
    expect(result.source).toBe('mode1');
    expect(result.curve).toEqual([
      [0, 0],
      [0.01, -2],
      [1, -2],
    ]);
  });

  it('没有 Mode 1 时越界点折叠到 progress=1，保留最后一个', () => {
    const result = buildUstPitchCurve(
      data(
        [],
        [
          { tick: 0, cents: 0 },
          { tick: 900, cents: -100 },
          { tick: 1200, cents: -300 },
        ],
      ),
      240,
    );
    expect(result.kind).toBe('curve');
    if (result.kind !== 'curve') return;
    expect(result.curve.at(-1)).toEqual([1, -3]);
  });

  it('负起点（PBS<0）折叠到 progress=0，同一 progress 只保留最后一个', () => {
    const result = buildUstPitchCurve(
      data(
        [],
        [
          { tick: -100, cents: 300 },
          { tick: -10, cents: 100 },
          { tick: 400, cents: 0 },
        ],
      ),
      480,
    );
    expect(result.kind).toBe('curve');
    if (result.kind !== 'curve') return;
    expect(result.curve[0]).toEqual([0, 1]);
  });

  it('平直曲线（|偏移| < 5 音分）不写曲线', () => {
    expect(
      buildUstPitchCurve(
        data(
          [],
          [
            { tick: 0, cents: 0 },
            { tick: 240, cents: 2 },
          ],
        ),
        480,
      ).kind,
    ).toBe('flat');
  });

  it('点数不足或时长非法时不可用', () => {
    expect(buildUstPitchCurve(data([{ tick: 0, cents: 0 }], []), 480).kind).toBe('unusable');
    expect(buildUstPitchCurve(data([], []), 480).kind).toBe('unusable');
    expect(
      buildUstPitchCurve(
        data(
          [],
          [
            { tick: 0, cents: 0 },
            { tick: 100, cents: -100 },
          ],
        ),
        0,
      ).kind,
    ).toBe('unusable');
  });

  it('超过 ±24 半音的控制点被钳制', () => {
    const result = buildUstPitchCurve(
      data([
        { tick: 0, cents: 3000 },
        { tick: 5, cents: -3000 },
      ]),
      480,
    );
    expect(result.kind).toBe('curve');
    if (result.kind !== 'curve') return;
    expect(result.clamped).toBe(true);
    expect(result.curve[0]).toEqual([0, 24]);
    expect(result.curve[1]).toEqual([0.01, -24]);
  });

  it('超过 32 点时简化并保留端点', () => {
    const points: UstPitchPoint[] = Array.from({ length: 200 }, (_, index) => ({
      tick: index * 5,
      cents: Math.round(Math.sin(index / 6) * 300),
    }));
    const result = buildUstPitchCurve(data(points), 200 * 5);
    expect(result.kind).toBe('curve');
    if (result.kind !== 'curve') return;
    expect(result.simplified).toBe(true);
    expect(result.curve.length).toBeLessThanOrEqual(32);
    expect(result.curve[0]?.[0]).toBe(0);
    expect(result.curve.at(-1)).toEqual([1, result.curve.at(-1)?.[1]]);
  });
});
