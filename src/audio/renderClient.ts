import type { Voice } from '@monoiar/beepblips';
import type { Project } from '../domain/project/types';
import type {
  RenderOptions,
  RenderRequest,
  RenderResponse,
  SerializedError,
  WavOptions,
} from './protocol';
import { isErrorResponse } from './protocol';

export class RenderError extends Error {
  readonly code: string;

  constructor(error: SerializedError) {
    super(error.message);
    this.name = 'RenderError';
    this.code = error.code;
  }
}

/** 被更新请求取代的渲染（调用方通常直接忽略）。 */
export class SupersededError extends Error {
  readonly code = 'SUPERSEDED' as const;

  constructor() {
    super('该渲染请求已被更新的请求取代');
    this.name = 'SupersededError';
  }
}

type Pending = {
  request: RenderRequest;
  resolve: (response: RenderResponse) => void;
  reject: (error: unknown) => void;
};

export interface RenderClientOptions {
  /** 用于测试注入；默认用 module worker。 */
  createWorker?: () => Worker;
  /** Worker 崩溃后最多重建次数。 */
  maxRebuilds?: number;
}

/**
 * 主线程渲染客户端：
 * 同一时刻最多一个 in-flight；排队只保留最新请求；按 id 丢弃过期响应；
 * Worker 崩溃时重建一次，再失败就报错（不静默）。
 */
export class RenderClient {
  private worker: Worker | null = null;
  private inFlight: Pending | null = null;
  private queued: Pending | null = null;
  private nextId = 1;
  private rebuilds = 0;
  private disposed = false;
  private readonly createWorker: () => Worker;
  private readonly maxRebuilds: number;

  constructor(options: RenderClientOptions = {}) {
    this.createWorker =
      options.createWorker ??
      (() =>
        new Worker(new URL('./render.worker.ts', import.meta.url), {
          type: 'module',
        }));
    this.maxRebuilds = options.maxRebuilds ?? 1;
  }

  get busy(): boolean {
    return this.inFlight !== null || this.queued !== null;
  }

  /** 请求采样（播放/试听）。 */
  async render(project: Project, voice: Voice, options: RenderOptions): Promise<Float32Array> {
    const response = await this.enqueue({ type: 'render', project, voice, options });
    if (!response.ok) throw new RenderError(response.error);
    if (response.kind !== 'samples')
      throw new RenderError({ code: 'RENDER_ERROR', message: '响应类型不匹配' });
    return response.samples;
  }

  /** 请求 WAV 字节（导出）。 */
  async renderWav(project: Project, voice: Voice, options: WavOptions): Promise<Uint8Array> {
    const response = await this.enqueue({ type: 'wav', project, voice, options });
    if (!response.ok) throw new RenderError(response.error);
    if (response.kind !== 'wav')
      throw new RenderError({ code: 'RENDER_ERROR', message: '响应类型不匹配' });
    return response.bytes;
  }

  dispose(): void {
    this.disposed = true;
    this.queued?.reject(new SupersededError());
    this.inFlight?.reject(new SupersededError());
    this.queued = null;
    this.inFlight = null;
    this.worker?.terminate();
    this.worker = null;
  }

  private enqueue(base: Omit<RenderRequest, 'id'>): Promise<RenderResponse> {
    if (this.disposed)
      return Promise.reject(new RenderError({ code: 'DISPOSED', message: '客户端已关闭' }));
    const request = { ...base, id: this.nextId++ } as RenderRequest;
    return new Promise<RenderResponse>((resolve, reject) => {
      const pending: Pending = { request, resolve, reject };
      if (this.inFlight) {
        // 只保留最新一个待发请求，旧排队请求直接标为取代。
        this.queued?.reject(new SupersededError());
        this.queued = pending;
        return;
      }
      this.inFlight = pending;
      this.post(pending);
    });
  }

  private post(pending: Pending): void {
    const worker = this.ensureWorker();
    if (!worker) {
      this.inFlight = null;
      pending.reject(new RenderError({ code: 'WORKER_UNAVAILABLE', message: '渲染线程不可用' }));
      return;
    }
    worker.postMessage(pending.request);
  }

  private ensureWorker(): Worker | null {
    if (this.worker) return this.worker;
    if (this.disposed) return null;
    try {
      const worker = this.createWorker();
      worker.onmessage = (event: MessageEvent<RenderResponse>) => this.onMessage(event.data);
      worker.onerror = (event: ErrorEvent) => {
        event.preventDefault?.();
        this.onWorkerFailure(event.message);
      };
      worker.onmessageerror = () => this.onWorkerFailure('渲染线程消息无法解析');
      this.worker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  private onMessage(response: RenderResponse): void {
    const current = this.inFlight;
    if (!current || current.request.id !== response.id) return; // 过期响应：丢弃
    this.inFlight = null;
    if (isErrorResponse(response)) {
      current.reject(new RenderError(response.error));
    } else {
      current.resolve(response);
    }
    this.drainQueue();
  }

  private drainQueue(): void {
    const next = this.queued;
    if (!next) return;
    this.queued = null;
    this.inFlight = next;
    this.post(next);
  }

  private onWorkerFailure(message: string): void {
    const failed = this.inFlight;
    this.inFlight = null;
    this.worker?.terminate();
    this.worker = null;

    if (this.rebuilds < this.maxRebuilds) {
      this.rebuilds += 1;
      const retry = this.queued ?? failed;
      this.queued = null;
      if (retry) {
        this.inFlight = retry;
        this.post(retry);
        return;
      }
      return;
    }

    const error = new RenderError({ code: 'WORKER_CRASH', message: `渲染线程崩溃：${message}` });
    failed?.reject(error);
    this.queued?.reject(error);
    this.queued = null;
  }
}
