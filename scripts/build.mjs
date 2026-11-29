#!/usr/bin/env node
/**
 * 生产构建包装：先跑内置音色一致性检查，再执行 vite build。
 *
 * 为什么要单独包一层：在部分 Windows 环境里，esbuild 在系统 TEMP 目录下
 * 创建/删除临时文件会被 ACL 或杀毒软件拒绝（"Access is denied"）。
 * 这里把 TEMP/TMP 指到仓库内的 .tmp（已 gitignore），保证构建可复现。
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = join(root, '.tmp');
mkdirSync(tempDir, { recursive: true });

const env = { ...process.env, TEMP: tempDir, TMP: tempDir };

const steps = [
  ['node', ['scripts/generate-builtins.mjs', '--check']],
  ['node', ['node_modules/vite/bin/vite.js', 'build']],
];

for (const [command, args] of steps) {
  const result = spawnSync(command, args, { stdio: 'inherit', cwd: root, env, shell: false });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
