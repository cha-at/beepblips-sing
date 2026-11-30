import { describe, expect, it } from 'vitest';
import { createDefaultProject } from '../../src/domain/project/defaults';
import { MAX_NOTES, validateProject } from '../../src/domain/project/validate';
import { makeNote, makeProject } from '../fixtures/projects';

describe('工程校验', () => {
  it('默认工程通过严格校验', () => {
    const result = validateProject(createDefaultProject(), { strict: true });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.warnings).toEqual([]);
  });

  it('拒绝非对象/错误格式/错误版本', () => {
    expect(validateProject(null).ok).toBe(false);
    expect(validateProject([]).ok).toBe(false);
    const wrongFormat = validateProject({ ...makeProject(), format: 'other' });
    expect(wrongFormat.ok).toBe(false);
    if (!wrongFormat.ok) expect(wrongFormat.errors.map((e) => e.code)).toContain('PROJECT_FORMAT');

    const future = validateProject({ ...makeProject(), version: 3 });
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.errors[0]?.message).toContain('升级应用');
  });

  it('ppq 必须为 480', () => {
    const result = validateProject({ ...makeProject(), ppq: 960 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.code).toBe('PROJECT_PPQ');
  });

  it('拒绝重叠音符', () => {
    const overlapping = makeProject({
      notes: [
        makeNote({ id: 'a', start: 0, length: 480 }),
        makeNote({ id: 'b', start: 240, length: 480 }),
      ],
      endTick: 15360,
    });
    const result = validateProject(overlapping, { strict: true });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.map((error) => error.code)).toContain('PROJECT_NOTE_OVERLAP');
    }
  });

  it('拒绝乱序音符', () => {
    const unsorted = makeProject({
      notes: [
        makeNote({ id: 'a', start: 960, length: 480 }),
        makeNote({ id: 'b', start: 0, length: 480 }),
      ],
      endTick: 15360,
    });
    const result = validateProject(unsorted, { strict: true });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.map((error) => error.code)).toContain('PROJECT_NOTE_ORDER');
    }
  });

  it('拒绝 endTick 不足与重复 ID', () => {
    const overflow = validateProject(
      makeProject({ notes: [makeNote({ id: 'a', start: 0, length: 800 })], endTick: 480 }),
    );
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) expect(overflow.errors.map((e) => e.code)).toContain('PROJECT_NOTE_OVERFLOW');

    const duplicate = validateProject(
      makeProject({
        notes: [makeNote({ id: 'same', start: 0 }), makeNote({ id: 'same', start: 480 })],
      }),
    );
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.errors.map((e) => e.code)).toContain('PROJECT_NOTE_ID');
  });

  it('拒绝非法字段值与控制字符', () => {
    const base = makeProject();
    const cases: Array<[string, Record<string, unknown>]> = [
      ['midi', { notes: [makeNote({ id: 'a', midi: 200 })] }],
      ['length', { notes: [makeNote({ id: 'a', length: 0 })] }],
      ['velocity', { notes: [makeNote({ id: 'a', velocity: 3 })] }],
      ['masterGain', { settings: { ...base.settings, masterGain: 2 } }],
      ['sampleRate', { settings: { ...base.settings, sampleRate: 22050 } }],
      ['lyricLanguage', { settings: { ...base.settings, lyricLanguage: 'en' } }],
      ['title', { title: '   ' }],
      ['voicebank', { voicebank: 'Bad Slug' }],
    ];
    for (const [label, override] of cases) {
      const result = validateProject({ ...base, ...override } as unknown);
      expect(result.ok, label).toBe(false);
    }

    const control = validateProject(
      makeProject({ notes: [makeNote({ id: 'a', lyric: 'a\u0001b' })] }),
    );
    expect(control.ok).toBe(false);
  });

  it('未知字段只警告不拒绝', () => {
    const withUnknown = {
      ...makeProject(),
      extraTopLevel: 1,
      notes: [{ ...makeNote({ id: 'a' }), extraNoteField: true }],
    };
    const result = validateProject(withUnknown);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const codes = result.warnings.map((warning) => warning.code);
      expect(codes.filter((code) => code === 'PROJECT_UNKNOWN_FIELD').length).toBe(2);
    }
  });

  it('缺少 lyricLanguage 的旧文件按 auto 兼容并警告', () => {
    const project = makeProject();
    const settings = { ...project.settings } as Record<string, unknown>;
    delete settings.lyricLanguage;
    const result = validateProject({ ...project, settings });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.warnings.map((warning) => warning.code)).toContain('PROJECT_LYRIC_LANGUAGE');
      expect(result.project.settings.lyricLanguage).toBe('auto');
    }
  });

  it('超过 15 分钟拒绝、超过 10 分钟警告', () => {
    const slow = makeProject({ tempoMap: [{ tick: 0, bpm: 20 }] });
    // 20 BPM：1 拍 = 3 s = 480 ticks；15 分钟 = 300 拍 = 144000 ticks
    const tooLong = validateProject({ ...slow, endTick: 20 * 15 * 480 + 480 });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.errors.map((e) => e.code)).toContain('PROJECT_TOO_LONG');

    const longWarn = validateProject({ ...slow, endTick: 20 * 11 * 480 });
    expect(longWarn.ok).toBe(true);
    if (longWarn.ok) expect(longWarn.warnings.map((w) => w.code)).toContain('PROJECT_LONG');
  });

  it('音符数量上限', () => {
    const notes = Array.from({ length: MAX_NOTES + 1 }, (_, index) =>
      makeNote({ id: `n-${index}`, start: index * 480, length: 480 }),
    );
    const result = validateProject(makeProject({ notes, endTick: (MAX_NOTES + 2) * 480 }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.map((e) => e.code)).toContain('PROJECT_TOO_MANY_NOTES');
  });

  it('保留非法时间戳为警告并丢弃', () => {
    const result = validateProject({ ...makeProject(), createdAt: 'not-a-date' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.warnings.map((w) => w.code)).toContain('PROJECT_TIMESTAMP');
      expect(result.project.createdAt).toBeUndefined();
    }
  });

  it('v1 缺 engine 迁移到 v2 + ext 并给 info 提示', () => {
    const current = makeProject();
    const settings = { ...current.settings } as Record<string, unknown>;
    delete settings.engine;
    const result = validateProject({ ...current, version: 1, settings });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.project.version).toBe(2);
      expect(result.project.settings.engine).toBe('beepblips-ext');
      expect(result.warnings.map((warning) => warning.code)).toContain('PROJECT_ENGINE_DEFAULTED');
    }
  });

  it('v2 缺 engine 拒绝；非法 engine 拒绝', () => {
    const current = makeProject();
    const settings = { ...current.settings } as Record<string, unknown>;
    delete settings.engine;
    const missing = validateProject({ ...current, settings });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.errors.map((error) => error.code)).toContain('PROJECT_ENGINE');

    const unknown = validateProject({
      ...current,
      settings: { ...current.settings, engine: 'other' },
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.errors.map((error) => error.code)).toContain('PROJECT_ENGINE');
  });

  it('音高曲线：合法、补端点、非法值拒绝', () => {
    const partial = validateProject(
      makeProject({
        notes: [
          makeNote({
            id: 'a',
            pitchCurve: [
              [0.25, 1],
              [0.5, 2],
            ],
          }),
        ],
      }),
    );
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.project.notes[0]?.pitchCurve).toEqual([
        [0, 1],
        [0.25, 1],
        [0.5, 2],
        [1, 2],
      ]);
    }

    for (const curve of [
      [[0, 0]],
      [
        [0, 0],
        [0.5, 0],
        [0.5, 1],
        [1, 0],
      ],
      [
        [0, 0],
        [1.5, 0],
      ],
      [
        [0, Number.NaN],
        [1, 0],
      ],
    ]) {
      const result = validateProject(
        makeProject({ notes: [makeNote({ id: 'a', pitchCurve: curve as never })] }),
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.errors.map((error) => error.code)).toContain('PROJECT_PITCH_CURVE');
    }
  });

  it('滑入：0 被移除，越界拒绝', () => {
    const zero = validateProject(makeProject({ notes: [makeNote({ id: 'a', glideIn: 0 })] }));
    expect(zero.ok).toBe(true);
    if (zero.ok) expect(zero.project.notes[0]?.glideIn).toBeUndefined();

    const tooLong = validateProject(makeProject({ notes: [makeNote({ id: 'a', glideIn: 0.6 })] }));
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.errors.map((error) => error.code)).toContain('PROJECT_GLIDE');
  });
});
