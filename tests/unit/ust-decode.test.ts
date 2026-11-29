import { describe, expect, it } from 'vitest';
import { decodeUst, supportsShiftJis, UstDecodeError } from '../../src/domain/ust/decode';
import { encodeShiftJis, encodeUtf16, encodeUtf8 } from '../fixtures/ust';
import { hasAllRealUsts, REAL_UST_NAMES, readRealUst } from '../fixtures/ustReal';

const itReal = hasAllRealUsts() ? it : it.skip;

describe('UST 解码', () => {
  it('运行环境支持 shift_jis', () => {
    expect(supportsShiftJis()).toBe(true);
  });

  itReal('自动探测 Shift-JIS（真实夹具）', () => {
    for (const name of REAL_UST_NAMES) {
      const decoded = decodeUst(new Uint8Array(readRealUst(name)));
      expect(decoded.encoding, name).toBe('shift_jis');
      expect(decoded.fromBom).toBe(false);
      expect(decoded.text).toContain('[#SETTING]');
      expect(decoded.warnings.filter((warning) => warning.severity === 'error')).toEqual([]);
    }
  });

  it('UTF-8 与 UTF-8 BOM', () => {
    const body = '[#SETTING]\nTempo=100\n';
    const plain = decodeUst(encodeUtf8(body));
    expect(plain.encoding).toBe('utf-8');
    expect(plain.fromBom).toBe(false);
    expect(plain.text).toBe(body);

    const bom = decodeUst(encodeUtf8(body, true));
    expect(bom.encoding).toBe('utf-8');
    expect(bom.fromBom).toBe(true);
    expect(bom.text).toBe(body);
  });

  it('UTF-16 LE/BE BOM', () => {
    const body = '[#SETTING]\r\nTempo=90\r\n';
    for (const endianness of ['le', 'be'] as const) {
      const decoded = decodeUst(encodeUtf16(body, endianness));
      expect(decoded.encoding).toBe(endianness === 'le' ? 'utf-16le' : 'utf-16be');
      expect(decoded.fromBom).toBe(true);
      expect(decoded.text).toContain('Tempo=90');
    }
  });

  it('手动覆盖编码优先于自动探测', () => {
    const sjis = encodeShiftJis(
      '[#SETTING]\r\nTempo=120\r\n[#0000]\r\nLength=240\r\nLyric=あ\r\nNoteNum=60\r\n',
    );
    const auto = decodeUst(sjis);
    expect(auto.encoding).toBe('shift_jis');
    expect(auto.text).toContain('あ');

    const forced = decodeUst(sjis, 'shift_jis');
    expect(forced.encoding).toBe('shift_jis');
    expect(forced.text).toContain('あ');
  });

  it('用错误编码解码时给出 U+FFFD 警告（可重试）', () => {
    const sjis = encodeShiftJis('あいうえお');
    const wrong = decodeUst(sjis, 'utf-8');
    expect(wrong.encoding).toBe('utf-8');
    expect(wrong.text).toContain('\uFFFD');
    expect(wrong.warnings.map((warning) => warning.code)).toContain('UST_ENCODING_FALLBACK');
  });

  it('识别 Charset=UTF-8 提示', () => {
    const bytes = encodeUtf8('[#VERSION]\r\nCharset=UTF-8\r\n');
    expect(decodeUst(bytes).charsetHint).toBe('utf-8');
  });

  it('空文件抛 UstDecodeError', () => {
    expect(() => decodeUst(new Uint8Array())).toThrowError(UstDecodeError);
  });
});
