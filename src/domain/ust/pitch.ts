/**
 * UST 音高数据（UTAU 的“音调”）解析与曲线构建。
 *
 * 单位约定见 UTAU 用户互助会 wiki《UTAU插件开发方法》“音调（模式1）/音调（模式2）”：
 * - 模式 2：`PBS` 首点（毫秒；可选 `;高度`，单位 10 音分）、`PBW` 相邻点间隔（毫秒）、
 *   `PBY` 第 2 点起的高度（10 音分）；`PBM` 点间形状在解析层丢弃（本工具曲线是直线插值）；
 * - 模式 1：`PitchBend` / `Pitches` / `Piches` 音高序列（音分，固定 5 tick 步进），
 *   序列起点为 `PBStart`（毫秒，可为负）。
 * 两种表示都换算成“相对音符起点的 tick + 相对 NoteNum 的音分”，再映射成工程曲线。
 */

import {
  MAX_CURVE_SEMITONES,
  MIN_CURVE_POINTS,
  normalizeCurve,
  roundTo,
  simplifyCurve,
  type CurvePoint,
} from '../pitch/curve';

/** 音高点：相对音符起点的 tick（可为负/小数）与相对 NoteNum 的音分偏移。 */
export interface UstPitchPoint {
  tick: number;
  cents: number;
}

/** 一个音符的两种音高表示；两者都为空时调用方不应创建该对象。 */
export interface UstPitchData {
  /** 模式 1：PitchBend/Pitches/Piches + PBStart，5 tick 步进。 */
  mode1: UstPitchPoint[];
  /** 模式 2：PBS + PBW + PBY。 */
  mode2: UstPitchPoint[];
  /** 被丢弃的非法/超限值个数。 */
  malformed: number;
}

/** 音符段里出现的音高相关键（原文，未解析）。 */
export interface UstPitchFields {
  pbs?: string | null;
  pbw?: string | null;
  pby?: string | null;
  pitchBend?: string | null;
  pitches?: string | null;
  piches?: string | null;
  pbStart?: string | null;
}

export type UstPitchSource = 'mode1' | 'mode2';

export type UstPitchCurveResult =
  | {
      kind: 'curve';
      curve: CurvePoint[];
      source: UstPitchSource;
      /** 点数超过上限、已简化。 */
      simplified: boolean;
      /** 有控制点被钳制到 ±MAX_CURVE_SEMITONES。 */
      clamped: boolean;
    }
  | { kind: 'flat' }
  | { kind: 'unusable' };

/** 单个音高数组的长度上限（防御异常/恶意文件）。 */
export const MAX_UST_PITCH_VALUES = 2048;
/** 模式 2 末点超过“音符时长 × 该倍率 + 1 tick”视为与音符不符（回退模式 1）。 */
export const MODE2_SPAN_RATIO = 1.5;
/** 曲线整体幅度低于该值（音分）视为平直、不写曲线。 */
export const MIN_UST_PITCH_CENTS = 5;
/** 模式 1 音高序列的固定步进（tick）。 */
const MODE1_STEP_TICKS = 5;

interface NumberList {
  values: number[];
  /** 非法值 + 超限被截断的值个数。 */
  malformed: number;
}

function parseScalar(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return 0;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** `PBStart` 缺省为 0 ms（规格：值不存在时意义为 0ms）。 */
function parsePbStart(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return 0;
  return parseScalar(raw);
}

/**
 * 解析逗号分隔的数值列表：首尾空项忽略（UTAU 常写尾逗号），中间空项按 0
 * （规格：省略部分按 0 处理），非数字丢弃并计数。
 */
function parseNumberList(raw: string | null | undefined): NumberList {
  if (raw === null || raw === undefined) return { values: [], malformed: 0 };
  const parts = raw.split(',').map((part) => part.trim());
  while (parts.length > 0 && parts[parts.length - 1] === '') parts.pop();
  while (parts.length > 0 && parts[0] === '') parts.shift();

  const values: number[] = [];
  let malformed = 0;
  for (const part of parts) {
    if (part.length === 0) {
      values.push(0);
      continue;
    }
    const value = Number(part);
    if (!Number.isFinite(value)) {
      malformed += 1;
      continue;
    }
    values.push(value);
  }
  if (values.length > MAX_UST_PITCH_VALUES) {
    malformed += values.length - MAX_UST_PITCH_VALUES;
    values.length = MAX_UST_PITCH_VALUES;
  }
  return { values, malformed };
}

/** `PBS=位置` 或 `PBS=位置;高度`（老工具可能用 `,` 分隔，一并兼容）。 */
function parsePbs(raw: string | null | undefined): { ms: number; cents: number } | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ms: 0, cents: 0 };
  const parts = trimmed.split(trimmed.includes(';') ? ';' : ',');
  const position = parseScalar(parts[0] ?? '');
  if (position === null) return null;
  const height = parseScalar(parts[1] ?? '');
  if (height === null) return null;
  return { ms: position, cents: height * 10 };
}

/** 原始字段 → 两种表示的点列；没有任何音高字段时返回 null。 */
export function readUstPitch(fields: UstPitchFields, msPerTick: number): UstPitchData | null {
  const hasMode2 = fields.pbs != null || fields.pbw != null || fields.pby != null;
  const mode1Raw = fields.pitchBend ?? fields.pitches ?? fields.piches ?? null;
  const hasMode1 = mode1Raw !== null && mode1Raw.trim().length > 0;
  if (!hasMode2 && !hasMode1) return null;

  const tickMs = Number.isFinite(msPerTick) && msPerTick > 0 ? msPerTick : 0;
  let malformed = 0;

  const mode2: UstPitchPoint[] = [];
  if (hasMode2) {
    // PBS 缺省时按位置 0、高度 0 处理（UTAU 总会写出 PBS，这里只做容错）。
    const pbs =
      fields.pbs === null || fields.pbs === undefined ? { ms: 0, cents: 0 } : parsePbs(fields.pbs);
    const widths = parseNumberList(fields.pbw);
    const heights = parseNumberList(fields.pby);
    malformed += widths.malformed + heights.malformed;
    if (pbs === null || tickMs === 0) {
      malformed += 1;
    } else {
      let tick = pbs.ms / tickMs;
      mode2.push({ tick, cents: pbs.cents });
      for (let index = 0; index < widths.values.length; index += 1) {
        tick += (widths.values[index] ?? 0) / tickMs;
        mode2.push({ tick, cents: (heights.values[index] ?? 0) * 10 });
      }
    }
  }

  const mode1: UstPitchPoint[] = [];
  if (hasMode1) {
    const values = parseNumberList(mode1Raw);
    malformed += values.malformed;
    const startMs = parsePbStart(fields.pbStart);
    if (startMs === null) {
      malformed += 1;
    } else if (tickMs > 0) {
      const startTick = startMs / tickMs;
      for (let index = 0; index < values.values.length; index += 1) {
        mode1.push({
          tick: startTick + MODE1_STEP_TICKS * index,
          cents: values.values[index] ?? 0,
        });
      }
    } else {
      malformed += 1;
    }
  }

  if (mode1.length === 0 && mode2.length === 0 && malformed === 0) return null;
  return { mode1, mode2, malformed };
}

function lastTickOf(points: readonly UstPitchPoint[]): number | null {
  const last = points[points.length - 1];
  return last ? last.tick : null;
}

/** 模式 2 末点是否与音符时长相符（跨度异常时回退模式 1）。 */
function mode2SpanFits(points: readonly UstPitchPoint[], lengthTicks: number): boolean {
  if (points.length < MIN_CURVE_POINTS) return false;
  const lastTick = lastTickOf(points);
  if (lastTick === null) return false;
  return lastTick <= lengthTicks * MODE2_SPAN_RATIO + 1;
}

/** 一组点 → 曲线；点数不足/进度无法单调推进时 unusable。 */
function buildFromPoints(
  points: readonly UstPitchPoint[],
  source: UstPitchSource,
  lengthTicks: number,
): UstPitchCurveResult {
  let clamped = false;
  const mapped: CurvePoint[] = [];
  for (const point of points) {
    const progress = roundTo(Math.min(1, Math.max(0, point.tick / lengthTicks)), 3);
    const base = point.cents / 100;
    if (!Number.isFinite(base)) continue;
    let semitones = base;
    if (semitones > MAX_CURVE_SEMITONES) {
      semitones = MAX_CURVE_SEMITONES;
      clamped = true;
    } else if (semitones < -MAX_CURVE_SEMITONES) {
      semitones = -MAX_CURVE_SEMITONES;
      clamped = true;
    }
    const value = roundTo(semitones, 1);
    const previous = mapped[mapped.length - 1];
    if (previous && progress <= previous[0]) {
      // 同一 progress（PBS 为负或末点越界）只保留最后一个。
      if (progress === previous[0]) mapped[mapped.length - 1] = [progress, value];
      continue;
    }
    mapped.push([progress, value]);
  }
  if (mapped.length < MIN_CURVE_POINTS) return { kind: 'unusable' };

  const normalized = normalizeCurve(mapped);
  if (normalized.length < MIN_CURVE_POINTS) return { kind: 'unusable' };

  let peak = 0;
  for (const [, semitones] of normalized) peak = Math.max(peak, Math.abs(semitones));
  if (peak * 100 < MIN_UST_PITCH_CENTS) return { kind: 'flat' };

  const curve = simplifyCurve(normalized);
  return { kind: 'curve', curve, source, simplified: curve.length < normalized.length, clamped };
}

/**
 * 音高数据 → 音符曲线（progress 0..1 相对本音符，semitones 相对 NoteNum）。
 * 优先级：模式 2（跨度合理）→ 模式 1 → 模式 2（折叠到 1）；
 * 前一个表示若判定为平直（常见于转换器写出的全 0 数据），继续尝试下一个。
 */
export function buildUstPitchCurve(data: UstPitchData, lengthTicks: number): UstPitchCurveResult {
  if (!(Number.isFinite(lengthTicks) && lengthTicks > 0)) return { kind: 'unusable' };

  const candidates: Array<{ points: readonly UstPitchPoint[]; source: UstPitchSource }> = [];
  const mode2Fits = mode2SpanFits(data.mode2, lengthTicks);
  if (mode2Fits) candidates.push({ points: data.mode2, source: 'mode2' });
  if (data.mode1.length >= MIN_CURVE_POINTS)
    candidates.push({ points: data.mode1, source: 'mode1' });
  if (!mode2Fits && data.mode2.length >= MIN_CURVE_POINTS) {
    candidates.push({ points: data.mode2, source: 'mode2' });
  }

  let sawFlat = false;
  for (const candidate of candidates) {
    const result = buildFromPoints(candidate.points, candidate.source, lengthTicks);
    if (result.kind === 'curve') return result;
    if (result.kind === 'flat') sawFlat = true;
  }
  return sawFlat ? { kind: 'flat' } : { kind: 'unusable' };
}
