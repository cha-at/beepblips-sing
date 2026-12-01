import { describe, expect, it } from 'vitest';
import { importUstBytes } from '../../src/domain/ust/importUst';
import { hasAllRealUsts, REAL_UST_NAMES, readRealUst } from '../fixtures/ustReal';

const NOW = new Date('2026-04-05T06:07:08.000Z');

const load = (name: string): Uint8Array => new Uint8Array(readRealUst(name));

/** 真实歌曲夹具 golden；夹具缺失时整组跳过。 */
describe.skipIf(!hasAllRealUsts())('UST 真实夹具 golden', () => {
  it('F11 demo-for-format-ref.ust：4 音符、1140 ticks、+ 延续、版本缺失、表情字段忽略', () => {
    const { project, report } = importUstBytes(load('demo-for-format-ref.ust'), {
      voicebank: 'reso',
      fileName: 'demo-for-format-ref.ust',
      now: NOW,
    });
    expect(report.encoding).toBe('shift_jis');
    expect(report.version).toBeNull();
    expect(report.globalTempo).toBe(120);
    expect(report.noteSections).toBe(4);
    expect(report.projectNotes).toBe(4);
    expect(report.totalTicks).toBe(1140);
    expect(project.notes.map((note) => note.lyric)).toEqual(['あ', 'い', 'う', '+']);
    expect(project.notes.map((note) => [note.start, note.length])).toEqual([
      [0, 240],
      [240, 240],
      [480, 480],
      [960, 180],
    ]);
    expect(report.continuationNotes).toBe(1);
    expect(report.stats.ignoredFields.PBS).toBeGreaterThan(0);
    expect(report.stats.ignoredFields.PBY).toBeGreaterThan(0);
    expect(report.stats.ignoredFields.PBM).toBeGreaterThan(0);
    expect(report.warnings.map((warning) => warning.code)).toContain('UST_VERSION_MISSING');
    expect(report.errors).toEqual([]);
  });

  it('F12 rusino - looping the rooms.ust：344 段、123360 ticks、罗马音判 ja', () => {
    const { project, report } = importUstBytes(load('rusino - looping the rooms.ust'), {
      voicebank: 'reso',
      fileName: 'rusino - looping the rooms.ust',
      now: NOW,
    });
    expect(report.encoding).toBe('shift_jis');
    expect(report.globalTempo).toBe(162);
    expect(report.noteSections).toBe(344);
    expect(report.totalTicks).toBe(123360);
    expect(report.detectedLanguage).toBe('ja');
    expect(project.settings.lyricLanguage).toBe('ja');
    expect(report.rests).toBe(19);
    expect(report.continuationNotes).toBe(1);
    expect(report.errors).toEqual([]);
    // 罗马音全部映射到假名读音（保留原文歌词）
    expect(project.notes.some((note) => note.lyric === 'tsu')).toBe(true);
    expect(report.stats.unsupportedLyrics).toBe(0);
  });

  it('F13 ぺぽよ - 拝啓.ust：247 段、95520 ticks、含 i R', () => {
    const { project, report } = importUstBytes(load('ぺぽよ - 拝啓.ust'), {
      voicebank: 'reso',
      fileName: 'ぺぽよ - 拝啓.ust',
      now: NOW,
    });
    expect(report.encoding).toBe('shift_jis');
    expect(report.globalTempo).toBe(147);
    expect(report.noteSections).toBe(247);
    expect(report.totalTicks).toBe(95520);
    expect(report.detectedLanguage).toBe('ja');
    expect(report.rests).toBe(38); // 37 个 R + 1 个 i R
    expect(report.stats.vcvPrefixesStripped).toBe(1);
    expect(project.notes.every((note) => !note.lyric.includes(' '))).toBe(true);
    expect(report.errors).toEqual([]);
  });

  it('golden 快照：三份真实夹具的报告摘要与开头音符', () => {
    const names = REAL_UST_NAMES;
    const summary = names.map((name) => {
      const { project, report } = importUstBytes(load(name), {
        voicebank: 'reso',
        fileName: name,
        now: NOW,
      });
      const lastNote = project.notes.at(-1);
      return {
        name,
        tempo: report.globalTempo,
        encoding: report.encoding,
        version: report.version,
        language: report.resolvedLanguage,
        tickCount: report.totalTicks,
        durationSeconds: Number(report.durationSeconds.toFixed(4)),
        sections: report.noteSections,
        notes: report.projectNotes,
        rests: report.rests,
        merged: report.mergedNotes,
        continuations: report.continuationNotes,
        silent: report.silentNotes,
        unsupported: report.stats.unsupportedLyrics,
        vcv: report.stats.vcvPrefixesStripped,
        ignored: Object.fromEntries(Object.entries(report.stats.ignoredFields).sort()),
        warningCodes: [...new Set(report.warnings.map((warning) => warning.code))].sort(),
        firstNotes: project.notes.slice(0, 6).map((note) => ({
          start: note.start,
          length: note.length,
          midi: note.midi,
          lyric: note.lyric,
        })),
        // 只固定结构字段：音高曲线内容随导入实现变化，不进入 golden 摘要。
        lastNote: lastNote
          ? {
              id: lastNote.id,
              length: lastNote.length,
              lyric: lastNote.lyric,
              midi: lastNote.midi,
              start: lastNote.start,
              velocity: lastNote.velocity,
            }
          : null,
        endTick: project.endTick,
      };
    });
    expect(summary).toMatchSnapshot();
  });
});
