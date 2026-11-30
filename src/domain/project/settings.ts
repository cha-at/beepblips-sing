import { PPQ, type LyricLanguage, type Project, type TimeSignature } from './types';
import { MAX_TITLE_CODE_POINTS, SOFT_DURATION_SECONDS, HARD_DURATION_SECONDS } from './validate';
import { secondsAtTick } from '../time/tempoMap';
import { isEngineId, type EngineId } from '../../engine/types';

export const MIN_BPM = 20;
export const MAX_BPM = 400;

export class SettingsError extends Error {
  readonly code = 'SETTINGS_INVALID' as const;

  constructor(message: string) {
    super(message);
    this.name = 'SettingsError';
  }
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new SettingsError(message);
}

/** 最后一个音符的结束 tick。 */
export function lastNoteEnd(project: Project): number {
  return project.notes.reduce((max, note) => Math.max(max, note.start + note.length), 0);
}

/** 设置/更新某个 tick 上的 BPM（tick 0 必须存在，同 tick 覆盖）。 */
export function withTempo(project: Project, tick: number, bpm: number): Project {
  assert(Number.isInteger(tick) && tick >= 0, 'BPM 标记的位置必须是 >= 0 的整数');
  assert(
    Number.isFinite(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM,
    `BPM 必须在 ${MIN_BPM}–${MAX_BPM} 之间`,
  );
  const others = project.tempoMap.filter((event) => event.tick !== tick);
  const tempoMap = [...others, { tick, bpm }].sort((a, b) => a.tick - b.tick);
  return { ...project, tempoMap };
}

/** 删除非首条 BPM 标记；首条不可删除（tick 0 必须存在）。 */
export function withoutTempo(project: Project, tick: number): Project {
  assert(tick !== 0, 'tick 0 的 BPM 标记不能删除');
  const tempoMap = project.tempoMap.filter((event) => event.tick !== tick);
  assert(tempoMap.length > 0, 'tempo map 不能为空');
  return { ...project, tempoMap };
}

export function withTitle(project: Project, title: string): Project {
  const trimmed = title.normalize('NFC').trim();
  assert([...trimmed].length > 0, '标题不能为空');
  assert([...trimmed].length <= MAX_TITLE_CODE_POINTS, `标题最多 ${MAX_TITLE_CODE_POINTS} 个字符`);
  return { ...project, title: trimmed };
}

export function withTimeSignature(project: Project, timeSignature: TimeSignature): Project {
  assert(
    Number.isInteger(timeSignature.numerator) &&
      timeSignature.numerator >= 1 &&
      timeSignature.numerator <= 16,
    '拍号分子必须是 1–16',
  );
  assert([2, 4, 8, 16].includes(timeSignature.denominator), '拍号分母只能是 2/4/8/16');
  return { ...project, timeSignature: { ...timeSignature } };
}

/** endTick 不得小于最后一个音符的结束 tick，且不得超过 15 分钟。 */
export function withEndTick(project: Project, endTick: number): Project {
  assert(Number.isInteger(endTick) && endTick >= 0, 'endTick 必须是 >= 0 的整数');
  assert(
    endTick >= lastNoteEnd(project),
    `endTick 不能小于最后一个音符的结束（${lastNoteEnd(project)}）`,
  );
  const seconds = secondsAtTick(endTick, project.tempoMap, project.ppq);
  assert(seconds <= HARD_DURATION_SECONDS, '工程时长不能超过 15 分钟');
  return { ...project, endTick };
}

export function withMasterGain(project: Project, masterGain: number): Project {
  assert(
    Number.isFinite(masterGain) && masterGain >= 0 && masterGain <= 1,
    '主增益必须在 0–1 之间',
  );
  return { ...project, settings: { ...project.settings, masterGain } };
}

export function withSampleRate(project: Project, sampleRate: 44100 | 48000): Project {
  assert(sampleRate === 44100 || sampleRate === 48000, '采样率只能是 44100 或 48000');
  return { ...project, settings: { ...project.settings, sampleRate } };
}

export function withNormalize(project: Project, normalize: boolean): Project {
  return { ...project, settings: { ...project.settings, normalize } };
}

export function withLyricLanguage(project: Project, lyricLanguage: LyricLanguage): Project {
  assert(
    lyricLanguage === 'auto' || lyricLanguage === 'ja' || lyricLanguage === 'zh',
    '歌词语言只能是 auto/ja/zh',
  );
  return { ...project, settings: { ...project.settings, lyricLanguage } };
}

/** 切换合成引擎；不删除任何 ext 专有数据（曲线/滑入会保留，切回后恢复）。 */
export function withEngine(project: Project, engine: EngineId): Project {
  assert(isEngineId(engine), '引擎只能是 beepblips-ext 或 beepblips');
  if (project.settings.engine === engine) return project;
  return { ...project, settings: { ...project.settings, engine } };
}

/** 工程时长（秒）与是否进入软警告区间。 */
export function projectDuration(project: Project): { seconds: number; softWarning: boolean } {
  const seconds = secondsAtTick(project.endTick, project.tempoMap, project.ppq ?? PPQ);
  return { seconds, softWarning: seconds > SOFT_DURATION_SECONDS };
}
