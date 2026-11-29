import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// vitest 以 globals: false 运行，Testing Library 不会自动注册清理钩子。
afterEach(() => {
  cleanup();
});

// jsdom 未实现 canvas：默认返回 null 以避免 "Not implemented" 噪声，
// 需要断言的用例在自己的测试里用 vi.spyOn 覆盖。
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = (() =>
    null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}
