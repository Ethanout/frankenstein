import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enclosedRegex, parseFrankConfig, type ConfigReference } from './config.js';
import type { Finding, FileInput, PackageConfig } from '../core/model.js';
import { span } from '../core/model.js';
import { msg } from '../model/messages.js';
import { messageFields, type MessageValue } from '../model/text.js';

export interface ResolvedFrankConfig { value: PackageConfig; findings: Map<string, Finding[]> }
interface ConfigState { value: PackageConfig; explicit: Set<string> }

/** Resolve nested imports and rule files using the complete workspace file snapshot. */
export function resolveFrankConfig(files: Map<string, FileInput>, frankUri: string, forceStyle = false): ResolvedFrankConfig {
  const findings = new Map<string, Finding[]>();
  const active = new Set<string>();
  const state = resolveConfigFile(frankUri, files, active, findings);
  state.value.style ||= forceStyle;
  if (state.value.style && state.value.ignore === undefined) { state.value.ignore = ['**/.*/**']; }
  if (!state.value.style) { state.value.constants.clear(); state.value.specials.clear(); state.value.externs.clear(); }
  return { value: state.value, findings };
}

function resolveConfigFile(uri: string, files: Map<string, FileInput>, active: Set<string>, findings: Map<string, Finding[]>): ConfigState {
  const file = files.get(uri);
  const state = emptyState();
  if (!file) { return state; }
  if (active.has(uri)) { return state; }
  active.add(uri);
  const parsed = parseFrankConfig(file.text, false, false, uri);
  addFindings(findings, uri, parsed.findings);

  for (const reference of parsed.imports) {
    if (reference.value === 'frankenstein') {
      applyFrankensteinDefaults(state, uri, reference.line);
      continue;
    }
    const matched = resolveConfigFiles(reference.value, uri, files);
    if (!matched.length) {
      addFindings(findings, uri, [configIssue(reference, msg("config.importMissing", {"0": reference.value}))]);
      continue;
    }
    for (const imported of matched) {
      if (active.has(imported.uri)) {
        addFindings(findings, uri, [configIssue(reference, msg("config.cycle", {"0": reference.value}))]);
        continue;
      }
      mergeState(state, resolveConfigFile(imported.uri, files, active, findings));
    }
  }

  for (const use of parsed.value.apiUses) {
    if (isBuiltInApi(use.value) || enclosedRegex(use.value) !== undefined) {
      state.value.apiUses.push(use);
      continue;
    }
    const matched = resolveConfigFiles(use.value, uri, files);
    if (!matched.length) {
      addFindings(findings, uri, [configIssue(use, msg("config.apiMissing", {"0": use.value}))]);
      continue;
    }
    for (const ruleFile of matched) {
      state.value.interfaceRulesLoaded = true;
      const ruleConfig = parseFrankConfig(ruleFile.text, false, true, ruleFile.uri);
      addFindings(findings, ruleFile.uri, ruleConfig.findings);
      mergeDeclarations(state.value, ruleConfig.value);
    }
  }

  mergeDeclarations(state.value, { ...parsed.value, apiUses: [] });
  for (const setting of parsed.explicit) { applyExplicitSetting(state, parsed.value, setting); }
  active.delete(uri);
  return state;
}

function emptyState(): ConfigState {
  return { value: { level: 2, style: false, constants: new Set(), specials: new Set(), externs: new Set(), triggers: new Set(), tempTags: new Set(),
    worldEntities: new Map(), forceloads: new Set(), apiUses: [], interfaces: [] }, explicit: new Set() };
}

function applyFrankensteinDefaults(state: ConfigState, source: string, line: number): void {
  state.value.style = true;
  state.value.ignore = ['**/.*/**'];
  state.explicit.add('ignore');
  state.value.apiUses.push({ value: 'tag', source, line });
}

function mergeState(target: ConfigState, source: ConfigState): void {
  mergeDeclarations(target.value, source.value);
  for (const setting of source.explicit) { applyExplicitSetting(target, source.value, setting); }
}

function mergeDeclarations(target: PackageConfig, source: PackageConfig): void {
  target.style ||= source.style;
  target.interfaceRulesLoaded ||= source.interfaceRulesLoaded;
  mergeSet(target.constants, source.constants);
  mergeSet(target.specials, source.specials);
  mergeSet(target.externs, source.externs);
  mergeSet(target.triggers, source.triggers);
  mergeSet(target.tempTags, source.tempTags);
  mergeSet(target.forceloads, source.forceloads);
  for (const [uuid, details] of source.worldEntities) { target.worldEntities.set(uuid, details); }
  for (const use of source.apiUses) {
    if (!target.apiUses.some(item => item.value === use.value && item.source === use.source && item.line === use.line)) { target.apiUses.push(use); }
  }
  for (const item of source.interfaces) {
    if (!target.interfaces.some(existing => existing.type === item.type && existing.value === item.value && existing.source === item.source && existing.line === item.line)) { target.interfaces.push(item); }
  }
}

function applyExplicitSetting(target: ConfigState, source: PackageConfig, setting: string): void {
  if (setting === 'level') { target.value.level = source.level; }
  else if (setting === 'version') { target.value.version = source.version; }
  else if (setting === 'uuid_prefix') { target.value.uuidPrefix = source.uuidPrefix; }
  else if (setting === 'ignore') { target.value.ignore = [...source.ignore ?? []]; }
  else { return; }
  target.explicit.add(setting);
}

function mergeSet(target: Set<string>, source: Set<string>): void { for (const item of source) { target.add(item); } }
function isBuiltInApi(value: string): boolean { return value === 'tag' || value === 'api' || value === 'underscore'; }

function configIssue(reference: ConfigReference, value: MessageValue): Finding {
  return { ...span(reference.line), code: 'CFG', severity: 'error', ...messageFields(value) };
}

function addFindings(target: Map<string, Finding[]>, uri: string, issues: Finding[]): void {
  if (!issues.length) { return; }
  const current = target.get(uri) ?? [];
  current.push(...issues);
  target.set(uri, current);
}

/** Match relative .txt configuration paths using fixed, glob, recursive, and per-segment regex forms. */
export function resolveConfigFiles(reference: string, sourceUri: string, files: Map<string, FileInput>): FileInput[] {
  let base: string;
  try { base = uriToPath(sourceUri); } catch { return []; }
  const baseDirectory = path.dirname(base);
  const parts = reference.split('/');
  const candidates = [...files.values()].flatMap(file => {
    if (!file.uri.startsWith('file:')) { return []; }
    try {
      const filename = uriToPath(file.uri);
      return filename.endsWith('.txt') && isWithin(baseDirectory, filename) ? [{ file, filename }] : [];
    } catch { return []; }
  });
  const directories = collectDirectories(baseDirectory, candidates.map(item => item.filename));
  let current = new Set([baseDirectory]);
  for (const segment of parts.slice(0, -1)) {
    const next = new Set<string>();
    if (segment === '**') {
      for (const parent of current) {
        next.add(parent);
        for (const directory of directories) { if (directory !== parent && isWithin(parent, directory)) { next.add(directory); } }
      }
    } else {
      const regex = segmentMatcher(segment);
      if (!regex) { return []; }
      for (const parent of current) {
        for (const directory of directories) {
          if (path.dirname(directory) === parent && regex.test(path.basename(directory))) { next.add(directory); }
        }
      }
    }
    current = next;
    if (!current.size) { return []; }
  }

  const last = parts.at(-1) ?? '';
  const recursive = last === '**' || enclosedRegex(last) !== undefined;
  const lastRegex = enclosedRegex(last);
  const matcher = lastRegex === undefined && last !== '**' ? segmentMatcher(last) : undefined;
  const found = candidates.filter(({ filename }) => {
    const parent = path.dirname(filename);
    if (recursive) {
      const under = [...current].some(directory => isWithin(directory, filename));
      return under && (last === '**' || !!new RegExp(`^(?:${lastRegex})$`).test(path.basename(filename)));
    }
    return current.has(parent) && !!matcher?.test(path.basename(filename));
  });
  return found.sort((a, b) => compare(path.relative(baseDirectory, a.filename), path.relative(baseDirectory, b.filename)))
    .map(item => item.file);
}

function collectDirectories(root: string, filenames: string[]): Set<string> {
  const result = new Set([root]);
  for (const filename of filenames) {
    let current = path.dirname(filename);
    while (isWithin(root, current)) {
      result.add(current);
      if (current === root) { break; }
      const parent = path.dirname(current);
      if (parent === current) { break; }
      current = parent;
    }
  }
  return result;
}

function uriToPath(uri: string): string {
  const pathname = decodeURIComponent(new URL(uri).pathname);
  if (process.platform === 'win32' && /^\/[a-zA-Z]:\//.test(pathname)) {
    return path.normalize(pathname.slice(1).replaceAll('/', path.sep));
  }
  return fileURLToPath(uri);
}

function segmentMatcher(segment: string): RegExp | undefined {
  const regexSource = enclosedRegex(segment);
  if (regexSource !== undefined) { try { return new RegExp(`^(?:${regexSource})$`); } catch { return undefined; } }
  if (segment.includes('*')) { return new RegExp(`^${segment.split('*').map(escapeRegex).join('.*')}$`); }
  return new RegExp(`^${escapeRegex(segment)}$`);
}

function escapeRegex(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function isWithin(parent: string, target: string): boolean {
  const relative = path.relative(parent, target);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}
function compare(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0; }
