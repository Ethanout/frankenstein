import { CommandReader, SyntaxFailure } from '../parser/reader.js';
import { readSnbt, type NbtShape } from '../parser/structures.js';
import type { SyntaxNode } from '../model/syntax.js';
import type { DataDocument, DataNode, DataProperty } from './document.js';
import { msg, message } from '../model/messages.js';

/** Reuse the versioned M2 grammar; retain numeric spelling instead of rounding long tags. */
export function parseSnbtDocument(text: string, version: string, checkpoint?: () => void): DataDocument {
  const reader = new CommandReader(text, version, checkpoint);
  const issues: DataDocument['issues'] = [];
  let rootType: NbtShape | undefined;
  if (text.length > 8 * 1024 * 1024) {
    return { root: { kind: 'missing', range: { start: 0, end: text.length } }, comments: [], complete: false,
      issues: [{ code: 'DATA_LIMIT', range: { start: 0, end: 0 }, ...message('data.size') }] };
  }
  checkpoint?.();
  try { rootType = readSnbt(reader); reader.skipSpace(); if (!reader.end) { reader.fail(msg('data.trailing')); } }
  catch (error) {
    if (!(error instanceof SyntaxFailure)) { throw error; }
    issues.push({ code: error.limited ? 'DATA_LIMIT' : 'DATA_SYNTAX', range: { start: error.offset, end: error.offset }, message: error.message, messageData: error.messageData });
  }
  let count = 0;
  const convert = (syntax: SyntaxNode): DataNode => {
    checkpoint?.();
    if (++count > 100000) { throw new SyntaxFailure(syntax.range.start, msg('data.limit'), false, false, true); }
    const raw = text.slice(syntax.range.start, syntax.range.end);
    const node: DataNode = { kind: 'missing', range: syntax.range, raw, nbtType: syntax.nbtType };
    if (syntax.children?.some(child => child.kind === 'error' || child.kind === 'missing')) {
      node.nbtType = undefined;
    }
    if (syntax.kind === 'compound') {
      node.kind = 'object'; node.nbtType = 'compound'; node.properties = [];
      const children = syntax.children ?? []; const keys = new Set<string>();
      for (let i = 0; i < children.length; i++) {
        const key = children[i]!; if (key.kind !== 'property') { continue; }
        const keyReader = new CommandReader(text.slice(key.range.start, key.range.end), version);
        let name: string;
        try { name = keyReader.quoted(true, reader.syntax.modernSnbt); } catch { name = keyReader.text; }
        const value = children[i + 1]?.kind !== 'property' && children[i + 1] ? convert(children[++i]!)
          : { kind: 'missing' as const, range: { start: key.range.end, end: key.range.end } };
        const member: DataProperty = { key: name, keyRange: key.range, value }; node.properties.push(member);
        if (keys.has(name)) { issues.push({ code: 'DATA_DUPLICATE_KEY', range: key.range, ...message('data.duplicate', { key: name }) }); }
        keys.add(name);
      }
    } else if (syntax.kind === 'list') {
      node.kind = 'array'; node.nbtType = /^\[\s*B;/.test(raw) ? 'byte_array' : /^\[\s*I;/.test(raw) ? 'int_array' : /^\[\s*L;/.test(raw) ? 'long_array' : 'list';
      node.items = (syntax.children ?? []).filter(child => !['error', 'missing'].includes(child.kind)).map(convert);
    } else if (syntax.kind === 'value') {
      const scalar = new CommandReader(raw, version, checkpoint);
      try {
        const shape = syntax.nbtType ?? readSnbt(scalar); node.nbtType = shape;
        if (shape === 'string') { node.kind = 'string'; node.value = new CommandReader(raw, version).quoted(true, reader.syntax.modernSnbt); }
        else if (shape === 'int_array' && raw.startsWith('uuid(')) {
          const argument = syntax.children?.find(child => child.kind === 'value');
          const uuid = argument && String(convert(argument).value).replace(/-/g, '');
          if (!uuid || !/^[a-fA-F0-9]{32}$/.test(uuid)) { throw Error('Missing UUID value'); }
          node.kind = 'array'; node.items = Array.from({ length: 4 }, (_, index) => ({ kind: 'number', nbtType: 'int', range: argument!.range,
            value: BigInt.asIntN(32, BigInt('0x' + uuid.slice(index * 8, index * 8 + 8))).toString() }));
        }
        else {
          node.kind = 'number';
          // Hex digits can be suffix letters. Match the whole numeric prefix before reading a suffix.
          const clean = raw.replace(/_/g, '');
          const based = /^[+-]?0(?:[xX][a-fA-F0-9]+|[bB][01]+)/.exec(clean)?.[0];
          const literal = based ?? clean.replace(/[uU]?[bBsSiIlLfFdD]$/, '');
          if (raw.startsWith('bool(')) {
            const argument = syntax.children?.find(child => child.kind === 'value');
            if (!argument) { throw Error('Missing boolean argument'); }
            const value = convert(argument).value; node.value = Number(value) === 0 ? '0' : '1';
          }
          else if (/^(?:true|false)$/i.test(raw)) { node.value = /^true$/i.test(raw) ? '1' : '0'; }
          else if (['byte', 'short', 'int', 'long'].includes(shape)) {
            const sign = literal.startsWith('-') ? -1n : 1n;
            const integer = BigInt(literal.replace(/^[+-]/, '')) * sign;
            const width = ({ byte: 8, short: 16, int: 32, long: 64 } as Record<string, number>)[shape]!;
            node.value = (/^[uU]/.test(clean.slice(literal.length)) ? BigInt.asIntN(width, integer) : integer).toString();
          } else { node.value = shape === 'float' ? Math.fround(Number(literal)) : Number(literal); }
        }
      } catch (error) {
        if (!(error instanceof SyntaxFailure) && !(error instanceof RangeError) && !(error instanceof SyntaxError)) { throw error; }
        node.kind = 'missing';
        issues.push({ code: 'DATA_SYNTAX', range: syntax.range, ...message('data.snbtRepresentation', { value: raw }) });
      }
    }
    return node;
  };
  let root: DataNode = { kind: 'missing', range: { start: 0, end: text.length } };
  try { if (reader.nodes[0]) { root = convert(reader.nodes[0]); root.nbtType = rootType ?? root.nbtType; } }
  catch (error) {
    if (!(error instanceof SyntaxFailure)) { throw error; }
    issues.push({ code: 'DATA_LIMIT', range: { start: error.offset, end: error.offset }, message: error.message, messageData: error.messageData });
  }
  return { root, issues, comments: [], complete: issues.length === 0 };
}
