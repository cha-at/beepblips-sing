import { CONTROL_CHARACTERS_GLOBAL, hasControlCharacters } from '../text/controlChars';
import type { AppWarning } from '../warnings';

export const MAX_LYRIC_CODE_POINTS = 32;

const WHITESPACE = /\s+/g;

export interface NormalizedLyric {
  /** 实际参与解析的 token（VCV 别名已取最后一个 token）。 */
  token: string;
  /** 原始歌词（NFC + 控制字符替换后）。 */
  raw: string;
  vcvPrefixes: number;
  controlStripped: boolean;
  truncated: boolean;
  warnings: AppWarning[];
}

/**
 * 歌词规范化：
 * NFC → 控制字符替换 → 折叠空白 → 截断 32 码点 → VCV 取最后 token。
 */
export function normalizeLyric(input: string): NormalizedLyric {
  const warnings: AppWarning[] = [];
  const nfc = input.normalize('NFC');
  const controlStripped = hasControlCharacters(nfc);
  const cleaned = controlStripped ? nfc.replace(CONTROL_CHARACTERS_GLOBAL, ' ') : nfc;
  const collapsed = cleaned.replace(WHITESPACE, ' ').trim();

  if (controlStripped) {
    warnings.push({
      code: 'LYRIC_CONTROL_CHARS',
      severity: 'warning',
      message: '歌词中的控制字符已替换为空格',
    });
  }

  let truncated = false;
  let text = collapsed;
  if ([...collapsed].length > MAX_LYRIC_CODE_POINTS) {
    text = [...collapsed].slice(0, MAX_LYRIC_CODE_POINTS).join('');
    truncated = true;
    warnings.push({
      code: 'LYRIC_TRUNCATED',
      severity: 'warning',
      message: `歌词超过 ${MAX_LYRIC_CODE_POINTS} 个字符，已截断`,
    });
  }

  const parts = text.split(' ').filter((part) => part.length > 0);
  const token = parts.length > 0 ? (parts[parts.length - 1] as string) : '';
  const vcvPrefixes = Math.max(0, parts.length - 1);

  return { token, raw: text, vcvPrefixes, controlStripped, truncated, warnings };
}
