import type { CheckLevel } from './model.js';

/** VS Code commands accept an optional { level } argument for this invocation only. */
export function commandCheckLevel(options: unknown): CheckLevel | undefined {
  if (options === undefined) { return undefined; }
  if (!options || typeof options !== 'object' || !('level' in options)) { throw new Error('检查命令参数应为 { level: 0 | 1 | 2 | 3 }。'); }
  const level = options.level;
  if (level === 0 || level === 1 || level === 2 || level === 3) { return level; }
  throw new Error('检查命令的 level 必须是 0、1、2 或 3。');
}
