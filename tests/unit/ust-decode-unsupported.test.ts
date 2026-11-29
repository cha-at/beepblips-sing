import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 浏览器不支持 Shift-JIS 时必须明确报错，不得以乱码继续。
 * 单独成文件：`supportsShiftJis()` 会缓存结果，需要隔离模块实例。
 */
describe('UST 解码：不支持 shift_jis 的环境', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('抛出 UST_ENCODING 错误而不是乱码', async () => {
    vi.resetModules();
    const RealDecoder = globalThis.TextDecoder;
    // UTF-8 路径保持可用，只让 shift_jis 不可用。
    vi.stubGlobal(
      'TextDecoder',
      class extends RealDecoder {
        constructor(label?: string, options?: TextDecoderOptions) {
          if (label === 'shift_jis') throw new RangeError('unsupported');
          super(label, options);
        }
      },
    );
    const { decodeUst, supportsShiftJis } = await import('../../src/domain/ust/decode');
    expect(supportsShiftJis()).toBe(false);

    const sjisBytes = new Uint8Array([0x82, 0xa0, 0x82, 0xa2]);
    let caught: unknown;
    try {
      decodeUst(sjisBytes);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as { code?: string }).code).toBe('UST_ENCODING');
    expect((caught as Error).message).toContain('Shift-JIS');
  });
});
