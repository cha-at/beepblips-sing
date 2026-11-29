/// <reference lib="webworker" />
import { executeRenderRequest } from './renderJobs';
import type { RenderRequest } from './protocol';

/** 渲染 Worker：主线程只发结构化请求，Worker 不缓存工程。 */
const context = self as unknown as DedicatedWorkerGlobalScope;

context.onmessage = (event: MessageEvent<RenderRequest>) => {
  const { response, transfer } = executeRenderRequest(event.data);
  context.postMessage(response, transfer);
};
