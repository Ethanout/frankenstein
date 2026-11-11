import { type ApiConfig, type CheckLevel, type Finding, type PackageConfig, span } from './model.js';
import { isResource, stripConfigComment } from './text.js';

export interface Parsed<T> { value: T; findings: Finding[] }
export function parseFrankConfig(text: string, forceStyle = false): Parsed<PackageConfig> {
  const value: PackageConfig = { level: 2, style: false, constants: new Set(), specials: new Set(), externs: new Set(),
    triggers: new Set(), worldEntities: new Map(), forceloads: new Set() };
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const issue = (line: number, message: string): void => { findings.push({ ...span(line), code: 'CFG', severity: 'error', message }); };
  text.split(/\r?\n/).forEach((raw, line) => {
    const content = stripConfigComment(raw);
    if (!content) { return; }
    const [key, ...args] = content.split(/\s+/);
    const arg = args[0] ?? '';
    const singleton = ['level', 'style', 'api_form', 'uuid_prefix'].includes(key!);
    if (singleton && seen.has(key!)) { issue(line, `重复的 ${key} 声明。`); return; }
    seen.add(key!);
    const one = (): boolean => { if (args.length !== 1) { issue(line, `${key} 需要一个参数。`); return false; } return true; };
    switch (key) {
      case 'level':
        if (one()) { if (/^[123]$/.test(arg)) { value.level = Number(arg) as CheckLevel; } else { issue(line, 'level 必须是 1、2 或 3。'); } } break;
      case 'style':
        if (one()) { if (arg === 'frankenstein') { value.style = true; } else { issue(line, `不支持的项目规范：${arg}。`); } } break;
      case 'api_form':
        if (one()) { if (arg === 'tag' || arg === 'api' || arg === 'underscore') { value.apiForm = arg; } else { issue(line, 'api_form 必须是 tag、api 或 underscore。'); } } break;
      case 'uuid_prefix':
        if (one()) { if (/^[a-f\d]{1,8}$/i.test(arg)) { value.uuidPrefix = arg.toLowerCase(); } else { issue(line, 'uuid_prefix 需要 1–8 位十六进制字符。'); } } break;
      case 'const': case 'special': case 'extern': case 'trigger':
        if (one()) {
          if (!/^[a-zA-Z0-9_.+-]+$/.test(arg)) { issue(line, `${key} 的名称无效。`); break; }
          ({ const: value.constants, special: value.specials, extern: value.externs, trigger: value.triggers })[key].add(arg);
        } break;
      case 'world_entity':
        if (args.length !== 3 || !/^[a-f\d]{1,8}(?:-[a-f\d]{1,4}){3}-[a-f\d]{1,12}$/i.test(arg)
          || !isResource(args[1]!) || !isResource(args[2]!)) { issue(line, 'world_entity 格式：<UUID> <实体类型> <维度>；支持省略前导零的 UUID。'); }
        else { value.worldEntities.set(normalizeUuid(arg), args.slice(1)); } break;
      case 'forceload':
        if (args.length !== 3 || !isResource(arg) || !args.slice(1).every(x => /^-?\d+$/.test(x) && Number.isSafeInteger(Number(x)))) {
          issue(line, 'forceload 格式：<维度> <区块 x 整数> <区块 z 整数>。');
        } else { value.forceloads.add(args.join(' ')); } break;
      default: issue(line, `未知配置声明：${key}。`);
    }
  });
  value.style ||= forceStyle;
  if (!value.style) { value.constants.clear(); value.specials.clear(); value.externs.clear(); }
  return { value, findings };
}

export function normalizeUuid(uuid: string): string {
  return uuid.toLowerCase().split('-').map((part, i) => part.padStart([8, 4, 4, 4, 12][i]!, '0')).join('-');
}

export function parseApi(text: string | undefined): Parsed<ApiConfig> {
  const value: ApiConfig = { present: text !== undefined, entries: new Map() };
  const findings: Finding[] = [];
  const issue = (line: number, code: string, message: string): void => { findings.push({ ...span(line), code, severity: 'error', message }); };
  let first = true;
  (text ?? '').split(/\r?\n/).forEach((raw, line) => {
    const content = stripConfigComment(raw);
    if (!content) { return; }
    if (content.startsWith('version ')) {
      const version = content.slice(8).trim();
      if (!first || value.version) { issue(line, 'C12', 'version 必须仅声明一次，并位于接口清单开头。'); }
      if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) { issue(line, 'C12', '版本号格式必须是主.次.修订，如 1.4.2。'); }
      value.version = version;
    } else if (!isResource(content)) { issue(line, 'API', `无效接口资源位置：${content}。`); }
    else if (value.entries.has(content)) { issue(line, 'API', `重复的接口：${content}。`); }
    else { value.entries.set(content, line); }
    first = false;
  });
  if (value.present && !value.version) { issue(0, 'C12', 'api.txt 缺少开头的 version 主.次.修订 声明。'); }
  return { value, findings };
}
