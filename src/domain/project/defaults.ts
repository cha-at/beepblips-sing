import { DEFAULT_ENGINE, PPQ, PROJECT_VERSION, type Project } from './types';
import { APP_VERSION } from '../../version';

/** 默认工程。 */
export function createDefaultProject(now: Date = new Date()): Project {
  const timestamp = now.toISOString();
  return {
    format: 'bbsong',
    version: PROJECT_VERSION,
    title: '未命名工程',
    voicebank: 'reso',
    ppq: PPQ,
    timeSignature: { numerator: 4, denominator: 4 },
    tempoMap: [{ tick: 0, bpm: 120 }],
    // 8 小节 = 8 × 4 拍 × 480 ticks
    endTick: 8 * 4 * PPQ,
    notes: [],
    settings: {
      engine: DEFAULT_ENGINE,
      sampleRate: 44100,
      normalize: true,
      masterGain: 1,
      lyricLanguage: 'auto',
    },
    app: { name: 'beepblips-sing', version: APP_VERSION },
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}
