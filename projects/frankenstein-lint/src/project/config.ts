import { type CheckLevel, type Finding, type PackageConfig, span } from '../core/model.js';
import { isResource, stripConfigComment } from '../core/text.js';
import { msg } from '../model/messages.js';
import { messageFields, type MessageValue } from '../model/text.js';

export interface Parsed<T> { value: T; findings: Finding[] }
export interface ConfigReference { value: string; line: number; source?: string }
export interface ParsedFrankConfig extends Parsed<PackageConfig> { imports: ConfigReference[]; explicit: Set<string> }
export function parseFrankConfig(text: string, forceStyle = false, ruleFile = false, source?: string): ParsedFrankConfig {
  const value: PackageConfig = { level: 2, style: false, constants: new Set(), specials: new Set(), externs: new Set(),
    triggers: new Set(), tempTags: new Set(), worldEntities: new Map(), forceloads: new Set(), apiUses: [], interfaces: [] };
  const findings: Finding[] = [];
  const imports: ConfigReference[] = [];
  const explicit = new Set<string>();
  const seen = new Set<string>();
  const issue = (line: number, value: MessageValue): void => { findings.push({ ...span(line), code: 'CFG', severity: 'error', ...messageFields(value) }); };
  text.split(/\r?\n/).forEach((raw, line) => {
    const content = stripConfigComment(raw);
    if (!content) { return; }
    const separator = content.search(/\s/);
    const key = separator < 0 ? content : content.slice(0, separator);
    const body = separator < 0 ? '' : content.slice(separator).trim();
    const args = splitConfigWords(body);
    const arg = args[0] ?? '';
    if (ruleFile) {
      if (!isResourceKind(key) || args.length !== 1 || !resourcePattern(arg)) { issue(line, msg("config.ruleFile")); }
      else { value.interfaces.push({ type: key, value: arg, line, source }); }
      return;
    }
    const singleton = ['level', 'version', 'uuid_prefix'].includes(key!);
    if (singleton && seen.has(key!)) { issue(line, msg("config.duplicate", {"0": key})); return; }
    seen.add(key!);
    const one = (): boolean => { if (args.length !== 1) { issue(line, msg("config.argument", {"0": key})); return false; } return true; };
    if (key === 'version') {
      if (args.length !== 1 || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(args[0] ?? '')) { issue(line, msg("config.version")); }
      else { value.version = args[0]; explicit.add(key); }
      return;
    }
    if (key === 'import') {
      if (args.length !== 1 || !validConfigPath(args[0] ?? '')) { issue(line, msg("config.import")); }
      else {
        imports.push({ value: args[0]!, line, source });
      }
      return;
    }
    if (key === 'ignore') {
      if (args.length !== 1 || !validIgnorePattern(arg)) { issue(line, msg('config.ignore')); return; }
      if (!explicit.has(key)) { value.ignore = []; explicit.add(key); }
      if (arg === 'none') { value.ignore = []; }
      else { value.ignore!.push(arg.replace(/\/$/, '') + (arg.endsWith('/') ? '/**' : '')); }
      return;
    }
    if (key === 'api') {
      const target = body.replace(/^use\s+/, '');
      if (!body.startsWith('use ') || !validApiUse(target)) { issue(line, msg("config.api")); }
      else {
        value.apiUses.push({ value: target, line, source });
      }
      return;
    }
    if (key === 'style' || key === 'api_form') { issue(line, msg("config.removed", {"0": key})); return; }
    if (isResourceKind(key) && args.length === 1) {
      if (!resourcePattern(args[0]!)) { issue(line, msg("config.resource")); }
      else { value.interfaces.push({ type: key, value: args[0]!, line, source }); }
      return;
    }
    switch (key) {
      case 'level':
        if (one()) { if (/^[0123]$/.test(arg)) { value.level = Number(arg) as CheckLevel; explicit.add(key); } else { issue(line, msg("config.level")); } } break;
      case 'uuid_prefix':
        if (one()) { if (/^[a-f\d]{1,8}$/i.test(arg)) { value.uuidPrefix = arg.toLowerCase(); explicit.add(key); } else { issue(line, msg("config.uuid")); } } break;
      case 'const': case 'special': case 'extern': case 'trigger': case 'temp_tag':
        if (one()) {
          if (!configNamePattern(arg)) { issue(line, msg("config.pattern", {"0": key})); break; }
          ({ const: value.constants, special: value.specials, extern: value.externs, trigger: value.triggers, temp_tag: value.tempTags })[key].add(arg);
        } break;
      case 'world_entity':
        if (args.length !== 3 || !/^[a-f\d]{1,8}(?:-[a-f\d]{1,4}){3}-[a-f\d]{1,12}$/i.test(arg)
          || !isResource(args[1]!) || !isResource(args[2]!)) { issue(line, msg("config.entity")); }
        else { value.worldEntities.set(normalizeUuid(arg), args.slice(1)); } break;
      case 'forceload':
        if (args.length !== 3 || !isResource(arg) || !args.slice(1).every(x => /^-?\d+$/.test(x) && Number.isSafeInteger(Number(x)))) {
          issue(line, msg("config.forceload"));
        } else { value.forceloads.add(args.join(' ')); } break;
      default: issue(line, msg("config.unknown", {"0": key}));
    }
  });
  value.style ||= forceStyle;
  if (value.style && value.ignore === undefined) { value.ignore = ['**/.*/**']; }
  return { value, findings, imports, explicit };
}

export function splitConfigWords(text: string): string[] {
  const result: string[] = [];
  let start = -1;
  let depth = 0;
  let escaped = false;
  for (let index = 0; index <= text.length; index++) {
    const char = text[index] ?? '';
    if (start < 0 && char && !/\s/.test(char)) { start = index; }
    if (start >= 0 && !escaped) {
      if (char === '(') { depth++; }
      else if (char === ')' && depth > 0) { depth--; }
      if ((!char || /\s/.test(char)) && depth === 0) { result.push(text.slice(start, index)); start = -1; }
    }
    if (char === '\\' && !escaped) { escaped = true; } else { escaped = false; }
  }
  return result;
}

export function enclosedRegex(value: string): string | undefined {
  if (!value.startsWith('re(') || !value.endsWith(')')) { return undefined; }
  let depth = 0;
  let escaped = false;
  for (let index = 3; index < value.length; index++) {
    const char = value[index]!;
    if (!escaped && char === '(') { depth++; }
    else if (!escaped && char === ')') {
      if (depth === 0) { return index === value.length - 1 ? value.slice(3, index) : undefined; }
      depth--;
    }
    if (char === '\\' && !escaped) { escaped = true; } else { escaped = false; }
  }
  return undefined;
}

export function resourcePattern(value: string): { value?: string; regex?: RegExp } | undefined {
  const source = enclosedRegex(value);
  if (source === undefined) { return isResource(value) ? { value } : undefined; }
  try { return { regex: new RegExp('^(?:' + source + ')$') }; } catch { return undefined; }
}

function isResourceKind(value: string): boolean {
  const directives = new Set(['level', 'version', 'import', 'ignore', 'api', 'style', 'api_form', 'uuid_prefix', 'const', 'special', 'extern', 'trigger', 'temp_tag', 'world_entity', 'forceload']);
  return !directives.has(value) && /^[a-z][a-z0-9_]*(?:\/[a-z][a-z0-9_]*)?$/.test(value);
}
function validIgnorePattern(value: string): boolean {
  return !!value && !value.startsWith('/') && !value.includes('\\') && !value.includes(':') && !value.startsWith('!')
    && !value.split('/').some(part => part === '..' || part === '.') && !value.startsWith('re(');
}
function validApiUse(value: string): boolean { return ['tag', 'api', 'underscore'].includes(value) || validConfigPath(value); }
function validConfigPath(value: string): boolean {
  if (value === 'frankenstein') { return true; }
  const regex = enclosedRegex(value);
  if (regex !== undefined) { try { new RegExp(regex); return true; } catch { return false; } }
  return !!value && !value.startsWith('/') && !value.split('/').some(part => !part || part === '.' || part === '..')
    && value.split('/').every(part => part === '*' || part === '**' || enclosedRegex(part) !== undefined
      || /^[a-zA-Z0-9_.-]+$/.test(part) || /^[a-zA-Z0-9_.*-]+\.txt$/.test(part));
}

export function normalizeUuid(uuid: string): string {
  return uuid.toLowerCase().split('-').map((part, i) => part.padStart([8, 4, 4, 4, 12][i]!, '0')).join('-');
}

export function matchesConfigName(patterns: Set<string>, value: string): boolean {
  for (const item of patterns) {
    const parsed = configNamePattern(item);
    if (parsed?.value === value || parsed?.regex?.test(value)) { return true; }
  }
  return false;
}

export function configNamePattern(value: string): { value?: string; regex?: RegExp } | undefined {
  const source = enclosedRegex(value);
  if (source === undefined) { return /^[a-zA-Z0-9_.+-]+$/.test(value) ? { value } : undefined; }
  try { return { regex: new RegExp(`^(?:${source})$`) }; } catch { return undefined; }
}
