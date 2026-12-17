import type { StateLocation } from './model.js';

export interface StoragePath { parts: string[]; exact: boolean }

/** Syntax has already been validated. Filters retain their known prefix, never a guessed index. */
export function storagePath(text: string): StoragePath {
  const parts: string[] = []; let index = 0;
  while (index < text.length) {
    const char = text[index]!;
    if (char === '.') { index++; continue; }
    if (char === '{') { return { parts, exact: false }; }
    if (char === '[') {
      const end = text.indexOf(']', index);
      const value = text.slice(index + 1, end);
      if (end < 0 || !/^-?\d+$/.test(value)) { return { parts, exact: false }; }
      parts.push('index:' + value); index = end + 1; continue;
    }
    if (char === '"' || char === "'") {
      const quote = char; let value = ''; index++;
      while (index < text.length && text[index] !== quote) {
        if (text[index] === '\\') { index++; }
        value += text[index++] ?? '';
      }
      if (text[index++] !== quote) { return { parts, exact: false }; }
      parts.push('key:' + value); continue;
    }
    const start = index;
    while (index < text.length && !'.[{'.includes(text[index]!)) { index++; }
    if (start === index) { return { parts, exact: false }; }
    parts.push('key:' + text.slice(start, index));
  }
  return { parts, exact: true };
}

export function locationKey(location: StateLocation): string {
  if (location.kind === 'score') { return JSON.stringify(['score', location.objective, location.holder, location.context]); }
  if (location.kind === 'tag') { return JSON.stringify(['tag', location.name, location.selector, location.context, location.dimension]); }
  const path = storagePath(location.path);
  return JSON.stringify(['storage', location.id, path.parts, path.exact, location.frame]);
}
export function isTemporary(location: StateLocation): boolean {
  return location.kind === 'score' ? /^##?/.test(location.holder) && !/^#?-?\d+$/.test(location.holder)
    : location.kind === 'storage' && location.id.endsWith(':temp');
}
export function preciseLocation(location: StateLocation): boolean {
  if (location.kind === 'storage') { return storagePath(location.path).exact && (!/\[-\d+\]/.test(location.path) || !!location.frame); }
  if (location.kind === 'tag') { return location.selector === '@s' || !location.selector.startsWith('@'); }
  return (location.holder === '@s' && !!location.context && location.context !== 'unknown' || !location.holder.startsWith('@') && location.holder !== '*') && location.objective !== '*';
}
export function coversLocation(parent: StateLocation, child: StateLocation): boolean {
  if (parent.kind !== child.kind) { return false; }
  if (parent.kind !== 'storage' || child.kind !== 'storage') { return locationKey(parent) === locationKey(child); }
  if (parent.id !== child.id || parent.frame && parent.frame !== child.frame) { return false; }
  const a = storagePath(parent.path); const b = storagePath(child.path);
  return a.exact && b.exact && a.parts.length <= b.parts.length && a.parts.every((part, index) => part === b.parts[index]);
}
export function mayOverlap(a: StateLocation, b: StateLocation): boolean {
  if (a.kind !== b.kind) { return false; }
  if (a.kind === 'score' && b.kind === 'score') {
    if (a.objective !== b.objective && a.objective !== '*' && b.objective !== '*') { return false; }
    if (a.holder.startsWith('#') && b.holder.startsWith('@') || b.holder.startsWith('#') && a.holder.startsWith('@')) { return false; }
    return a.holder === b.holder || a.holder === '*' || b.holder === '*'
      || a.holder.startsWith('@') || b.holder.startsWith('@');
  }
  if (a.kind === 'tag' && b.kind === 'tag') { return a.name === b.name; }
  if (a.kind !== 'storage' || b.kind !== 'storage' || a.id !== b.id || a.frame && b.frame && a.frame !== b.frame) { return false; }
  const left = storagePath(a.path); const right = storagePath(b.path);
  const length = Math.min(left.parts.length, right.parts.length);
  for (let index = 0; index < length; index++) {
    if (left.parts[index] === right.parts[index]) { continue; }
    // A negative index aliases a positive index until the actual list length is known.
    if (left.parts[index]!.startsWith('index:') && right.parts[index]!.startsWith('index:')
      && (left.parts[index]!.startsWith('index:-') || right.parts[index]!.startsWith('index:-'))) { continue; }
    return false;
  }
  return true;
}

export function displayLocation(location: StateLocation): string {
  return location.kind === 'score' ? `${location.holder} ${location.objective}`
    : location.kind === 'storage' ? `${location.id} ${location.path}` : `${location.selector} tag=${location.name}`;
}

/** Removing a list element changes the identity of later indices, including negative aliases. */
export function removedListScope(location: StateLocation): StateLocation | undefined {
  if (location.kind !== 'storage') { return undefined; }
  let quote = '';
  for (let index = 0; index < location.path.length; index++) {
    const char = location.path[index]!;
    if (quote) { if (char === '\\') { index++; } else if (char === quote) { quote = ''; } continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char !== '[') { continue; }
    const end = location.path.indexOf(']', index);
    if (end < 0 || end === location.path.length - 1 || location.path[index + 1] === '{') {
      return { ...location, path: location.path.slice(0, index) };
    }
    index = end;
  }
  return undefined;
}
