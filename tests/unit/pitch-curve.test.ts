import { describe, expect, it } from 'vitest';
import {
  MAX_CURVE_POINTS,
  addCurvePoint,
  curvePointsEqual,
  curveToPlan,
  isValidCurve,
  moveCurvePoint,
  normalizeCurve,
  removeCurvePoint,
  roundTo,
  sampleCurve,
  validateCurve,
  type CurvePoint,
} from '../../src/domain/pitch/curve';

describe('音高曲线模型', () => {
  it('校验形状、范围、顺序与点数', () => {
    expect(
      validateCurve([
        [0, 0],
        [1, 0],
      ]),
    ).toBeNull();
    expect(validateCurve('x')?.code).toBe('CURVE_SHAPE');
    expect(validateCurve([[0, 0]])?.code).toBe('CURVE_COUNT');
    expect(
      validateCurve(Array.from({ length: MAX_CURVE_POINTS + 1 }, (_, index) => [index / 33, 0]))
        ?.code,
    ).toBe('CURVE_COUNT');
    expect(
      validateCurve([
        [0, 0],
        [1.2, 0],
      ])?.code,
    ).toBe('CURVE_RANGE');
    expect(
      validateCurve([
        [0, 0],
        [1, 40],
      ])?.code,
    ).toBe('CURVE_RANGE');
    expect(
      validateCurve([
        [0, 0],
        [0.5, 0],
        [0.5, 1],
        [1, 0],
      ])?.code,
    ).toBe('CURVE_ORDER');
    expect(
      validateCurve([
        [0, Number.NaN],
        [1, 0],
      ])?.code,
    ).toBe('CURVE_SHAPE');
    expect(
      isValidCurve([
        [0, 0],
        [1, 0],
      ]),
    ).toBe(true);
  });

  it('规范化补齐 0/1 端点；已规范时保持引用', () => {
    const partial: CurvePoint[] = [
      [0.25, 2],
      [0.5, 1],
    ];
    expect(normalizeCurve(partial)).toEqual([
      [0, 2],
      [0.25, 2],
      [0.5, 1],
      [1, 1],
    ]);

    const canonical: CurvePoint[] = [
      [0, 0],
      [1, 0],
    ];
    expect(normalizeCurve(canonical)).toBe(canonical);
    expect(normalizeCurve([])).toEqual([]);
  });

  it('线性取样、边界与非法输入', () => {
    const points: CurvePoint[] = [
      [0, 0],
      [0.5, 4],
      [1, 0],
    ];
    expect(sampleCurve(points, 0)).toBe(0);
    expect(sampleCurve(points, 0.25)).toBe(2);
    expect(sampleCurve(points, 0.5)).toBe(4);
    expect(sampleCurve(points, 0.75)).toBe(2);
    expect(sampleCurve(points, 2)).toBe(0);
    expect(sampleCurve(points, Number.NaN)).toBe(0);
    expect(sampleCurve([], 0.5)).toBe(0);
  });

  it('加点：去重、上限与排序', () => {
    const base: CurvePoint[] = [
      [0, 0],
      [1, 0],
    ];
    expect(addCurvePoint(base, 0.5, 1)).toEqual([
      [0, 0],
      [0.5, 1],
      [1, 0],
    ]);
    expect(addCurvePoint(base, 0.001, 1)).toBeNull();
    expect(addCurvePoint(base, 50, 1)).toBeNull();
  });

  it('移动点：端点固定 progress，中间点夹在邻居之间', () => {
    const base: CurvePoint[] = [
      [0, 0],
      [0.5, 0],
      [1, 0],
    ];
    const movedStart = moveCurvePoint(base, 0, 0.8, 3);
    expect(movedStart[0]).toEqual([0, 3]);
    const movedEnd = moveCurvePoint(base, 2, 0.2, -3);
    expect(movedEnd[2]).toEqual([1, -3]);
    const movedMiddle = moveCurvePoint(base, 1, 0.99, 12);
    expect(movedMiddle[1]?.[0]).toBeLessThan(1);
    expect(movedMiddle[1]?.[1]).toBe(12);
  });

  it('删点：端点不可删、至少保留两点', () => {
    const base: CurvePoint[] = [
      [0, 0],
      [0.5, 1],
      [1, 0],
    ];
    expect(removeCurvePoint(base, 1)).toEqual([
      [0, 0],
      [1, 0],
    ]);
    expect(removeCurvePoint(base, 0)).toBeNull();
    expect(
      removeCurvePoint(
        [
          [0, 0],
          [1, 0],
        ],
        1,
      ),
    ).toBeNull();
  });

  it('转成 Plan 曲线时叠加 register 基准', () => {
    expect(
      curveToPlan(
        [
          [0, 0],
          [0.5, 2],
          [1, -1],
        ],
        60 - 74,
      ),
    ).toEqual([
      [0, -14],
      [0.5, -12],
      [1, -15],
    ]);
  });

  it('曲线深度相等比较', () => {
    expect(
      curvePointsEqual(
        [
          [0, 0],
          [1, 0],
        ],
        [
          [0, 0],
          [1, 0],
        ],
      ),
    ).toBe(true);
    expect(curvePointsEqual(undefined, [])).toBe(false);
    expect(
      curvePointsEqual(
        [
          [0, 0],
          [1, 0],
        ],
        [
          [0, 0],
          [1, 1],
        ],
      ),
    ).toBe(false);
    expect(roundTo(1.2345, 2)).toBe(1.23);
  });
});
