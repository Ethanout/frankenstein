import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { FileInput, GeneratedSnapshot } from '../../model/project.js';
import { binaryNbtFile } from './nbtFile.js';
import { buildSourceMappings } from './buildSourceMaps.js';

interface GeneratedResource { path: string; text?: string; nbtBase64?: string; origin?: string; mappings?: unknown }

export interface BuildEnvironment { protocol: 1; python: string; packages: Record<string, string | null> }
export interface BeetBuildRequest {
  root: string; projectUri?: string; python: string; bridge: string; config?: string; target: string;
  trusted: boolean; allowProjectCode: boolean; sources: FileInput[]; dirty?: string[];
  signal?: AbortSignal; timeoutMs?: number;
}
export interface BeetBuildResult { snapshot: GeneratedSnapshot; environment: BuildEnvironment; log: string; unmapped: string[] }

/** No shell interpolation. Each explicit request owns one process and its bounded protocol. */
export async function pythonBridge(python: string, bridge: string, cwd: string, request: object, options: { signal?: AbortSignal; timeoutMs?: number; maxBytes?: number } = {}): Promise<unknown> {
  if (options.signal?.aborted) { throw Error('Build cancelled.'); }
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['-I', '-B', '-X', 'utf8', bridge], { cwd, windowsHide: true, detached: process.platform !== 'win32' });
    const output: Buffer[] = []; let stderr = ''; let size = 0; let failure: Error | undefined; let stopped = false;
    const stop = (detail: string) => {
      if (stopped) { return; } stopped = true; failure ??= Error(detail);
      if (process.platform === 'win32' && child.pid) {
        const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }); killer.on('error', () => child.kill());
      } else { try { if (child.pid) { process.kill(-child.pid, 'SIGKILL'); } } catch { child.kill('SIGKILL'); } }
    };
    const abort = () => stop('Build cancelled.'); options.signal?.addEventListener('abort', abort, { once: true });
    if (options.signal?.aborted) { abort(); }
    const timer = setTimeout(() => stop('Build timed out.'), options.timeoutMs ?? 120000);
    child.stdout.on('data', (chunk: Buffer) => { size += chunk.length; if (size > (options.maxBytes ?? 40 * 1024 * 1024)) { stop('Build response exceeds the size budget.'); } else { output.push(chunk); } });
    child.stderr.on('data', (chunk: Buffer) => { if (stderr.length < 8192) { stderr += chunk.toString('utf8').slice(0, 8192 - stderr.length); } });
    child.stdin.on('error', error => { failure ??= error; });
    const clean = () => { clearTimeout(timer); options.signal?.removeEventListener('abort', abort); };
    child.once('error', error => { clean(); reject(error); });
    child.once('close', code => {
      clean(); if (failure || code !== 0) { reject(failure ?? Error(stderr || `Python exited with ${code}.`)); return; }
      try { resolve(JSON.parse(Buffer.concat(output).toString('utf8'))); } catch (error) { reject(error); }
    });
    child.stdin.end(JSON.stringify(request));
  });
}

export async function buildBeet(request: BeetBuildRequest): Promise<BeetBuildResult> {
  if (!request.trusted || !request.allowProjectCode) { throw Error('Build requires a trusted workspace and explicit project-code permission.'); }
  if (request.dirty?.length) { throw Error('Save project sources and configuration before building: ' + request.dirty.join(', ')); }
  if (!request.target) { throw Error('Select an exact Minecraft target before building.'); }
  const normalizedPath = (filename: string) => { const absolute = path.resolve(filename); return process.platform === 'win32' ? absolute.toLowerCase() : absolute; };
  const projectRoot = request.projectUri ?? pathToFileURL(request.root).toString();
  if (normalizedPath(fileURLToPath(projectRoot)) !== normalizedPath(request.root)) { throw Error('Build project URI differs from its directory.'); }
  if (!request.sources.length || request.sources.length > 20000 || request.sources.some(source => typeof source.text !== 'string' || !source.uri || !Number.isSafeInteger(source.version))
    || new Set(request.sources.map(source => source.uri)).size !== request.sources.length
    || request.sources.some(source => source.nbt && (!Array.isArray(source.nbt) || source.nbt.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255)))
    || request.sources.reduce((size, source) => size + Buffer.byteLength(source.text, 'utf8') + (source.nbt?.length ?? 0), 0) > 64 * 1024 * 1024) { throw Error('Build sources exceed the snapshot budget or are invalid.'); }
  const raw = await pythonBridge(request.python, request.bridge, request.root, { kind: 'build', root: request.root, config: request.config, target: request.target, allowProjectCode: true }, request);
  if (!raw || typeof raw !== 'object') { throw Error('Invalid Beet build response.'); }
  const response = raw as { protocol?: number; error?: string; target?: string; files?: GeneratedResource[]; log?: string; capabilities?: { adapter?: string; exactTarget?: boolean; target?: string } } & BuildEnvironment;
  if (response.error) { throw Error(response.error); }
  if (response.protocol !== 1 || !response.packages || !Array.isArray(response.files) || response.files.length > 20000 || typeof response.python !== 'string') { throw Error('Invalid Beet build response.'); }
  if (Array.isArray(response.packages) || Object.values(response.packages).some(value => value !== null && (typeof value !== 'string' || value.length > 128))) { throw Error('Invalid build environment identity.'); }
  if (response.target !== request.target) { throw Error(`Build target ${response.target} differs from frank target ${request.target}.`); }
  if (response.capabilities?.adapter !== 'beet-project-builder-v1' || response.capabilities.exactTarget !== true || response.capabilities.target !== request.target) { throw Error('Build environment did not confirm the required exact-target capability.'); }
  const identity = createHash('sha256').update(JSON.stringify([request.python, response.packages, response.python, response.target, request.sources.map(source => [source.uri, source.version, source.text, source.nbt]), response.files])).digest('hex');
  const base = `frank-generated://${identity}`; const unmapped: string[] = [];
  const files = response.files.map((entry): FileInput => {
    if (!entry || typeof entry.path !== 'string' || entry.origin != null && typeof entry.origin !== 'string' || path.posix.isAbsolute(entry.path) || entry.path.includes('\\') || entry.path.includes('\0') || entry.path.split('/').some(part => !part || part === '.' || part === '..') || /^[a-z]:/i.test(entry.path)) { throw Error('Invalid generated resource path.'); }
    const uri = base + '/' + entry.path.split('/').map(encodeURIComponent).join('/');
    const file = generatedContent(uri, entry);
    const originPath = entry.origin ? normalizedPath(path.resolve(request.root, entry.origin)) : undefined;
    const origin = originPath ? request.sources.find(source => { try { return normalizedPath(fileURLToPath(source.uri)) === originPath; } catch { return false; } }) : undefined;
    const mappings = buildSourceMappings(entry.mappings, file, request.sources);
    if (!origin && !mappings.some(segment => segment.sources.length)) { unmapped.push(uri); }
    return { ...file, version: 0, generated: { identity, mappings, source: origin ? { uri: origin.uri, range: { start: 0, end: 0 } } : undefined } };
  });
  if (new Set(files.map(file => file.uri)).size !== files.length) { throw Error('Duplicate generated resource paths.'); }
  return { snapshot: { identity, projectRoot, resourceRoot: base, sources: request.sources.map(({ uri, version, text, nbt }) => ({ uri, version, text, nbt })), files },
    environment: { protocol: 1, python: response.python, packages: response.packages }, log: typeof response.log === 'string' ? response.log : '', unmapped };
}

function generatedContent(uri: string, entry: GeneratedResource): FileInput {
  if (entry.nbtBase64 !== undefined) {
    if (!entry.path.endsWith('.nbt') || entry.text !== undefined || typeof entry.nbtBase64 !== 'string'
      || entry.nbtBase64.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(entry.nbtBase64)) { throw Error('Invalid generated NBT content.'); }
    const bytes = Buffer.from(entry.nbtBase64, 'base64');
    if (bytes.toString('base64') !== entry.nbtBase64) { throw Error('Invalid generated NBT encoding.'); }
    return binaryNbtFile(uri, bytes);
  }
  if (typeof entry.text !== 'string' || entry.path.endsWith('.nbt')) { throw Error('Invalid generated text content.'); }
  return { uri, text: entry.text, version: 0 };
}
