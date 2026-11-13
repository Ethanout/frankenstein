import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import path from 'node:path';

export function runProcess(command: string, args: string[], options: { cwd?: string; log?: string; signal?: AbortSignal; timeout?: number } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const log = options.log ? createWriteStream(options.log) : undefined;
    const child = spawn(command, args, { cwd: options.cwd, windowsHide: true, signal: options.signal });
    let text = ''; let failure: Error | undefined;
    const timer = setTimeout(() => { failure = Error(`进程超过时限 ${options.timeout ?? 600000} ms。`); child.kill(); }, options.timeout ?? 600000);
    const accept = (chunk: Buffer) => {
      log?.write(chunk);
      text = (text + chunk.toString('utf8')).slice(-65536);
    };
    child.stdout.on('data', accept); child.stderr.on('data', accept);
    child.on('error', error => { clearTimeout(timer); log?.end(); reject(error); });
    child.on('close', code => { clearTimeout(timer); log?.end(); if (failure || code !== 0) { reject(failure ?? Error(`进程退出 ${code}: ${text.slice(-4000)}`)); } else { resolve(text); } });
    child.stdin.end();
  });
}

export async function selectJava(major: number, explicit: Record<number, string> = {}): Promise<string> {
  const candidates = explicit[major] ? [explicit[major]!]
    : [...(process.env.JAVA_HOME ? [`${process.env.JAVA_HOME}/bin/java${process.platform === 'win32' ? '.exe' : ''}`] : []), 'java'];
  const failures: string[] = [];
  for (const configured of candidates) {
    const candidate = /[/\\]/.test(configured) ? path.resolve(configured) : configured;
    try {
      const output = await runProcess(candidate, ['-version'], { timeout: 10000 });
      const match = /version\s+"(?:1\.)?(\d+)/.exec(output);
      if (Number(match?.[1]) === major) { return candidate; }
      failures.push(`${candidate}: 需要 Java ${major}，实际 ${match?.[1] ?? '未知'}`);
    } catch (error) { failures.push(`${candidate}: ${String(error)}`); }
  }
  throw Error(`没有适用的 Java ${major}。请显式提供 major→java 路径。${failures.join('；')}`);
}
