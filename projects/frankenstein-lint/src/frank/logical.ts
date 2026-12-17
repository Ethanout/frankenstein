import { rawCalls } from './syntax.js';
export interface FrankLine { text: string; line: number; column: number; tag?: string }

/** Recovery only splits at a new, independently starting statement or a supplied section boundary. */
export function logicalFrankLines(lines: FrankLine[]): FrankLine[][] {
  const groups: FrankLine[][] = []; let pending: FrankLine[] = [];
  const stack: { close: string; raw: boolean; python: boolean }[] = []; let quote = ''; let triple = false;
  const flush = () => { if (pending.length) { groups.push(pending); } pending = []; stack.length = 0; quote = ''; triple = false; };
  for (const line of lines) {
    const indent = line.column + (/^\s*/.exec(line.text)?.[0].length ?? 0);
    const first = pending[0]; const firstIndent = first && first.column + (/^\s*/.exec(first.text)?.[0].length ?? 0);
    const independentlyStarts = /^\s*(?:(?:[A-Za-z_]\w*(?:\.\w+)?\s+)?[A-Za-z_]\w*\s*=(?!=)|(?:score|storage|entity|block|tag|return|macro|context|add_type)\b)/.test(line.text);
    if (pending.length && (line.tag !== first?.tag || !line.text.trim() || !quote && indent <= firstIndent! && independentlyStarts)) { flush(); }
    pending.push(line);
    for (let i = 0; i < line.text.length; i++) {
      const c = line.text[i]!;
      if (quote) { if (c === '\\') { i++; } else if (c === quote && (!triple || line.text.slice(i, i + 3) === quote.repeat(3))) { if (triple) { i += 2; } quote = ''; } continue; }
      if (c === '#' && (!stack.some(item => item.raw) || stack.some(item => item.python))) { break; }
      if (c === '"' || c === "'") { quote = c; triple = stack.some(item => item.python) && line.text.slice(i, i + 3) === c.repeat(3); if (triple) { i += 2; } }
      else if ('([{'.includes(c)) { const call = /([A-Za-z_]\w*)\s*$/.exec(line.text.slice(0, i))?.[1] ?? ''; stack.push({ close: ({ '(': ')', '[': ']', '{': '}' })[c]!, raw: c === '(' && rawCalls.has(call), python: ['py', 'python', 'py_def'].includes(call) }); }
      else if (')]}'.includes(c)) { stack.pop(); }
    }
    if (!stack.length || pending.length >= 256) { flush(); }
    // Ordinary strings cannot cross lines. Keep the following independent statement recoverable.
    if (quote && !triple) { flush(); }
  }
  flush(); return groups;
}
