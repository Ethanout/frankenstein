import { coversLocation, isTemporary, locationKey, mayOverlap, preciseLocation, storagePath } from './locations.js';
import type { EffectSite, StateLocation, ValueSource } from './model.js';

export interface ValueFact {
  status: 'valid' | 'expired' | 'unknown' | 'removed';
  origin?: string; constant?: string; cause?: EffectSite;
  borrowed?: EffectSite; privateChange?: EffectSite;
}
export interface StateCell { location: StateLocation; values: ValueFact[] }
export interface TagFact {
  name: string; selector: string; context: string; dimension: string;
  owner: string; site: EffectSite; status: 'live' | 'cleared' | 'possible' | 'unknown';
}
export interface AbstractState {
  cells: Map<string, StateCell>; tags: Map<string, TagFact>;
  frames: Map<string, string[]>; executor: string; dimension: string;
  result?: ValueFact[];
  hasResult?: boolean; returned?: boolean;
  guards?: Map<string, boolean>;
}
export const emptyState = (): AbstractState => ({ cells: new Map(), tags: new Map(), frames: new Map(), executor: 'caller', dimension: 'caller' });
export function cloneState(state: AbstractState): AbstractState {
  return { ...state, cells: new Map(state.cells), tags: new Map([...state.tags].map(([key, tag]) => [key, { ...tag }])),
    frames: new Map([...state.frames].map(([key, frames]) => [key, [...frames]])), guards: state.guards && new Map(state.guards) };
}
export function bindLocation(location: StateLocation, state: AbstractState): StateLocation {
  if (location.kind === 'score') { return location.holder.startsWith('@') ? { ...location, context: state.executor } : location; }
  if (location.kind === 'tag') { return { ...location, context: state.executor, dimension: state.dimension }; }
  const index = location.path.indexOf('[-1]');
  if (index < 0) { return location; }
  const stack = state.frames.get(location.id + '\0' + location.path.slice(0, index));
  return stack?.length ? { ...location, path: location.path.replace('[-1]', '[0]'), frame: stack.at(-1) } : location;
}
export function readValues(state: AbstractState, location: StateLocation): ValueFact[] {
  const exact = state.cells.get(locationKey(location));
  const descendants = [...state.cells.values()].filter(cell => cell !== exact && coversLocation(location, cell.location));
  if (exact && !descendants.length) { return exact.values; }
  const candidates = exact ? [exact] : [...state.cells.values()].filter(cell => coversLocation(cell.location, location))
    .sort((a, b) => locationKey(b.location).length - locationKey(a.location).length).slice(0, 1);
  if (descendants.length) { candidates.push(...descendants); }
  if (!candidates.length && !preciseLocation(location)) {
    return uniqueValues([{ status: 'unknown' }, ...[...state.cells.values()].filter(cell => mayOverlap(cell.location, location)).flatMap(cell => cell.values)]);
  }
  const values = candidates.flatMap(cell => cell.values);
  return values.length ? uniqueValues(preciseLocation(location) ? values : [{ status: 'unknown' }, ...values]) : [{ status: 'unknown' }];
}
export function sourceValues(state: AbstractState, source: ValueSource | undefined, site: EffectSite): ValueFact[] {
  if (!source) { return [{ status: 'valid', origin: JSON.stringify(site) }]; }
  if ('constant' in source) { return [{ status: 'valid', origin: 'constant:' + source.constant, constant: source.constant }]; }
  if ('result' in source) { return state.result ?? [{ status: 'valid', origin: JSON.stringify(site) }]; }
  const values = readValues(state, bindLocation(source.location, state));
  return values.map(value => value.status === 'unknown' ? { status: 'valid' as const, origin: 'input:' + locationKey(bindLocation(source.location, state)) }
    : { ...value, borrowed: undefined });
}
export function writeValues(state: AbstractState, location: StateLocation, values: ValueFact[]): void {
  if (!preciseLocation(location)) {
    for (const [key, cell] of state.cells) {
      if (!mayOverlap(location, cell.location)) { continue; }
      const removesScores = location.kind === 'score' && cell.location.kind === 'score' && !location.holder.startsWith('@')
        && (location.holder === '*' || location.holder === cell.location.holder) && values.every(value => value.status === 'removed');
      state.cells.set(key, { ...cell, values: removesScores ? values : uniqueValues([...cell.values, { status: 'unknown' }]) });
    }
    return;
  }
  for (const [key, cell] of state.cells) {
    if (coversLocation(location, cell.location)) { state.cells.delete(key); }
    else if (mayOverlap(location, cell.location) && !coversLocation(cell.location, location)) { state.cells.set(key, { ...cell, values: [{ status: 'unknown' }] }); }
  }
  state.cells.set(locationKey(location), { location, values: uniqueValues(values) });
}
export function invalidateTemporary(state: AbstractState, site: EffectSite, forceOnly = false): void {
  for (const [key, cell] of state.cells) {
    if (!isTemporary(cell.location) || forceOnly && !(cell.location.kind === 'score' && cell.location.holder.startsWith('##'))) { continue; }
    state.cells.set(key, { ...cell, values: cell.values.map(value => value.status === 'unknown' || value.status === 'removed' ? value
      : { ...value, status: 'expired', cause: site, borrowed: undefined }) });
  }
}
export function forgetAffected(state: AbstractState, affects: readonly string[]): void {
  for (const [key, cell] of state.cells) { if (affects.includes(cell.location.kind)) { state.cells.set(key, { ...cell, values: [{ status: 'unknown' }] }); } }
  if (affects.includes('tag')) { for (const tag of state.tags.values()) { if (tag.status !== 'cleared') { tag.status = 'unknown'; } } }
}
export function stateIdentity(state: AbstractState): string {
  return JSON.stringify([state.executor, state.dimension, state.result, state.hasResult, state.returned, [...state.guards ?? []].sort(([a], [b]) => a.localeCompare(b)),
    [...state.cells].map(([key, cell]) => [key, cell.values]).sort(([a], [b]) => String(a).localeCompare(String(b))),
    [...state.tags].sort(([a], [b]) => a.localeCompare(b)), [...state.frames].sort(([a], [b]) => a.localeCompare(b))]);
}
export function joinStates(left: AbstractState, right: AbstractState): AbstractState {
  const result = cloneState(left);
  result.executor = left.executor === right.executor ? left.executor : 'unknown';
  result.dimension = left.dimension === right.dimension ? left.dimension : 'unknown';
  result.result = uniqueValues([...(left.result ?? [{ status: 'unknown' as const }]), ...(right.result ?? [{ status: 'unknown' as const }])]);
  result.hasResult = left.hasResult === right.hasResult ? left.hasResult : undefined;
  result.returned = left.returned === right.returned ? left.returned : undefined;
  result.guards = new Map([...left.guards ?? []].filter(([key, value]) => right.guards?.get(key) === value));
  for (const key of new Set([...left.cells.keys(), ...right.cells.keys()])) {
    const a = left.cells.get(key); const b = right.cells.get(key); const location = (a ?? b)!.location;
    result.cells.set(key, { location, values: uniqueValues([...(a?.values ?? [{ status: 'unknown' as const }]), ...(b?.values ?? [{ status: 'unknown' as const }])]) });
  }
  for (const key of new Set([...left.tags.keys(), ...right.tags.keys()])) {
    const a = left.tags.get(key); const b = right.tags.get(key); const tag = { ...(a ?? b)! };
    tag.status = a?.status === b?.status ? a!.status : (!a || !b) && tag.status === 'cleared' ? 'cleared'
      : a?.status === 'unknown' || b?.status === 'unknown' ? 'unknown' : 'possible';
    result.tags.set(key, tag);
  }
  for (const key of new Set([...left.frames.keys(), ...right.frames.keys()])) {
    if (JSON.stringify(left.frames.get(key)) !== JSON.stringify(right.frames.get(key))) { result.frames.delete(key); }
  }
  return result;
}
export function sameOrigin(left: ValueFact[], right: ValueFact[]): boolean {
  return left.length === right.length && left.every(value => value.status === 'valid' && !!value.origin
    && right.some(other => other.status === 'valid' && value.origin === other.origin));
}
export function storageDepth(location: StateLocation): number { return location.kind === 'storage' ? storagePath(location.path).parts.length : 0; }
function uniqueValues(values: ValueFact[]): ValueFact[] {
  const unique = [...new Map(values.map(value => [JSON.stringify(value), value])).values()];
  return unique.length <= 8 ? unique : [{ status: 'unknown' }, ...unique.filter(value => value.status === 'expired').slice(0, 1)];
}
