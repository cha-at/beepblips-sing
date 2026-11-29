import { describe, expect, it } from 'vitest';
import {
  IDLE,
  cancelInteraction,
  marqueeIds,
  onDoubleClick,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onRulerPointerDown,
  type DragState,
  type InteractionEnv,
  type PointerInput,
} from '../../src/domain/roll/interaction';
import { noteRect, type RollViewport } from '../../src/domain/roll/geometry';
import { makeNote } from '../fixtures/projects';

const viewport: RollViewport = {
  scrollTick: 0,
  topMidi: 84,
  pxPerBeat: 96,
  rowHeight: 18,
  width: 960,
  height: 540,
};

function env(
  notes = [makeNote({ id: 'a', start: 0, length: 480, midi: 60 })],
  selection: string[] = [],
): InteractionEnv {
  return { notes, viewport, selection, snap: 480 };
}

function inputAt(
  note: { start: number; length: number; midi: number },
  offsetX = 20,
): PointerInput {
  const rect = noteRect({ ...note, id: 'x', lyric: 'a', velocity: 1 }, viewport);
  const x = rect.x + offsetX;
  const y = rect.y + 4;
  return {
    x,
    y,
    tick: x / (viewport.pxPerBeat / 480),
    midi: note.midi,
    shiftKey: false,
    altKey: false,
    button: 0,
  };
}

describe('卷帘指针交互', () => {
  it('点击音符选出它，抬起不产生事务', () => {
    const note = makeNote({ id: 'a', start: 0, length: 480, midi: 60 });
    const down = onPointerDown(inputAt(note), env([note]));
    expect(down.actions).toEqual([{ type: 'select', ids: ['a'] }]);
    expect(down.state.kind).toBe('move');

    const up = onPointerUp(inputAt(note), env([note], ['a']), down.state);
    expect(up.actions).toEqual([]);
    expect(up.state).toEqual(IDLE);
  });

  it('Shift 点击追加/取消选择', () => {
    const a = makeNote({ id: 'a', start: 0, length: 480, midi: 60 });
    const b = makeNote({ id: 'b', start: 480, length: 480, midi: 62 });
    const append = onPointerDown({ ...inputAt(b), shiftKey: true }, env([a, b], ['a']));
    expect(append.actions).toEqual([{ type: 'select', ids: ['a', 'b'] }]);

    const remove = onPointerDown({ ...inputAt(a), shiftKey: true }, env([a, b], ['a', 'b']));
    expect(remove.actions).toEqual([{ type: 'select', ids: ['b'] }]);
  });

  it('拖拽音符：开始事务 → 变更 → 提交', () => {
    const note = makeNote({ id: 'a', start: 0, length: 480, midi: 60 });
    const environment = env([note]);
    const down = onPointerDown(inputAt(note), environment);
    const moved = onPointerMove(
      { ...inputAt(note, 120), tick: 600, midi: 62 },
      environment,
      down.state,
    );

    expect(moved.actions[0]).toEqual({ type: 'beginTransaction', label: '移动音符' });
    const change = moved.actions.find((action) => action.type === 'changeNotes');
    expect(change).toMatchObject({
      type: 'changeNotes',
      changes: [{ id: 'a', start: 480, midi: 62 }],
    });

    const up = onPointerUp(inputAt(note), environment, moved.state);
    expect(up.actions).toEqual([{ type: 'commitTransaction' }]);
    expect(up.state).toEqual(IDLE);
  });

  it('拖拽不会与其他音符重叠（钳制后停在邻居前）', () => {
    const a = makeNote({ id: 'a', start: 0, length: 480, midi: 60 });
    const b = makeNote({ id: 'b', start: 1440, length: 480, midi: 60 });
    const environment = env([a, b]);
    const down = onPointerDown(inputAt(a), environment);
    const moved = onPointerMove({ ...inputAt(a), tick: 1560, midi: 60 }, environment, down.state);
    const change = moved.actions.find((action) => action.type === 'changeNotes');
    // 再往右就会压到 b（1440 起），因此最多停在 960
    expect(change).toMatchObject({ changes: [{ id: 'a', start: 960 }] });
  });

  it('拖拽右边缘缩放，并只开启一次事务', () => {
    const note = makeNote({ id: 'a', start: 0, length: 480, midi: 60 });
    const environment = env([note]);
    const down = onPointerDown({ ...inputAt(note, 95), tick: 470 }, environment);
    expect(down.state.kind).toBe('resize');

    const first = onPointerMove({ ...inputAt(note), tick: 960 }, environment, down.state);
    expect(first.actions[0]).toEqual({ type: 'beginTransaction', label: '缩放音符（右）' });
    const state = first.state as Extract<DragState, { kind: 'resize' }>;
    expect(state.started).toBe(true);

    const second = onPointerMove({ ...inputAt(note), tick: 960 }, environment, state);
    expect(second.actions.some((action) => action.type === 'beginTransaction')).toBe(false);
    expect(second.actions.find((action) => action.type === 'changeNotes')).toMatchObject({
      changes: [{ id: 'a', length: 960 }],
    });
  });

  it('空白框选：按下清空选择，抬起选中相交音符', () => {
    const a = makeNote({ id: 'a', start: 0, length: 480, midi: 60 });
    const b = makeNote({ id: 'b', start: 960, length: 480, midi: 64 });
    const environment = env([a, b]);
    const emptyPoint: PointerInput = {
      x: 20,
      y: (84 - 66) * 18 + 4,
      tick: 100,
      midi: 66,
      shiftKey: false,
      altKey: false,
      button: 0,
    };
    const down = onPointerDown(emptyPoint, environment);
    expect(down.actions).toEqual([{ type: 'select', ids: [] }]);
    expect(down.state.kind).toBe('marquee');

    const moved = onPointerMove({ ...emptyPoint, tick: 1200, midi: 58 }, environment, down.state);
    if (moved.state.kind !== 'marquee') throw new Error('state');
    expect(marqueeIds(moved.state, environment.notes).sort()).toEqual(['a', 'b']);

    const up = onPointerUp({ ...emptyPoint, tick: 1200, midi: 58 }, environment, moved.state);
    expect(up.actions).toEqual([{ type: 'select', ids: ['a', 'b'] }]);
  });

  it('中键拖拽平移视口', () => {
    const note = makeNote({ id: 'a' });
    const environment = env([note]);
    const down = onPointerDown({ ...inputAt(note), button: 1 }, environment);
    expect(down.state.kind).toBe('pan');
    const moved = onPointerMove({ ...inputAt(note), x: 0, y: 100 }, environment, down.state);
    const action = moved.actions[0];
    expect(action?.type).toBe('setViewport');
    if (action?.type === 'setViewport') {
      expect(action.viewport.scrollTick).toBeGreaterThan(0);
      // y 从 436 拖到 100：-336 / 18 ≈ -19 行
      expect(action.viewport.topMidi).toBe(65);
    }
  });

  it('双击空白创建音符，双击音符进入歌词编辑', () => {
    const a = makeNote({ id: 'a', start: 0, length: 480, midi: 60 });
    const environment = env([a]);
    const created = onDoubleClick({ ...inputAt(a, 200), tick: 960, midi: 62 }, environment);
    expect(created).toMatchObject({
      kind: 'create',
      note: { id: 'n-1', start: 960, length: 480, midi: 60, lyric: 'a', velocity: 1 },
    });

    const edit = onDoubleClick(inputAt(a), environment);
    expect(edit).toEqual({ kind: 'edit-lyric', id: 'a' });
  });

  it('标尺：点击定位播放头，Alt 拖拽设置循环', () => {
    const environment = env();
    const click = onRulerPointerDown(
      { x: 100, y: 4, tick: 500, midi: 0, shiftKey: false, altKey: false, button: 0 },
      environment,
    );
    expect(click.actions).toEqual([{ type: 'setPlayhead', tick: 480 }]);
    expect(click.state.kind).toBe('playhead');

    const loopDown = onRulerPointerDown(
      { x: 100, y: 4, tick: 480, midi: 0, shiftKey: false, altKey: true, button: 0 },
      environment,
    );
    expect(loopDown.state.kind).toBe('loop');
    const loopMove = onPointerMove(
      { x: 300, y: 4, tick: 1440, midi: 0, shiftKey: false, altKey: true, button: 0 },
      environment,
      loopDown.state,
    );
    const loopUp = onPointerUp(
      { x: 300, y: 4, tick: 1440, midi: 0, shiftKey: false, altKey: true, button: 0 },
      environment,
      loopMove.state,
    );
    expect(loopUp.actions).toEqual([{ type: 'setLoop', loop: { startTick: 480, endTick: 1440 } }]);
  });

  it('Esc 取消移动会回滚事务', () => {
    const note = makeNote({ id: 'a', start: 0, length: 480, midi: 60 });
    const down = onPointerDown(inputAt(note), env([note]));
    expect(cancelInteraction(down.state)).toEqual([{ type: 'cancelTransaction' }]);
    expect(cancelInteraction(IDLE)).toEqual([]);
  });
});
