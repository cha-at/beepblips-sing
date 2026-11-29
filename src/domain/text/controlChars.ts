/**
 * 控制字符正则（U+0000–U+001F、U+007F）。
 * 这里刻意匹配控制字符，因此关闭 no-control-regex —— 这是需求（拒绝控制字符）。
 */
// eslint-disable-next-line no-control-regex
export const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/;

/** 全局版本，用于 replace。 */
// eslint-disable-next-line no-control-regex
export const CONTROL_CHARACTERS_GLOBAL = /[\u0000-\u001F\u007F]/g;

/** 文本是否包含控制字符。 */
export function hasControlCharacters(text: string): boolean {
  return CONTROL_CHARACTERS.test(text);
}
