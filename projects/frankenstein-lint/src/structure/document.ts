import type { SourceRange } from '../model/source.js';
import { msg, message, type MessageDescriptor } from '../model/messages.js';
import { messageFields } from '../model/text.js';

export interface DataProperty { key: string; keyRange: SourceRange; value: DataNode }
export interface DataNode { kind: 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null' | 'missing'; range: SourceRange; value?: unknown; raw?: string; nbtType?: import('../parser/structures.js').NbtShape; properties?: DataProperty[]; items?: DataNode[] }
export interface DataIssue { code: string; range: SourceRange; message: string; messageData?: import('../model/messages.js').MessageDescriptor }
export interface DataDocument { root: DataNode; issues: DataIssue[]; comments: SourceRange[]; complete: boolean }

/** Editing parser preserves UTF-16 locations, duplicate keys, comments and missing values. */
export function parseDataDocument(text: string, checkpoint?: () => void): DataDocument {
  const issues: DataIssue[] = []; const comments: SourceRange[] = []; let cursor = 0; let nodes = 0;
  const issue = (code: string, start: number, descriptor: MessageDescriptor, end = cursor) => issues.push({ code, range: { start, end: Math.max(start, Math.min(text.length, end)) }, ...messageFields(descriptor) });
  const space = () => {
    while (cursor < text.length) {
      if (!(cursor % 4096)) { checkpoint?.(); }
      if (/[ \t\r\n]/.test(text[cursor]!)) { cursor++; continue; }
      const start = cursor;
      if (text.startsWith('//', cursor)) { while (cursor < text.length && !/[\r\n]/.test(text[cursor]!)) { if (!(cursor % 4096)) { checkpoint?.(); } cursor++; } }
      else if (text.startsWith('/*', cursor)) { const end = text.indexOf('*/', cursor + 2); cursor = end < 0 ? text.length : end + 2; if (end < 0) { issue('DATA_SYNTAX', start, msg('data.commentUnclosed')); } }
      else { break; }
      comments.push({ start, end: cursor });
    }
  };
  const string = (): DataNode => {
    const start = cursor++; let closed = false;
    while (cursor < text.length) { if (!(cursor % 4096)) { checkpoint?.(); } const char = text[cursor++]!; if (char === '"') { closed = true; break; } if (char === '\\') { cursor = Math.min(text.length, cursor + 1); } else if (/[\r\n]/.test(char)) { break; } }
    const range = { start, end: cursor }; let value = text.slice(start + 1, closed ? cursor - 1 : cursor);
    try { value = JSON.parse(text.slice(start, cursor)) as string; } catch { issue('DATA_SYNTAX', start, msg(closed ? 'data.stringInvalid' : 'data.stringUnclosed')); }
    return { kind: 'string', range, value };
  };
  const read = (depth: number): DataNode => {
    checkpoint?.(); space(); const start = cursor;
    if (++nodes > 100000 || depth > 128) { issue('DATA_LIMIT', cursor, msg('data.limit')); cursor = text.length; return { kind: 'missing', range: { start, end: cursor } }; }
    const char = text[cursor];
    if (char === '"') { return string(); }
    if (char === '{' || char === '[') {
      cursor++; const object = char === '{'; const close = object ? '}' : ']';
      const node: DataNode = { kind: object ? 'object' : 'array', range: { start, end: cursor }, ...(object ? { properties: [] } : { items: [] }) };
      const keys = new Set<string>(); space();
      while (cursor < text.length && text[cursor] !== close) {
        const before = cursor;
        if (object) {
          if (text[cursor] !== '"') { issue('DATA_SYNTAX', cursor, msg('data.key'), cursor + 1); while (cursor < text.length && !/[\r\n,}]/.test(text[cursor]!)) { cursor++; } }
          else {
            const key = string(); space();
            if (text[cursor] === ':') { cursor++; } else { issue('DATA_SYNTAX', cursor, msg('data.colon'), cursor + 1); }
            const value = read(depth + 1); const name = String(key.value);
            node.properties!.push({ key: name, keyRange: key.range, value });
            if (keys.has(name)) { issue('DATA_DUPLICATE_KEY', key.range.start, msg('data.duplicate', { key: name }), key.range.end); } keys.add(name);
          }
        } else { node.items!.push(read(depth + 1)); }
        space();
        if (text[cursor] === close) { break; }
        if (text[cursor] === ',') { const comma = cursor++; space(); if (text[cursor] === close) { issue('DATA_SYNTAX', comma, msg('data.trailingComma'), comma + 1); } }
        else { issue('DATA_SYNTAX', cursor, msg('data.separator'), cursor + 1); if (cursor === before) { cursor++; } }
      }
      if (text[cursor] === close) { cursor++; } else { issue('DATA_SYNTAX', cursor, msg('data.close', { value: close })); }
      node.range.end = cursor; return node;
    }
    const match = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)(?=[\s,}\]]|$)/.exec(text.slice(cursor));
    if (match) { cursor += match[0].length; const value: unknown = JSON.parse(match[0]); return { kind: value === null ? 'null' : typeof value as 'number' | 'boolean', range: { start, end: cursor }, value, raw: match[0] }; }
    if (cursor < text.length && !/[,}\]]/.test(text[cursor]!)) { while (cursor < text.length && !/[\s,}\]]/.test(text[cursor]!)) { cursor++; } }
    issue('DATA_SYNTAX', start, msg('data.jsonValue')); return { kind: 'missing', range: { start, end: cursor } };
  };
  if (text.length > 8 * 1024 * 1024) { return { root: { kind: 'missing', range: { start: 0, end: text.length } }, comments, complete: false, issues: [{ code: 'DATA_LIMIT', range: { start: 0, end: 0 }, ...message('data.size') }] }; }
  const root = read(0); space(); if (cursor < text.length) { issue('DATA_SYNTAX', cursor, msg('data.trailing'), text.length); }
  return { root, issues, comments, complete: issues.length === 0 };
}

export function property(node: DataNode, key: string): DataNode | undefined { return [...node.properties ?? []].reverse().find(p => p.key === key)?.value; }
export function dataValue(node: DataNode): unknown {
  if (node.kind === 'object') { return Object.fromEntries((node.properties ?? []).map(p => [p.key, dataValue(p.value)])); }
  if (node.kind === 'array') { return node.items?.map(dataValue); }
  return node.value;
}
export function walkData(node: DataNode, visit: (node: DataNode, path: string[]) => void, path: string[] = []): void {
  visit(node, path); node.properties?.forEach(p => walkData(p.value, visit, [...path, p.key])); node.items?.forEach((item, i) => walkData(item, visit, [...path, String(i)]));
}
