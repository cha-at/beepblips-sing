import type { Voice } from '@monoiar/beepblips';

/** .bbvb v1 的引擎信息（beepblips.md §3.1）。 */
export interface VoicebankEngine {
  name: 'beepblips';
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
