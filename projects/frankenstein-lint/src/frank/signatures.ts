import type { Signature } from '../model/editor.js';
import { words } from '../core/text.js';
import type { CommandSignatures } from '../parser/signatures.js';

const calls: Record<string, { parameters: string[]; separator: 'space' | 'comma' }> = {
  score: { parameters: ['targets', 'objective'], separator: 'space' },
  storage: { parameters: ['storage', 'path'], separator: 'space' },
  entity: { parameters: ['target', 'path'], separator: 'space' },
  block: { parameters: ['x', 'y', 'z', 'path'], separator: 'space' },
  tag: { parameters: ['targets', 'tag'], separator: 'space' },
  return: { parameters: ['int | bool | void | any'], separator: 'comma' },
  macro: { parameters: ['name, ...'], separator: 'comma' },
  context: { parameters: ['key value, ...'], separator: 'comma' },
  exists: { parameters: ['location'], separator: 'comma' },
  abs: { parameters: ['number'], separator: 'comma' },
  py: { parameters: ['Python expression'], separator: 'comma' },
  python: { parameters: ['Python expression'], separator: 'comma' },
  py_def: { parameters: ['Python checker'], separator: 'comma' },
};

/** Find the innermost unfinished call without interpreting its contents. */
export function frankSignatures(text: string): CommandSignatures {
  if (text.length > 262144) { return { signatures: [], complete: false }; }
  const stack: { name: string; start: number }[] = []; let quote = '';
  for (let cursor = 0; cursor < text.length; cursor++) {
    const char = text[cursor]!;
    if (quote) { if (char === '\\') { cursor++; } else if (char === quote) { quote = ''; } continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if ('([{'.includes(char)) {
      if (stack.length >= 128) { return { signatures: [], complete: false }; }
      stack.push({ name: char === '(' ? /\b([A-Za-z_]\w*)\s*$/.exec(text.slice(Math.max(0, cursor - 64), cursor))?.[1] ?? '' : '', start: cursor + 1 });
    }
    else if (')]}'.includes(char)) { stack.pop(); }
  }
  const call = [...stack].reverse().find(call => calls[call.name]); if (!call) { return { signatures: [], complete: true }; }
  const definition = calls[call.name]!; const body = text.slice(call.start);
  const parameters: Signature['parameters'] = []; let label = call.name + '(';
  for (const name of definition.parameters) {
    if (parameters.length) { label += definition.separator === 'space' ? ' ' : ', '; }
    const start = label.length; label += `<${name}>`; parameters.push({ label: [start, label.length], documentation: name });
  }
  label += ')';
  const count = words(body, definition.separator === 'space' ? undefined : 'comma').length;
  const activeParameter = Math.max(0, Math.min(parameters.length - 1, count - (definition.separator === 'space' ? /\s$/.test(body) ? 0 : 1 : /,\s*$/.test(body) ? 0 : 1)));
  return { signatures: [{ label, documentation: 'frank', parameters, activeParameter }], complete: true };
}
