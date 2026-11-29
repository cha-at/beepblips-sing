#!/usr/bin/env node
/**
 * 包体门禁：初始 JS（主包 + worker + 预加载 polyfill）gzip 合计 ≤ 600 KiB。
 * 在 dist/ 上运行：node scripts/check-bundle.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_BYTES = 600 * 1024;
const assetsDir = join(process.cwd(), 'dist', 'assets');

let total = 0;
const rows = [];
for (const name of readdirSync(assetsDir)) {
  if (!name.endsWith('.js')) continue;
  const path = join(assetsDir, name);
  const raw = readFileSync(path);
  const gzip = gzipSync(raw).length;
  total += gzip;
  rows.push({ name, raw: statSync(path).size, gzip });
}

rows.sort((a, b) => b.gzip - a.gzip);
for (const row of rows) {
  console.warn(`${(row.gzip / 1024).toFixed(1).padStart(7)} KiB gzip  ${row.name}`);
}
const totalKib = total / 1024;
console.warn(`初始 JS 合计 ${totalKib.toFixed(1)} KiB gzip（预算 ${BUDGET_BYTES / 1024} KiB）`);

if (total > BUDGET_BYTES) {
  console.error('包体超过预算');
  process.exit(1);
}
