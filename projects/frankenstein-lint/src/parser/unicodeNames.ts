import table from '../data/unicode-names.json' with { type: 'json' };

const names: Readonly<Record<string, number>> = table.names;
const additional: Readonly<Record<string, number>> = table.names25;
const removed = new Set<string>(table.removed25);

/** Match Character.codePointOf's case-insensitive names; implicit block names need no large character table. */
export function unicodeCodePoint(value: string, java25: boolean): number | undefined {
  const name = value.replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, '').toUpperCase();
  const explicit = java25 ? additional[name] ?? (removed.has(name) ? undefined : names[name]) : names[name];
  if (explicit !== undefined) { return explicit; }
  const generated = /^(.*) ([0-9A-F]+)$/.exec(name);
  if (!generated) { return undefined; }
  const point = parseInt(generated[2]!, 16);
  if (point.toString(16).toUpperCase() !== generated[2]) { return undefined; }
  const groups: Readonly<Record<string, number[][]>> = java25 ? table.generated25 : table.generated21;
  return groups[generated[1]!] ?.some(([start, end]) => point >= start! && point <= end!) ? point : undefined;
}
