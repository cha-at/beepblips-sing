import type { AppWarning } from '../warnings';

/** 导入对话框可选的编码（'auto' 表示按 BOM/严格 UTF-8/Shift-JIS 顺序探测）。 */
export type UstEncoding = 'auto' | 'utf-8' | 'shift_jis' | 'utf-16le' | 'utf-16be';

export interface DecodedUst {
  text: string;
  /** 实际使用的编码（不会是 'auto'）。 */
  encoding: Exclude<UstEncoding, 'auto'>;
  /** 是否由 BOM 决定。 */
  fromBom: boolean;
  warnings: AppWarning[];
  /** 原始字节中出现 `Charset=UTF-8`（SynthV 导出的常见写法）。 */
  charsetHint: 'utf-8' | null;
}

export class UstDecodeError extends Error {
  readonly code = 'UST_ENCODING' as const;
  readonly warnings: AppWarning[];

  constructor(message: string, warnings: AppWarning[] = []) {
    super(message);
    this.name = 'UstDecodeError';
    this.warnings = warnings;
  }
}

const UTF8_BOM = [0xef, 0xbb, 0xbf];

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  if (bytes.length < prefix.length) return false;
  return prefix.every((byte, index) => bytes[index] === byte);
}

function replacementCharCount(text: string): number {
  let count = 0;
  for (const char of text) {
    if (char === '\uFFFD') count += 1;
  }
  return count;
}

function hasCharsetHint(bytes: Uint8Array): boolean {
  // ASCII-only 子串查找，不需要解码。
  const needle = 'Charset=UTF-8';
  const limit = bytes.length - needle.length;
  for (let i = 0; i <= limit; i += 1) {
    let match = true;
    for (let j = 0; j < needle.length; j += 1) {
      const byte = bytes[i + j];
      if (byte === undefined) {
        match = false;
        break;
      }
      const charCode = byte | 0x20; // ASCII 大小写不敏感
      if (charCode !== (needle.charCodeAt(j) | 0x20)) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

function decodeWith(bytes: Uint8Array, encoding: Exclude<UstEncoding, 'auto'>): string {
  try {
    return new TextDecoder(encoding, { fatal: false }).decode(bytes);
  } catch (error) {
    throw new UstDecodeError(
      `当前环境不支持 ${encoding} 解码：${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function decodeStrict(bytes: Uint8Array, encoding: string): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * 解码 UST 字节：
 * BOM → 严格 UTF-8 → Shift-JIS；手动覆盖优先于自动探测。
 */
export function decodeUst(bytes: Uint8Array, override: UstEncoding = 'auto'): DecodedUst {
  if (bytes.length === 0) {
    throw new UstDecodeError('文件为空，无法解码');
  }
  const warnings: AppWarning[] = [];
  const charsetHint = hasCharsetHint(bytes) ? 'utf-8' : null;

  if (override !== 'auto') {
    let payload = bytes;
    let fromBom = false;
    if (override === 'utf-8' && startsWith(bytes, UTF8_BOM)) {
      payload = bytes.subarray(3);
      fromBom = true;
    } else if (override === 'utf-16le' && startsWith(bytes, [0xff, 0xfe])) {
      payload = bytes.subarray(2);
      fromBom = true;
    } else if (override === 'utf-16be' && startsWith(bytes, [0xfe, 0xff])) {
      payload = bytes.subarray(2);
      fromBom = true;
    }
    const text = decodeWith(payload, override);
    collectReplacementWarning(text, override, warnings);
    return { text, encoding: override, fromBom, warnings, charsetHint };
  }

  if (startsWith(bytes, UTF8_BOM)) {
    const text = decodeWith(bytes.subarray(3), 'utf-8');
    collectReplacementWarning(text, 'utf-8', warnings);
    return { text, encoding: 'utf-8', fromBom: true, warnings, charsetHint };
  }
  if (startsWith(bytes, [0xff, 0xfe])) {
    const text = decodeWith(bytes.subarray(2), 'utf-16le');
    collectReplacementWarning(text, 'utf-16le', warnings);
    return { text, encoding: 'utf-16le', fromBom: true, warnings, charsetHint };
  }
  if (startsWith(bytes, [0xfe, 0xff])) {
    const text = decodeWith(bytes.subarray(2), 'utf-16be');
    collectReplacementWarning(text, 'utf-16be', warnings);
    return { text, encoding: 'utf-16be', fromBom: true, warnings, charsetHint };
  }

  const strictUtf8 = decodeStrict(bytes, 'utf-8');
  if (strictUtf8 !== null) {
    return { text: strictUtf8, encoding: 'utf-8', fromBom: false, warnings, charsetHint };
  }

  if (!supportsShiftJis()) {
    throw new UstDecodeError(
      '当前浏览器不支持 Shift-JIS 解码，请使用较新的浏览器或另存为 UTF-8 后重试',
      [
        {
          code: 'UST_ENCODING',
          severity: 'error',
          message: '当前浏览器不支持 Shift-JIS 解码',
        },
      ],
    );
  }

  const text = decodeWith(bytes, 'shift_jis');
  const replacements = replacementCharCount(text);
  if (replacements > 0) {
    warnings.push({
      code: 'UST_ENCODING_FALLBACK',
      severity: 'warning',
      message: `按 Shift-JIS 解码时出现 ${replacements} 个无法识别的字符（U+FFFD），可在导入对话框中手动指定编码重试`,
      details: { replacements },
    });
  }
  return { text, encoding: 'shift_jis', fromBom: false, warnings, charsetHint };
}

function collectReplacementWarning(
  text: string,
  encoding: Exclude<UstEncoding, 'auto'>,
  warnings: AppWarning[],
): void {
  const replacements = replacementCharCount(text);
  if (replacements > 0) {
    warnings.push({
      code: 'UST_ENCODING_FALLBACK',
      severity: 'warning',
      message: `按 ${encoding} 解码时出现 ${replacements} 个无法识别的字符（U+FFFD）`,
      details: { replacements },
    });
  }
}

let shiftJisSupport: boolean | null = null;

/** 运行环境是否支持 Shift-JIS 解码。 */
export function supportsShiftJis(): boolean {
  if (shiftJisSupport !== null) return shiftJisSupport;
  try {
    new TextDecoder('shift_jis');
    shiftJisSupport = true;
  } catch {
    shiftJisSupport = false;
  }
  return shiftJisSupport;
}
