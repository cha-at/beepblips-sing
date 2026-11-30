/** 音色 barcode（slug）规则：3–48 个小写字母/数字/连字符，至少一个字母；内置值与 `builtin-` 前缀保留。 */

/** 内置音色 barcode（保留值，不可用作自定义音色）。 */
export const BUILTIN_BARCODES = [
  'reso',
  'warm',
  'robot',
  'squeak',
  'ghost',
  'giant',
  'radio',
  '8bit',
  'cat',
  'villain',
] as const;

export type BuiltinBarcode = (typeof BUILTIN_BARCODES)[number];

const SLUG_PATTERN = /^(?=.{3,48}$)(?=.*[a-z])[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface SlugIssue {
  code: 'SLUG_FORMAT' | 'SLUG_RESERVED' | 'SLUG_PREFIX';
  message: string;
}

/** 语法校验（不含保留值判断）。 */
export function isValidSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG_PATTERN.test(value);
}

/** 内置保留 barcode。 */
export function isBuiltinBarcode(value: string): value is BuiltinBarcode {
  return (BUILTIN_BARCODES as readonly string[]).includes(value);
}

/** 自定义音色可用的 barcode：语法合法、非内置保留值、非 `builtin-` 前缀。 */
export function validateCustomSlug(value: unknown): SlugIssue | null {
  if (!isValidSlug(value)) {
    return {
      code: 'SLUG_FORMAT',
      message: 'barcode 必须是 3–48 个小写字母/数字/连字符，且至少含一个字母',
    };
  }
  if (isBuiltinBarcode(value)) {
    return { code: 'SLUG_RESERVED', message: `${value} 是内置音色的保留 barcode` };
  }
  if (value.startsWith('builtin-')) {
    return { code: 'SLUG_PREFIX', message: 'barcode 不能以 builtin- 开头' };
  }
  return null;
}

/** 冲突时建议的可用 slug：`my-voice` → `my-voice-2`、`my-voice-3`…… */
export function suggestSlug(base: string, taken: (candidate: string) => boolean): string {
  const root = isValidSlug(base) ? base.replace(/-\d+$/, '') : 'voice';
  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const candidate = `${root}-${suffix}`;
    if (isValidSlug(candidate) && !taken(candidate)) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}
