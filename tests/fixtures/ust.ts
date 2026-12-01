import iconv from 'iconv-lite';

export interface UstNoteSpec {
  length: number;
  lyric: string;
  noteNum?: number;
  intensity?: number;
  tempo?: number;
  extra?: Record<string, string>;
}

export interface BuildUstOptions {
  version?: string | null;
  tempo?: number | null;
  projectName?: string | null;
  voiceDir?: string | null;
  tracks?: number;
  notes: UstNoteSpec[];
  trackEnd?: boolean;
  extraSetting?: Record<string, string>;
  extraSection?: string;
  padSection?: number;
}

/** 按 UST 文本结构拼出（换行为 CRLF）。 */
export function buildUstText(options: BuildUstOptions): string {
  const lines: string[] = [];
  if (options.version !== null) {
    lines.push('[#VERSION]', options.version ?? 'UST Version1.2');
  }
  lines.push('[#SETTING]');
  if (options.tempo !== null) lines.push(`Tempo=${options.tempo ?? 120}`);
  if (options.tracks !== undefined) lines.push(`Tracks=${options.tracks}`);
  if (options.projectName) lines.push(`ProjectName=${options.projectName}`);
  if (options.voiceDir) lines.push(`VoiceDir=${options.voiceDir}`);
  for (const [key, value] of Object.entries(options.extraSetting ?? {}))
    lines.push(`${key}=${value}`);

  options.notes.forEach((note, index) => {
    const pad = String(index).padStart(4, '0');
    lines.push(`[#${pad}]`);
    lines.push(`Length=${note.length}`);
    lines.push(`Lyric=${note.lyric}`);
    lines.push(`NoteNum=${note.noteNum ?? 60}`);
    if (note.intensity !== undefined) lines.push(`Intensity=${note.intensity}`);
    if (note.tempo !== undefined) lines.push(`Tempo=${note.tempo}`);
    for (const [key, value] of Object.entries(note.extra ?? {})) lines.push(`${key}=${value}`);
  });

  if (options.extraSection) lines.push(options.extraSection);
  if (options.trackEnd !== false) lines.push('[#TRACKEND]');
  return lines.join('\r\n') + '\r\n';
}

export function encodeShiftJis(text: string): Uint8Array {
  return new Uint8Array(iconv.encode(text, 'shift_jis'));
}

export function encodeUtf8(text: string, bom = false): Uint8Array {
  const body = new Uint8Array(new TextEncoder().encode(text));
  if (!bom) return body;
  const out = new Uint8Array(body.length + 3);
  out.set([0xef, 0xbb, 0xbf], 0);
  out.set(body, 3);
  return out;
}

export function encodeUtf16(text: string, endianness: 'le' | 'be' = 'le'): Uint8Array {
  const body = new Uint8Array(iconv.encode(text, endianness === 'le' ? 'utf16-le' : 'utf16-be'));
  const out = new Uint8Array(body.length + 2);
  out.set(endianness === 'le' ? [0xff, 0xfe] : [0xfe, 0xff], 0);
  out.set(body, 2);
  return out;
}

/** F1：Shift-JIS、あいうえお、120 BPM、每音符 480 ticks。 */
export function fixtureF1(): Uint8Array {
  return encodeShiftJis(
    buildUstText({
      version: null,
      tempo: 120,
      notes: ['あ', 'い', 'う', 'え', 'お'].map((lyric) => ({ length: 480, lyric, noteNum: 60 })),
    }),
  );
}

/** F2：UTF-8 BOM、拼音（带调号与数字）、无调号。 */
export function fixtureF2(): Uint8Array {
  return encodeUtf8(
    buildUstText({
      tempo: 120,
      notes: [
        { length: 480, lyric: 'ni3' },
        { length: 480, lyric: 'hao3' },
        { length: 480, lyric: 'wo' },
      ],
    }),
    true,
  );
}

/** F3：全局 120，第三音符处局部 Tempo=90。 */
export function fixtureF3(): Uint8Array {
  return encodeUtf8(
    buildUstText({
      tempo: 120,
      notes: [
        { length: 480, lyric: 'か' },
        { length: 480, lyric: 'き' },
        { length: 480, lyric: 'く', tempo: 90 },
      ],
    }),
  );
}

/** F4：VCV 别名。 */
export function fixtureF4(): Uint8Array {
  return encodeShiftJis(
    buildUstText({
      tempo: 120,
      notes: [
        { length: 480, lyric: 'a か' },
        { length: 480, lyric: 'i き' },
        { length: 480, lyric: 'N ん' },
      ],
    }),
  );
}

/** F5：- 延长、+ 延续、R 休止、i R VCV 休止。 */
export function fixtureF5(): Uint8Array {
  return encodeShiftJis(
    buildUstText({
      tempo: 120,
      notes: [
        { length: 480, lyric: 'か' },
        { length: 240, lyric: '-' },
        { length: 480, lyric: '+' },
        { length: 480, lyric: 'R' },
        { length: 480, lyric: 'i R' },
        { length: 480, lyric: 'き' },
      ],
    }),
  );
}

/** F6：汉字、英文、空歌词、单独 っ、单独 ー。 */
export function fixtureF6(): Uint8Array {
  return encodeShiftJis(
    buildUstText({
      tempo: 120,
      notes: [
        { length: 480, lyric: '漢' },
        { length: 480, lyric: 'hello' },
        { length: 480, lyric: '' },
        { length: 480, lyric: 'っ' },
        { length: 480, lyric: 'ー' },
        { length: 480, lyric: 'か' },
      ],
    }),
  );
}

/** F7：重叠、非法 Length、缺失 NoteNum、越界 NoteNum。 */
export function fixtureF7(): Uint8Array {
  const text = [
    '[#SETTING]',
    'Tempo=120',
    '[#0000]',
    'Length=960',
    'Lyric=か',
    'NoteNum=60',
    '[#0001]',
    'Length=480',
    'Lyric=き',
    'NoteNum=62',
    '[#0002]',
    'Length=480',
    'Lyric=く',
    '[#0003]',
    'Length=abc',
    'Lyric=け',
    'NoteNum=64',
    '[#0004]',
    'Length=480',
    'Lyric=こ',
    'NoteNum=200',
    '[#TRACKEND]',
    '',
  ].join('\r\n');
  return encodeUtf8(text);
}

/** F14：Mode 2 音高（PBS=位置;高度、PBW 毫秒间隔、PBY 10 音分高度），120 BPM。 */
export function fixtureF14PitchMode2(): Uint8Array {
  return encodeUtf8(
    buildUstText({
      tempo: 120,
      notes: [
        {
          length: 480,
          lyric: 'か',
          noteNum: 60,
          extra: { PBS: '0;10', PBW: '240,240', PBY: '-20,0' },
        },
        { length: 480, lyric: 'き', noteNum: 62 },
      ],
    }),
  );
}

/** F15：Mode 1 音高（PitchBend 音分 + PBStart 毫秒，固定 5 tick 步进），120 BPM。 */
export function fixtureF15PitchMode1(): Uint8Array {
  return encodeUtf8(
    buildUstText({
      tempo: 120,
      notes: [
        {
          length: 480,
          lyric: 'か',
          noteNum: 60,
          extra: { PBType: '5', PitchBend: '0,-100,-200,0', PBStart: '0' },
        },
      ],
    }),
  );
}

/** F16：Mode 2 跨度约为音符时长 2 倍（坏数据）→ 回退 Mode 1。 */
export function fixtureF16PitchFallback(): Uint8Array {
  return encodeUtf8(
    buildUstText({
      tempo: 120,
      notes: [
        {
          length: 240,
          lyric: 'か',
          noteNum: 60,
          extra: {
            PBS: '0',
            PBW: '250,250',
            PBY: '-50,0',
            PitchBend: '0,-100,-200,0',
            PBStart: '0',
          },
        },
      ],
    }),
  );
}

/** F9：非 UST 文本 / 无音符。 */
export function fixtureF9NoSections(): Uint8Array {
  return encodeUtf8('这不是 UST 文件，只是一段普通文本。\n');
}

export function fixtureF9NoNotes(): Uint8Array {
  return encodeUtf8('[#SETTING]\r\nTempo=120\r\n[#TRACKEND]\r\n');
}

/** F10：大小写键、重复键、未知段/键、注释行、缺 TRACKEND。 */
export function fixtureF10(): Uint8Array {
  const text = [
    '[#setting]',
    'tempo=100',
    'Tempo=120',
    'UnknownSetting=1',
    '[#WEIRDSECTION]',
    'Foo=Bar',
    '[#0000]',
    'length=480',
    'LYRIC=か',
    'notenum=60',
    'VBR=50,222,70,50,50,28.9562454768105,0,0',
    'PBS=1,2',
    'UnknownKey=1',
    '; 这不是注释语义',
    '[#0001]',
    'Length=480',
    'Lyric=き',
    'NoteNum=62',
    '',
  ].join('\r\n');
  return encodeUtf8(text);
}

/** F8：超多音符段（用于 UST_TOO_MANY_NOTES）。 */
export function fixtureTooManyNotes(count = 10_001): Uint8Array {
  const notes = Array.from({ length: count }, () => ({ length: 1, lyric: 'か', noteNum: 60 }));
  return encodeUtf8(buildUstText({ tempo: 120, notes }));
}

/** 16 分钟（>15 分钟硬上限）的 UST。 */
export function fixtureTooLong(): Uint8Array {
  return encodeUtf8(
    buildUstText({
      tempo: 120,
      notes: [{ length: 480 * 4 * 60 * 16, lyric: 'か', noteNum: 60 }],
    }),
  );
}
