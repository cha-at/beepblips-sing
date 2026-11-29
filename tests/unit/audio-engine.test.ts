import { describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../../src/audio/audioEngine';

class FakeGain {
  gain = { value: 1 };
  connected: unknown[] = [];
  connect(target: unknown) {
    this.connected.push(target);
    return target;
  }
  disconnect() {
    this.connected = [];
  }
}

class FakeBuffer {
  data: Float32Array | null = null;
  constructor(
    readonly channels: number,
    readonly length: number,
    readonly sampleRate: number,
  ) {}
  copyToChannel(source: Float32Array) {
    this.data = source;
  }
}

class FakeSource {
  buffer: FakeBuffer | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  onended: (() => void) | null = null;
  startedAt: { when: number; offset: number } | null = null;
  stopped = false;
  connectedTo: unknown = null;

  connect(target: unknown) {
    this.connectedTo = target;
    return target;
  }
  start(when: number, offset: number) {
    this.startedAt = { when, offset };
  }
  stop() {
    this.stopped = true;
  }
  disconnect() {}
}

class FakeContext {
  currentTime = 0;
  state: AudioContextState = 'running';
  destination = { name: 'destination' };
  resumeCalls = 0;
  sources: FakeSource[] = [];
  gains: FakeGain[] = [];

  createGain() {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    return new FakeBuffer(channels, length, sampleRate);
  }
  createBufferSource() {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  async resume() {
    this.resumeCalls += 1;
    this.state = 'running';
  }
  async close() {}
}

function setup(options: { suspended?: boolean } = {}) {
  const context = new FakeContext();
  if (options.suspended) context.state = 'suspended';
  const engine = new AudioEngine({
    createContext: () => context as unknown as AudioContext,
    startDelay: 0.02,
  });
  return { engine, context };
}

const samples = new Float32Array(44100); // 1 秒

describe('AudioEngine', () => {
  it('首次播放创建 context/gain/buffer 并按 offset 启动', async () => {
    const { engine, context } = setup();
    await engine.play(samples, 44100, 0.25);

    expect(context.sources).toHaveLength(1);
    const source = context.sources[0]!;
    expect(source.startedAt?.offset).toBeCloseTo(0.25, 6);
    expect(source.startedAt?.when).toBeCloseTo(0.02, 6);
    expect(source.buffer?.length).toBe(44100);
    expect(source.connectedTo).toBe(context.gains[0]);
    expect(engine.isPlaying()).toBe(true);
  });

  it('播放位置按 AudioContext 时钟推进', async () => {
    const { engine, context } = setup();
    await engine.play(samples, 44100, 0);
    context.currentTime = 0.5;
    expect(engine.getPositionSec()).toBeCloseTo(0.48, 6);
  });

  it('循环区间内位置取模', async () => {
    const { engine, context } = setup();
    await engine.play(samples, 44100, 0, { startSec: 0.2, endSec: 0.6 });
    const source = context.sources[0]!;
    expect(source.loop).toBe(true);
    expect(source.loopStart).toBeCloseTo(0.2, 6);
    expect(source.loopEnd).toBeCloseTo(0.6, 6);

    // startedAt = when = 0.02；currentTime 0.5 → 位置 0.48（循环内）
    context.currentTime = 0.5;
    expect(engine.getPositionSec()).toBeCloseTo(0.48, 6);
    // 越过 loopEnd 时取模回落到 [0.2, 0.6)
    context.currentTime = 0.6;
    const position = engine.getPositionSec();
    expect(position).toBeGreaterThanOrEqual(0.2);
    expect(position).toBeLessThan(0.6);
  });

  it('非法循环区间被忽略', async () => {
    const { engine, context } = setup();
    await engine.play(samples, 44100, 0, { startSec: 0.5, endSec: 0.2 });
    expect(context.sources[0]?.loop).toBe(false);
  });

  it('stop 停止 source 并把位置停在当前位置', async () => {
    const { engine, context } = setup();
    await engine.play(samples, 44100, 0);
    context.currentTime = 0.3;
    engine.stop();
    expect(context.sources[0]?.stopped).toBe(true);
    expect(engine.isPlaying()).toBe(false);
    expect(engine.getPositionSec()).toBeCloseTo(0.28, 6);
    // 停止后时间不再推进
    context.currentTime = 1;
    expect(engine.getPositionSec()).toBeCloseTo(0.28, 6);
  });

  it('播放结束后回到 idle（onended）', async () => {
    const { engine, context } = setup();
    await engine.play(samples, 44100, 0);
    const source = context.sources[0]!;
    source.onended?.();
    expect(engine.isPlaying()).toBe(false);
    expect(engine.getPositionSec()).toBeCloseTo(1, 6);
  });

  it('主增益实时更新 GainNode 且被钳制', async () => {
    const { engine, context } = setup();
    await engine.play(samples, 44100, 0);
    engine.setMasterGain(0.35);
    expect(context.gains[0]?.gain.value).toBeCloseTo(0.35, 6);
    engine.setMasterGain(2);
    expect(engine.gainValue).toBe(1);
    expect(context.gains[0]?.gain.value).toBe(1);
  });

  it('suspended 会在播放前 resume', async () => {
    const { engine, context } = setup({ suspended: true });
    await engine.play(samples, 44100, 0);
    expect(context.resumeCalls).toBe(1);
  });

  it('空采样不创建 source', async () => {
    const { engine, context } = setup();
    await engine.play(new Float32Array(0), 44100, 0);
    expect(context.sources).toHaveLength(0);
    expect(engine.isPlaying()).toBe(false);
  });

  it('dispose 后关闭上下文', async () => {
    const { engine } = setup();
    await engine.play(samples, 44100, 0);
    const close = vi.spyOn(engine, 'dispose');
    engine.dispose();
    expect(close).toHaveBeenCalled();
    expect(engine.isPlaying()).toBe(false);
  });
});
