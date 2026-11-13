import type { ParserBackend, ParsedCommand } from '../model/backend.js';
import { grammarKey } from '../model/commands.js';

/** Shared by analysis and editor queries; values stay relative to immutable logical fragments. */
export function cachedBackend(backend: ParserBackend, maxEntries = 4096): ParserBackend {
  const commands = new Map<string, ParsedCommand>();
  return { ...backend, parseCommand(text, grammar, checkpoint) {
    checkpoint?.();
    const key = backend.revision + '\0' + grammarKey(grammar) + '\0' + text;
    const cached = commands.get(key);
    if (cached) { commands.delete(key); commands.set(key, cached); return cached; }
    const parsed = backend.parseCommand(text, grammar, checkpoint);
    commands.set(key, parsed);
    if (commands.size > maxEntries) { commands.delete(commands.keys().next().value!); }
    return parsed;
  } };
}
