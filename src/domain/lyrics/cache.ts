import type { LyricLanguage } from '../project/types';
import { resolveLyric, type ResolveLyricOptions } from './resolver';
import type { LyricResolution } from './types';

/**
 * 歌词解析缓存。
 * 键 = 引擎 + 语言 + 原始歌词；同一 token 在同一引擎/语言下结果恒定。
 * 不持久化，重新打开工程/应用时重建。
 */
export class LyricCache {
  private readonly cache = new Map<string, LyricResolution>();

  resolve(raw: string, options: ResolveLyricOptions): LyricResolution {
    const key = `${options.engine}\u0000${options.language}\u0000${raw}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const resolution = resolveLyric(raw, options);
    this.cache.set(key, resolution);
    return resolution;
  }

  get size(): number {
    return this.cache.size;
  }

  clear(): void {
    this.cache.clear();
  }
}

/** 语言 key 的显式类型别名，便于调用方按工程设置传参。 */
export type { LyricLanguage };
