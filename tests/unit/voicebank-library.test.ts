import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { VOICES } from '@monoiar/beepblips-ext';
import { VoicebankLibrary } from '../../src/domain/voicebank/library';
import { VoicebankStore } from '../../src/persistence/voicebanks';
import type { Voicebank } from '../../src/domain/voicebank/types';

const reso = VOICES.reso;
if (!reso) throw new Error('缺少 reso');

function record(
  barcode: string,
  name = '自定义',
  tweak: Partial<Voicebank['voice']> = {},
): Voicebank {
  return {
    format: 'bbvb',
    version: 1,
    barcode,
    name,
    engine: { name: 'beepblips-ext', version: '0.1.0' },
    voice: { ...structuredClone(reso), ...tweak } as Voicebank['voice'],
  };
}

describe('音色库', () => {
  let store: VoicebankStore;
  let library: VoicebankLibrary;

  beforeEach(async () => {
    store = new VoicebankStore(new IDBFactory());
    library = new VoicebankLibrary({ store });
    await library.loadCustoms();
  });

  afterEach(async () => {
    await store.close();
  });

  it('内置优先，解析缺失返回 barcode', () => {
    expect(library.builtins).toHaveLength(10);
    expect(library.resolve('reso').entry?.origin).toBe('builtin');
    expect(library.resolve('nope-voice')).toEqual({ entry: null, missing: 'nope-voice' });
  });

  it('旧 barcode bibi 不存在，按普通缺失处理', () => {
    expect(library.get('bibi')).toBeUndefined();
    expect(library.resolve('bibi')).toEqual({ entry: null, missing: 'bibi' });
  });

  it('导入自定义音色后可解析，并写入 IndexedDB', async () => {
    const outcome = await library.importRecord(record('my-voice'));
    expect(outcome.status).toBe('added');
    expect(library.resolve('my-voice').entry?.origin).toBe('custom');

    const stored = await store.get('my-voice');
    expect(stored?.record.barcode).toBe('my-voice');

    const reloaded = new VoicebankLibrary({ store });
    await reloaded.loadCustoms();
    expect(reloaded.customEntries).toHaveLength(1);
  });

  it('同 barcode 相同内容视为已安装，不同内容冲突并建议新 barcode', async () => {
    await library.importRecord(record('my-voice'));
    const same = await library.importRecord(record('my-voice'));
    expect(same.status).toBe('installed');

    const conflict = await library.importRecord(record('my-voice', '改过的名字'));
    expect(conflict.status).toBe('conflict');
    expect(conflict.suggestion).toMatch(/^my-voice-\d+$/);
    // 冲突不写库
    expect((await store.get('my-voice'))?.record.name).toBe('自定义');
  });

  it('拒绝内置保留 barcode 与非法 slug', async () => {
    const reserved = await library.importRecord(record('reso'));
    expect(reserved.status).toBe('invalid-slug');
    expect(reserved.suggestion).toBeTruthy();

    const bad = await library.importRecord(record('Bad Slug'));
    expect(bad.status).toBe('invalid-slug');
  });

  it('删除自定义音色；内置不可删除', async () => {
    await library.importRecord(record('my-voice'));
    expect(await library.deleteCustom('reso')).toBe(false);
    expect(await library.deleteCustom('my-voice')).toBe(true);
    expect(library.resolve('my-voice').missing).toBe('my-voice');
    expect(await store.get('my-voice')).toBeNull();
  });

  it('复制内置音色：新 barcode/name，且不继承 license', async () => {
    const outcome = await library.copyBuiltin('reso', 'my-air', '我的气声');
    expect(outcome.status).toBe('added');
    expect(outcome.entry?.record.name).toBe('我的气声');
    expect(outcome.entry?.record.license).toBeUndefined();
    expect(outcome.entry?.record.voice).toEqual(VOICES.reso);
  });

  it('isAvailable 排除内置与已占用 barcode', async () => {
    expect(library.isAvailable('fresh-name')).toBe(true);
    expect(library.isAvailable('reso')).toBe(false);
    await library.importRecord(record('taken-name'));
    expect(library.isAvailable('taken-name')).toBe(false);
  });
});
