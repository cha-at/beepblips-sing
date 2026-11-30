import { PPQ, type LyricLanguage } from '../domain/project/types';
import { DEFAULT_PX_PER_BEAT } from '../domain/roll/geometry';
import type { AppOnsetType, EngineId, Place } from '../engine/types';
import { strings } from './strings';

/** 歌词语言的中文显示名。 */
export function lyricLanguageLabel(value: LyricLanguage): string {
  switch (value) {
    case 'ja':
      return strings.projectSettings.lyricLanguageJa;
    case 'zh':
      return strings.projectSettings.lyricLanguageZh;
    default:
      return strings.projectSettings.lyricLanguageAuto;
  }
}

/** 全音符 tick 数（PPQ 480 → 1920）。 */
const WHOLE_NOTE_TICKS = PPQ * 4;

/** 可选的吸附步长（1/1 … 1/32）。 */
export const SNAP_OPTIONS = [WHOLE_NOTE_TICKS, 960, 480, 240, 120, 60];

/** 吸附步长的显示名：1920 → “1/1”，480 → “1/4”。 */
export function snapLabel(ticks: number): string {
  if (!(ticks > 0)) return String(ticks);
  const denominator = WHOLE_NOTE_TICKS / ticks;
  return Number.isInteger(denominator) ? `1/${denominator}` : `${ticks} tick`;
}

/** 缩放百分比（默认 96px/拍 = 100%）。 */
export function zoomPercent(pxPerBeat: number): number {
  return Math.round((pxPerBeat / DEFAULT_PX_PER_BEAT) * 100);
}

/** 引擎下拉/帮助里的完整名称。 */
export function engineLabel(value: EngineId): string {
  return value === 'beepblips-ext'
    ? strings.projectSettings.engineExt
    : strings.projectSettings.engineClassic;
}

/** 状态栏用的短名称（与 .bbvb engine.name 一致）。 */
export function engineShortLabel(value: EngineId): string {
  return value;
}

/** 辅音方式中文名。 */
export function onsetLabel(type: AppOnsetType): string {
  return strings.labels.onset[type];
}

/** 发音部位中文名。 */
export function placeLabel(place: Place | null | undefined): string {
  if (!place) return strings.labels.none;
  return strings.labels.place[place];
}

/** 清浊。 */
export function voicedLabel(voiced: boolean | null | undefined): string {
  if (voiced === undefined || voiced === null) return strings.labels.none;
  return voiced ? strings.labels.voiced : strings.labels.voiceless;
}
