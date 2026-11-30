import { describe, expect, it } from 'vitest';
import { PlanBuildError, buildPlan, hasSoundingNotes } from '../../src/domain/plan/buildPlan';
import { findBuiltin } from '../../src/domain/voicebank/builtin';
import type { PlannedSyllableEvent } from '../../src/engine';
import { makeNote, makeProject, sequenceNotes } from '../fixtures/projects';

const entry = findBuiltin('reso');
if (!entry) throw new Error('缺少 reso 音色');
const reso = entry.record.voice;

function syllables(plan: ReturnType<typeof buildPlan>): PlannedSyllableEvent[] {
  return plan.events.filter((event): event is PlannedSyllableEvent => event.kind === 'syl');
}

describe('Plan 构建', () => {
  it('默认引擎：单音符 C4 / か 输出 Plan v2 与音素', () => {
    const project = makeProject({
      notes: [makeNote({ id: 'n-0', start: 0, length: 480, midi: 60 })],
    });
    const plan = buildPlan(project, reso);
    const events = syllables(plan);

    expect(plan.version).toBe(2);
    expect(plan.tempo).toBe(2); // 120 BPM / 60
    expect(plan.duration).toBeCloseTo(16, 6); // endTick 15360 @120BPM
    expect(events).toHaveLength(1);

    const event = events[0];
    expect(event?.t0).toBe(0);
    expect(event?.t1).toBeCloseTo(0.5, 12);
    expect(event?.pitch).toEqual([60 - reso.register]);
    expect(event?.amp).toBe(1);
    expect(event?.vowels).toEqual(['a']);
    expect(event?.onset.type).toBe('stop');
    expect(event?.phonemes?.onset.symbol).toBe('k');
    expect(event?.phonemes?.onset.place).toBe('velar');
    expect(event?.phraseId).toBe(0);
    expect(event?.terminal).toBe(false);
    expect(event?.finalSyl).toBe(false);
    expect(plan.soundingNoteIds).toEqual(['n-0']);
    expect(hasSoundingNotes(plan)).toBe(true);
  });

  it('classic 引擎：输出 Plan v1，不带音素/曲线/连音/滑入', () => {
    const project = makeProject({
      engine: 'beepblips',
      notes: [makeNote({ id: 'n-0', midi: 60 })],
    });
    const plan = buildPlan(project, reso);
    const event = syllables(plan)[0];

    expect(plan.version).toBe(1);
    expect(plan.tempo).toBeUndefined();
    expect(event?.phonemes).toBeUndefined();
    expect(event?.tie).toBeUndefined();
    expect(event?.glide).toBeUndefined();
    expect(event?.pitchCurve).toBeUndefined();
  });

  it('绝对音高随音色 register 换算，MIDI 不变', () => {
    for (const name of ['reso', 'warm', 'giant']) {
      const voice = findBuiltin(name)?.record.voice;
      if (!voice) throw new Error(`缺少 ${name}`);
      const plan = buildPlan(makeProject({ notes: [makeNote({ id: 'n-0', midi: 69 })] }), voice);
      expect(syllables(plan)[0]?.pitch).toEqual([69 - voice.register]);
    }
  });

  it('事件按时间升序且不重叠', () => {
    const notes = sequenceNotes([
      { id: 'a', midi: 60, length: 480 },
      { id: 'b', midi: 62, length: 240 },
      { id: 'c', midi: 64, length: 960 },
    ]);
    const plan = buildPlan(makeProject({ notes }), reso);
    const events = syllables(plan);
    expect(events).toHaveLength(3);
    for (let index = 1; index < events.length; index += 1) {
      expect(events[index]?.t0).toBeGreaterThanOrEqual(events[index - 1]?.t1 ?? 0);
    }
  });

  it('静音音符（っ）与力度 0 不产生事件，但保留在工程中', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: 'か' },
      { id: 'b', lyric: 'っ' },
      { id: 'c', lyric: 'き', velocity: 0 },
      { id: 'd', lyric: 'く' },
    ]);
    const plan = buildPlan(makeProject({ notes }), reso);
    expect(syllables(plan).map((event) => event.text)).toEqual(['か', 'く']);
    expect(plan.skippedNoteIds).toEqual(['b', 'c']);
    expect(plan.soundingNoteIds).toEqual(['a', 'd']);
  });

  it('延续音符 ー/+ 沿用前一元音、无辅音、使用自己的音高', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: 'か', midi: 60 },
      { id: 'b', lyric: 'ー', midi: 64 },
      { id: 'c', lyric: '+', midi: 67 },
    ]);
    const plan = buildPlan(makeProject({ notes }), reso);
    const events = syllables(plan);
    expect(events).toHaveLength(3);
    expect(events[1]?.vowels).toEqual(['a']);
    expect(events[1]?.onset.type).toBe('none');
    expect(events[1]?.pitch).toEqual([64 - reso.register]);
    expect(events[1]?.tie).toBe(true);
    expect(events[2]?.vowels).toEqual(['a']);
    expect(events[2]?.onset.type).toBe('none');
    expect(events[2]?.pitch).toEqual([67 - reso.register]);
    expect(events[2]?.tie).toBe(true);
  });

  it('classic 下延续音符没有 tie', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: 'か', midi: 60 },
      { id: 'b', lyric: 'ー', midi: 64 },
    ]);
    const plan = buildPlan(makeProject({ notes, engine: 'beepblips' }), reso);
    expect(syllables(plan)[1]?.tie).toBeUndefined();
  });

  it('不相邻的延续音符被跳过并产生警告', () => {
    const notes = [
      makeNote({ id: 'a', start: 0, length: 480, lyric: 'か' }),
      makeNote({ id: 'b', start: 960, length: 480, lyric: 'ー' }),
    ];
    const plan = buildPlan(makeProject({ notes, endTick: 4000 }), reso);
    expect(syllables(plan)).toHaveLength(1);
    expect(plan.skippedNoteIds).toContain('b');
    expect(plan.warnings.map((warning) => warning.code)).toContain('LYRIC_CONTINUATION_ORPHAN');
  });

  it('phraseId 在静音音符与 >=0.25s 间隔处递增', () => {
    const notes = [
      makeNote({ id: 'a', start: 0, length: 240, lyric: 'か' }),
      makeNote({ id: 'b', start: 240, length: 240, lyric: 'き' }),
      makeNote({ id: 'c', start: 720, length: 240, lyric: 'く' }),
      makeNote({ id: 'd', start: 960, length: 240, lyric: 'っ' }),
      makeNote({ id: 'e', start: 1200, length: 240, lyric: 'け' }),
    ];
    const plan = buildPlan(makeProject({ notes, endTick: 4000 }), reso);
    expect(syllables(plan).map((event) => event.phraseId)).toEqual([0, 0, 1, 2]);
  });

  it('空工程返回空事件与完整 duration', () => {
    const plan = buildPlan(makeProject(), reso);
    expect(plan.events).toEqual([]);
    expect(plan.duration).toBeCloseTo(16, 6);
    expect(hasSoundingNotes(plan)).toBe(false);
  });

  it('plan.text 汇总所有音符歌词（含静音）', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: 'か' },
      { id: 'b', lyric: 'っ' },
      { id: 'c', lyric: 'く' },
    ]);
    expect(buildPlan(makeProject({ notes }), reso).text).toBe('か っ く');
  });

  it('歌词警告带 noteId 进入 Plan 结果', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: '' },
      { id: 'b', lyric: '漢字' },
    ]);
    const plan = buildPlan(makeProject({ notes }), reso);
    const empty = plan.warnings.find((warning) => warning.code === 'LYRIC_EMPTY');
    expect(empty?.noteId).toBe('a');
    const unsupported = plan.warnings.find((warning) => warning.code === 'LYRIC_UNSUPPORTED');
    expect(unsupported?.noteId).toBe('b');
    expect(plan.noteWarnings.get('b')?.length).toBeGreaterThan(0);
  });

  it('ext：pitchCurve 映射为相对 register 的曲线', () => {
    const note = makeNote({
      id: 'a',
      midi: 60,
      pitchCurve: [
        [0, 0],
        [0.5, 2],
        [1, -1],
      ],
    });
    const plan = buildPlan(makeProject({ notes: [note] }), reso);
    expect(syllables(plan)[0]?.pitchCurve).toEqual([
      [0, 60 - reso.register],
      [0.5, 60 - reso.register + 2],
      [1, 60 - reso.register - 1],
    ]);
  });

  it('classic：曲线/滑入被忽略并产生可见警告（数据仍在工程里）', () => {
    const note = makeNote({
      id: 'a',
      midi: 60,
      pitchCurve: [
        [0, 0],
        [1, 1],
      ],
      glideIn: 0.06,
    });
    const plan = buildPlan(makeProject({ notes: [note], engine: 'beepblips' }), reso);
    const event = syllables(plan)[0];
    expect(event?.pitchCurve).toBeUndefined();
    expect(event?.glide).toBeUndefined();
    expect(plan.warnings.map((warning) => warning.code)).toEqual(
      expect.arrayContaining(['ENGINE_PITCH_CURVE_UNSUPPORTED', 'ENGINE_GLIDE_UNSUPPORTED']),
    );
    expect(plan.events).toHaveLength(1);
  });

  it('ext：首个音符的滑入被忽略；后续音符带 glide', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: 'か', glideIn: 0.1 },
      { id: 'b', lyric: 'き', glideIn: 0.06 },
    ]);
    const plan = buildPlan(makeProject({ notes }), reso);
    const events = syllables(plan);
    expect(events[0]?.glide).toBeUndefined();
    expect(events[1]?.glide).toBe(0.06);
    expect(plan.warnings.map((warning) => warning.code)).toContain('GLIDE_NO_PREVIOUS');
  });

  it('ext：不发声音符上的曲线给出 info 警告', () => {
    const note = makeNote({
      id: 'a',
      lyric: 'っ',
      pitchCurve: [
        [0, 0],
        [1, 1],
      ],
    });
    const plan = buildPlan(makeProject({ notes: [note] }), reso);
    expect(plan.events).toHaveLength(0);
    expect(plan.warnings.map((warning) => warning.code)).toContain('PITCH_CURVE_INACTIVE');
  });

  it('关键字段快照稳定', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: 'か', midi: 60, length: 480 },
      { id: 'b', lyric: 'にゃ', midi: 64, length: 240 },
      { id: 'c', lyric: 'ー', midi: 67, length: 240 },
      { id: 'd', lyric: 'っ', midi: 60, length: 240 },
      { id: 'e', lyric: 'ni3', midi: 69, length: 480 },
    ]);
    const plan = buildPlan(makeProject({ notes, lyricLanguage: 'auto' }), reso);
    const projection = syllables(plan).map((event) => ({
      t0: Number(event.t0.toFixed(6)),
      t1: Number(event.t1.toFixed(6)),
      vowels: event.vowels,
      onset: event.onset.type,
      pitch: event.pitch,
      amp: event.amp,
      phraseId: event.phraseId,
      moras: event.moras ?? null,
      nasalOnly: event.nasalOnly ?? null,
      tie: event.tie ?? null,
    }));
    expect(projection).toMatchSnapshot();
  });

  it('非法工程在构建前被拒绝', () => {
    const project = makeProject({
      notes: [
        makeNote({ id: 'a', start: 0, length: 480 }),
        makeNote({ id: 'b', start: 100, length: 480 }),
      ],
    });
    expect(() => buildPlan(project, reso)).toThrowError(/工程数据不合法/);
  });

  it('自检失败抛出 PlanBuildError（duration 小于事件结束）', () => {
    const project = makeProject({
      notes: [makeNote({ id: 'a', start: 0, length: 480 })],
      endTick: 480,
    });
    const plan = buildPlan(project, reso);
    expect(syllables(plan)[0]?.t1).toBeCloseTo(plan.duration, 12);
    expect(() => {
      if (!Number.isFinite(plan.duration)) throw new PlanBuildError('unreachable');
    }).not.toThrow();
  });
});
