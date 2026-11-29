import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 真实歌曲 UST 夹具不随仓库分发。
 * 把它们放进 tests/fixtures/ust-real/ 后，相关 golden / E2E 用例自动启用；缺失时跳过。
 */
export const REAL_UST_DIR = join(process.cwd(), 'tests', 'fixtures', 'ust-real');

export const REAL_UST_NAMES = [
  'demo-for-format-ref.ust',
  'rusino - looping the rooms.ust',
  'ぺぽよ - 拝啓.ust',
] as const;

export function hasRealUst(name: string): boolean {
  return existsSync(join(REAL_UST_DIR, name));
}

export function hasAllRealUsts(): boolean {
  return REAL_UST_NAMES.every((name) => hasRealUst(name));
}

export function readRealUst(name: string): Buffer {
  return readFileSync(join(REAL_UST_DIR, name));
}
