import { describe, expect, it } from 'vitest';
import { makeNote, makeProject, sequenceNotes } from '../fixtures/projects';
import { countBySeverity, dedupeAndSort, deriveWarnings } from '../../src/store/warnings';
import type { AppWarning } from '../../src/domain/warnings';

describe('警告派生', () => {
  it('空歌词/未支持歌词/静音标记进入警告', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: '' },
      { id: 'b', lyric: '漢字' },
      { id: 'c', lyric: 'っ' },
    ]);
    const warnings = deriveWarnings({ project: makeProject({ notes }) });
    const codes = warnings.map((warning) => warning.code);
    expect(codes).toContain('LYRIC_EMPTY');
    expect(codes).toContain('LYRIC_UNSUPPORTED');
    expect(warnings.find((warning) => warning.code === 'LYRIC_EMPTY')?.noteId).toBe('a');
  });

  it('力度 0 为 info、音域外为 warning', () => {
    const notes = sequenceNotes([
      { id: 'a', velocity: 0 },
      { id: 'b', midi: 8 },
      { id: 'c', midi: 125 },
    ]);
    const warnings = deriveWarnings({ project: makeProject({ notes }) });
    const velocity = warnings.find((warning) => warning.code === 'VELOCITY_ZERO');
    expect(velocity?.severity).toBe('info');
    expect(warnings.filter((warning) => warning.code === 'MIDI_RANGE')).toHaveLength(2);
  });

  it('缺失音色是工程级警告', () => {
    const warnings = deriveWarnings({ project: makeProject(), missingVoice: 'friend-voice' });
    const missing = warnings.find((warning) => warning.code === 'VOICE_MISSING');
    expect(missing?.severity).toBe('warning');
    expect(missing?.message).toContain('friend-voice');
  });

  it('延续音符不相邻时警告', () => {
    const notes = [
      makeNote({ id: 'a', start: 0, length: 480, lyric: 'か' }),
      makeNote({ id: 'b', start: 960, length: 480, lyric: 'ー' }),
    ];
    const warnings = deriveWarnings({ project: makeProject({ notes, endTick: 4000 }) });
    expect(warnings.map((warning) => warning.code)).toContain('LYRIC_CONTINUATION_ORPHAN');
  });

  it('classic 引擎下曲线/滑入可见警告，ext 下不警告', () => {
    const notes = [
      makeNote({
        id: 'a',
        pitchCurve: [
          [0, 0],
          [1, 0],
        ],
        glideIn: 0.06,
      }),
    ];
    const classic = deriveWarnings({
      project: makeProject({ notes, engine: 'beepblips' }),
    });
    const classicCodes = classic.map((warning) => warning.code);
    expect(classicCodes).toContain('ENGINE_PITCH_CURVE_UNSUPPORTED');
    expect(classicCodes).toContain('ENGINE_GLIDE_UNSUPPORTED');

    const ext = deriveWarnings({ project: makeProject({ notes }) });
    const extCodes = ext.map((warning) => warning.code);
    expect(extCodes).not.toContain('ENGINE_PITCH_CURVE_UNSUPPORTED');
    expect(extCodes).not.toContain('ENGINE_GLIDE_UNSUPPORTED');
  });

  it('ext 下首个发声音符的滑入给出 info 警告', () => {
    const warnings = deriveWarnings({
      project: makeProject({ notes: [makeNote({ id: 'a', glideIn: 0.06 })] }),
    });
    const warning = warnings.find((entry) => entry.code === 'GLIDE_NO_PREVIOUS');
    expect(warning?.severity).toBe('info');
    expect(warning?.noteId).toBe('a');
  });

  it('去重与稳定顺序', () => {
    const input: AppWarning[] = [
      { code: 'B_CODE', severity: 'info', message: 'b' },
      { code: 'A_CODE', severity: 'error', message: 'a' },
      { code: 'B_CODE', severity: 'info', message: 'b' },
      { code: 'C_CODE', severity: 'warning', message: 'c', noteId: 'n-1' },
    ];
    const result = dedupeAndSort(input);
    expect(result.map((warning) => warning.code)).toEqual(['A_CODE', 'C_CODE', 'B_CODE']);
    expect(countBySeverity(result)).toEqual({ info: 1, warning: 1, error: 1, problems: 2 });
  });

  it('修复歌词后安静（可重新计算）', () => {
    const bad = makeProject({ notes: sequenceNotes([{ id: 'a', lyric: '漢字' }]) });
    expect(deriveWarnings({ project: bad }).length).toBeGreaterThan(0);
    const fixed = makeProject({ notes: sequenceNotes([{ id: 'a', lyric: 'か' }]) });
    expect(deriveWarnings({ project: fixed })).toEqual([]);
  });
});
