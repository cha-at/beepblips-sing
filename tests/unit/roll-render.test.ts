import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROLL_THEME,
  drawRoll,
  drawRuler,
  ensureTickVisible,
  visibleNotes,
} from '../../src/domain/roll/render';
import type { RollViewport } from '../../src/domain/roll/geometry';
import { makeNote, makeProject, sequenceNotes } from '../fixtures/projects';

interface Call {
  op: string;
  args: unknown[];
}

function fakeCtx(calls: Call[]) {
  const record =
    (op: string) =>
    (...args: unknown[]) => {
      calls.push({ op, args });
    };
  return {
    setTransform: record('setTransform'),
    clearRect: record('clearRect'),
    fillRect: record('fillRect'),
    strokeRect: record('strokeRect'),
    fillText: record('fillText'),
    beginPath: record('beginPath'),
    moveTo: record('moveTo'),
    lineTo: record('lineTo'),
    stroke: record('stroke'),
    setLineDash: record('setLineDash'),
    measureText: (text: string) => ({ width: text.length * 7 }),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: '',
  } as unknown as CanvasRenderingContext2D;
}

const viewport: RollViewport = {
  scrollTick: 0,
  topMidi: 84,
  pxPerBeat: 96,
  rowHeight: 18,
  width: 800,
  height: 360,
};

describe('卷帘渲染', () => {
  it('设置 DPR 变换并清屏', () => {
    const calls: Call[] = [];
    drawRoll({
      ctx: fakeCtx(calls),
      width: 800,
      height: 360,
      dpr: 2,
      viewport,
      project: makeProject(),
      selection: new Set(),
    });
    expect(calls[0]).toEqual({ op: 'setTransform', args: [2, 0, 0, 2, 0, 0] });
    expect(calls[1]?.op).toBe('clearRect');
  });

  it('只绘制可见音高行', () => {
    const calls: Call[] = [];
    const stats = drawRoll({
      ctx: fakeCtx(calls),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project: makeProject(),
      selection: new Set(),
    });
    // 360px / 18px = 20 行 + 1 行余量
    expect(stats.rowsDrawn).toBeLessThanOrEqual(22);
    expect(stats.rowsDrawn).toBeGreaterThan(15);
  });

  it('绘制音符矩形与歌词', () => {
    const calls: Call[] = [];
    const project = makeProject({
      notes: sequenceNotes([
        { id: 'a', start: 0, length: 480, midi: 72, lyric: 'か' },
        { id: 'b', start: 480, length: 480, midi: 74, lyric: 'き' },
      ]),
    });
    const stats = drawRoll({
      ctx: fakeCtx(calls),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project,
      selection: new Set(),
    });
    expect(stats.notesDrawn).toBe(2);
    const texts = calls.filter((call) => call.op === 'fillText').map((call) => call.args[0]);
    expect(texts).toEqual(['か', 'き']);
  });

  it('选中音符使用红色描边，问题音符有角标', () => {
    const calls: Call[] = [];
    const project = makeProject({ notes: sequenceNotes([{ id: 'a', midi: 72, lyric: 'か' }]) });
    drawRoll({
      ctx: fakeCtx(calls),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project,
      selection: new Set(['a']),
      warningNoteIds: new Set(['a']),
    });
    const stroked = calls.filter((call) => call.op === 'strokeRect');
    expect(stroked).toHaveLength(1);
    // 警告角标：3×4 的额外填充矩形
    const markers = calls.filter(
      (call) => call.op === 'fillRect' && call.args[2] === 3 && call.args[3] === 4,
    );
    expect(markers).toHaveLength(1);
  });

  it('静音音符使用更暗的填充', () => {
    const calls: Call[] = [];
    const project = makeProject({ notes: sequenceNotes([{ id: 'a', midi: 72, lyric: 'っ' }]) });
    const ctx = fakeCtx(calls);
    const fills: string[] = [];
    Object.defineProperty(ctx, 'fillStyle', {
      get: () => fills.at(-1) ?? '',
      set: (value: string) => fills.push(value),
    });
    drawRoll({
      ctx,
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project,
      selection: new Set(),
      silentNoteIds: new Set(['a']),
    });
    expect(fills).toContain(DEFAULT_ROLL_THEME.noteSilentFill);
  });

  it('播放头只在可见范围内绘制', () => {
    const inside: Call[] = [];
    const a = drawRoll({
      ctx: fakeCtx(inside),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project: makeProject(),
      selection: new Set(),
      playheadTick: 480,
    });
    expect(a.playheadDrawn).toBe(true);

    const outside: Call[] = [];
    const b = drawRoll({
      ctx: fakeCtx(outside),
      width: 800,
      height: 360,
      dpr: 1,
      viewport: { ...viewport, scrollTick: 9600 },
      project: makeProject(),
      selection: new Set(),
      playheadTick: 0,
    });
    expect(b.playheadDrawn).toBe(false);
  });

  it('歌词超宽时截断为省略号', () => {
    const calls: Call[] = [];
    const project = makeProject({
      notes: [makeProjectNote({ id: 'a', start: 0, length: 6, midi: 72, lyric: 'かきくけこ' })],
    });
    drawRoll({
      ctx: fakeCtx(calls),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project,
      selection: new Set(),
    });
    const text = calls.find((call) => call.op === 'fillText')?.args[0] as string | undefined;
    expect(text === undefined || text.endsWith('…')).toBe(true);
  });

  it('平滑滚动（topMidi 带小数）仍绘制黑键行', () => {
    const calls: Call[] = [];
    const styles: string[] = [];
    const ctx = fakeCtx(calls);
    let current = '';
    Object.defineProperty(ctx, 'fillStyle', {
      get: () => current,
      set: (value: string) => {
        current = value;
        styles.push(value);
      },
    });
    drawRoll({
      ctx,
      width: 800,
      height: 360,
      dpr: 1,
      viewport: { ...viewport, topMidi: 70.4 },
      project: makeProject(),
      selection: new Set(),
    });
    expect(styles).toContain(DEFAULT_ROLL_THEME.rowBlack);
    expect(styles).toContain(DEFAULT_ROLL_THEME.rowWhite);
  });

  it('循环区间：开启时压暗区间外，关闭时只画边界', () => {
    const loop = { startTick: 480, endTick: 1440 };
    const dimmedCalls: Call[] = [];
    const dimmed = drawRoll({
      ctx: fakeCtx(dimmedCalls),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project: makeProject(),
      selection: new Set(),
      loop,
      loopEnabled: true,
    });
    expect(dimmed.loopDrawn).toBe(true);
    // 压暗区域：整屏高、宽度大于网格线但小于画布（背景填充的宽度等于画布宽）
    const dimRects = dimmedCalls.filter(
      (call) =>
        call.op === 'fillRect' &&
        call.args[3] === 360 &&
        Number(call.args[2]) > 2 &&
        Number(call.args[2]) < 800,
    );
    expect(dimRects.length).toBe(2);

    const plainCalls: Call[] = [];
    const plain = drawRoll({
      ctx: fakeCtx(plainCalls),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project: makeProject(),
      selection: new Set(),
      loop,
      loopEnabled: false,
    });
    expect(plain.loopDrawn).toBe(true);
    const plainTall = plainCalls.filter(
      (call) =>
        call.op === 'fillRect' &&
        call.args[3] === 360 &&
        Number(call.args[2]) > 2 &&
        Number(call.args[2]) < 800,
    );
    expect(plainTall.length).toBe(0);
  });

  it('标尺绘制小节编号、循环条与播放头标记', () => {
    const calls: Call[] = [];
    const stats = drawRuler({
      ctx: fakeCtx(calls),
      width: 800,
      height: 22,
      dpr: 1,
      viewport,
      numerator: 4,
      playheadTick: 480,
      loop: { startTick: 480, endTick: 1440 },
      loopEnabled: true,
    });
    const texts = calls.filter((call) => call.op === 'fillText').map((call) => call.args[0]);
    expect(texts).toContain('1');
    expect(stats.barsDrawn).toBeGreaterThan(0);
    expect(stats.playheadDrawn).toBe(true);
    expect(stats.loopDrawn).toBe(true);
  });

  it('标尺不绘制视口外的播放头与循环区间', () => {
    const calls: Call[] = [];
    const stats = drawRuler({
      ctx: fakeCtx(calls),
      width: 800,
      height: 22,
      dpr: 1,
      viewport: { ...viewport, scrollTick: 9600 },
      numerator: 4,
      playheadTick: 0,
      loop: { startTick: 0, endTick: 480 },
      loopEnabled: true,
    });
    expect(stats.playheadDrawn).toBe(false);
    expect(stats.loopDrawn).toBe(false);
  });

  it('可见音符筛选与跟随滚动', () => {
    const project = makeProject({
      notes: sequenceNotes([
        { id: 'a', start: 0, length: 480 },
        { id: 'b', start: 9600, length: 480 },
      ]),
    });
    expect(visibleNotes(project, viewport).map((note) => note.id)).toEqual(['a']);

    const scrolled = ensureTickVisible(viewport, 9600);
    expect(scrolled.scrollTick).toBeGreaterThan(0);
    expect(ensureTickVisible(viewport, 100)).toBe(viewport);
  });

  it('曲线编辑模式绘制折线与控制点', () => {
    const calls: Call[] = [];
    const project = makeProject({
      notes: [
        makeNote({
          id: 'a',
          midi: 60,
          pitchCurve: [
            [0, 0],
            [0.5, 2],
            [1, 0],
          ],
        }),
      ],
    });
    drawRoll({
      ctx: fakeCtx(calls),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project,
      selection: new Set(['a']),
      curveEditNoteId: 'a',
    });

    expect(calls.filter((call) => call.op === 'lineTo').length).toBeGreaterThanOrEqual(2);
    expect(calls.filter((call) => call.op === 'stroke').length).toBeGreaterThanOrEqual(1);
    const handles = calls.filter(
      (call) => call.op === 'fillRect' && call.args[2] === 6 && call.args[3] === 6,
    );
    expect(handles).toHaveLength(3);
  });

  it('多选查看模式只画曲线折线，不画参考带与控制点', () => {
    const calls: Call[] = [];
    const project = makeProject({
      notes: [
        makeNote({
          id: 'a',
          midi: 60,
          pitchCurve: [
            [0, 0],
            [0.5, 2],
            [1, 0],
          ],
        }),
        makeNote({
          id: 'b',
          start: 480,
          midi: 62,
          pitchCurve: [
            [0, 0],
            [1, 1],
          ],
        }),
      ],
    });
    drawRoll({
      ctx: fakeCtx(calls),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project,
      selection: new Set(['a', 'b']),
      curveViewNoteIds: new Set(['a', 'b']),
    });

    // 两个音符的折线都画出来了
    expect(calls.filter((call) => call.op === 'moveTo').length).toBeGreaterThanOrEqual(2);
    expect(calls.filter((call) => call.op === 'lineTo').length).toBeGreaterThanOrEqual(3);
    // 查看模式没有控制点方块
    const handles = calls.filter(
      (call) => call.op === 'fillRect' && call.args[2] === 6 && call.args[3] === 6,
    );
    expect(handles).toHaveLength(0);
    // 查看模式不画 ±24 半音参考带（编辑模式的参考带高约 864px，远高于画布）
    expect(countGuideBands(calls)).toBe(0);
    // 没有曲线的音符不会被画成虚线
    expect(calls.filter((call) => call.op === 'setLineDash')).toHaveLength(0);

    // 对照：同样是多选，但有一个可编辑目标时才会出现参考带与控制点
    const editCalls: Call[] = [];
    drawRoll({
      ctx: fakeCtx(editCalls),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project,
      selection: new Set(['a', 'b']),
      curveEditNoteId: 'a',
      curveViewNoteIds: new Set(['a', 'b']),
    });
    expect(countGuideBands(editCalls)).toBe(1);
    expect(
      editCalls.filter(
        (call) => call.op === 'fillRect' && call.args[2] === 6 && call.args[3] === 6,
      ),
    ).toHaveLength(3);
  });

  it('曲线编辑模式关闭时不绘制曲线', () => {
    const calls: Call[] = [];
    drawRoll({
      ctx: fakeCtx(calls),
      width: 800,
      height: 360,
      dpr: 1,
      viewport,
      project: makeProject({
        notes: [
          makeNote({
            id: 'a',
            midi: 60,
            pitchCurve: [
              [0, 0],
              [1, 0],
            ],
          }),
        ],
      }),
      selection: new Set(['a']),
    });
    expect(calls.filter((call) => call.op === 'stroke')).toHaveLength(0);
  });
});

/** ±24 半音参考带是唯一高度超过画布的填充矩形（约 864px）。 */
function countGuideBands(calls: readonly Call[]): number {
  return calls.filter(
    (call) => call.op === 'fillRect' && typeof call.args[3] === 'number' && call.args[3] > 500,
  ).length;
}

function makeProjectNote(overrides: Parameters<typeof sequenceNotes>[0][number]) {
  return sequenceNotes([overrides])[0]!;
}
