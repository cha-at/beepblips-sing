import { describe, expect, it } from 'vitest';
import { VOICES } from '@monoiar/beepblips';
import { RenderClient, RenderError, SupersededError } from '../../src/audio/renderClient';
import type { RenderRequest, RenderResponse } from '../../src/audio/protocol';
import { makeNote, makeProject } from '../fixtures/projects';

const bibi = VOICES.bibi;
if (!bibi) throw new Error('缺少 bibi');

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  readonly sent: RenderRequest[] = [];
  terminated = false;

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(request: RenderRequest): void {
    this.sent.push(request);
  }

  terminate(): void {
    this.terminated = true;
  }

  respond(response: RenderResponse): void {
    this.onmessage?.({ data: response } as MessageEvent);
  }

  crash(message = 'boom'): void {
    this.onerror?.({ message, preventDefault: () => {} } as ErrorEvent);
  }
}

function makeClient(options: { maxRebuilds?: number } = {}) {
  FakeWorker.instances = [];
  const client = new RenderClient({
    createWorker: () => new FakeWorker() as unknown as Worker,
    ...options,
  });
  return { client, worker: () => FakeWorker.instances.at(-1) as FakeWorker };
}

const project = makeProject({ notes: [makeNote({ id: 'a' })] });
const options = { sampleRate: 44100 as const, normalize: true, seed: 0 as const };

describe('渲染客户端', () => {
  it('单请求正常返回采样', async () => {
    const { client, worker } = makeClient();
    const promise = client.render(project, bibi, options);
    expect(worker().sent).toHaveLength(1);
    const request = worker().sent[0] as Extract<RenderRequest, { type: 'render' }>;
    worker().respond({
      id: request.id,
      ok: true,
      kind: 'samples',
      samples: new Float32Array([0.1, 0.2]),
      sampleRate: 44100,
      duration: 0.1,
      planDuration: 16,
    });
    const samples = await promise;
    expect(samples[0]).toBeCloseTo(0.1, 6);
    expect(samples[1]).toBeCloseTo(0.2, 6);
    client.dispose();
  });

  it('同一时刻只有一个在飞；排队只保留最新一个', async () => {
    const { client, worker } = makeClient();
    const first = client.render(project, bibi, options);
    const second = client.render(project, bibi, options);
    const third = client.render(project, bibi, options);
    await expect(second).rejects.toBeInstanceOf(SupersededError);

    expect(worker().sent).toHaveLength(1);
    const firstRequest = worker().sent[0] as Extract<RenderRequest, { type: 'render' }>;
    worker().respond({
      id: firstRequest.id,
      ok: true,
      kind: 'samples',
      samples: new Float32Array([1]),
      sampleRate: 44100,
      duration: 0.1,
      planDuration: 16,
    });
    await first;
    // 第一个完成后才发出最新的请求
    expect(worker().sent).toHaveLength(2);

    const queuedRequest = worker().sent[1] as Extract<RenderRequest, { type: 'render' }>;
    worker().respond({
      id: queuedRequest.id,
      ok: true,
      kind: 'samples',
      samples: new Float32Array([2]),
      sampleRate: 44100,
      duration: 0.1,
      planDuration: 16,
    });
    const thirdSamples = await third;
    expect(thirdSamples[0]).toBe(2);
    client.dispose();
  });

  it('过期响应（未知 id）被丢弃', async () => {
    const { client, worker } = makeClient();
    const promise = client.render(project, bibi, options);
    worker().respond({
      id: 999,
      ok: true,
      kind: 'samples',
      samples: new Float32Array([9]),
      sampleRate: 44100,
      duration: 0.1,
      planDuration: 16,
    });
    let settled = false;
    void promise.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    await Promise.resolve();
    expect(settled).toBe(false);
    client.dispose();
    // dispose 会以 SupersededError 结束未完成请求
    await expect(promise).rejects.toBeInstanceOf(SupersededError);
  });

  it('错误响应转成带 code 的 RenderError', async () => {
    const { client, worker } = makeClient();
    const promise = client.render(project, bibi, options);
    const request = worker().sent[0] as RenderRequest;
    worker().respond({
      id: request.id,
      ok: false,
      error: { code: 'NO_AUDIO', message: '没有可发声音符，无法渲染' },
    });
    await expect(promise).rejects.toBeInstanceOf(RenderError);
    await expect(promise).rejects.toMatchObject({ code: 'NO_AUDIO' });
    client.dispose();
  });

  it('Worker 崩溃后重建一次并重发', async () => {
    const { client, worker } = makeClient();
    const promise = client.render(project, bibi, options);
    const firstWorker = worker();
    firstWorker.crash('segment fault');
    expect(firstWorker.terminated).toBe(true);

    const secondWorker = worker();
    expect(secondWorker).not.toBe(firstWorker);
    expect(secondWorker.sent).toHaveLength(1);
    const retried = secondWorker.sent[0] as RenderRequest;
    secondWorker.respond({
      id: retried.id,
      ok: true,
      kind: 'samples',
      samples: new Float32Array([3]),
      sampleRate: 44100,
      duration: 0.1,
      planDuration: 16,
    });
    const samples = await promise;
    expect(samples[0]).toBe(3);
    client.dispose();
  });

  it('连续崩溃两次后报 WORKER_CRASH，不静默', async () => {
    const { client, worker } = makeClient({ maxRebuilds: 1 });
    const promise = client.render(project, bibi, options);
    worker().crash('first');
    worker().crash('second');
    await expect(promise).rejects.toMatchObject({ code: 'WORKER_CRASH' });
    client.dispose();
  });

  it('dispose 后拒绝新请求', async () => {
    const { client } = makeClient();
    client.dispose();
    await expect(client.render(project, bibi, options)).rejects.toBeInstanceOf(RenderError);
  });

  it('WAV 请求返回字节', async () => {
    const { client, worker } = makeClient();
    const promise = client.renderWav(project, bibi, {
      ...options,
      masterGain: 1,
    });
    const request = worker().sent[0] as RenderRequest;
    expect(request.type).toBe('wav');
    worker().respond({
      id: request.id,
      ok: true,
      kind: 'wav',
      bytes: new Uint8Array([1, 2, 3]),
      sampleRate: 44100,
      duration: 1,
    });
    const bytes = await promise;
    expect(Array.from(bytes)).toEqual([1, 2, 3]);
    client.dispose();
  });
});
