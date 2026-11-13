import { msg, type MessageDescriptor, type MessageKey } from '../model/messages.js';
import definitions from '../data/schema-messages.json' with { type: 'json' };

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = Object.entries(definitions).filter(([key]) => key !== 'schema.join').map(([key, definition]) => {
  const names = [...definition.en.matchAll(/\{(\w+)\}/g)].map(match => match[1]!);
  const parts = definition.en.split(/\{\w+\}/);
  return { key: key as MessageKey, names, pattern: new RegExp('^' + parts.map(escape).join('(.+?)') + '(?:\\s+|$)') };
});

/** Preserve official technical evidence while giving its coverage status a localized message. */
export function constraintMessage(detail: string): MessageDescriptor {
  let rest = detail; const messages: MessageDescriptor[] = [];
  while (rest && messages.length < 28) {
    const selected = patterns.map(item => ({ ...item, match: item.pattern.exec(rest) })).find(item => item.match);
    if (!selected?.match) { break; }
    messages.push(msg(selected.key, Object.fromEntries(selected.names.map((name, index) => [name, selected.match![index + 1]!]))));
    rest = rest.slice(selected.match[0].length).trimStart();
  }
  if (rest) { messages.push(msg('data.codecConstraint', { detail: rest })); }
  return messages.length ? messages.reduce((previous, next) => msg('schema.join', { first: previous, second: next })) : msg('data.codecConstraint', { detail });
}
