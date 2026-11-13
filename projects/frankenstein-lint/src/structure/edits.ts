import type { Completion } from '../model/editor.js';
import type { DataDocument, DataNode } from './document.js';
import { walkData } from './document.js';
import { applicableSchema, type FieldSchema } from './schema.js';
import { schemaAtPath } from './catalog.js';
import { constraintMessage } from './constraints.js';
import { msg, renderMessage, type Locale } from '../model/messages.js';

type Candidates = (type: string, prefix: string) => Completion[];
const quoted = (text: string, start: number) => text[start] === '"' || text[start] === "'";

/** JSON and SNBT edits use the same field and reference traversal as validation. */
export function structureCompletions(text: string, data: DataDocument, root: FieldSchema, offset: number, candidates: Candidates): Completion[] {
  let keyEdit: { container: DataNode; path: string[]; key: string; range: DataNode['range']; colon: boolean } | undefined;
  walkData(data.root, (node, path) => {
    const member = node.properties?.find(member => member.keyRange.start <= offset && offset <= member.keyRange.end);
    if (member) { keyEdit = { container: node, path, key: member.key, range: member.keyRange,
      colon: text.slice(member.keyRange.end, member.value.range.start).includes(':') }; }
  });
  if (keyEdit) {
    const edit = keyEdit; const schema = applicableSchema(schemaAtPath(root, data.root, edit.path), edit.container, root);
    const prefix = text.slice(edit.range.start + Number(quoted(text, edit.range.start)), offset).replace(/["']$/, '');
    const keySchema = schema?.keys && applicableSchema(schema.keys, { kind: 'string', value: edit.key, range: edit.range }, root);
    if (keySchema?.reference) {
      return candidates(keySchema.reference, prefix).map(item => ({ ...item, text: JSON.stringify(item.text) + (edit.colon ? '' : ': '), range: edit.range }));
    }
    const existing = new Set(edit.container.properties?.filter(member => member.keyRange.start !== edit.range.start).map(member => member.key));
    return Object.entries(schema?.fields ?? {}).filter(([key]) => !existing.has(key) && key.startsWith(prefix)).map(([key, field]) => ({
      label: key, text: JSON.stringify(key) + (edit.colon ? '' : ': '), range: edit.range, detail: field.description ?? field.kind ?? 'value', source: 'schema',
    }));
  }
  let node = data.root; let path: string[] = [];
  walkData(data.root, (candidate, candidatePath) => {
    if (candidate.range.start <= offset && offset <= candidate.range.end) { node = candidate; path = candidatePath; }
  });
  const schema = applicableSchema(schemaAtPath(root, data.root, path), node, root);
  if (schema?.values || schema?.kind === 'boolean') {
    return (schema.values ?? [true, false]).filter(value => JSON.stringify(value).startsWith(text.slice(node.range.start, offset)))
      .map(value => ({ label: String(value), text: JSON.stringify(value), range: node.range, detail: schema.description ?? schema.kind ?? 'value', source: 'schema' }));
  }
  if (node.kind === 'string' && schema?.reference) {
    const tag = String(node.value).startsWith('#'); const quote = Number(quoted(text, node.range.start));
    const endQuote = quote && text[node.range.end - 1] === text[node.range.start] ? 1 : 0;
    const prefix = text.slice(node.range.start + quote, offset).replace(/^#/, '');
    return candidates((tag ? 'tags/' : '') + schema.reference, prefix).map(item => ({ ...item,
      label: (tag ? '#' : '') + item.label, text: (tag ? '#' : '') + item.text,
      range: { start: node.range.start + quote, end: Math.max(node.range.start + quote, node.range.end - endQuote) },
    }));
  }
  let container = node; let fields = schema;
  if (container.kind !== 'object' && path.length) {
    const parent = path.slice(0, -1); container = data.root;
    for (const key of parent) { container = container.kind === 'array' ? container.items?.[Number(key)]! : container.properties?.find(member => member.key === key)?.value!; }
    fields = container && applicableSchema(schemaAtPath(root, data.root, parent), container, root);
  }
  if (container?.kind !== 'object') { return []; }
  const existing = new Set(container.properties?.map(member => member.key));
  return Object.entries(fields?.fields ?? {}).filter(([key]) => !existing.has(key)).map(([key, field]) => ({
    label: key, text: JSON.stringify(key) + ': ', range: { start: offset, end: offset }, detail: field.description ?? field.kind ?? 'value', source: 'schema',
  }));
}

export function structureHover(data: DataDocument, schema: FieldSchema, offset: number, locale: Locale = 'en') {
  let result: { range: DataNode['range']; text: string } | undefined;
  walkData(data.root, (node, path) => {
    const member = node.properties?.find(member => member.keyRange.start <= offset && offset < member.keyRange.end);
    if (!member) { return; }
    const field = schemaAtPath(schema, data.root, [...path, member.key]);
    result = { range: member.keyRange, text: member.key + ' · ' + (field?.kind ?? (field?.alternatives?.map(item => item.kind).filter(Boolean).join(' | ') || renderMessage(msg('schema.unverified'), locale)))
      + (field?.reference ? '\n' + field.reference : '') + (field?.gap ? '\n' + renderMessage(constraintMessage(field.gap), locale) : '') };
  });
  return result;
}
