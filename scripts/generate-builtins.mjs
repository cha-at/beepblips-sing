#!/usr/bin/env node
/**
 * 从 @monoiar/beepblips-ext 的 VOICES 生成内置 .bbvb。
 * 内置 barcode 与 ext 预设一一对应。
 * 用法：node scripts/generate-builtins.mjs [--check]
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOICES } from '@monoiar/beepblips-ext';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const enginePkg = require('@monoiar/beepblips-ext/package.json');
const ENGINE_NAME = 'beepblips-ext';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'src', 'voicebanks', 'builtin');
const checkOnly = process.argv.includes('--check');

const BARCODES = [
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
];

/** 生成本内置 .bbvb 记录。 */
export function buildRecord(barcode) {
  const voice = VOICES[barcode];
  if (!voice) throw new Error(`未知预设：${barcode}`);
  return {
    format: 'bbvb',
    version: 1,
    barcode,
    name: displayName(barcode),
    author: 'beepblips',
    license: 'MIT',
    engine: { name: ENGINE_NAME, version: enginePkg.version },
    voice: structuredClone(voice),
  };
}

function displayName(barcode) {
  return barcode;
}

function renderIndex() {
  const imports = BARCODES.map(
    (barcode) => `import ${sanitizeVar(barcode)} from './${barcode}.json';`,
  ).join('\n');
  const entries = BARCODES.map((barcode) => sanitizeVar(barcode)).join(',\n  ');
  return [
    '// 该文件由 scripts/generate-builtins.mjs 生成，请勿手改。',
    '// 运行 pnpm generate:builtins 重新生成；CI 用 pnpm check:builtins 防止漂移。',
    imports,
    '',
    '/** 内置 10 个只读音色（barcode 与引擎预设一一对应）。 */',
    'export const BUILTIN_VOICEBANKS = [',
    `  ${entries},`,
    '] as const;',
    '',
    'export const BUILTIN_BARCODES = BUILTIN_VOICEBANKS.map((record) => record.barcode);',
    '',
  ].join('\n');
}

function sanitizeVar(barcode) {
  const safe = /^[a-z_][a-z0-9_]*$/i.test(barcode) ? barcode : `v_${barcode}`;
  // 数字开头（8bit）需要合法标识符
  return /^[0-9]/.test(safe) ? `v_${safe}` : safe;
}

mkdirSync(outDir, { recursive: true });

let mismatches = 0;
for (const barcode of BARCODES) {
  const target = join(outDir, `${barcode}.json`);
  const content = `${JSON.stringify(buildRecord(barcode), null, 2)}\n`;
  const existing = existsSync(target) ? readFileSync(target, 'utf8') : null;
  if (existing === content) continue;
  if (checkOnly) {
    mismatches += 1;
    console.error(`[check] ${barcode}.json 与 VOICES 不一致`);
    continue;
  }
  writeFileSync(target, content, 'utf8');
  console.log(`written ${barcode}.json`);
}

const indexPath = join(outDir, 'index.ts');
const indexContent = renderIndex();
const existingIndex = existsSync(indexPath) ? readFileSync(indexPath, 'utf8') : null;
if (existingIndex !== indexContent) {
  if (checkOnly) {
    mismatches += 1;
    console.error('[check] index.ts 与预期不一致');
  } else {
    writeFileSync(indexPath, indexContent, 'utf8');
    console.log('written index.ts');
  }
}

if (checkOnly) {
  if (mismatches > 0) {
    console.error(`[check] 发现 ${mismatches} 处漂移，请运行 pnpm generate:builtins`);
    process.exit(1);
  }
  console.log('[check] 内置音色与 VOICES 一致');
}
