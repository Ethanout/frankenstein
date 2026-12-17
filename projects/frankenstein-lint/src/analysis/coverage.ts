import { noTrackedStateRoots, worldCallbackRoots } from './effects.js';

export type EffectClass = 'control-flow' | 'state-transfer' | 'resource-read' | 'no-direct-tracked-write' | 'explicit-unknown';
export interface EffectClassification { classification: EffectClass; module: string; boundary: string }
/** Inventory and production dispatch share the root set; unknown branches never count as reviewed no-ops. */
export function effectClassification(path: readonly string[]): EffectClassification {
  const root = path[0] ?? '';
  if (root === 'execute' || root === 'return') { return { classification: 'control-flow', module: 'analysis/flow.ts', boundary: 'Guards, execution context, nested chains, store callbacks and returns; unresolved game tests branch conservatively.' }; }
  if (['scoreboard', 'data', 'tag', 'function', 'schedule', 'summon', 'advancement'].includes(root)) {
    return { classification: 'state-transfer', module: 'analysis/effects.ts', boundary: 'Named capture dispatch; entity NBT, wildcard aliases and unresolved calls retain local explicit gaps.' };
  }
  if (root === 'compute') { return { classification: 'resource-read', module: 'analysis/resourceReads.ts', boundary: 'Provider reads never become calls; unsupported codecs and external inputs retain read-coverage gaps.' }; }
  if (worldCallbackRoots.has(root)) { return { classification: 'explicit-unknown', module: 'analysis/effects.ts', boundary: 'flow.worldCallbacks: game-state-dependent rewards may invoke functions synchronously; conservatively forget affected state.' }; }
  if (noTrackedStateRoots.has(root)) { return { classification: 'no-direct-tracked-write', module: 'analysis/effects.ts', boundary: 'No modeled direct score/storage/tag writes. Selectors and text components still contribute reads; asynchronous world events are outside the method snapshot.' }; }
  return { classification: 'explicit-unknown', module: 'analysis/effects.ts', boundary: 'flow.commandEffects: conservatively forget relevant state and report UNKNOWN_EFFECT.' };
}
