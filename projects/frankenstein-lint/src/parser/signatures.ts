import type { CommandGrammar, CommandModel, CommandTreeNode } from '../model/commands.js';
import type { Signature } from '../model/editor.js';
import { msg, renderMessage, messageDefinitions, type Locale, type MessageKey } from '../model/messages.js';

interface Part { name: string; node: CommandTreeNode }
export interface CommandSignatures { signatures: Signature[]; complete: boolean; reason?: string }

/** Enumerate executable continuations of the cursor's parse, with bounded graph traversal. */
export function commandSignatures(text: string, cursor: number, command: CommandModel, grammar: CommandGrammar, locale: Locale, checkpoint?: () => void): CommandSignatures {
  cursor = Math.max(0, Math.min(cursor, text.length));
  const resolve = (path: string[]) => path.reduce<CommandTreeNode | undefined>((node, name) => node?.children?.[name], grammar.tree);
  const captures = command.captures.filter(capture => capture.range.start < cursor);
  const last = captures.at(-1);
  const inside = !!last && last.range.end === cursor;
  const prefix = (inside ? captures.slice(0, -1) : captures).flatMap(capture => {
    const node = resolve(capture.path); return node ? [{ name: capture.name, node }] : [];
  });
  const candidates = inside ? [{ definitionId: last!.definitionId }] : command.syntax?.expected ?? [];
  const signatures: Signature[] = []; let visits = 0; let limited = false;
  const describe = (node: CommandTreeNode) => {
    if (!node.parser) { return ''; }
    const constraints = Object.entries(node.properties ?? {}).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join('; ');
    const key = ('argument.' + node.parser) as MessageKey;
    return `${Object.hasOwn(messageDefinitions, key) ? renderMessage(msg(key), locale) : node.parser}${constraints ? '\n' + constraints : ''}`;
  };
  const emit = (parts: Part[]) => {
    let label = ''; const parameters: Signature['parameters'] = []; let activeParameter: number | undefined;
    for (const [index, part] of parts.entries()) {
      if (label) { label += ' '; }
      const start = label.length; label += part.node.type === 'argument' ? `<${part.name}>` : part.name;
      if (part.node.type === 'argument') {
        if (index === prefix.length) { activeParameter = parameters.length; }
        parameters.push({ label: [start, label.length], documentation: describe(part.node) });
      }
    }
    signatures.push({ label, parameters, activeParameter, documentation: `Minecraft ${grammar.version}` });
  };
  const walk = (node: CommandTreeNode, parts: Part[], seen: Set<CommandTreeNode>, depth: number): void => {
    checkpoint?.();
    if (++visits > 512 || signatures.length >= 32 || depth > 24) { limited = true; return; }
    if (node.executable) { emit(parts); }
    const target = node.redirect === undefined ? node : resolve(node.redirect);
    if (!target || seen.has(target)) { limited = true; return; }
    const next = new Set(seen); next.add(target);
    for (const [name, child] of Object.entries(target.children ?? {})) {
      if (visits > 512 || signatures.length >= 32) { limited = true; break; }
      walk(child, [...parts, { name, node: child }], next, depth + 1);
    }
  };
  for (const candidate of candidates) {
    const path = JSON.parse(candidate.definitionId) as string[]; const node = resolve(path);
    if (!node || signatures.length >= 32 || visits > 512) { limited = true; break; }
    walk(node, [...prefix, { name: path.at(-1) ?? '', node }], new Set(), 0);
  }
  const status = command.syntax?.status;
  const complete = !limited && !['dynamic', 'unsupported', 'limited', 'invalid'].includes(status ?? 'unsupported');
  return { signatures: [...new Map(signatures.map(signature => [signature.label, signature])).values()], complete,
    reason: !complete ? renderMessage(msg(limited ? 'editor.signatureLimit' : 'editor.signaturePartial'), locale) : undefined };
}
