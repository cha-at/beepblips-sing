/** WAV（RIFF/WAVE）解析辅助，用于导出与契约测试。 */

export interface ParsedWav {
  riff: string;
  wave: string;
  audioFormat: number;
  channels: number;
  sampleRate: number;
  byteRate: number;
  blockAlign: number;
  bitsPerSample: number;
  dataSize: number;
  bytes: Uint8Array;
  /** 从 data 块字节数推算的时长（秒）。 */
  durationSeconds: number;
  samples: Int16Array;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += String.fromCharCode(view.getUint8(offset + i));
  return out;
}

export function parseWav(bytes: Uint8Array): ParsedWav {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = readAscii(view, 0, 4);
  const wave = readAscii(view, 8, 4);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error(`不是 WAV 文件：${riff}/${wave}`);
  }
  let offset = 12;
  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let byteRate = 0;
  let blockAlign = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= bytes.length) {
    const id = readAscii(view, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ') {
      audioFormat = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      byteRate = view.getUint32(body + 8, true);
      blockAlign = view.getUint16(body + 12, true);
      bitsPerSample = view.getUint16(body + 14, true);
    } else if (id === 'data') {
      dataOffset = body;
      dataSize = size;
    }
    offset = body + size + (size % 2);
  }

  if (dataOffset < 0) throw new Error('WAV 缺少 data 块');
  const frameCount = Math.floor(dataSize / (blockAlign || 2));
  const samples = new Int16Array(frameCount);
  for (let i = 0; i < frameCount; i += 1) {
    samples[i] = view.getInt16(dataOffset + i * 2, true);
  }
  const durationSeconds = channels > 0 ? dataSize / (byteRate || 1) : 0;

  return {
    riff,
    wave,
    audioFormat,
    channels,
    sampleRate,
    byteRate,
    blockAlign,
    bitsPerSample,
    dataSize,
    bytes,
    durationSeconds,
    samples,
  };
}
