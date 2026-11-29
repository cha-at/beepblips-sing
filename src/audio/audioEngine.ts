export interface LoopRangeSeconds {
  startSec: number;
  endSec: number;
}

export interface AudioEngineOptions {
  /** 测试注入；默认 new AudioContext()。 */
  createContext?: () => AudioContext;
  /** 首次播放前的调度提前量（秒）。 */
  startDelay?: number;
}

/**
 * 播放引擎：AudioContext + GainNode(masterGain) + AudioBufferSourceNode。
 * 播放位置以 AudioContext 时钟为准（不靠 RAF 累加）。
 */
export class AudioEngine {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private masterGain = 1;
  private offsetSec = 0;
  private startedAt = 0;
  private playing = false;
  private loop: LoopRangeSeconds | null = null;
  private durationSec = 0;
  private readonly createContext: () => AudioContext;
  private readonly startDelay: number;

  constructor(options: AudioEngineOptions = {}) {
    this.createContext = options.createContext ?? (() => new AudioContext());
    this.startDelay = options.startDelay ?? 0.02;
  }

  /** 创建/恢复 AudioContext；必须在用户手势链里调用。 */
  async ensureContext(): Promise<AudioContext> {
    if (!this.context) {
      this.context = this.createContext();
      this.gain = this.context.createGain();
      this.gain.gain.value = this.masterGain;
      this.gain.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') {
      await this.context.resume();
    }
    return this.context;
  }

  setMasterGain(value: number): void {
    this.masterGain = Math.min(1, Math.max(0, value));
    if (this.gain) this.gain.gain.value = this.masterGain;
  }

  get gainValue(): number {
    return this.masterGain;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getPositionSec(): number {
    if (!this.context || !this.playing) return this.offsetSec;
    const elapsed = this.context.currentTime - this.startedAt;
    const raw = this.offsetSec + Math.max(0, elapsed);
    if (this.loop && this.loop.endSec > this.loop.startSec) {
      const loopLength = this.loop.endSec - this.loop.startSec;
      if (raw > this.loop.startSec) {
        return this.loop.startSec + ((raw - this.loop.startSec) % loopLength);
      }
    }
    return Math.min(raw, this.durationSec);
  }

  /** 播放采样。fromSec 越界时从 0 开始；循环区间非法时忽略循环。 */
  async play(
    samples: Float32Array,
    sampleRate: number,
    fromSec = 0,
    loop: LoopRangeSeconds | null = null,
  ): Promise<void> {
    if (samples.length === 0) return;
    const context = await this.ensureContext();
    this.stopSource();

    const buffer = context.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);

    const duration = samples.length / sampleRate;
    this.durationSec = duration;
    const offset = fromSec >= duration ? 0 : Math.max(0, fromSec);
    const validLoop = loop && loop.endSec > loop.startSec && loop.startSec < duration ? loop : null;
    this.loop = validLoop;

    const source = context.createBufferSource();
    source.buffer = buffer;
    if (validLoop) {
      source.loop = true;
      source.loopStart = validLoop.startSec;
      source.loopEnd = Math.min(validLoop.endSec, duration);
    }
    if (this.gain) source.connect(this.gain);
    else source.connect(context.destination);
    source.onended = () => {
      if (this.source !== source) return;
      this.playing = false;
      this.offsetSec = this.durationSec;
      this.source = null;
    };

    const when = context.currentTime + this.startDelay;
    source.start(when, offset);
    this.source = source;
    this.startedAt = when;
    this.offsetSec = offset;
    this.playing = true;
  }

  stop(): void {
    const position = this.getPositionSec();
    this.stopSource();
    this.playing = false;
    this.offsetSec = position;
  }

  dispose(): void {
    this.stopSource();
    this.playing = false;
    this.gain?.disconnect();
    void this.context?.close();
    this.context = null;
    this.gain = null;
  }

  private stopSource(): void {
    if (!this.source) return;
    const source = this.source;
    this.source = null;
    try {
      source.onended = null;
      source.stop();
      source.disconnect();
    } catch {
      // 已停止的 source 再次 stop 会抛错，忽略即可。
    }
  }
}
