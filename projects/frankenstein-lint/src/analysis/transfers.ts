import { coversLocation, locationKey, removedListScope } from './locations.js';
import type { FlowAction, StateLocation } from './model.js';
import { bindLocation, cloneState, joinStates, readValues, sourceValues, writeValues, type AbstractState, type ValueFact } from './state.js';

type WriteAction = Extract<FlowAction, { kind: 'write' }>;

/** Tracks successful writes separately from commands that can leave the old destination intact. */
export function transferWrite(state: AbstractState, action: WriteAction, location: StateLocation): { state: AbstractState; structural: boolean } {
  const source = action.source && 'location' in action.source ? bindLocation(action.source.location, state) : undefined;
  const sourceFacts = source ? readValues(state, source) : [];
  if (source?.kind === 'storage' && sourceFacts.every(value => value.status === 'removed')) { return { state, structural: false }; }
  const before = cloneState(state);
  const children = source ? [...state.cells.values()].filter(cell => coversLocation(source, cell.location) && locationKey(source) !== locationKey(cell.location)) : [];
  const framePop = location.kind === 'storage' && !!location.frame && location.id.endsWith(':ins') && location.path.endsWith('[0]');
  const shifted = action.mode === 'remove' && !framePop ? removedListScope(location) : undefined;
  if (action.mutation || shifted) {
    const scope = shifted ?? location;
    // The command may fail. A successful structural change may replace, shift or add children.
    // Neither branch proves that a new element contains an old expired value.
    writeValues(state, scope, [...readValues(state, scope), { status: 'unknown' }]);
    return { state, structural: true };
  }
  const copied = sourceValues(state, action.source, action.site);
  const values: ValueFact[] = action.mode === 'remove' ? [{ status: 'removed', cause: action.site }]
    : action.mode === 'modify' ? readValues(state, location).map(value => value.status === 'expired' ? value : { status: 'valid', origin: JSON.stringify(action.site) })
    : source?.kind === 'score' ? copied.map(value => value.status === 'removed' ? { status: 'valid', origin: 'constant:0', constant: '0' } : value)
    : copied.filter(value => value.status !== 'removed');
  writeValues(state, location, values);
  if (source?.kind === 'storage' && location.kind === 'storage' && action.mode === 'set') {
    for (const child of children) {
      if (child.location.kind !== 'storage') { continue; }
      writeValues(state, { ...location, path: location.path + child.location.path.slice(source.path.length) }, child.values);
    }
  }
  const mayFail = source?.kind === 'storage' ? sourceFacts.some(value => value.status === 'unknown' || value.status === 'removed') : action.mayFail;
  return { state: mayFail ? joinStates(before, state) : state, structural: false };
}
