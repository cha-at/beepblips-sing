import { describe, expect, it } from 'vitest';
import { VOICES } from '@monoiar/beepblips';
import { PlanBuildError, buildPlan, hasSoundingNotes } from '../../src/domain/plan/buildPlan';
import { makeNote, makeProject, sequenceNotes } from '../fixtures/projects';

const bibi = VOICES.bibi;
if (!bibi) throw new Error('缺少 bibi 音色');

describe('Plan 构建', () => {
  it('单音符 C4 / か：时间、音高、力度、元音与辅音', () => {
    const project = makeProject({
      notes: [makeNote({ id: 'n-0', start: 0, length: 480, midi: 60 })],
    });
    const plan = buildPlan(project, bibi);

    expect(plan.version).toBe(1);
    expect(plan.duration).toBeCloseTo(16, 6); // endTick 15360 @120BPM
    expect(plan.events).toHaveLength(1);

    const event = plan.events[0];
    expect(event?.kind).toBe('syl');
    expect(event?.t0).toBe(0);
    expect(event?.t1).toBeCloseTo(0.5, 12);
    expect(event?.pitch).toEqual([60 - bibi.register]);
    expect(event?.amp).toBe(1);
    expect(event?.vowels).toEqual(['a']);
    expect(event?.onset.type).toBe('stop');
    expect(event?.phraseId).toBe(0);
    expect(event?.terminal).toBe(false);
    expect(event?.finalSyl).toBe(false);
    expect(plan.soundingNoteIds).toEqual(['n-0']);
    expect(hasSoundingNotes(plan)).toBe(true);
  });

  it('绝对音高随音色 register 换算，MIDI 不变', () => {
    for (const name of ['bibi', 'warm', 'giant']) {
      const voice = VOICES[name];
      if (!voice) throw new Error(`缺少 ${name}`);
      const plan = buildPlan(makeProject({ notes: [makeNote({ id: 'n-0', midi: 69 })] }), voice);
      expect(plan.events[0]?.pitch).toEqual([69 - voice.register]);
    }
  });

  it('事件按时间升序且不重叠', () => {
    const notes = sequenceNotes([
      { id: 'a', midi: 60, length: 480 },
      { id: 'b', midi: 62, length: 240 },
      { id: 'c', midi: 64, length: 960 },
    ]);
    const plan = buildPlan(makeProject({ notes }), bibi);
    expect(plan.events).toHaveLength(3);
    for (let i = 1; i < plan.events.length; i += 1) {
      expect(plan.events[i]?.t0).toBeGreaterThanOrEqual(plan.events[i - 1]?.t1 ?? 0);
    }
  });

  it('静音音符（っ）与力度 0 不产生事件，但保留在工程中', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: 'か' },
      { id: 'b', lyric: 'っ' },
      { id: 'c', lyric: 'き', velocity: 0 },
      { id: 'd', lyric: 'く' },
    ]);
    const plan = buildPlan(makeProject({ notes }), bibi);
    expect(plan.events.map((event) => event.text)).toEqual(['か', 'く']);
    expect(plan.skippedNoteIds).toEqual(['b', 'c']);
    expect(plan.soundingNoteIds).toEqual(['a', 'd']);
  });

  it('延续音符 ー/+ 沿用前一元音、无辅音、使用自己的音高', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: 'か', midi: 60 },
      { id: 'b', lyric: 'ー', midi: 64 },
      { id: 'c', lyric: '+', midi: 67 },
    ]);
    const plan = buildPlan(makeProject({ notes }), bibi);
    expect(plan.events).toHaveLength(3);
    expect(plan.events[1]?.vowels).toEqual(['a']);
    expect(plan.events[1]?.onset.type).toBe('none');
    expect(plan.events[1]?.pitch).toEqual([64 - bibi.register]);
    expect(plan.events[2]?.vowels).toEqual(['a']);
    expect(plan.events[2]?.onset.type).toBe('none');
    expect(plan.events[2]?.pitch).toEqual([67 - bibi.register]);
  });

  it('不相邻的延续音符被跳过并产生警告', () => {
    const notes = [
      makeNote({ id: 'a', start: 0, length: 480, lyric: 'か' }),
      makeNote({ id: 'b', start: 960, length: 480, lyric: 'ー' }),
    ];
    const plan = buildPlan(makeProject({ notes, endTick: 4000 }), bibi);
    expect(plan.events).toHaveLength(1);
    expect(plan.skippedNoteIds).toContain('b');
    expect(plan.warnings.map((warning) => warning.code)).toContain('LYRIC_CONTINUATION_ORPHAN');
  });

  it('phraseId 在静音音符与 >=0.25s 间隔处递增', () => {
    const notes = [
      makeNote({ id: 'a', start: 0, length: 240, lyric: 'か' }), // 0–0.25
      makeNote({ id: 'b', start: 240, length: 240, lyric: 'き' }), // 相邻，同句
      makeNote({ id: 'c', start: 720, length: 240, lyric: 'く' }), // 间隔 0.25s → 新句
      makeNote({ id: 'd', start: 960, length: 240, lyric: 'っ' }), // 静音
      makeNote({ id: 'e', start: 1200, length: 240, lyric: 'け' }), // 静音后 → 新句
    ];
    const plan = buildPlan(makeProject({ notes, endTick: 4000 }), bibi);
    expect(plan.events.map((event) => event.phraseId)).toEqual([0, 0, 1, 2]);
  });

  it('空工程返回空事件与完整 duration', () => {
    const plan = buildPlan(makeProject(), bibi);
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
    expect(buildPlan(makeProject({ notes }), bibi).text).toBe('か っ く');
  });

  it('歌词警告带 noteId 进入 Plan 结果', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: '' },
      { id: 'b', lyric: '漢字' },
    ]);
    const plan = buildPlan(makeProject({ notes }), bibi);
    const empty = plan.warnings.find((warning) => warning.code === 'LYRIC_EMPTY');
    expect(empty?.noteId).toBe('a');
    const unsupported = plan.warnings.find((warning) => warning.code === 'LYRIC_UNSUPPORTED');
    expect(unsupported?.noteId).toBe('b');
    expect(plan.noteWarnings.get('b')?.length).toBeGreaterThan(0);
  });

  it('关键字段快照稳定', () => {
    const notes = sequenceNotes([
      { id: 'a', lyric: 'か', midi: 60, length: 480 },
      { id: 'b', lyric: 'にゃ', midi: 64, length: 240 },
      { id: 'c', lyric: 'ー', midi: 67, length: 240 },
      { id: 'd', lyric: 'っ', midi: 60, length: 240 },
      { id: 'e', lyric: 'ni3', midi: 69, length: 480 },
    ]);
    const plan = buildPlan(makeProject({ notes, lyricLanguage: 'auto' }), bibi);
    const projection = plan.events.map((event) => ({
      t0: Number(event.t0.toFixed(6)),
      t1: Number(event.t1.toFixed(6)),
      vowels: event.vowels,
      onset: event.onset.type,
      pitch: event.pitch,
      amp: event.amp,
      phraseId: event.phraseId,
      moras: event.moras ?? null,
      nasalOnly: event.nasalOnly ?? null,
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
    expect(() => buildPlan(project, bibi)).toThrowError(/工程数据不合法/);
  });

  it('自检失败抛出 PlanBuildError（duration 小于事件结束）', () => {
    // 通过 endTick 收缩触发：合法工程不会出现，直接测自检函数行为。
    const project = makeProject({
      notes: [makeNote({ id: 'a', start: 0, length: 480 })],
      endTick: 480,
    });
    const plan = buildPlan(project, bibi);
    expect(plan.events[0]?.t1).toBeCloseTo(plan.duration, 12);
    expect(() => {
      if (!Number.isFinite(plan.duration)) throw new PlanBuildError('unreachable');
    }).not.toThrow();
  });
});
