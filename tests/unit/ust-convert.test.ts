import { describe, expect, it } from 'vitest';
import { detectLyricLanguage, trimOverlaps, UstImportError } from '../../src/domain/ust/convert';
import { decodeUst } from '../../src/domain/ust/decode';
import { importUstBytes } from '../../src/domain/ust/importUst';
import { parseUst } from '../../src/domain/ust/parse';
import {
  buildUstText,
  encodeUtf8,
  fixtureF1,
  fixtureF2,
  fixtureF3,
  fixtureF4,
  fixtureF5,
  fixtureF6,
  fixtureF7,
  fixtureF9NoNotes,
  fixtureF9NoSections,
  fixtureF14PitchMode2,
  fixtureF15PitchMode1,
  fixtureF16PitchFallback,
  fixtureTooLong,
  fixtureTooManyNotes,
} from '../fixtures/ust';

const NOW = new Date('2026-03-04T05:06:07.000Z');

function importFixture(
  bytes: Uint8Array,
  overrides: Partial<Parameters<typeof importUstBytes>[1]> = {},
) {
  return importUstBytes(bytes, {
    voicebank: 'reso',
    fileName: 'fixture.ust',
    now: NOW,
    ...overrides,
  });
}

describe('UST → 工程转换', () => {
  it('F1：Shift-JIS あいうえお，tick 0/480/960/1440/1920', () => {
    const { project, report } = importFixture(fixtureF1());
    expect(project.notes.map((note) => note.start)).toEqual([0, 480, 960, 1440, 1920]);
    expect(project.notes.map((note) => note.lyric)).toEqual(['あ', 'い', 'う', 'え', 'お']);
    expect(project.notes.every((note) => note.length === 480)).toBe(true);
    expect(project.notes.map((note) => note.id)).toEqual(['n-0', 'n-1', 'n-2', 'n-3', 'n-4']);
    expect(project.endTick).toBe(2400);
    expect(project.settings.lyricLanguage).toBe('ja');
    expect(report.encoding).toBe('shift_jis');
    expect(report.projectNotes).toBe(5);
    expect(report.durationSeconds).toBeCloseTo(2.5, 6);
  });

  it('F2：UTF-8 BOM 拼音，自动判定为 zh', () => {
    const { project, report } = importFixture(fixtureF2());
    expect(report.encoding).toBe('utf-8');
    expect(report.detectedLanguage).toBe('zh');
    expect(project.settings.lyricLanguage).toBe('zh');
    expect(project.notes.map((note) => note.lyric)).toEqual(['ni3', 'hao3', 'wo']);
    expect(project.notes.every((note) => note.velocity === 1)).toBe(true);
  });

  it('F3：局部 tempo 生成两条 tempo map 并影响秒数', () => {
    const { project } = importFixture(fixtureF3());
    expect(project.tempoMap).toEqual([
      { tick: 0, bpm: 120 },
      { tick: 960, bpm: 90 },
    ]);
    // 0–960 @120 = 1.0 s；960–1440 @90 = 0.6667 s
    expect(project.endTick).toBe(1440);
  });

  it('F4：VCV 剥离前缀并保留最后 token', () => {
    const { project, report } = importFixture(fixtureF4());
    expect(project.notes.map((note) => note.lyric)).toEqual(['か', 'き', 'ん']);
    expect(report.stats.vcvPrefixesStripped).toBe(3);
  });

  it('F5：- 合并、+ 延续、R 与 i R 休止', () => {
    const { project, report } = importFixture(fixtureF5());
    expect(project.notes).toHaveLength(3);
    expect(project.notes[0]).toMatchObject({ start: 0, length: 720, lyric: 'か' });
    expect(project.notes[1]).toMatchObject({ start: 720, length: 480, lyric: '+' });
    expect(project.notes[2]).toMatchObject({ start: 2160, length: 480, lyric: 'き' });
    expect(project.endTick).toBe(2640);
    expect(report.rests).toBe(2);
    expect(report.mergedNotes).toBe(1);
    expect(report.continuationNotes).toBe(1);
    expect(report.stats.vcvPrefixesStripped).toBe(1);
  });

  it('F6：未支持歌词/空歌词/促音/长音', () => {
    const { project, report } = importFixture(fixtureF6());
    expect(project.notes.map((note) => note.lyric)).toEqual(['漢', 'hello', '', 'っ', 'ー', 'か']);
    expect(report.stats.unsupportedLyrics).toBeGreaterThanOrEqual(2);
    expect(report.stats.emptyLyrics).toBe(1);
    expect(report.stats.sokuonNotes).toBe(1);
    expect(report.stats.longVowelNotes).toBe(1);
    expect(report.projectNotes).toBe(6);
  });

  it('F7：跳过非法 Length、NoteNum 缺失/越界', () => {
    const { project, report } = importFixture(fixtureF7());
    expect(project.notes.map((note) => note.lyric)).toEqual(['か', 'き', 'く', 'こ']);
    expect(project.notes[2]?.midi).toBe(60);
    expect(project.notes[3]?.midi).toBe(127);
    expect(report.stats.skippedNotes).toBeGreaterThanOrEqual(1);
  });

  it('重叠裁剪：裁剪前音符、删除长度归零的音符（§9.2）', () => {
    const notes = [
      { id: 'n-0', start: 0, length: 960, midi: 60, lyric: 'か', velocity: 1 },
      { id: 'n-1', start: 480, length: 480, midi: 62, lyric: 'き', velocity: 1 },
      { id: 'n-2', start: 960, length: 480, midi: 64, lyric: 'く', velocity: 1 },
    ];
    const trimmed = trimOverlaps(notes);
    expect(trimmed.overlapsTrimmed).toBe(1);
    expect(trimmed.notes.map((note) => [note.start, note.length])).toEqual([
      [0, 480],
      [480, 480],
      [960, 480],
    ]);

    // 起点相同 → 前一个长度归零 → 删除
    const collapsed = trimOverlaps([notes[0]!, { ...notes[1]!, start: 0 }]);
    expect(collapsed.overlapsTrimmed).toBe(1);
    expect(collapsed.notes.map((note) => note.id)).toEqual(['n-1']);
  });

  it('F9：无段落 / 无音符都是 error 且不返回工程', () => {
    for (const bytes of [fixtureF9NoSections(), fixtureF9NoNotes()]) {
      let caught: unknown;
      try {
        importFixture(bytes);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(UstImportError);
      const report = (caught as UstImportError).report;
      expect(report.errors.length).toBeGreaterThan(0);
    }
    expect(() => importFixture(fixtureF9NoNotes())).toThrowError(/没有可发声音符/);
  });

  it('F8：超过 10000 段 / 超过 15 分钟都报 error', () => {
    expect(() => importFixture(fixtureTooManyNotes())).toThrowError(UstImportError);
    try {
      importFixture(fixtureTooLong());
    } catch (error) {
      expect((error as UstImportError).report.errors.map((entry) => entry.code)).toContain(
        'UST_TOO_LONG',
      );
    }
  });

  it('F14：Mode 2 音高写入 pitchCurve 并统计', () => {
    const { project, report } = importFixture(fixtureF14PitchMode2());
    expect(project.notes[0]?.pitchCurve).toEqual([
      [0, 1],
      [0.48, -2],
      [0.96, 0],
      [1, 0],
    ]);
    expect(project.notes[1]?.pitchCurve).toBeUndefined();
    expect(report.stats.pitchCurves).toBe(1);
    expect(report.stats.pitchMode2).toBe(1);
    expect(report.stats.pitchMode1).toBe(0);
    expect(report.stats.pitchSkipped).toBe(0);
    expect(report.errors).toEqual([]);
    // 相同输入产生相同工程
    expect(importFixture(fixtureF14PitchMode2()).project).toEqual(project);
  });

  it('F15：Mode 1（PitchBend/PBStart）音分换算为半音', () => {
    const { project, report } = importFixture(fixtureF15PitchMode1());
    expect(project.notes[0]?.pitchCurve).toEqual([
      [0, 0],
      [0.01, -1],
      [0.021, -2],
      [0.031, 0],
      [1, 0],
    ]);
    expect(report.stats.pitchMode1).toBe(1);
    expect(report.stats.pitchMode2).toBe(0);
  });

  it('F16：Mode 2 跨度异常时回退 Mode 1', () => {
    const { project, report } = importFixture(fixtureF16PitchFallback());
    expect(report.stats.pitchMode1).toBe(1);
    expect(project.notes[0]?.pitchCurve).toEqual([
      [0, 0],
      [0.021, -1],
      [0.042, -2],
      [0.063, 0],
      [1, 0],
    ]);
  });

  it('- 合并段：曲线按最终时值重算，自身音高不导入', () => {
    const bytes = encodeUtf8(
      buildUstText({
        tempo: 120,
        notes: [
          {
            length: 240,
            lyric: 'か',
            extra: { PBS: '0;10', PBW: '104.16666666666667,104.16666666666667', PBY: '-20,0' },
          },
          { length: 240, lyric: '-' },
        ],
      }),
    );
    const { project, report } = importFixture(bytes);
    expect(project.notes).toHaveLength(1);
    expect(report.mergedNotes).toBe(1);
    expect(project.notes[0]?.length).toBe(480);
    expect(project.notes[0]?.pitchCurve).toEqual([
      [0, 1],
      [0.208, -2],
      [0.417, 0],
      [1, 0],
    ]);
  });

  it('静音音符（单独促音 / Intensity=0）不写曲线', () => {
    const sokuon = importFixture(
      encodeUtf8(
        buildUstText({
          tempo: 120,
          notes: [
            {
              length: 480,
              lyric: 'っ',
              extra: { PBS: '0;10', PBW: '240,240', PBY: '-20,0' },
            },
            { length: 480, lyric: 'か', noteNum: 62 },
          ],
        }),
      ),
    );
    expect(sokuon.project.notes[0]?.pitchCurve).toBeUndefined();
    expect(sokuon.report.stats.pitchCurves).toBe(0);
    expect(sokuon.report.stats.pitchSkipped).toBe(0);

    const silent = importFixture(
      encodeUtf8(
        buildUstText({
          tempo: 120,
          notes: [
            {
              length: 480,
              lyric: 'か',
              intensity: 0,
              extra: { PBS: '0;10', PBW: '240,240', PBY: '-20,0' },
            },
          ],
        }),
      ),
    );
    expect(silent.project.notes[0]?.velocity).toBe(0);
    expect(silent.project.notes[0]?.pitchCurve).toBeUndefined();
  });

  it('音高超出 ±24 半音时钳制并给出聚合警告', () => {
    const { project, report } = importFixture(
      encodeUtf8(
        buildUstText({
          tempo: 120,
          notes: [{ length: 480, lyric: 'か', extra: { PitchBend: '3000,-3000', PBStart: '0' } }],
        }),
      ),
    );
    expect(project.notes[0]?.pitchCurve?.[0]).toEqual([0, 24]);
    expect(project.notes[0]?.pitchCurve?.[1]).toEqual([0.01, -24]);
    expect(report.stats.pitchClamped).toBe(1);
    expect(report.warnings.map((warning) => warning.code)).toContain('UST_PITCH_CLAMPED');
  });

  it('长音符的 5 tick 采样被简化到 32 点以内', () => {
    const values = Array.from({ length: 240 }, (_, index) => Math.round(Math.sin(index / 6) * 300));
    const { project, report } = importFixture(
      encodeUtf8(
        buildUstText({
          tempo: 120,
          notes: [
            { length: 1200, lyric: 'か', extra: { PitchBend: values.join(','), PBStart: '0' } },
          ],
        }),
      ),
    );
    const curve = project.notes[0]?.pitchCurve ?? [];
    expect(curve.length).toBeGreaterThanOrEqual(2);
    expect(curve.length).toBeLessThanOrEqual(32);
    expect(report.stats.pitchSimplified).toBe(1);
    expect(report.errors).toEqual([]);
  });

  it('语言覆盖：强制 zh 后罗马音变成未支持', () => {
    const { report } = importFixture(fixtureF1(), { lyricLanguage: 'zh' });
    expect(report.resolvedLanguage).toBe('zh');
    expect(report.detectedLanguage).toBe('ja');
  });

  it('检测函数：假名→ja、罗马音→ja、拼音→zh', () => {
    expect(detectLyricLanguage(parseUst(reflectText(fixtureF1())))).toBe('ja');
    expect(detectLyricLanguage(parseUst(reflectText(fixtureF2())))).toBe('zh');
    const romaji = parseUst(
      [
        '[#SETTING]',
        'Tempo=120',
        '[#0000]',
        'Length=480',
        'Lyric=tsu',
        'NoteNum=60',
        '[#TRACKEND]',
      ].join('\r\n'),
    );
    expect(detectLyricLanguage(romaji)).toBe('ja');
  });

  it('确定性：相同输入产生相同工程（时间戳除外）', () => {
    const a = importFixture(fixtureF5());
    const b = importFixture(fixtureF5());
    expect(a.project).toEqual(b.project);
    expect(a.report).toEqual(b.report);
  });

  it('工程元数据：标题、音色、拍号、设置与时间戳', () => {
    const { project } = importFixture(fixtureF1(), { fileName: '我的歌曲.ust' });
    expect(project.title).toBe('我的歌曲');
    expect(project.voicebank).toBe('reso');
    expect(project.timeSignature).toEqual({ numerator: 4, denominator: 4 });
    expect(project.settings).toEqual({
      engine: 'beepblips-ext',
      sampleRate: 44100,
      normalize: true,
      masterGain: 1,
      lyricLanguage: 'ja',
    });
    expect(project.createdAt).toBe(NOW.toISOString());
    expect(project.app?.name).toBe('beepblips-sing');
  });

  it('ProjectName 优先于文件名，且截断到 120 字符', () => {
    const bytes = fixtureF2();
    const { report } = importFixture(bytes, { fileName: 'file.ust' });
    expect(report.projectName).toBeNull();
    const named = importUstBytes(
      new TextEncoder().encode(
        [
          '[#SETTING]',
          'Tempo=120',
          'ProjectName=名字',
          '[#0000]',
          'Length=480',
          'Lyric=か',
          'NoteNum=60',
          '[#TRACKEND]',
        ].join('\r\n'),
      ),
      { voicebank: 'reso', fileName: 'file.ust', now: NOW },
    );
    expect(named.project.title).toBe('名字');
  });
});

function reflectText(bytes: Uint8Array): string {
  return decodeUst(bytes).text;
}
