import type { Voice } from '../engine/types';
import type { Project } from '../domain/project/types';
import { tickAtSeconds } from '../domain/time/tempoMap';
import { buildNotePreviewProject, buildVoicePreviewProject } from '../domain/plan/previewProject';
import { secondsAtTick } from '../domain/time/tempoMap';
import type { SampleRate, WavOptions } from './protocol';

export interface AudioSessionSettings {
  sampleRate: SampleRate;
  normalize: boolean;
  masterGain: number;
}

/** 需要注入的最小能力（真实实现是 RenderClient / AudioEngine）。 */
export interface RendererLike {
  render(
    project: Project,
    voice: Voice,
    options: { sampleRate: SampleRate; normalize: boolean; seed: 0 },
  ): Promise<Float32Array>;
  renderWav(project: Project, voice: Voice, options: WavOptions): Promise<Uint8Array>;
}

export interface PlayerLike {
  play(
    samples: Float32Array,
    sampleRate: number,
    fromSec?: number,
    loop?: { startSec: number; endSec: number } | null,
  ): Promise<void>;
  stop(): void;
  getPositionSec(): number;
  isPlaying(): boolean;
  setMasterGain(value: number): void;
}

/**
 * 缓存键：只包含会影响采样的因素（主增益不参与）。
 * 用工程内容的稳定序列化做签名。
 */
export function audioSignature(project: Project, settings: AudioSessionSettings): string {
  const payload = JSON.stringify({
    title: project.title,
    voicebank: project.voicebank,
    engine: project.settings.engine,
    ppq: project.ppq,
    tempoMap: project.tempoMap,
    endTick: project.endTick,
    notes: project.notes,
    lyricLanguage: project.settings.lyricLanguage,
    sampleRate: settings.sampleRate,
    normalize: settings.normalize,
  });
  let hash = 2166136261;
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${(hash >>> 0).toString(36)}-${payload.length}`;
}

export interface AudioSessionDeps {
  renderer: RendererLike;
  player: PlayerLike;
  getProject: () => Project;
  getVoice: () => Voice;
  getSettings: () => AudioSessionSettings;
}

/**
 * 音频会话：采样缓存 + 陈旧标记 + 播放/试听/导出入口。
 * 缓存不持有多个版本；工程/音色/采样率/归一化变化后标记 stale，下次播放重新渲染。
 */
export class AudioSession {
  private buffer: Float32Array | null = null;
  private bufferSignature: string | null = null;
  private stale = false;
  private renderedDurationSec = 0;

  constructor(private readonly deps: AudioSessionDeps) {
    this.deps.player.setMasterGain(deps.getSettings().masterGain);
  }

  get hasBuffer(): boolean {
    return this.buffer !== null;
  }

  get isStale(): boolean {
    return this.stale;
  }

  /** 工程/音色/设置变化后调用。 */
  invalidate(): void {
    if (this.bufferSignature === null) return;
    if (this.bufferSignature !== this.currentSignature()) this.stale = true;
  }

  /** 主增益变化：不需要重渲染。 */
  applyMasterGain(value: number): void {
    this.deps.player.setMasterGain(value);
  }

  /** 取当前工程的采样：命中缓存直接用，否则渲染。 */
  async ensureSamples(): Promise<Float32Array> {
    const signature = this.currentSignature();
    if (this.buffer && this.bufferSignature === signature && !this.stale) return this.buffer;

    const { sampleRate, normalize } = this.deps.getSettings();
    const samples = await this.deps.renderer.render(this.deps.getProject(), this.deps.getVoice(), {
      sampleRate,
      normalize,
      seed: 0,
    });
    this.buffer = samples;
    this.bufferSignature = signature;
    this.renderedDurationSec = samples.length / sampleRate;
    this.stale = false;
    return samples;
  }

  /** 从某个 tick 播放；循环区间以 tick 给出。 */
  async play(
    fromTick = 0,
    loop: { startTick: number; endTick: number } | null = null,
  ): Promise<void> {
    const samples = await this.ensureSamples();
    const project = this.deps.getProject();
    const { sampleRate } = this.deps.getSettings();
    const fromSec = this.secondsAtTick(project, fromTick);
    const loopSec = loop
      ? {
          startSec: this.secondsAtTick(project, loop.startTick),
          endSec: this.secondsAtTick(project, loop.endTick),
        }
      : null;
    await this.deps.player.play(samples, sampleRate, fromSec, loopSec);
  }

  stop(): void {
    this.deps.player.stop();
  }

  isPlaying(): boolean {
    return this.deps.player.isPlaying();
  }

  /** 当前播放位置（tick）。 */
  positionTick(): number {
    const project = this.deps.getProject();
    return tickAtSeconds(
      Math.max(0, this.deps.player.getPositionSec()),
      project.tempoMap,
      project.ppq,
    );
  }

  /** 整曲采样时长（秒）；未渲染时按 tempo map 估算。 */
  durationSec(): number {
    if (this.buffer) return this.renderedDurationSec;
    const project = this.deps.getProject();
    return this.secondsAtTick(project, project.endTick);
  }

  /** 音符试听：渲染迷你工程并从 0 播放。 */
  async previewNote(noteId: string): Promise<boolean> {
    const project = this.deps.getProject();
    const preview = buildNotePreviewProject(project, noteId);
    if (!preview) return false;
    return this.playPreviewProject(preview);
  }

  /** 音色试听：固定三音符工程；可传入草稿/候选音色（不写入工程）。 */
  async previewVoice(voiceOverride?: Voice): Promise<void> {
    const project = this.deps.getProject();
    await this.playPreviewProject(buildVoicePreviewProject(project), voiceOverride);
  }

  /** 导出 WAV（不修改工程、不写缓存）。 */
  async exportWav(
    options: {
      range?: { startTick: number; endTick: number };
      sampleRate?: SampleRate;
      normalize?: boolean;
    } = {},
  ): Promise<Uint8Array> {
    const settings = this.deps.getSettings();
    const project = this.deps.getProject();
    return this.deps.renderer.renderWav(project, this.deps.getVoice(), {
      sampleRate: options.sampleRate ?? settings.sampleRate,
      normalize: options.normalize ?? settings.normalize,
      seed: 0,
      masterGain: settings.masterGain,
      ...(options.range ? { range: options.range } : {}),
    });
  }

  private async playPreviewProject(project: Project, voiceOverride?: Voice): Promise<boolean> {
    const { sampleRate, normalize } = this.deps.getSettings();
    const samples = await this.deps.renderer.render(
      project,
      voiceOverride ?? this.deps.getVoice(),
      {
        sampleRate,
        normalize,
        seed: 0,
      },
    );
    if (samples.length === 0) return false;
    await this.deps.player.play(samples, sampleRate, 0, null);
    return true;
  }

  private currentSignature(): string {
    return audioSignature(this.deps.getProject(), this.deps.getSettings());
  }

  private secondsAtTick(project: Project, tick: number): number {
    return secondsAtTick(tick, project.tempoMap, project.ppq);
  }
}
