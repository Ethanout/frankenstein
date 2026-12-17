/** Internal rule coordinates. Public host reports use model/reports and UTF-16 offsets. */
import type { CheckLevel, Severity, FileInput, EditorSettings, Identity } from '../model/project.js';
export type { CheckLevel, Severity, FileInput, EditorSettings, Identity, PackageConfig } from '../model/project.js';
export interface Span { line: number; start: number; end: number; endLine?: number }
export interface TextFix { title: string; titleData?: import('../model/messages.js').MessageDescriptor; span: Span; text: string }
export interface Finding extends Span {
  messageData?: import('../model/messages.js').MessageDescriptor;
  code: string;
  message: string;
  severity: Severity;
  certainty?: 'certain' | 'possible';
  fix?: TextFix;
  coverage?: Omit<import('../model/commands.js').CoverageGap, 'range'>;
  related?: { uri: string; span: Span; message: string; messageData?: import('../model/messages.js').MessageDescriptor }[];
}
export interface HoverInfo extends Span { text: string; textData?: import('../model/messages.js').MessageDescriptor }
export interface FileReport { uri: string; version: number; findings: Finding[]; hovers: HoverInfo[]; coverage?: (Span & Omit<import('../model/commands.js').CoverageGap, 'range'>)[]; expressions?: import('../frank/parser.js').ExpressionReport[] }
export interface AnalyzeRequest {
  id: number;
  reset?: boolean;
  files: FileInput[];
  deleted: string[];
  settings: Record<string, EditorSettings>;
  locale?: string;
  /** A command invocation can override the level without changing saved settings. */
  level?: CheckLevel;
  targetUri?: string;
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
