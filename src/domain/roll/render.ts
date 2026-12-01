import type { Note, Project } from '../project/types';
import { PPQ } from '../project/types';
import { MAX_CURVE_SEMITONES } from '../pitch/curve';
import {
  clamp,
  isBlackKey,
  midiToY,
  noteRect,
  tickToX,
  visibleMidiRange,
  visibleTickRange,
  pxPerTick,
  type RollViewport,
} from './geometry';
import { curvePointsForNote } from './curveHit';

/** Canvas 配色；与 theme.css 的深色 token 保持一致（Canvas 无法直接读 CSS 变量）。 */
export interface RollTheme {
  background: string;
  rowWhite: string;
  rowBlack: string;
  rowLine: string;
  beatLine: string;
  barLine: string;
  noteFill: string;
  noteBorder: string;
  noteSilentFill: string;
  noteLyric: string;
  selectionOutline: string;
  warningMark: string;
  playhead: string;
  rulerText: string;
  /** 循环区间：开启时的填充、边界线、区间外压暗。 */
  loopFill: string;
  loopEdge: string;
  loopDim: string;
  /** 音高曲线编辑：参考带、曲线、控制点。 */
  curveGuide: string;
  curveLine: string;
  curveHandle: string;
}

export const DEFAULT_ROLL_THEME: RollTheme = {
  background: '#0d0f12',
  rowWhite: '#16191f',
  rowBlack: '#101318',
  rowLine: '#22272f',
  beatLine: '#252b35',
  barLine: '#3a4150',
  noteFill: '#3f5878',
  noteBorder: '#5d7fa8',
  noteSilentFill: '#2a303a',
  noteLyric: '#e7e9ee',
  selectionOutline: '#e5484d',
  warningMark: '#e0b341',
  playhead: '#e5484d',
  rulerText: '#a2a9b6',
  loopFill: 'rgba(122, 162, 247, 0.22)',
  loopEdge: '#7aa2f7',
  loopDim: 'rgba(13, 15, 18, 0.45)',
  curveGuide: 'rgba(122, 162, 247, 0.10)',
  curveLine: '#7aa2f7',
  curveHandle: '#e0b341',
};

export interface RollRenderInput {
  ctx: CanvasRenderingContext2D;
  /** CSS 像素尺寸。 */
  width: number;
  height: number;
  dpr: number;
  viewport: RollViewport;
  project: Project;
  selection: ReadonlySet<string>;
  /** 需要标记“问题”的音符（歌词解析警告等）。 */
  warningNoteIds?: ReadonlySet<string>;
  /** 静音音符（っ / 力度 0），用于区分样式。 */
  silentNoteIds?: ReadonlySet<string>;
  playheadTick?: number | null;
  /** 框选预览矩形（CSS px，未排序）。 */
  marquee?: { x0: number; y0: number; x1: number; y1: number };
  /** 循环区间；开启循环时区间外压暗。 */
  loop?: { startTick: number; endTick: number } | null;
  loopEnabled?: boolean;
  /** 正在编辑音高曲线的音符 id（画参考带 + 曲线 + 控制点）。 */
  curveEditNoteId?: string | null;
  /** 只读查看音高曲线的音符 id（多选查看时只画折线）。 */
  curveViewNoteIds?: ReadonlySet<string>;
  theme?: RollTheme;
  ppq?: number;
}

export interface RollDrawStats {
  notesDrawn: number;
  rowsDrawn: number;
  playheadDrawn: boolean;
  loopDrawn: boolean;
}

const LYRIC_PADDING = 4;
const NOTE_INSET = 1;

function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 0) {
    result = result.slice(0, -1);
    if (ctx.measureText(`${result}…`).width <= maxWidth) return `${result}…`;
  }
  return '';
}

/**
 * 绘制卷帘：只画可见区域（含一屏余量），DPR 通过 setTransform 处理。
 * 纯函数式：只依赖传入的 ctx 与状态，便于用假 ctx 做断言。
 */
export function drawRoll(input: RollRenderInput): RollDrawStats {
  const {
    ctx,
    width,
    height,
    dpr,
    viewport,
    project,
    selection,
    theme = DEFAULT_ROLL_THEME,
    ppq = PPQ,
  } = input;
  const warningNoteIds = input.warningNoteIds ?? new Set<string>();
  const silentNoteIds = input.silentNoteIds ?? new Set<string>();

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, width, height);

  const { bottomMidi, topMidi } = visibleMidiRange(viewport);
  let rowsDrawn = 0;
  for (let midi = bottomMidi; midi <= topMidi; midi += 1) {
    // 平滑滚动时 topMidi 可能带小数：行位置取整，黑键/白键按整数 midi 判断。
    const y = Math.round(midiToY(midi, viewport));
    if (y + viewport.rowHeight < 0 || y > height) continue;
    ctx.fillStyle = isBlackKey(midi) ? theme.rowBlack : theme.rowWhite;
    ctx.fillRect(0, y, width, viewport.rowHeight);
    ctx.fillStyle = theme.rowLine;
    ctx.fillRect(0, y + Math.ceil(viewport.rowHeight) - 1, width, 1);
    rowsDrawn += 1;
  }

  // 网格：每拍细线，每小节粗线
  const { startTick, endTick } = visibleTickRange(viewport, ppq);
  const numerator = project.timeSignature.numerator;
  const ticksPerBar = numerator * ppq;
  const firstBar = Math.max(0, Math.floor(startTick / ticksPerBar));
  const lastBar = Math.ceil(endTick / ticksPerBar) + 1;
  for (let bar = firstBar; bar <= lastBar; bar += 1) {
    for (let beat = 0; beat < numerator; beat += 1) {
      const tick = bar * ticksPerBar + beat * ppq;
      if (tick < startTick || tick > endTick) continue;
      const x = Math.round(tickToX(tick, viewport, ppq)) + 0.5;
      ctx.fillStyle = beat === 0 ? theme.barLine : theme.beatLine;
      ctx.fillRect(x - 0.5, 0, 1, height);
    }
  }

  // 音符
  let notesDrawn = 0;
  const visibleNotes = project.notes.filter((note) => {
    const rect = noteRect(note, viewport, ppq);
    return rect.x + rect.width >= 0 && rect.x <= width;
  });

  for (const note of visibleNotes) {
    const rect = noteRect(note, viewport, ppq);
    const selected = selection.has(note.id);
    const silent = silentNoteIds.has(note.id);
    const x = rect.x + NOTE_INSET;
    const y = rect.y + 1;
    const w = Math.max(1, rect.width - NOTE_INSET * 2);
    const h = Math.max(2, rect.height - 2);

    ctx.fillStyle = silent ? theme.noteSilentFill : theme.noteFill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = selected ? theme.selectionOutline : theme.noteBorder;
    ctx.lineWidth = selected ? 1.5 : 1;
    if (typeof ctx.strokeRect === 'function') ctx.strokeRect(x, y, w, h);

    if (warningNoteIds.has(note.id)) {
      ctx.fillStyle = theme.warningMark;
      ctx.fillRect(x + w - 3, y, 3, 4);
    }

    if (note.lyric.length > 0 && w > 10) {
      ctx.fillStyle = theme.noteLyric;
      ctx.font = `${Math.max(9, Math.min(12, viewport.rowHeight - 6))}px ui-monospace, monospace`;
      ctx.textBaseline = 'middle';
      const label = ellipsize(ctx, note.lyric, w - LYRIC_PADDING * 2);
      if (label.length > 0) {
        ctx.fillText(label, x + LYRIC_PADDING, y + h / 2);
      }
    }
    notesDrawn += 1;
  }

  // 音高曲线：多选查看时只画折线；正在编辑的音符额外画参考带与控制点。
  const curveViewIds = input.curveViewNoteIds;
  if (curveViewIds && curveViewIds.size > 0) {
    for (const note of visibleNotes) {
      if (note.id === input.curveEditNoteId) continue;
      if (!curveViewIds.has(note.id)) continue;
      if (!note.pitchCurve || note.pitchCurve.length === 0) continue;
      drawPitchCurve(ctx, note, viewport, theme, ppq, { guide: false, handles: false });
    }
  }
  if (input.curveEditNoteId) {
    const curveNote = visibleNotes.find((note) => note.id === input.curveEditNoteId);
    if (curveNote) drawPitchCurve(ctx, curveNote, viewport, theme, ppq);
  }

  // 循环区间：区间外压暗 + 顶部高亮带 + 两端竖线
  let loopDrawn = false;
  const loop = input.loop ?? null;
  if (loop && loop.endTick > loop.startTick) {
    const left = clamp(tickToX(loop.startTick, viewport, ppq), 0, width);
    const right = clamp(tickToX(loop.endTick, viewport, ppq), 0, width);
    if (right > left) {
      if (input.loopEnabled) {
        ctx.fillStyle = theme.loopDim;
        if (left > 0) ctx.fillRect(0, 0, left, height);
        if (right < width) ctx.fillRect(right, 0, width - right, height);
        ctx.fillStyle = theme.loopFill;
        ctx.fillRect(left, 0, right - left, 3);
      }
      ctx.fillStyle = theme.loopEdge;
      ctx.fillRect(Math.round(left), 0, 1, height);
      ctx.fillRect(Math.round(right), 0, 1, height);
      loopDrawn = true;
    }
  }

  // 框选预览
  if (input.marquee) {
    const { x0, y0, x1, y1 } = input.marquee;
    const left = Math.min(x0, x1);
    const top = Math.min(y0, y1);
    const w = Math.abs(x1 - x0);
    const h = Math.abs(y1 - y0);
    ctx.fillStyle = 'rgba(138, 180, 248, 0.14)';
    ctx.fillRect(left, top, w, h);
    ctx.strokeStyle = '#8ab4f8';
    ctx.lineWidth = 1;
    if (typeof ctx.strokeRect === 'function') ctx.strokeRect(left + 0.5, top + 0.5, w, h);
  }

  // 播放头
  let playheadDrawn = false;
  const playheadTick = input.playheadTick ?? null;
  if (playheadTick !== null) {
    const x = tickToX(playheadTick, viewport, ppq);
    if (x >= 0 && x <= width) {
      ctx.fillStyle = theme.playhead;
      ctx.fillRect(Math.round(x), 0, 1.5, height);
      playheadDrawn = true;
    }
  }

  return { notesDrawn, rowsDrawn, playheadDrawn, loopDrawn };
}

export interface PitchCurveDrawOptions {
  /** 画 ±24 半音参考带（编辑模式用）。 */
  guide?: boolean;
  /** 画方形控制点（编辑模式用）。 */
  handles?: boolean;
}

/**
 * 绘制单个音符的音高曲线：可选 ±24 半音参考带 + 折线 + 方形控制点。
 * 没有曲线时画一条虚线平直参考线（不写入工程）。
 */
export function drawPitchCurve(
  ctx: CanvasRenderingContext2D,
  note: Note,
  viewport: RollViewport,
  theme: RollTheme = DEFAULT_ROLL_THEME,
  ppq: number = PPQ,
  options: PitchCurveDrawOptions = {},
): void {
  const rect = noteRect(note, viewport, ppq);
  const showGuide = options.guide ?? true;
  const showHandles = options.handles ?? true;

  if (showGuide) {
    const guideTop = midiToY(note.midi + MAX_CURVE_SEMITONES, viewport);
    const guideBottom = midiToY(note.midi - MAX_CURVE_SEMITONES, viewport) + viewport.rowHeight;
    ctx.fillStyle = theme.curveGuide;
    ctx.fillRect(rect.x, guideTop, rect.width, guideBottom - guideTop);
  }

  const hasCurve = note.pitchCurve !== undefined && note.pitchCurve.length > 0;
  const points = curvePointsForNote(note);

  if (!hasCurve) ctx.setLineDash?.([4, 3]);
  ctx.strokeStyle = theme.curveLine;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    if (!point) continue;
    const x = rect.x + point[0] * rect.width;
    const y = midiToY(note.midi + point[1], viewport) + viewport.rowHeight / 2;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  if (!hasCurve) ctx.setLineDash?.([]);

  if (showHandles) {
    for (const point of points) {
      const x = rect.x + point[0] * rect.width;
      const y = midiToY(note.midi + point[1], viewport) + viewport.rowHeight / 2;
      ctx.fillStyle = theme.curveHandle;
      ctx.fillRect(x - 3, y - 3, 6, 6);
      ctx.strokeStyle = theme.background;
      ctx.lineWidth = 1;
      if (typeof ctx.strokeRect === 'function') ctx.strokeRect(x - 3, y - 3, 6, 6);
    }
  }
}

export interface RulerRenderInput {
  ctx: CanvasRenderingContext2D;
  /** CSS 像素尺寸。 */
  width: number;
  height: number;
  dpr: number;
  viewport: RollViewport;
  /** 拍号分子（每小节拍数）。 */
  numerator: number;
  ppq?: number;
  theme?: RollTheme;
  playheadTick?: number | null;
  loop?: { startTick: number; endTick: number } | null;
  loopEnabled?: boolean;
}

export interface RulerDrawStats {
  barsDrawn: number;
  playheadDrawn: boolean;
  loopDrawn: boolean;
}

/**
 * 绘制时间标尺：小节刻度/编号、循环区间条、播放头标记。
 * 与 `drawRoll` 一样是纯函数，测试用假 ctx 断言调用。
 */
export function drawRuler(input: RulerRenderInput): RulerDrawStats {
  const {
    ctx,
    width,
    height,
    dpr,
    viewport,
    numerator,
    theme = DEFAULT_ROLL_THEME,
    ppq = PPQ,
  } = input;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, width, height);
  ctx.font = '10px ui-monospace, monospace';
  ctx.textBaseline = 'middle';

  const ticksPerBar = Math.max(1, numerator) * ppq;
  const startTick = Math.max(0, Math.floor(viewport.scrollTick / ticksPerBar) * ticksPerBar);
  const endTick = viewport.scrollTick + width / pxPerTick(viewport.pxPerBeat, ppq);
  let barsDrawn = 0;
  for (let tick = startTick; tick <= endTick; tick += ticksPerBar) {
    const x = Math.round(tickToX(tick, viewport, ppq));
    ctx.fillStyle = theme.barLine;
    ctx.fillRect(x, height - 4, 1, 4);
    ctx.fillStyle = theme.rulerText;
    ctx.fillText(String(Math.floor(tick / ticksPerBar) + 1), x + 3, height / 2);
    barsDrawn += 1;
  }

  let loopDrawn = false;
  const loop = input.loop ?? null;
  if (loop && loop.endTick > loop.startTick) {
    const left = clamp(tickToX(loop.startTick, viewport, ppq), 0, width);
    const right = clamp(tickToX(loop.endTick, viewport, ppq), 0, width);
    const bandY = height - 7;
    const bandH = 5;
    if (right - left >= 1) {
      if (input.loopEnabled) {
        ctx.fillStyle = theme.loopFill;
        ctx.fillRect(left, bandY, right - left, bandH);
      }
      ctx.strokeStyle = theme.loopEdge;
      ctx.lineWidth = 1;
      if (typeof ctx.strokeRect === 'function') {
        ctx.strokeRect(left + 0.5, bandY + 0.5, Math.max(0, right - left - 1), bandH - 1);
      }
      loopDrawn = true;
    }
  }

  // 标尺与卷帘之间的分隔线（画在画布内，避免 CSS 边框挤压位图）
  ctx.fillStyle = theme.barLine;
  ctx.fillRect(0, height - 1, width, 1);

  let playheadDrawn = false;
  const playheadTick = input.playheadTick ?? null;
  if (playheadTick !== null) {
    const x = Math.round(tickToX(playheadTick, viewport, ppq));
    if (x >= 0 && x <= width) {
      ctx.fillStyle = theme.playhead;
      ctx.fillRect(x, 0, 1, height);
      ctx.fillRect(x - 3, 0, 7, 3);
      playheadDrawn = true;
    }
  }

  return { barsDrawn, playheadDrawn, loopDrawn };
}

/** 水平方向可见音符（供测试与滚动聚焦使用）。 */
export function visibleNotes(project: Project, viewport: RollViewport, ppq: number = PPQ): Note[] {
  const { startTick, endTick } = visibleTickRange(viewport, ppq);
  return project.notes.filter(
    (note) => note.start + note.length >= startTick && note.start <= endTick,
  );
}

/** 把某个 tick 滚动到视口内（用于跟随播放头/选中音符）。 */
export function ensureTickVisible(
  viewport: RollViewport,
  tick: number,
  ppq: number = PPQ,
): RollViewport {
  const perTick = pxPerTick(viewport.pxPerBeat, ppq);
  const visibleTicks = viewport.width / perTick;
  if (tick < viewport.scrollTick) {
    return { ...viewport, scrollTick: Math.max(0, tick - visibleTicks * 0.1) };
  }
  if (tick > viewport.scrollTick + visibleTicks) {
    return { ...viewport, scrollTick: Math.max(0, tick - visibleTicks * 0.5) };
  }
  return viewport;
}
