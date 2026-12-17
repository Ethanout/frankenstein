import { Minimatch } from 'minimatch';
import { basename, directory, type FileInput } from '../core/model.js';
import { parseFrankConfig } from './config.js';
import { resolveConfigFiles, resolveFrankConfig } from './configFiles.js';
import { MessageError } from '../model/errors.js';
import type { ProjectHost } from './loader.js';
import { excludedUri } from './loader.js';

const hiddenDirectories = '**/.*/**';

/** Resolved package policy. Directory pruning happens before enumeration consumes its budget. */
export class ScanPolicy {
  private readonly scopes: { root: string; patterns: Minimatch[] }[] = [];
  readonly configs = new Map<string, FileInput>();
  add(root: string, patterns: string[]): void {
    root = root.replace(/\/$/, '');
    const previous = this.scopes.findIndex(scope => scope.root === root);
    if (previous >= 0) { this.scopes.splice(previous, 1); }
    this.scopes.push({ root, patterns: patterns.map(pattern => new Minimatch(pattern, { dot: true, nonegate: true })) });
    this.scopes.sort((a, b) => b.root.length - a.root.length);
  }
  merge(policy: ScanPolicy): void {
    for (const scope of policy.scopes) { this.add(scope.root, scope.patterns.map(pattern => pattern.pattern)); }
    for (const [uri, file] of policy.configs) { this.configs.set(uri, file); }
  }
  excludes(uri: string, isDirectory = false): boolean {
    const scope = this.scopes.find(scope => uri.startsWith(scope.root + '/'));
    if (!scope) { return false; }
    const relative = decodeURIComponent(uri.slice(scope.root.length + 1));
    return scope.patterns.some(pattern => pattern.match(relative) || isDirectory && pattern.match(relative + '/'));
  }
}

/** Bootstrap only configuration files; explicitly imported hidden files remain available as configuration. */
export async function loadScanPolicy(host: ProjectHost, roots: string[], exclude: string | undefined, maxFiles: number, signal?: AbortSignal): Promise<ScanPolicy> {
  const policy = new ScanPolicy();
  const checkpoint = () => signal?.throwIfAborted();
  const inputs = new Map<string, FileInput>();
  const overlays = new Map(host.overlays().map(file => [file.uri, file]));
  const read = async (uri: string) => {
    checkpoint();
    const file = overlays.get(uri) ?? await host.read(uri);
    inputs.set(uri, file);
    if (inputs.size > maxFiles) { throw new MessageError('project.limit', { limit: maxFiles }); }
    return file;
  };
  const load = async (uri: string): Promise<void> => {
    if (inputs.has(uri) || roots.some(root => excludedUri(root, uri, exclude))) { return; }
    const file = await read(uri);
    const parsed = parseFrankConfig(file.text);
    const references = [...parsed.imports.filter(reference => reference.value !== 'frankenstein'),
      ...parsed.value.apiUses.filter(reference => !['tag', 'api', 'underscore'].includes(reference.value) && !reference.value.startsWith('re('))];
    for (const reference of references) {
      const base = directory(uri);
      if (!/[*(]/.test(reference.value)) {
        const target = base + '/' + reference.value;
        try { await load(target); }
        catch (error) { if (!['ENOENT', 'FileNotFound'].includes(String((error as { code?: string }).code))) { throw error; } }
      } else {
        // Prune fixed path prefixes before evaluating the existing import matcher.
        const prefix = reference.value.split('/').slice(0, -1).filter((_, index, parts) => !parts.slice(0, index + 1).some(part => /[*(]/.test(part))).join('/');
        const root = prefix ? base + '/' + prefix : base;
        const candidates = new Map(inputs);
        let found: string[];
        try { found = await host.enumerate(root, '**/*.txt', exclude, maxFiles + 1, () => { checkpoint(); return false; }); }
        catch (error) { if (!['ENOENT', 'FileNotFound'].includes(String((error as { code?: string }).code))) { throw error; } continue; }
        if (found.length > maxFiles) { throw new MessageError('project.limit', { limit: maxFiles }); }
        for (const candidate of found) { candidates.set(candidate, { uri: candidate, text: '', version: -1 }); }
        for (const overlay of overlays.values()) { if (overlay.uri.startsWith(root + '/')) { candidates.set(overlay.uri, overlay); } }
        for (const candidate of resolveConfigFiles(reference.value, uri, candidates)) { await load(candidate.uri); }
      }
    }
  };
  for (const root of roots) {
    checkpoint();
    const settings = await host.settings(root);
    if (settings.forceStyle) { policy.add(root, [hiddenDirectories]); }
    const processed = new Set<string>();
    const rootConfig = root.replace(/\/$/, '') + '/frank.txt';
    try { await load(rootConfig); }
    catch (error) { if (!['ENOENT', 'FileNotFound'].includes(String((error as { code?: string }).code))) { throw error; } }
    if (inputs.has(rootConfig)) {
      processed.add(rootConfig);
      const resolved = resolveFrankConfig(inputs, rootConfig, settings.forceStyle);
      policy.add(root, resolved.value.ignore ?? []);
    }
    let discovered = await host.enumerate(root, '**/frank.txt', exclude, maxFiles + 1,
      (uri, directory) => { checkpoint(); return policy.excludes(uri, directory); });
    while (true) {
      const configs = new Set([...discovered, ...[...overlays.values()].filter(file => basename(file.uri) === 'frank.txt' && file.uri.startsWith(root + '/') && !policy.excludes(file.uri) && !excludedUri(root, file.uri, exclude)).map(file => file.uri)]);
      if (configs.size > maxFiles) { throw new MessageError('project.limit', { limit: maxFiles }); }
      const pending = [...configs].filter(uri => !processed.has(uri) && !policy.excludes(uri) && !excludedUri(root, uri, exclude)).sort((a, b) => a.length - b.length || a.localeCompare(b));
      if (!pending.length) { break; }
      for (const uri of pending) {
        processed.add(uri);
        if (policy.excludes(uri)) { continue; }
        await load(uri);
        const resolved = resolveFrankConfig(inputs, uri, settings.forceStyle);
        policy.add(directory(uri), resolved.value.ignore ?? (resolved.value.style ? [hiddenDirectories] : []));
      }
      discovered = await host.enumerate(root, '**/frank.txt', exclude, maxFiles + 1, (uri, directory) => { checkpoint(); return policy.excludes(uri, directory); });
    }
  }
  for (const [uri, file] of inputs) { policy.configs.set(uri, file); }
  checkpoint();
  return policy;
}
