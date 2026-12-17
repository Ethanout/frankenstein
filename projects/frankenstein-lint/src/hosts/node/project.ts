import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Minimatch } from 'minimatch';
import type { EditorSettings, FileInput } from '../../core/model.js';
import { supportedUri, type ProjectHost, type ProjectEnvironment } from '../../project/loader.js';
import { clearlyUsesBeet, containsPath, isBeetConfigPath } from './beet.js';
import { binaryNbtFile } from './nbtFile.js';
import { MessageError } from '../../model/errors.js';
import { msg, renderMessage } from '../../model/messages.js';
import { resolveStaticBeet } from './beetStatic.js';
import type { ScanPolicy } from '../../project/scanPolicy.js';

export class NodeProjectHost implements ProjectHost {
  constructor(private readonly context: (root: string, target?: string) => Promise<EditorSettings>, private readonly open: FileInput[] = [],
    private readonly uriForPath = (filename: string): string => pathToFileURL(filename).toString()) {}
  async enumerate(root: string, include: string, exclude: string | undefined, limit: number, skip?: (uri: string, isDirectory?: boolean) => boolean): Promise<string[]> {
    const base = fileURLToPath(root); const pending = [base]; const found: string[] = [];
    const included = new Minimatch(include, { dot: true }); const excluded = exclude && new Minimatch(exclude, { dot: true });
    while (pending.length && found.length < limit) {
      const parent = pending.pop()!;
      for (const entry of (await readdir(parent, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
        const filename = path.join(parent, entry.name); const relative = path.relative(base, filename).split(path.sep).join('/');
        const uri = this.uriForPath(filename);
        if (skip?.(uri, entry.isDirectory())) { continue; }
        if (excluded && (excluded.match(relative) || entry.isDirectory() && excluded.match(relative + '/'))) { continue; }
        if (entry.isDirectory()) { pending.push(filename); }
        else if (entry.isFile() && included.match(relative)) { found.push(uri); if (found.length >= limit) { break; } }
      }
    }
    return found.sort();
  }
  async read(uri: string): Promise<FileInput> {
    const overlay = this.open.find(file => file.uri === uri); if (overlay) { return { ...overlay }; }
    const bytes = await readFile(fileURLToPath(uri));
    return uri.endsWith('.nbt') ? binaryNbtFile(uri, bytes) : { uri, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), version: -1 };
  }
  overlays(): FileInput[] { return this.open; }
  settings(root: string, target?: string): Promise<EditorSettings> { return this.context(root, target); }
}

export async function nodeEnvironment(host: NodeProjectHost, root: string, options: { exclude?: string; maxFiles: number; allowProjectCode: boolean; python?: string; bridge: string; scanPolicy?: ScanPolicy }): Promise<ProjectEnvironment> {
  const uris = await host.enumerate(root, '**/{beet.*,pyproject.toml}', options.exclude, options.maxFiles + 1, (uri, directory) => options.scanPolicy?.excludes(uri, directory) ?? false);
  if (uris.length > options.maxFiles) { throw new MessageError('ui.beetLimit', { '0': options.maxFiles }); }
  const files = await Promise.all(uris.map(uri => host.read(uri)));
  const configs = files.filter(f => isBeetConfigPath(fileURLToPath(f.uri))).map(f => ({ path: fileURLToPath(f.uri), text: f.text }));
  const detected = clearlyUsesBeet(configs);
  const beet = await resolveStaticBeet(configs, async filename => { try { return (await host.read(pathToFileURL(filename).toString())).text; } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return undefined; } throw error; } });
  const staticReason = beet.failed && detected ? msg('project.beetStatic') : undefined;
  const warnings = staticReason ? [renderMessage(staticReason, 'en')] : beet.warnings;
  return {
    generated: uri => beet.directories.some(output => containsPath(output, fileURLToPath(uri))),
    syntax: file => ({ ...file, dialectExtensions: beet.expressionRoots?.some(root => containsPath(root, fileURLToPath(file.uri))) ? ['bolt-expressions'] : undefined,
      syntax: file.uri.endsWith('.bolt') || (file.uri.endsWith('.mcfunction') && beet.boltRoots.some(r => containsPath(r, fileURLToPath(file.uri)))) ? 'bolt' : file.syntax }),
    gaps: warnings.map((reason, index) => ({ code: 'ENVIRONMENT', stage: 'project', range: { start: 0, end: 0 }, affects: ['resources', 'calls'], reason, reasonData: staticReason ?? beet.warningData?.[index] })),
  };
}

export const nodeSupportedUri = supportedUri;
