import type { EngineId, EngineMeta } from './types';

/**
 * 引擎版本与能力表。
 *
 * 版本必须与 package.json / 锁文件里的精确版本一致；契约测试
 * （tests/unit/engine-contract.test.ts）会读取安装包校验，防止漂移。
 */
export const ENGINE_META: Readonly<Record<EngineId, EngineMeta>> = {
  'beepblips-ext': {
    id: 'beepblips-ext',
    packageName: '@monoiar/beepblips-ext',
    version: '0.1.0',
    capabilities: {
      planVersion: 2,
      pitchCurve: true,
      glide: true,
      tie: true,
      phonemes: true,
    },
  },
  beepblips: {
    id: 'beepblips',
    packageName: '@monoiar/beepblips',
    version: '1.0.0',
    capabilities: {
      planVersion: 1,
      pitchCurve: false,
      glide: false,
      tie: false,
      phonemes: false,
    },
  },
};

export const ENGINE_ORDER: readonly EngineId[] = ['beepblips-ext', 'beepblips'];
