import type { ParserCatalogs } from '../model/syntax.js';
import type { CommandReader } from './reader.js';
import { msg } from '../model/messages.js';

export const resourceId = (value: string): string => value.includes(':') ? value.startsWith(':') ? 'minecraft' + value : value : 'minecraft:' + value;

/** Only an explicitly supplied static registry is authoritative. Tags and absent registries stay unresolved. */
export function checkStaticResource(reader: CommandReader, start: number, registry: string, catalogs?: ParserCatalogs, errorAt = reader.cursor): void {
  const value = reader.text.slice(start, reader.cursor);
  const entries = catalogs?.registries[registry];
  if (value.startsWith('#') || !entries) { return; }
  // A builtin snapshot is not the set of legal project-defined dynamic entries.
  if (catalogs?.structures?.resources[registry.replace(/^minecraft:/, '')]) { return; }
  if (!entries.includes(resourceId(value))) { reader.fail(msg('parser.registry', { registry }), errorAt); }
}
