import type { CommandGrammar, CommandModel } from '../model/commands.js';
import type { Diagnostic } from '../model/reports.js';
import type { DataNode } from './document.js';
import { parseDataDocument, walkData } from './document.js';
import { parseSnbtDocument } from './snbt.js';
import { validateStructure, applicableSchema, type StructureGap } from './schema.js';
import { schemaAtPath } from './catalog.js';
import { versionedResourceSchema } from './bundle.js';
import { componentSchema } from './components.js';
import { delimiterFrames } from '../parser/lexical.js';

export interface EmbeddedValue { start: number; end: number; text: string; schema: import('./schema.js').FieldSchema; data: import('./document.js').DataDocument }
export interface EmbeddedResult { findings: Diagnostic[]; gaps: StructureGap[]; references: { range: DataNode['range']; type: string; id: string; required: boolean }[]; values: EmbeddedValue[] }

const resourceParsers: Record<string, string> = { 'minecraft:loot_table': 'loot_table', 'minecraft:loot_predicate': 'predicate', 'minecraft:loot_modifier': 'item_modifier', 'minecraft:dialog': 'dialog', 'minecraft:context_int_provider': 'context_int_provider', 'minecraft:context_float_provider': 'context_float_provider' };
export function hasEmbeddedValues(text: string, command: CommandModel): boolean {
  return !!command.syntax?.nodes.some(node => node.parser && (resourceParsers[node.parser]
    ? /^[{["']/.test(text.slice(node.range.start, node.range.end))
    : ['minecraft:item_stack', 'minecraft:item_predicate'].includes(node.parser) && text.slice(node.range.start, node.range.end).includes('[')));
}
const cache = new WeakMap<CommandModel, { text: string; grammar: CommandGrammar; result: EmbeddedResult }>();

/** Validate captured data without reparsing a command or inventing values for macro holes. */
export function embeddedStructures(text: string, command: CommandModel, grammar: CommandGrammar, checkpoint?: () => void): EmbeddedResult {
  const result: EmbeddedResult = { findings: [], gaps: [], references: [], values: [] };
  checkpoint?.();
  const cached = cache.get(command);
  if (cached?.text === text && cached.grammar === grammar) { return cached.result; }
  if (!hasEmbeddedValues(text, command)) { cache.set(command, { text, grammar, result }); return result; }
  const validate = (source: string, start: number, schema: import('../structure/schema.js').FieldSchema, json = false) => {
    const data = json ? parseDataDocument(source, checkpoint) : parseSnbtDocument(source, grammar.version, checkpoint);
    result.values.push({ start, end: start + source.length, text: source, schema, data });
    const checked = validateStructure(data.root, schema, checkpoint);
    const shift = (range: DataNode['range']) => ({ start: start + range.start, end: start + range.end });
    result.findings.push(...[...data.issues, ...checked.issues].map(issue => ({ ...issue, range: shift(issue.range), severity: 'error' as const })));
    result.gaps.push(...checked.gaps.map(gap => ({ ...gap, range: shift(gap.range) })));
    const add = (node: DataNode, type: string, required: boolean) => {
      if (node.kind !== 'string' || typeof node.value !== 'string') { return; }
      const tagged = node.value.startsWith('#');
      const quoted = source[node.range.start] === '"' || source[node.range.start] === "'";
      const range = { start: node.range.start + (quoted ? 1 : 0) + (tagged ? 1 : 0), end: node.range.end - (quoted ? 1 : 0) };
      result.references.push({ range: shift(range), type: (tagged ? 'tags/' : '') + type, id: node.value.replace(/^#/, ''), required });
    };
    walkData(data.root, (node, path) => {
      checkpoint?.();
      const field = applicableSchema(schemaAtPath(schema, data.root, path), node, schema);
      if (field?.reference) { add(node, field.reference, !field.discardInvalid); }
      if (field?.keys) {
        for (const member of node.properties ?? []) {
          const keyNode: DataNode = { kind: 'string', value: member.key, range: member.keyRange };
          const keySchema = applicableSchema(field.keys, keyNode, schema);
          if (keySchema?.reference) { add(keyNode, keySchema.reference, !field.discardInvalid && !keySchema.discardInvalid); }
        }
      }
    });
  };
  const captures = [...command.captures, ...command.syntax?.nodes.filter(node => node.parser && !command.captures.some(capture => capture.definitionId === node.definitionId && capture.range.start === node.range.start))
    .map(node => ({ range: node.range, text: text.slice(node.range.start, node.range.end), definitionId: node.definitionId })) ?? []];
  for (const capture of captures) {
    checkpoint?.();
    const node = command.syntax?.nodes.find(node => node.definitionId === capture.definitionId && node.range.start === capture.range.start);
    if (!node?.parser) { continue; }
    const type = resourceParsers[node.parser];
    if (type && /^[{["']/.test(capture.text)) { validate(capture.text, capture.range.start, versionedResourceSchema(grammar, type)); }
    if (!['minecraft:item_stack', 'minecraft:item_predicate'].includes(node.parser)) { continue; }
    // Delimiter frames distinguish a component assignment from nested object properties and alternatives.
    for (let offset = capture.range.start; offset < capture.range.end; offset++) {
      if (text[offset] !== '=') { continue; }
      const frames = delimiterFrames(text.slice(capture.range.start, offset));
      if (frames.length !== 1 || frames[0]?.open !== '[') { continue; }
      const before = text.slice(capture.range.start + frames[0].segment, offset).trim();
      if (!/^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(before)) { continue; }
      const start = offset + 1;
      let end = start; let quote = ''; let escaped = false; const stack: string[] = [];
      while (end < capture.range.end) {
        const char = text[end]!;
        if (quote) { if (escaped) { escaped = false; } else if (char === '\\') { escaped = true; } else if (char === quote) { quote = ''; } }
        else if (char === '"' || char === "'") { quote = char; }
        else if ('{[('.includes(char)) { stack.push(char); }
        else if (!stack.length && ',]|'.includes(char)) { break; }
        else if ('}])'.includes(char)) { stack.pop(); }
        end++;
      }
      validate(text.slice(start, end), start, componentSchema(before.includes(':') ? before : 'minecraft:' + before, grammar.version, grammar));
      offset = Math.max(offset, end - 1);
    }
  }
  cache.set(command, { text, grammar, result }); return result;
}
