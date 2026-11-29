import { describe, expect, it } from 'vitest';
import { createExampleProject } from '../../src/domain/project/example';
import {
  SettingsError,
  lastNoteEnd,
  projectDuration,
  withEndTick,
  withLyricLanguage,
  withMasterGain,
  withNormalize,
  withSampleRate,
  withTempo,
  withTimeSignature,
  withTitle,
  withoutTempo,
} from '../../src/domain/project/settings';
import { validateProject } from '../../src/domain/project/validate';
import { makeNote, makeProject } from '../fixtures/projects';

describe('示例工程', () => {
  it('是合法工程：4 个音符、4 小节、假名歌词', () => {
    const project = createExampleProject();
    const result = validateProject(project, { strict: true });
    expect(result.ok).toBe(true);
    expect(project.notes).toHaveLength(4);
    expect(project.endTick).toBe(4 * 4 * 480);
    expect(project.notes.map((note) => note.lyric)).toEqual(['き', 'ら', 'き', 'ら']);
    expect(project.title).toContain('示例');
  });
});

describe('工程设置', () => {
  it('BPM：新增/覆盖/删除，并保持升序', () => {
    const base = makeProject();
    const added = withTempo(base, 960, 90);
    expect(added.tempoMap).toEqual([
      { tick: 0, bpm: 120 },
      { tick: 960, bpm: 90 },
    ]);

    const overwritten = withTempo(added, 0, 100);
    expect(overwritten.tempoMap[0]).toEqual({ tick: 0, bpm: 100 });

    const removed = withoutTempo(added, 960);
    expect(removed.tempoMap).toHaveLength(1);
    expect(() => withoutTempo(base, 0)).toThrowError(SettingsError);
  });

  it('BPM 越界或非整数位置被拒绝', () => {
    const base = makeProject();
    expect(() => withTempo(base, 0, 10)).toThrowError(SettingsError);
    expect(() => withTempo(base, 0, 500)).toThrowError(SettingsError);
    expect(() => withTempo(base, 1.5, 120)).toThrowError(SettingsError);
  });

  it('拍号与标题校验', () => {
    const base = makeProject();
    expect(withTimeSignature(base, { numerator: 3, denominator: 4 }).timeSignature).toEqual({
      numerator: 3,
      denominator: 4,
    });
    expect(() => withTimeSignature(base, { numerator: 0, denominator: 4 })).toThrowError(
      SettingsError,
    );
    expect(() =>
      withTimeSignature(base, { numerator: 4, denominator: 3 as unknown as 4 }),
    ).toThrowError(SettingsError);

    expect(withTitle(base, '  新名字  ').title).toBe('新名字');
    expect(() => withTitle(base, '   ')).toThrowError(SettingsError);
  });

  it('endTick 不得小于最后一个音符结束', () => {
    const project = makeProject({
      notes: [makeNote({ id: 'a', start: 0, length: 960 })],
      endTick: 3840,
    });
    expect(lastNoteEnd(project)).toBe(960);
    expect(withEndTick(project, 1920).endTick).toBe(1920);
    expect(() => withEndTick(project, 480)).toThrowError(SettingsError);
  });

  it('采样率/归一化/主增益/歌词语言', () => {
    const base = makeProject();
    expect(withSampleRate(base, 48000).settings.sampleRate).toBe(48000);
    expect(() => withSampleRate(base, 22050 as unknown as 44100)).toThrowError(SettingsError);
    expect(withNormalize(base, false).settings.normalize).toBe(false);
    expect(withMasterGain(base, 0.5).settings.masterGain).toBe(0.5);
    expect(() => withMasterGain(base, 2)).toThrowError(SettingsError);
    expect(withLyricLanguage(base, 'zh').settings.lyricLanguage).toBe('zh');
    expect(() => withLyricLanguage(base, 'en' as never)).toThrowError(SettingsError);
  });

  it('时长与软警告', () => {
    const base = makeProject();
    expect(projectDuration(base).softWarning).toBe(false);
    expect(projectDuration(base).seconds).toBeCloseTo(16, 6);
  });
});
