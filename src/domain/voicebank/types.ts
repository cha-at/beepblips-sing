import type { EngineId, Voice } from '../../engine/types';

/** .bbvb v1 的引擎信息（beepblips 或 beepblips-ext）。 */
export interface VoicebankEngine {
  name: EngineId;
  version: string;
}

export interface Voicebank {
  format: 'bbvb';
  version: 1;
  barcode: string;
  name: string;
  description?: string;
  author?: string;
  license?: string;
  engine: VoicebankEngine;
  voice: Voice;
  createdAt?: string;
}

export type VoicebankOrigin = 'builtin' | 'custom';

export interface VoicebankEntry {
  record: Voicebank;
  origin: VoicebankOrigin;
  importedAt?: string;
}
