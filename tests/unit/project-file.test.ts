import { describe, expect, it } from 'vitest';
import {
  MAX_BBSONG_BYTES,
  parseProject,
  parseProjectBytes,
  projectFileName,
  sanitizeFileName,
  serializeProject,
  wavFileName,
} from '../../src/domain/project/projectFile';
import { makeNote, makeProject, sequenceNotes } from '../fixtures/projects';

describe('.bbsong 导入导出', () => {
  it('序列化：2 空格缩进、只含规格字段、刷新 updatedAt 与 app.version', () => {
    const project = makeProject({ notes: sequenceNotes([{ id: 'n-0' }]), title: '我的工程' });
    const text = serializeProject(project, {
      now: new Date('2026-02-03T04:05:06.000Z'),
      appVersion: '9.9.9',
    });
    expect(text.startsWith('{\n  "format": "bbsong"')).toBe(true);

    const parsed = JSON.parse(text) as Record<string, unknown>;
    expect(parsed.version).toBe(2);
    expect((parsed.settings as Record<string, unknown>).engine).toBe('beepblips-ext');
    expect(parsed.updatedAt).toBe('2026-02-03T04:05:06.000Z');
    expect(parsed.app).toEqual({ name: 'beepblips-sing', version: '9.9.9' });
    expect(parsed).not.toHaveProperty('selection');
    expect(parsed).not.toHaveProperty('voice');
    expect(Array.isArray(parsed.notes)).toBe(true);
  });

  it('往返：serialize → parse 得到等价工程', () => {
    const project = makeProject({
      notes: sequenceNotes([
        { id: 'n-0', lyric: 'か', midi: 60 },
        { id: 'n-1', lyric: 'ni3', midi: 64 },
      ]),
      lyricLanguage: 'zh',
    });
    const result = parseProject(serializeProject(project));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.title).toBe(project.title);
    expect(result.project.notes).toEqual(project.notes);
    expect(result.project.settings.lyricLanguage).toBe('zh');
    expect(result.project.endTick).toBe(project.endTick);
  });

  it('v2 往返保留引擎、音高曲线与滑入', () => {
    const project = makeProject({
      engine: 'beepblips',
      notes: [
        makeNote({
          id: 'n-0',
          pitchCurve: [
            [0, 0],
            [0.5, 2],
            [1, 0],
          ],
          glideIn: 0.06,
        }),
      ],
    });
    const result = parseProject(serializeProject(project));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.settings.engine).toBe('beepblips');
    expect(result.project.notes[0]?.pitchCurve).toEqual([
      [0, 0],
      [0.5, 2],
      [1, 0],
    ]);
    expect(result.project.notes[0]?.glideIn).toBe(0.06);
  });

  it('v1 文本导入后迁移为 v2 + ext，并提示默认引擎', () => {
    const current = makeProject({ notes: [makeNote({ id: 'n-0' })] });
    const settings = { ...current.settings } as Record<string, unknown>;
    delete settings.engine;
    const text = JSON.stringify({ ...current, version: 1, settings });
    const result = parseProject(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.version).toBe(2);
    expect(result.project.settings.engine).toBe('beepblips-ext');
    expect(result.warnings.map((warning) => warning.code)).toContain('PROJECT_ENGINE_DEFAULTED');
  });

  it('拒绝损坏 JSON、空文件与超大文件', () => {
    expect(parseProject('{ not json').ok).toBe(false);
    expect(parseProject('   ').ok).toBe(false);
    const huge = new Uint8Array(MAX_BBSONG_BYTES + 1);
    const result = parseProjectBytes(huge);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.code).toBe('PROJECT_TOO_LARGE');
  });

  it('拒绝原型污染键', () => {
    // 对象字面量里的 __proto__ 只改原型、不会被序列化，因此直接构造 JSON 文本。
    const base = serializeProject(makeProject());
    const malicious = base.replace('{', '{"__proto__": {"polluted": true},');
    const result = parseProject(malicious);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.code).toBe('PROJECT_UNSAFE_KEY');

    const nested = JSON.stringify({
      ...makeProject(),
      notes: [
        { id: 'a', start: 0, length: 480, midi: 60, lyric: 'か', velocity: 1, constructor: {} },
      ],
    });
    const nestedResult = parseProject(nested);
    expect(nestedResult.ok).toBe(false);
  });

  it('拒绝更高版本与非法结构（带字段路径）', () => {
    const future = parseProject(JSON.stringify({ ...makeProject(), version: 3 }));
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.issues[0]?.path).toBe('version');

    const broken = parseProject(JSON.stringify({ ...makeProject(), notes: [{ id: 'a' }] }));
    expect(broken.ok).toBe(false);
    if (!broken.ok) {
      const paths = broken.issues.map((entry) => entry.path);
      expect(paths).toContain('notes[0].start');
    }
  });

  it('未知字段忽略并警告，不阻止导入', () => {
    const withExtra = { ...makeProject({ notes: [makeNote({ id: 'a' })] }), somethingNew: 1 };
    const result = parseProject(JSON.stringify(withExtra));
    expect(result.ok).toBe(true);
    if (result.ok)
      expect(result.warnings.map((warning) => warning.code)).toContain('PROJECT_UNKNOWN_FIELD');
  });

  it('文件名清洗', () => {
    expect(sanitizeFileName('我的工程')).toBe('我的工程');
    expect(sanitizeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe('a-b-c-d-e-f-g-h-i-j');
    expect(sanitizeFileName('   ')).toBe('project');
    expect(sanitizeFileName('CON')).toBe('_CON');
    expect(sanitizeFileName('x'.repeat(200)).length).toBe(64);
    expect(sanitizeFileName('a\u0000b')).toBe('a-b');
  });

  it('导出文件名使用清洗后的标题', () => {
    expect(projectFileName(makeProject({ title: '夏日/计划' }))).toBe('夏日-计划.bbsong');
    expect(wavFileName(makeProject({ title: '  ' }))).toBe('beepblips-sing.wav');
  });
});
