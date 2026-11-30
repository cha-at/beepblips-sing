/** 引擎错误码 → 中文提示；诊断面板仍保留原始 code/message。 */

const ENGINE_ERROR_TEXT: Record<string, string> = {
  BEEP_VOICE: '音色参数不合法',
  BEEP_OPTION: '渲染选项不合法',
  BEEP_CONTOURS: '语调轮廓参数不合法',
  BEEP_PLAN: 'Plan 数据不合法',
  BEEP_PLAN_VERSION: 'Plan 版本不受当前引擎支持',
  BEEP_PITCH: '音高或音高曲线不合法',
  BEEP_NOTATION: '记谱标记冲突',
  BEEP_SCORE: '乐谱数据不合法',
  BEEP_SAMPLE_RATE: '采样率不受支持',
  BEEP_NORMALIZE: '归一化参数不合法',
  BEEP_NO_AUDIO: '当前环境没有可用的 AudioContext',
  BEEP_NO_BLOB: '当前环境不支持 Blob URL',
  BEEP_EMPTY_AUDIO: '音频缓冲区为空',
  NO_AUDIO: '没有可发声音符',
  PROJECT_INVALID: '工程数据不合法',
};

/** 把带 code 的引擎/渲染错误转成可读中文；其它错误保留原文。 */
export function formatAudioError(error: unknown): string {
  if (error !== null && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') {
      const text = ENGINE_ERROR_TEXT[code];
      if (text) return `${text}（${code}）`;
    }
  }
  return error instanceof Error ? error.message : String(error);
}
