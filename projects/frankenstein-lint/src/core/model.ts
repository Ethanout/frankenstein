/** Worker 协议只包含可结构化克隆的数据，不依赖 VS Code 类型。所有坐标从 0 开始。 */
export type CheckLevel = 1 | 2 | 3;
export type Severity = 'error' | 'warning' | 'information';
export interface Span { line: number; start: number; end: number; endLine?: number }
export interface TextFix { title: string; span: Span; text: string }
export interface Finding extends Span {
  code: string;
  message: string;
  severity: Severity;
  fix?: TextFix;
}
export interface HoverInfo extends Span { text: string }
export interface FileInput { uri: string; text: string; version: number; syntax?: 'bolt' }
export interface FileReport { uri: string; version: number; findings: Finding[]; hovers: HoverInfo[] }
export interface EditorSettings { level?: CheckLevel; forceStyle: boolean; enabled: boolean }
export interface PackageConfig {
  level: CheckLevel;
  style: boolean;
  apiForm?: 'tag' | 'api' | 'underscore';
  uuidPrefix?: string;
  constants: Set<string>;
  specials: Set<string>;
  externs: Set<string>;
  triggers: Set<string>;
  worldEntities: Map<string, string[]>;
  forceloads: Set<string>;
}
export interface ApiConfig { present: boolean; version?: string; entries: Map<string, number> }
export interface Identity {
  id: string;
  namespace: string;
  className: string;
  method: string;
  parts: string[];
  packRoot: string;
  isEntry: boolean;
}
export interface AnalyzeRequest {
  id: number;
  reset?: boolean;
  files: FileInput[];
  deleted: string[];
  settings: Record<string, EditorSettings>;
}
export type AnalyzeResponse = { id: number; reports: FileReport[]; parsedLines: number } | { id: number; error: string };

export function span(line = 0, start = 0, end = start + 1): Span { return { line, start, end }; }

/** 支持 1.21 的 function/、旧版 functions/，以及目录内的空名入口 .mcfunction。 */
export function identity(uri: string): Identity | undefined {
  const pathname = decodeURIComponent(new URL(uri).pathname);
  const match = /^(.*)\/data\/([^/]+)\/(?:function|functions)\/(.*)\.mcfunction$/.exec(pathname);
  if (!match) { return undefined; }
  const namespace = match[2]!;
  const path = match[3]!;
  const parts = path.replace(/\/$/, '').split('/');
  // 保留 VS Code URI 的原始编码（Windows 的盘符冒号可能是 %3A）。
  // 用 URL 重新序列化会将它变为 :，导致同一目录的配置与函数索引不相等。
  const prefix = /^(.*)\/data\/[^/]+\/(?:function|functions)\//.exec(uri)![1]!;
  return { id: `${namespace}:${path}`, namespace, parts, className: parts[0]!, method: parts[1] ?? '',
    packRoot: prefix, isEntry: parts.length === 2 };
}

export function directory(uri: string): string { return uri.slice(0, uri.lastIndexOf('/')); }
export function basename(uri: string): string { return decodeURIComponent(uri.slice(uri.lastIndexOf('/') + 1)); }
