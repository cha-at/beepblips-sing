import type { Note } from '../project/types';
import { PPQ } from '../project/types';
import { addCurvePoint, moveCurvePoint, removeCurvePoint } from '../pitch/curve';
import {
  curvePointsForNote,
  hitCurveBand,
  hitCurvePoint,
  progressAtX,
  semitonesAtY,
} from './curveHit';
import {
  clampMidi,
  clampMove,
  clampResize,
  createLength,
  DEFAULT_SNAP_TICKS,
  hitTest,
  snapTick,
  xToTick,
  yToMidi,
  type Hit,
  type RollViewport,
} from './geometry';
import { verticalRange } from './scroll';

export interface PointerInput {
  /** 画布内 CSS 像素坐标。 */
  x: number;
  y: number;
  tick: number;
  midi: number;
  shiftKey: boolean;
  altKey: boolean;
  button: number;
}

export interface InteractionEnv {
  notes: readonly Note[];
  viewport: RollViewport;
  selection: readonly string[];
  snap?: number;
  ppq?: number;
  /** 音高曲线编辑模式；仅当 selection 恰好一个音符时生效。 */
  curveMode?: boolean;
}

export type RollAction =
  | { type: 'select'; ids: string[] }
  | { type: 'beginTransaction'; label: string }
  | { type: 'commitTransaction' }
  | { type: 'cancelTransaction' }
  | { type: 'changeNotes'; label: string; changes: Array<Pick<Note, 'id'> & Partial<Note>> }
  | { type: 'createNote'; note: Note }
  | { type: 'setPlayhead'; tick: number }
  | { type: 'setLoop'; loop: { startTick: number; endTick: number } | null }
  | {
      type: 'setViewport';
      viewport: { scrollTick?: number; topMidi?: number; pxPerBeat?: number; rowHeight?: number };
    };

export type DragState =
  | { kind: 'idle' }
  | {
      kind: 'marquee';
      anchorTick: number;
      anchorMidi: number;
      currentTick: number;
      currentMidi: number;
      add: boolean;
    }
  | {
      kind: 'move';
      ids: string[];
      originTick: number;
      originMidi: number;
      base: Note[];
      moved: boolean;
    }
  | { kind: 'resize'; id: string; edge: 'left' | 'right'; base: Note; started: boolean }
  | {
      kind: 'curve';
      noteId: string;
      index: number;
      base: Note;
      started: boolean;
    }
  | {
      kind: 'pan';
      originX: number;
      originY: number;
      originScrollTick: number;
      originTopMidi: number;
    }
  | { kind: 'playhead' }
  | { kind: 'loop'; anchorTick: number; currentTick: number };

export const IDLE: DragState = { kind: 'idle' };

function snapOf(env: InteractionEnv): number {
  return env.snap ?? DEFAULT_SNAP_TICKS;
}

function hitAt(input: PointerInput, env: InteractionEnv): Hit {
  return hitTest({ x: input.x, y: input.y }, env.notes, env.viewport, {
    ppq: env.ppq ?? PPQ,
    snap: snapOf(env),
    selection: env.selection,
  });
}

/** 曲线模式下当前可编辑的音符（必须恰好选中一个）。 */
function curveTarget(env: InteractionEnv): Note | null {
  if (!env.curveMode || env.selection.length !== 1) return null;
  const id = env.selection[0];
  return env.notes.find((note) => note.id === id) ?? null;
}

/** 空白拖拽框选范围（吸附到网格）。 */
export function marqueeIds(
  state: Extract<DragState, { kind: 'marquee' }>,
  notes: readonly Note[],
): string[] {
  const left = Math.min(state.anchorTick, state.currentTick);
  const right = Math.max(state.anchorTick, state.currentTick);
  const low = Math.min(state.anchorMidi, state.currentMidi);
  const high = Math.max(state.anchorMidi, state.currentMidi);
  return notes
    .filter((note) => {
      const end = note.start + note.length;
      return end > left && note.start < right && note.midi >= low && note.midi <= high;
    })
    .map((note) => note.id);
}

/**
 * 指针按下：空白 → 框选；音符 body → 移动；左右边缘 → 缩放；
 * 中键或空格 → 平移。移动/缩放立即开启事务，抬起时提交。
 */
export function onPointerDown(
  input: PointerInput,
  env: InteractionEnv,
): { state: DragState; actions: RollAction[] } {
  const actions: RollAction[] = [];
  const snap = snapOf(env);

  if (input.button === 1) {
    return {
      state: {
        kind: 'pan',
        originX: input.x,
        originY: input.y,
        originScrollTick: env.viewport.scrollTick,
        originTopMidi: env.viewport.topMidi,
      },
      actions,
    };
  }
  if (input.button !== 0) return { state: IDLE, actions };

  // 曲线模式：先命中控制点，命中则进入曲线拖拽（不改变选择）。
  const curveNote = curveTarget(env);
  if (curveNote) {
    const index = hitCurvePoint(input, curveNote, env.viewport, env.ppq ?? PPQ);
    if (index !== null) {
      return {
        state: { kind: 'curve', noteId: curveNote.id, index, base: curveNote, started: false },
        actions,
      };
    }
  }

  const hit = hitAt(input, env);

  if (hit.kind === 'note') {
    const note = env.notes.find((candidate) => candidate.id === hit.id);
    if (!note) return { state: IDLE, actions };

    const alreadySelected = env.selection.includes(note.id);
    if (input.shiftKey) {
      const ids = alreadySelected
        ? env.selection.filter((id) => id !== note.id)
        : [...env.selection, note.id];
      actions.push({ type: 'select', ids });
    } else if (!alreadySelected) {
      actions.push({ type: 'select', ids: [note.id] });
    }

    const nextSelection = input.shiftKey
      ? alreadySelected
        ? env.selection.filter((id) => id !== note.id)
        : [...env.selection, note.id]
      : alreadySelected
        ? [...env.selection]
        : [note.id];

    if (hit.zone === 'body') {
      const base = env.notes
        .filter((candidate) => nextSelection.includes(candidate.id))
        .map((candidate) => ({ ...candidate }));
      return {
        state: {
          kind: 'move',
          ids: nextSelection,
          originTick: snapTick(input.tick, snap),
          originMidi: clampMidi(input.midi),
          base,
          moved: false,
        },
        actions,
      };
    }

    return {
      state: {
        kind: 'resize',
        id: note.id,
        edge: hit.zone === 'left' ? 'left' : 'right',
        base: note,
        started: false,
      },
      actions,
    };
  }

  if (hit.kind === 'empty') {
    return {
      state: {
        kind: 'marquee',
        anchorTick: hit.tick,
        anchorMidi: hit.midi,
        currentTick: hit.tick,
        currentMidi: hit.midi,
        add: input.shiftKey,
      },
      actions: input.shiftKey ? [] : [{ type: 'select', ids: [] }],
    };
  }

  return { state: IDLE, actions };
}

/** 指针移动：产出实时更新（移动/缩放），框选只更新预览。 */
export function onPointerMove(
  input: PointerInput,
  env: InteractionEnv,
  state: DragState,
): { state: DragState; actions: RollAction[] } {
  const actions: RollAction[] = [];
  const snap = snapOf(env);
  const ppq = env.ppq ?? PPQ;

  switch (state.kind) {
    case 'pan': {
      const deltaTicks = Math.round((state.originX - input.x) / (env.viewport.pxPerBeat / ppq));
      const deltaMidi = Math.round((input.y - state.originY) / env.viewport.rowHeight);
      const { minTopMidi, maxTopMidi } = verticalRange(env.viewport);
      actions.push({
        type: 'setViewport',
        viewport: {
          scrollTick: Math.max(0, state.originScrollTick + deltaTicks),
          topMidi: Math.min(
            maxTopMidi,
            Math.max(Math.ceil(minTopMidi), state.originTopMidi + deltaMidi),
          ),
        },
      });
      return { state, actions };
    }
    case 'marquee': {
      return {
        state: {
          ...state,
          currentTick: snapTick(input.tick, snap),
          currentMidi: clampMidi(input.midi),
        },
        actions,
      };
    }
    case 'move': {
      if (!state.moved) actions.push({ type: 'beginTransaction', label: '移动音符' });
      const deltaTicks = snapTick(input.tick, snap) - state.originTick;
      const deltaMidi = clampMidi(input.midi) - state.originMidi;
      // 参与钳制的是"被拖动音符的起始位置 + 未被拖动的音符"，避免把已移动的实时位置再平移一次。
      const stationary = env.notes.filter((note) => !state.ids.includes(note.id));
      const clamped = clampMove(
        [...state.base, ...stationary],
        new Set(state.ids),
        deltaTicks,
        deltaMidi,
      );
      const changes = state.base.map((note) => ({
        id: note.id,
        start: Math.max(0, note.start + clamped.deltaTicks),
        midi: clampMidi(note.midi + clamped.deltaMidi),
      }));
      if (clamped.deltaTicks !== 0 || clamped.deltaMidi !== 0) {
        actions.push({ type: 'changeNotes', label: '移动音符', changes });
      }
      return { state: { ...state, moved: true }, actions };
    }
    case 'resize': {
      const target =
        state.edge === 'left' ? state.base.start : state.base.start + state.base.length;
      if (Math.abs(input.tick - target) < 0.5) return { state, actions };
      if (!state.started) {
        actions.push({
          type: 'beginTransaction',
          label: state.edge === 'left' ? '缩放音符（左）' : '缩放音符（右）',
        });
      }
      const resized = clampResize(env.notes, state.base, state.edge, input.tick, snap);
      actions.push({
        type: 'changeNotes',
        label: '缩放音符',
        changes: [{ id: state.base.id, start: resized.start, length: resized.length }],
      });
      return { state: { ...state, started: true }, actions };
    }
    case 'curve': {
      if (!state.started) actions.push({ type: 'beginTransaction', label: '编辑音高曲线' });
      const points = moveCurvePoint(
        curvePointsForNote(state.base),
        state.index,
        progressAtX(state.base, input.x, env.viewport, ppq),
        semitonesAtY(state.base, input.y, env.viewport),
      );
      actions.push({
        type: 'changeNotes',
        label: '编辑音高曲线',
        changes: [{ id: state.noteId, pitchCurve: points }],
      });
      return { state: { ...state, started: true }, actions };
    }
    case 'playhead': {
      actions.push({ type: 'setPlayhead', tick: snapTick(input.tick, snap) });
      return { state, actions };
    }
    case 'loop': {
      return {
        state: { ...state, currentTick: snapTick(input.tick, snap) },
        actions: [],
      };
    }
    default:
      return { state, actions };
  }
}

/** 指针抬起：提交事务、应用框选结果、写入循环区间。 */
export function onPointerUp(
  input: PointerInput,
  env: InteractionEnv,
  state: DragState,
): { state: DragState; actions: RollAction[] } {
  const actions: RollAction[] = [];
  switch (state.kind) {
    case 'move':
    case 'resize':
    case 'curve':
      if (state.kind === 'curve') {
        if (!state.started) return { state: IDLE, actions: [] };
        actions.push({ type: 'commitTransaction' });
        return { state: IDLE, actions };
      }
      if (state.kind === 'move' && !state.moved) {
        // 单击选中：不产生事务
        return { state: IDLE, actions: [] };
      }
      actions.push({ type: 'commitTransaction' });
      return { state: IDLE, actions };
    case 'marquee': {
      const ids = marqueeIds(state, env.notes);
      actions.push({
        type: 'select',
        ids: state.add ? [...new Set([...env.selection, ...ids])] : ids,
      });
      return { state: IDLE, actions };
    }
    case 'playhead':
      actions.push({ type: 'setPlayhead', tick: snapTick(input.tick, snapOf(env)) });
      return { state: IDLE, actions };
    case 'loop': {
      const startTick = Math.min(state.anchorTick, state.currentTick);
      const endTick = Math.max(state.anchorTick, state.currentTick);
      actions.push({ type: 'setLoop', loop: endTick > startTick ? { startTick, endTick } : null });
      return { state: IDLE, actions };
    }
    default:
      return { state: IDLE, actions };
  }
}

/** Esc/pointercancel：取消当前事务并回到 idle。 */
export function cancelInteraction(state: DragState): RollAction[] {
  if (state.kind === 'move' || state.kind === 'resize' || state.kind === 'curve') {
    return [{ type: 'cancelTransaction' }];
  }
  return [];
}

export type DoubleClickResult =
  | { kind: 'edit-lyric'; id: string }
  | { kind: 'create'; note: Note }
  | {
      kind: 'curve-change';
      label: string;
      changes: Array<Pick<Note, 'id'> & Partial<Note>>;
    };

/** 双击：曲线模式下优先增删控制点；否则歌词编辑/新建。 */
export function onDoubleClick(input: PointerInput, env: InteractionEnv): DoubleClickResult | null {
  const snap = snapOf(env);
  const hit = hitAt(input, env);
  const curveNote = curveTarget(env);

  if (curveNote) {
    const pointIndex = hitCurvePoint(input, curveNote, env.viewport, env.ppq ?? PPQ);
    if (pointIndex !== null) {
      const points = curvePointsForNote(curveNote);
      const next = removeCurvePoint(points, pointIndex);
      if (!next) return null;
      return {
        kind: 'curve-change',
        label: '删除音高控制点',
        changes: [{ id: curveNote.id, pitchCurve: next }],
      };
    }

    const band = hitCurveBand(input, curveNote, env.viewport, env.ppq ?? PPQ);
    const onSelectedNote = hit.kind === 'note' && hit.id === curveNote.id;
    if (band && (onSelectedNote || hit.kind === 'empty')) {
      const next = addCurvePoint(curvePointsForNote(curveNote), band.progress, band.semitones);
      if (!next) return null;
      return {
        kind: 'curve-change',
        label: '添加音高控制点',
        changes: [{ id: curveNote.id, pitchCurve: next }],
      };
    }
  }

  if (hit.kind === 'note') return { kind: 'edit-lyric', id: hit.id };
  if (hit.kind !== 'empty') return null;

  const start = hit.tick;
  const length = createLength(env.notes, start, snap, snap);
  const existingIds = new Set(env.notes.map((note) => note.id));
  let index = env.notes.length;
  let id = `n-${index}`;
  while (existingIds.has(id)) {
    index += 1;
    id = `n-${index}`;
  }
  return {
    kind: 'create',
    note: {
      id,
      start,
      length,
      midi: hit.midi,
      lyric: 'a',
      velocity: 1,
    },
  };
}

/** 标尺：按下即定位播放头；Alt+拖拽设置循环区间。 */
export function onRulerPointerDown(
  input: PointerInput,
  env: InteractionEnv,
): { state: DragState; actions: RollAction[] } {
  const snap = snapOf(env);
  const tick = snapTick(input.tick, snap);
  if (input.altKey) {
    return {
      state: { kind: 'loop', anchorTick: tick, currentTick: tick },
      actions: [],
    };
  }
  return { state: { kind: 'playhead' }, actions: [{ type: 'setPlayhead', tick }] };
}

/** 由画布坐标构造指针输入（供组件使用，便于测试）。 */
export function pointerInput(
  event: { clientX: number; clientY: number; shiftKey: boolean; altKey: boolean; button: number },
  rect: { left: number; top: number },
  viewport: RollViewport,
  ppq: number = PPQ,
): PointerInput {
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  return {
    x,
    y,
    tick: xToTick(x, viewport, ppq),
    midi: yToMidi(y, viewport),
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    button: event.button,
  };
}
