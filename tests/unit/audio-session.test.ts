import { describe, expect, it } from 'vitest';
import { VOICES, type Voice } from '@monoiar/beepblips';
import {
  AudioSession,
  audioSignature,
  type PlayerLike,
  type RendererLike,
} from '../../src/audio/audioSession';
import {
  buildNotePreviewProject,
  buildVoicePreviewProject,
} from '../../src/domain/plan/previewProject';
import { makeNote, makeProject } from '../fixtures/projects';
import type { Project } from '../../src/domain/project/types';
import type { SampleRate } from '../../src/audio/protocol';

const bibi = VOICES.bibi;
if (!bibi) throw new Error('缺少 bibi');

describe('音频签名', () => {
  it('区分引擎与音高曲线', () => {
    const project = makeProject({ notes: [makeNote({ id: 'a' })] });
    const settings = { sampleRate: 44100 as const, normalize: true, masterGain: 1 };
    const ext = audioSignature(project, settings);
    const classic = audioSignature(
      { ...project, settings: { ...project.settings, engine: 'beepblips' } },
      settings,
    );
    const curve = audioSignature(
      {
        ...project,
        notes: [
          {
            ...project.notes[0]!,
            pitchCurve: [
              [0, 0],
              [1, 1],
            ],
          },
        ],
      },
      settings,
    );
    expect(classic).not.toBe(ext);
    expect(curve).not.toBe(ext);
  });
});

function fakeRenderer(): RendererLike & { renderCalls: number; wavCalls: number } {
  const renderer = {
    renderCalls: 0,
    wavCalls: 0,
    async render(_project: Project, _voice: Voice, options: { sampleRate: SampleRate }) {
      renderer.renderCalls += 1;
      return new Float32Array(options.sampleRate); // 1 秒
    },
    async renderWav() {
      renderer.wavCalls += 1;
      return new Uint8Array([82, 73, 70, 70]);
    },
  };
  return renderer;
}

function fakePlayer(): PlayerLike & {
  played: Array<{ from: number; loop: unknown }>;
  gain: number;
} {
  let playing = false;
  let position = 0;
  const player = {
    played: [] as Array<{ from: number; loop: unknown }>,
    gain: 1,
    async play(_samples: Float32Array, _rate: number, from = 0, loop: unknown = null) {
      playing = true;
      position = from;
      player.played.push({ from, loop });
    },
    stop() {
      playing = false;
    },
    getPositionSec() {
      return position;
    },
    isPlaying() {
      return playing;
    },
    setMasterGain(value: number) {
      player.gain = value;
    },
  };
  return player;
}

function setup(overrides: { project?: Project } = {}) {
  let project =
    overrides.project ??
    makeProject({ notes: [makeNote({ id: 'a' }), makeNote({ id: 'b', start: 480 })] });
  const settings = { sampleRate: 44100 as SampleRate, normalize: true, masterGain: 1 };
  const renderer = fakeRenderer();
  const player = fakePlayer();
  const session = new AudioSession({
    renderer,
    player,
    getProject: () => project,
    getVoice: () => bibi as Voice,
    getSettings: () => settings,
  });
  return {
    session,
    renderer,
    player,
    settings,
    setProject: (next: Project) => {
      project = next;
    },
  };
}

describe('音频会话：缓存与陈旧', () => {
  it('首次播放渲染一次，第二次命中缓存', async () => {
    const { session, renderer, player } = setup();
    await session.play(0);
    await session.play(0);
    expect(renderer.renderCalls).toBe(1);
    expect(player.played).toHaveLength(2);
  });

  it('工程变化后标记陈旧并重新渲染', async () => {
    const { session, renderer, setProject } = setup();
    await session.play(0);
    expect(session.isStale).toBe(false);

    setProject(makeProject({ notes: [makeNote({ id: 'a', midi: 64 })] }));
    session.invalidate();
    expect(session.isStale).toBe(true);

    await session.play(0);
    expect(renderer.renderCalls).toBe(2);
    expect(session.isStale).toBe(false);
  });

  it('采样率/归一化变化也会让缓存失效，主增益不会', async () => {
    const { session, renderer, settings } = setup();
    await session.play(0);

    settings.masterGain = 0.5;
    session.invalidate();
    expect(session.isStale).toBe(false);
    session.applyMasterGain(0.5);

    settings.sampleRate = 48000;
    session.invalidate();
    expect(session.isStale).toBe(true);
    await session.play(0);
    expect(renderer.renderCalls).toBe(2);
  });

  it('签名对内容敏感、对主增益不敏感', () => {
    const project = makeProject({ notes: [makeNote({ id: 'a' })] });
    const base = { sampleRate: 44100 as SampleRate, normalize: true, masterGain: 1 };
    expect(audioSignature(project, base)).toBe(
      audioSignature(project, { ...base, masterGain: 0.2 }),
    );
    expect(audioSignature(project, base)).not.toBe(
      audioSignature(makeProject({ notes: [makeNote({ id: 'a', midi: 61 })] }), base),
    );
  });

  it('播放时把 tick 换算成秒并传递循环区间', async () => {
    const { session, player } = setup();
    await session.play(480, { startTick: 480, endTick: 960 });
    expect(player.played[0]?.from).toBeCloseTo(0.5, 6);
    expect(player.played[0]?.loop).toEqual({ startSec: 0.5, endSec: 1 });
  });

  it('位置换算回 tick', async () => {
    const { session, player } = setup();
    await session.play(0);
    player.getPositionSec = () => 0.5;
    expect(session.positionTick()).toBeCloseTo(480, 6);
  });

  it('音符试听渲染迷你工程，延续音符带上前一个发声音符', async () => {
    const project = makeProject({
      notes: [
        makeNote({ id: 'a', start: 0, length: 480, lyric: 'か' }),
        makeNote({ id: 'b', start: 480, length: 480, lyric: 'ー' }),
      ],
    });
    const preview = buildNotePreviewProject(project, 'b');
    expect(preview?.notes).toHaveLength(2);
    expect(preview?.notes[0]?.id).toBe('p-0');
    expect(preview?.notes[0]?.start).toBe(0);
    expect(preview?.notes[1]?.start).toBe(480);

    const { session, renderer, player } = setup({ project });
    await session.previewNote('b');
    expect(renderer.renderCalls).toBe(1);
    expect(player.played[0]?.from).toBe(0);
  });

  it('音色试听固定 3 音符', () => {
    const preview = buildVoicePreviewProject(makeProject());
    expect(preview.notes.map((note) => note.midi)).toEqual([60, 64, 67]);
    expect(preview.notes.every((note) => note.lyric === 'ら')).toBe(true);
  });

  it('导出 WAV 使用工程设置与主增益，且不写缓存', async () => {
    const { session, renderer, settings } = setup();
    settings.masterGain = 0.8;
    const bytes = await session.exportWav({ range: { startTick: 0, endTick: 960 } });
    expect(Array.from(bytes)).toEqual([82, 73, 70, 70]);
    expect(renderer.wavCalls).toBe(1);
    expect(session.hasBuffer).toBe(false);
  });
});
