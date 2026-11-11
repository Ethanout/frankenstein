import path from 'node:path';
import { spawn } from 'node:child_process';

/** 只发现候选目录。支持哪些文件及其优先级由实际安装的 Beet 决定。 */
export const beetConfigGlob = '**/{beet.*,pyproject.toml}';
export interface BeetConfigFile { path: string; text: string }
export interface BeetOutputs {
  directories: string[];
  boltRoots: string[];
  dependencies: string[];
  warnings: string[];
  detected: boolean;
  failed?: boolean;
  version?: string;
}
export interface BeetEnvironment { python: string; bridge: string; cwd: string; trusted: boolean; signal?: AbortSignal }
export const emptyBeetOutputs = (): BeetOutputs => ({ directories: [], boltRoots: [], dependencies: [], warnings: [], detected: false });
const unavailableBeet = (message: string): BeetOutputs => ({ ...emptyBeetOutputs(), detected: true, failed: true, warnings: [message] });

export function isBeetConfigPath(filename: string): boolean {
  const name = path.basename(filename);
  return name.startsWith('beet.') || name === 'pyproject.toml';
}

/** 仅用于解释器不可用时决定是否提示；真正的 TOML 判断在 Python 中完成。 */
export function clearlyUsesBeet(files: BeetConfigFile[]): boolean {
  return files.some(file => /^beet\.(?:json|toml|ya?ml)$/.test(path.basename(file.path))
    || (path.basename(file.path) === 'pyproject.toml' && /^\s*\[\s*["']?tool["']?\s*\.\s*["']?beet["']?\s*(?:\]|\.)/m.test(file.text)));
}

/** 使用文件系统路径比较，Windows 下兼容盘符及大小写，保留目录边界。 */
export function containsPath(directory: string, filename: string): boolean {
  const relative = path.relative(directory, filename);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}

export async function resolveBeetOutputs(files: BeetConfigFile[], env: BeetEnvironment, overlays: BeetConfigFile[] = []): Promise<BeetOutputs> {
  if (!files.length) { return emptyBeetOutputs(); }
  const explicit = clearlyUsesBeet(files);
  if (!env.trusted) {
    if (!explicit) { return emptyBeetOutputs(); }
    return unavailableBeet('此工作区使用 Beet；信任工作区后才能调用项目 Python 环境读取配置。frank 检查继续运行，可用 frankenstein.exclude 手动排除输出目录。');
  }
  let result: { error?: string } & Partial<BeetOutputs>;
  try {
    const output = await runBridge(env, JSON.stringify({ configs: files, overlays }));
    result = JSON.parse(output);
  } catch (error) {
    // 普通 Python 工程无需安装 Python 或 Beet，不因可选功能缺失弹窗。
    if (!explicit) { return emptyBeetOutputs(); }
    return unavailableBeet(`无法读取 Beet 配置（Python: ${env.python}）：${error instanceof Error ? error.message : String(error)}。请检查 frankenstein.beetPythonPath 或 Python 扩展选择的环境。frank 检查继续运行，不推测输出目录。`);
  }
  if (result.error) { return explicit || result.detected ? unavailableBeet(result.error) : emptyBeetOutputs(); }
  if (!Array.isArray(result.directories) || !Array.isArray(result.boltRoots) || !Array.isArray(result.dependencies)
    || !Array.isArray(result.warnings) || typeof result.detected !== 'boolean') { return unavailableBeet('Beet 配置桥接器返回了无效响应；frank 检查继续运行。'); }
  return result as BeetOutputs;
}

function runBridge(env: BeetEnvironment, input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(env.python, ['-B', '-I', '-X', 'utf8', env.bridge], { cwd: env.cwd, windowsHide: true, signal: env.signal });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let size = 0;
    let error: Error | undefined;
    const timer = setTimeout(() => { error = new Error('Beet 配置读取超过 15 秒。'); child.kill(); }, 15000);
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) { error = new Error('Beet 配置响应超过 2 MiB。'); child.kill(); }
      else { stdout.push(chunk); }
    });
    child.stderr.on('data', (chunk: Buffer) => { if (stderr.reduce((sum, entry) => sum + entry.length, 0) < 8192) { stderr.push(chunk); } });
    child.stdin.on('error', issue => { error ??= issue; });
    child.once('error', issue => { clearTimeout(timer); reject(issue); });
    child.once('close', code => {
      clearTimeout(timer);
      if (error || code !== 0) { reject(error ?? new Error(Buffer.concat(stderr).toString('utf8') || `Python 退出码 ${code}`)); }
      else { resolve(Buffer.concat(stdout).toString('utf8')); }
    });
    child.stdin.end(input);
  });
}

/** 配置路径按字面量处理，避免 []、* 等变成 VS Code 通配符。 */
export function beetExcludeGlob(workspace: string, outputs: string[], manual?: string): string | undefined {
  const patterns = manual ? [manual] : [];
  for (const output of outputs) {
    if (!containsPath(workspace, output)) { continue; }
    const relative = path.relative(workspace, output).split(path.sep).join('/');
    if (relative) { patterns.push(`${relative.replace(/[\[\]*?{},]/g, character => `[${character}]`)}/**`); }
  }
  return patterns.length > 1 ? `{${patterns.join(',')}}` : patterns[0];
}
