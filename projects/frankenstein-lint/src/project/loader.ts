import type { EditorSettings, FileInput } from '../core/model.js';
import { basename, directory } from '../core/model.js';
import type { CoverageGap } from '../model/commands.js';
import { minimatch } from 'minimatch';
import { parseResourceProject, type ResourceProject } from './resourceConfig.js';
import { MessageError } from '../model/errors.js';
import { message } from '../model/messages.js';
import { loadScanPolicy, type ScanPolicy } from './scanPolicy.js';

export const projectInclude = '**/{*.mcfunction,*.bolt,*.md,*.frank,*.txt,*.py,pack.mcmeta,frank.project.json,data/**/*.json,data/**/*.nbt}';
export const defaultExclude = '**/{node_modules,.git,.venv,venv,__pycache__,.beet_cache,archive,.archive,.local,.download,.jar_extract,.snapshot,.vscode-test}/**';
export function supportedUri(uri: string): boolean {
  const url = new URL(uri);
  if (url.protocol === 'file:' && url.pathname.endsWith('/frank.project.json')) { return true; }
  return url.protocol === 'file:' && (/\.(?:mcfunction|bolt|md|frank|txt|py)$/.test(url.pathname) || /\/pack\.mcmeta$/.test(url.pathname)
    || /\/data\/[^/]+\/.+\.(?:json|nbt)$/.test(url.pathname));
}
export interface ProjectEnvironment {
  generated(uri: string): boolean;
  syntax(file: FileInput): FileInput;
  gaps: CoverageGap[];
}
export interface ProjectHost {
  enumerate(root: string, include: string, exclude: string | undefined, limit: number, skip?: (uri: string, isDirectory?: boolean) => boolean): Promise<string[]>;
  read(uri: string): Promise<FileInput>;
  overlays(): FileInput[];
  settings(root: string, target?: string): Promise<EditorSettings>;
}
export interface ProjectSnapshot { files: Map<string, FileInput>; settings: Record<string, EditorSettings>; coverage: CoverageGap[]; scanPolicy: ScanPolicy }
export const isParent = (root: string, uri: string): boolean => root === uri || uri.startsWith(root.replace(/\/$/, '') + '/');
export function excludedUri(root: string, uri: string, exclude?: string): boolean {
  if (!exclude || !isParent(root, uri)) { return false; }
  const relative = decodeURIComponent(uri.slice(root.replace(/\/$/, '').length + 1));
  return minimatch(relative, exclude, { dot: true }) || minimatch(relative + '/', exclude, { dot: true });
}

/** Assemble a complete snapshot before publishing; a bounded scan never becomes a partial index. */
export async function loadProject(host: ProjectHost, roots: string[], environment: ProjectEnvironment, options: { maxFiles: number; exclude?: string; scanPolicy?: ScanPolicy; signal?: AbortSignal }): Promise<ProjectSnapshot> {
  const policy = options.scanPolicy ?? await loadScanPolicy(host, roots, options.exclude, options.maxFiles, options.signal);
  const skip = (uri: string, isDirectory?: boolean) => { options.signal?.throwIfAborted(); return environment.generated(uri) || policy.excludes(uri, isDirectory); };
  const scans = await Promise.all(roots.map(root => environment.generated(root) ? []
    : host.enumerate(root, projectInclude, options.exclude, options.maxFiles + 1, skip)));
  const uris = [...new Set([...scans.flat(), ...policy.configs.keys()])].filter(uri => !environment.generated(uri));
  if (uris.length > options.maxFiles || scans.some(files => files.length > options.maxFiles)) {
    throw new MessageError('project.limit', { limit: options.maxFiles });
  }
  const files = new Map<string, FileInput>();
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(8, uris.length) }, async () => {
    while (cursor < uris.length) { options.signal?.throwIfAborted(); const uri = uris[cursor++]!; const file = policy.configs.get(uri) ?? await host.read(uri); files.set(file.uri, environment.syntax(file)); }
  }));
  const projects = new Map<string, ResourceProject>();
  for (const file of host.overlays()) { if (basename(file.uri) === 'frank.project.json' && !skip(file.uri) && roots.some(root => isParent(root, file.uri) && !excludedUri(root, file.uri, options.exclude))) { files.set(file.uri, file); } }
  for (const file of files.values()) {
    if (basename(file.uri) === 'frank.project.json') {
      const overlay = host.overlays().find(candidate => candidate.uri === file.uri);
      projects.set(directory(file.uri), parseResourceProject(overlay ?? file));
    }
  }
  const coverage = [...environment.gaps]; const scanned = new Set(roots);
  for (const project of projects.values()) {
    for (const pack of project.context.packs.filter(pack => pack.enabled !== false)) {
      if ([...scanned].some(root => isParent(root, pack.root))) { continue; }
      scanned.add(pack.root);
      let extra: string[];
      try {
        policy.merge(await loadScanPolicy(host, [pack.root], options.exclude, options.maxFiles, options.signal));
        extra = [...new Set([...await host.enumerate(pack.root, projectInclude, options.exclude, options.maxFiles + 1, skip), ...policy.configs.keys()])];
      }
      catch (error) {
        if (!['ENOENT', 'FileNotFound'].includes(String((error as { code?: string }).code))) { throw error; }
        project.context.complete = false;
        (project.context.missingDependencies ??= []).push(pack.id);
        const detail = message('project.dependencyMissing', { root: pack.root });
        coverage.push({ code: 'ENVIRONMENT', stage: 'project', range: { start: 0, end: 0 }, affects: ['resources'], reason: detail.message, reasonData: detail.messageData });
        continue;
      }
      if (extra.length > options.maxFiles || new Set([...files.keys(), ...extra]).size > options.maxFiles) { throw new MessageError('project.dependencyLimit'); }
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(8, extra.length) }, async () => {
        while (next < extra.length) { options.signal?.throwIfAborted(); const file = await host.read(extra[next++]!); files.set(file.uri, environment.syntax(file)); }
      }));
    }
  }
  const allRoots = [...scanned];
  for (const file of host.overlays()) {
    if (supportedUri(file.uri) && allRoots.some(root => isParent(root, file.uri) && !excludedUri(root, file.uri, options.exclude))
      && !skip(file.uri)) { files.set(file.uri, environment.syntax(file)); }
  }
  if (files.size > options.maxFiles) { throw new MessageError('project.overlayLimit', { limit: options.maxFiles }); }
  const contexts = new Set([...allRoots, ...projects.keys(), ...[...projects.values()].flatMap(project => project.context.packs.map(pack => pack.root))]);
  for (const uri of files.keys()) { if (['frank.txt', 'pack.mcmeta'].includes(basename(uri))) { contexts.add(directory(uri)); } }
  const settings = Object.fromEntries(await Promise.all([...contexts].sort().map(async root => {
    const project = [...projects].filter(([parent, project]) => isParent(parent, root) || project.context.packs.some(pack => isParent(pack.root, root)))
      .sort(([a], [b]) => b.length - a.length)[0]?.[1];
    const current = await host.settings(root, project?.target);
    return [root, { ...current, resources: project?.context ?? current.resources, locale: current.localeOverride ? current.locale : project?.locale ?? current.locale }];
  })));
  options.signal?.throwIfAborted();
  return { files, settings, coverage, scanPolicy: policy };
}
