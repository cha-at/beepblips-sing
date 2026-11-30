import type { EngineId } from '../../engine/types';
import type { Project } from '../project/types';
import { decodeUst, UstDecodeError } from './decode';
import { convertUst, type ConvertOptions } from './convert';
import type { ImportReport } from './report';
import { parseUst } from './parse';
import type { ParsedUst, UstEncoding } from './types';

/** UST 文件大小上限 5 MiB。 */
export const MAX_UST_BYTES = 5 * 1024 * 1024;

export class UstFileTooLargeError extends Error {
  readonly code = 'UST_TOO_LARGE' as const;

  constructor(byteLength: number) {
    super(`UST 文件 ${(byteLength / 1024 / 1024).toFixed(2)} MiB 超过 5 MiB 上限`);
    this.name = 'UstFileTooLargeError';
  }
}

export interface ImportUstOptions {
  voicebank: string;
  fileName: string;
  /** 编码：'auto' 自动探测，或用户手动指定。 */
  encoding?: UstEncoding;
  /** 歌词语言：'auto' 使用自动检测，或用户覆盖。 */
  lyricLanguage?: 'auto' | 'ja' | 'zh';
  /** 目标合成引擎；缺省 beepblips-ext。 */
  engine?: EngineId;
  now?: Date;
  appVersion?: string;
}

export interface ImportUstResult {
  project: Project;
  report: ImportReport;
  parsed: ParsedUst;
  encoding: Exclude<UstEncoding, 'auto'>;
}

/**
 * 完整导入管线：大小检查 → 解码 → 解析 → 转换 → 报告。
 * 任何 error 都以异常中断，调用方不得替换当前工程。
 */
export function importUstBytes(bytes: Uint8Array, options: ImportUstOptions): ImportUstResult {
  if (bytes.length > MAX_UST_BYTES) {
    throw new UstFileTooLargeError(bytes.length);
  }
  if (bytes.length === 0) {
    throw new UstDecodeError('文件为空，无法导入');
  }
  const decoded = decodeUst(bytes, options.encoding ?? 'auto');
  const parsed = parseUst(decoded.text, { fileName: options.fileName });

  const convertOptions: ConvertOptions = {
    voicebank: options.voicebank,
    fileName: options.fileName,
    lyricLanguage: options.lyricLanguage ?? 'auto',
    ...(options.engine ? { engine: options.engine } : {}),
    fileSize: bytes.length,
    encoding: decoded.encoding,
    ...(options.now ? { now: options.now } : {}),
    ...(options.appVersion ? { appVersion: options.appVersion } : {}),
  };
  const { project, report } = convertUst(parsed, convertOptions);
  return { project, report, parsed, encoding: decoded.encoding };
}
