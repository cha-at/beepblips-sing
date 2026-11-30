import { ENGINE_META } from '../engine/meta';

/** 应用元信息（帮助/关于使用）。 */
export const ENGINES = {
  /** 默认引擎（beepblips-ext）。 */
  primary: ENGINE_META['beepblips-ext'],
  /** 经典引擎。 */
  classic: ENGINE_META.beepblips,
  /** 引擎主页（仅作链接文本，不发起运行时请求）。 */
  homepage: 'https://monoiar.github.io/beepblips/',
  /** 应用源码（AGPL §13 要求公开托管时提供）。 */
  sourceUrl: 'https://github.com/MonoIAR/beepblips-sing',
} as const;
