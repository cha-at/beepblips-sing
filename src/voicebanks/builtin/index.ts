// 该文件由 scripts/generate-builtins.mjs 生成，请勿手改。
// 运行 pnpm generate:builtins 重新生成；CI 用 pnpm check:builtins 防止漂移。
import bibi from './bibi.json';
import warm from './warm.json';
import robot from './robot.json';
import squeak from './squeak.json';
import ghost from './ghost.json';
import giant from './giant.json';
import radio from './radio.json';
import v_8bit from './8bit.json';
import cat from './cat.json';
import villain from './villain.json';

/** 内置 10 个只读音色（barcode 与引擎预设一一对应）。 */
export const BUILTIN_VOICEBANKS = [
  bibi,
  warm,
  robot,
  squeak,
  ghost,
  giant,
  radio,
  v_8bit,
  cat,
  villain,
] as const;

export const BUILTIN_BARCODES = BUILTIN_VOICEBANKS.map((record) => record.barcode);
