import { describe, expect, it } from 'vitest';
import {
  curvePointPosition,
  hitCurveBand,
  hitCurvePoint,
  progressAtX,
  semitonesAtY,
} from '../../src/domain/roll/curveHit';
import {
  cancelInteraction,
  onDoubleClick,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  type InteractionEnv,
  type PointerInput,
} from '../../src/domain/roll/interaction';
import { xToTick, yToMidi, type RollViewport } from '../../src/domain/roll/geometry';
import { PPQ } from '../../src/domain/project/types';
import { makeNote } from '../fixtures/projects';

const viewport: RollViewport = {
  scrollTick: 0,
  topMidi: 84,
  pxPerBeat: 96,
  rowHeight: 18,
  width: 800,
  height: 360,
};

const note = makeNote({
  id: 'a',
  start: 0,
  length: 480,
  midi: 60,
  pitchCurve: [
    [0, 0],
    [1, 0],
  ],
});

const env: InteractionEnv = {
  notes: [note],
  viewport,
  selection: ['a'],
  snap: 480,
  curveMode: true,
};

function input(x: number, y: number, extra: Partial<PointerInput> = {}): PointerInput {
  return {
    x,
    y,
    tick: xToTick(x, viewport, PPQ),
    midi: yToMidi(y, viewport),
    shiftKey: false,
    altKey: false,
    button: 0,
    ...extra,
  };
}

describe('卷帘音高曲线几何', () => {
  it('控制点坐标与命中', () => {
    expect(curvePointPosition(note, 0, viewport)).toEqual({ x: 0, y: 441 });
    expect(curvePointPosition(note, 1, viewport)).toEqual({ x: 96, y: 441 });
    expect(hitCurvePoint({ x: 2, y: 441 }, note, viewport)).toBe(0);
    expect(hitCurvePoint({ x: 94, y: 441 }, note, viewport)).toBe(1);
    expect(hitCurvePoint({ x: 48, y: 441 }, note, viewport)).toBeNull();
  });

  it('坐标换算与参考带', () => {
    expect(semitonesAtY(note, 441 - 18, viewport)).toBe(1);
    expect(progressAtX(note, 48, viewport)).toBe(0.5);
    const band = hitCurveBand({ x: 48, y: 441 }, note, viewport);
    expect(band?.progress).toBe(0.5);
    expect(band?.semitones).toBe(0);
    expect(hitCurveBand({ x: 200, y: 441 }, note, viewport)).toBeNull();
  });

  it('没有曲线时使用隐式平直两点', () => {
    const plain = makeNote({ id: 'b', midi: 60 });
    expect(curvePointPosition(plain, 0, viewport)?.y).toBe(441);
    expect(curvePointPosition(plain, 1, viewport)?.x).toBe(96);
  });
});

describe('卷帘音高曲线交互', () => {
  it('拖动控制点：开始事务、更新曲线、抬起提交', () => {
    const down = onPointerDown(input(1, 441), env);
    expect(down.state.kind).toBe('curve');
    if (down.state.kind !== 'curve') return;
    expect(down.state.index).toBe(0);

    const move = onPointerMove(input(1, 423), env, down.state);
    expect(move.actions.map((action) => action.type)).toEqual(['beginTransaction', 'changeNotes']);
    const change = move.actions.find((action) => action.type === 'changeNotes');
    if (change?.type === 'changeNotes') {
      expect(change.changes[0]?.pitchCurve).toEqual([
        [0, 1],
        [1, 0],
      ]);
    }

    const up = onPointerUp(input(1, 423), env, move.state);
    expect(up.actions.map((action) => action.type)).toEqual(['commitTransaction']);
  });

  it('双击空白参考带加点，双击控制点删点', () => {
    const added = onDoubleClick(input(48, 441), env);
    expect(added?.kind).toBe('curve-change');
    if (added?.kind === 'curve-change') {
      expect(added.changes[0]?.pitchCurve).toEqual([
        [0, 0],
        [0.5, 0],
        [1, 0],
      ]);
    }

    const withMid = {
      ...note,
      pitchCurve: [
        [0, 0],
        [0.5, 0],
        [1, 0],
      ] as Array<[number, number]>,
    };
    const removed = onDoubleClick(input(48, 441), { ...env, notes: [withMid] });
    expect(removed?.kind).toBe('curve-change');
    if (removed?.kind === 'curve-change') {
      expect(removed.changes[0]?.pitchCurve).toEqual([
        [0, 0],
        [1, 0],
      ]);
    }

    expect(onDoubleClick(input(0, 441), env)).toBeNull();
  });

  it('曲线模式关闭时双击音符仍是编辑歌词', () => {
    const result = onDoubleClick(input(48, 441), { ...env, curveMode: false });
    expect(result?.kind).toBe('edit-lyric');
  });

  it('多选时曲线只读：双击不修改曲线，拖拽仍是普通音符交互', () => {
    const second = makeNote({ id: 'b', start: 480, length: 480, midi: 62 });
    const multi: InteractionEnv = { ...env, notes: [note, second], selection: ['a', 'b'] };

    // 双击参考带不再加点，而是编辑歌词（普通交互）
    const doubleClick = onDoubleClick(input(48, 441), multi);
    expect(doubleClick?.kind).toBe('edit-lyric');

    // 按在控制点上也不是曲线拖拽
    const down = onPointerDown(input(1, 441), multi);
    expect(down.state.kind).not.toBe('curve');
  });

  it('取消拖拽产生 cancelTransaction', () => {
    const down = onPointerDown(input(1, 441), env);
    const move = onPointerMove(input(1, 423), env, down.state);
    expect(cancelInteraction(move.state)).toEqual([{ type: 'cancelTransaction' }]);
  });
});
