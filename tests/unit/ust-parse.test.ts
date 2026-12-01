import { describe, expect, it } from 'vitest';
import { parseUst, parseNumber } from '../../src/domain/ust/parse';
import { buildUstText, fixtureF10, fixtureF7 } from '../fixtures/ust';

function codes(parsed: ReturnType<typeof parseUst>): string[] {
  return parsed.warnings.map((warning) => warning.code);
}

describe('UST 解析', () => {
  it('解析段落、键值、音符字段与全局设置', () => {
    const text = buildUstText({
      version: 'UST Version1.2',
      tempo: 150,
      projectName: '测试曲',
      voiceDir: 'C:\\Voice\\foo',
      tracks: 1,
      notes: [
        { length: 240, lyric: 'あ', noteNum: 62, intensity: 80 },
        { length: 480, lyric: 'い', noteNum: 64 },
      ],
    });
    const parsed = parseUst(text);
    expect(parsed.settings.tempo).toBe(150);
    expect(parsed.settings.projectName).toBe('测试曲');
    expect(parsed.settings.voiceDir).toBe('C:\\Voice\\foo');
    expect(parsed.settings.version).toBe('1.2');
    expect(parsed.hasTrackEnd).toBe(true);
    expect(parsed.notes).toHaveLength(2);
    const [first, second] = parsed.notes;
    expect(first).toMatchObject({ length: 240, lyric: 'あ', noteNum: 62, intensity: 80, order: 0 });
    expect(second).toMatchObject({
      length: 480,
      lyric: 'い',
      noteNum: 64,
      intensity: 100,
      order: 1,
    });
  });

  it('缺少 VERSION 只记录 info，不阻止导入', () => {
    const parsed = parseUst(buildUstText({ version: null, notes: [{ length: 480, lyric: 'か' }] }));
    expect(parsed.settings.version).toBeNull();
    expect(codes(parsed)).toContain('UST_VERSION_MISSING');
    expect(parsed.errors).toEqual([]);
  });

  it('非 1.2/2.0 版本给兼容性提示', () => {
    const parsed = parseUst(
      buildUstText({ version: 'UST Version1.0', notes: [{ length: 480, lyric: 'か' }] }),
    );
    const warning = parsed.warnings.find((entry) => entry.code === 'UST_VERSION');
    expect(warning?.severity).toBe('info');
  });

  it('键名大小写不敏感，重复键后者生效', () => {
    const parsed = parseUst(new TextDecoder().decode(fixtureF10()));
    expect(parsed.settings.tempo).toBe(120);
    expect(parsed.notes[0]?.length).toBe(480);
    expect(parsed.notes[0]?.lyric).toBe('か');
    expect(parsed.notes[0]?.noteNum).toBe(60);
    expect(parsed.duplicateKeys).toBeGreaterThan(0);
    expect(codes(parsed)).toContain('UST_DUPLICATE_KEY');
  });

  it('未知段/未知键/无等号行/缺 TRACKEND 都被报告但不崩溃', () => {
    const parsed = parseUst(new TextDecoder().decode(fixtureF10()));
    expect(parsed.unknownSections).toContain('WEIRDSECTION');
    expect(parsed.unknownKeys).toHaveProperty('UnknownKey');
    expect(parsed.unknownKeys).toHaveProperty('UnknownSetting');
    expect(parsed.unknownLines).toBeGreaterThan(0);
    expect(parsed.hasTrackEnd).toBe(false);
    expect(codes(parsed)).toContain('UST_NO_TRACKEND');
  });

  it('表情字段仍然忽略并统计，音高字段改为导入', () => {
    const parsed = parseUst(new TextDecoder().decode(fixtureF10()));
    expect(parsed.ignoredFields.VBR).toBe(1);
    expect(parsed.ignoredFields.PBS).toBeUndefined();
    expect(codes(parsed)).toContain('UST_IGNORED_FIELD');
  });

  it('音高键被消费：不再计入未知键或忽略字段', () => {
    const text = [
      '[#SETTING]',
      'Tempo=120',
      '[#0000]',
      'Length=480',
      'Lyric=か',
      'NoteNum=60',
      'PBType=5',
      'PitchBend=0,-100,0',
      'PBStart=0',
      'PBS=0',
      'PBW=240',
      'PBY=-10,',
      'PBM=',
      '[#TRACKEND]',
    ].join('\r\n');
    const parsed = parseUst(text);
    expect(parsed.unknownKeys).toEqual({});
    expect(parsed.ignoredFields).toEqual({});
    expect(parsed.notes[0]?.pitch?.mode1).toHaveLength(3);
    expect(parsed.notes[0]?.pitch?.mode2).toHaveLength(2);
  });

  it('局部 Tempo 参与音高毫秒换算', () => {
    const text = buildUstText({
      tempo: 120,
      notes: [
        {
          length: 480,
          lyric: 'か',
          tempo: 60,
          extra: { PBS: '0', PBW: '500', PBY: '0' },
        },
      ],
    });
    const parsed = parseUst(text);
    // 60 BPM 时 1 tick = 2.0833 ms，500 ms = 240 tick
    expect(parsed.notes[0]?.pitch?.mode2[1]?.tick).toBeCloseTo(240, 6);
  });

  it('没有音高字段时 pitch 为 null', () => {
    const parsed = parseUst(buildUstText({ tempo: 120, notes: [{ length: 480, lyric: 'か' }] }));
    expect(parsed.notes[0]?.pitch).toBeNull();
  });

  it('非法 Length 跳过且不产生音符', () => {
    const parsed = parseUst(new TextDecoder().decode(fixtureF7()));
    expect(parsed.notes.map((note) => note.lyric)).toEqual(['か', 'き', 'く', 'こ']);
    expect(parsed.skippedNotes).toBe(1);
    expect(codes(parsed)).toContain('UST_NOTE_LENGTH');
  });

  it('NoteNum 缺失按 60、越界钳制并警告', () => {
    const parsed = parseUst(new TextDecoder().decode(fixtureF7()));
    const missing = parsed.notes.find((note) => note.lyric === 'く');
    expect(missing?.noteNum).toBe(60);
    const outOfRange = parsed.notes.find((note) => note.lyric === 'こ');
    expect(outOfRange?.noteNum).toBe(127);
    const noteWarnings = parsed.warnings.filter((entry) => entry.code === 'UST_NOTE_NUM');
    expect(noteWarnings.length).toBeGreaterThanOrEqual(2);
  });

  it('小数 Length/NoteNum 四舍五入并警告', () => {
    const text = [
      '[#SETTING]',
      'Tempo=120',
      '[#0000]',
      'Length=480.4',
      'Lyric=か',
      'NoteNum=60.6',
      '[#TRACKEND]',
    ].join('\r\n');
    const parsed = parseUst(text);
    expect(parsed.notes[0]?.length).toBe(480);
    expect(parsed.notes[0]?.noteNum).toBe(61);
    expect(codes(parsed)).toContain('UST_NOTE_LENGTH');
    expect(codes(parsed)).toContain('UST_NOTE_NUM');
  });

  it('局部 Tempo 只有合法值才保留', () => {
    const text = buildUstText({
      tempo: 120,
      notes: [
        { length: 480, lyric: 'か', tempo: 90 },
        { length: 480, lyric: 'き', tempo: 1000 },
      ],
    });
    const parsed = parseUst(text);
    expect(parsed.notes[0]?.tempo).toBe(90);
    expect(parsed.notes[1]?.tempo).toBeNull();
    expect(codes(parsed)).toContain('UST_TEMPO_LOCAL');
  });

  it('没有段落时给出 error', () => {
    const parsed = parseUst('这是一段普通文本');
    expect(parsed.errors.map((entry) => entry.code)).toContain('UST_NO_SECTIONS');
  });

  it('严格十进制解析', () => {
    expect(parseNumber(' 12 ')).toBe(12);
    expect(parseNumber('-3.5')).toBe(-3.5);
    expect(parseNumber('0x10')).toBeNull();
    expect(parseNumber('12px')).toBeNull();
    expect(parseNumber('NaN')).toBeNull();
    expect(parseNumber('Infinity')).toBeNull();
    expect(parseNumber('')).toBeNull();
  });
});
