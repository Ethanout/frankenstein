import { matchesConfigName } from '../project/config.js';
import { methodId } from '../project/resources.js';
import type { AnalysisUnit, EffectSite, StateLocation } from './model.js';
import type { AbstractState, TagFact } from './state.js';

export interface TagIssue { code: 'LIFETIME_TAG_SCOPE' | 'LIFETIME_TAG_LEAK'; key: 'flow.tagCrossMethod' | 'flow.tagLeak'; name: string; site: EffectSite; related: EffectSite[] }
export function methodOwner(unit: AnalysisUnit): string {
  return unit.parsed.resource!.packRoot + '/' + methodId(unit.parsed.resource!);
}
const temporaryTag = (name: string, unit: AnalysisUnit): boolean => name === unit.parsed.resource!.namespace + '.init'
  || matchesConfigName(unit.config.tempTags, name);

/** Obligations belong to a method, independently of score/storage private-call exceptions. */
export function accessTag(unit: AnalysisUnit, state: AbstractState, location: Extract<StateLocation, { kind: 'tag' }>,
  operation: 'read' | 'set' | 'remove', site: EffectSite): TagIssue[] {
  if (!temporaryTag(location.name, unit)) { return []; }
  const owner = methodOwner(unit); const issues: TagIssue[] = [];
  const matching = [...state.tags.values()].filter(tag => tag.name === location.name && tag.status !== 'cleared');
  for (const tag of matching) {
    if (operation !== 'set' && owner !== tag.owner) {
      issues.push({ code: 'LIFETIME_TAG_SCOPE', key: 'flow.tagCrossMethod', name: tag.name, site, related: [tag.site] });
    }
    if (operation === 'remove' && owner === tag.owner && removesAll(location, tag)) { tag.status = 'cleared'; }
  }
  if (operation === 'set') {
    const key = JSON.stringify([owner, location.name, location.selector, location.context, location.dimension, site]);
    state.tags.set(key, { owner, name: location.name, selector: location.selector, context: location.context ?? state.executor,
      dimension: location.dimension ?? state.dimension, site, status: 'live' });
  }
  return issues;
}
export function tagExitIssues(unit: AnalysisUnit, state: AbstractState, site: EffectSite): TagIssue[] {
  const owner = methodOwner(unit);
  return [...state.tags.values()].filter(tag => tag.owner === owner && ['live', 'possible'].includes(tag.status))
    .map(tag => ({ code: 'LIFETIME_TAG_LEAK', key: 'flow.tagLeak', name: tag.name, site: tag.site, related: [site] }));
}
function removesAll(location: Extract<StateLocation, { kind: 'tag' }>, tag: TagFact): boolean {
  if (location.dimension !== tag.dimension || location.dimension === 'unknown') { return false; }
  if (location.selector === '@s' && tag.selector === '@s') { return location.context === tag.context && location.context !== 'unknown'; }
  if (!location.selector.startsWith('@') && location.selector === tag.selector) { return true; }
  if (location.selector === '@e') { return true; }
  // Additional filters, limits, sorting and distances do not prove complete cleanup.
  const match = /^@e\[\s*tag\s*=\s*([^,\]]+)\s*\]$/.exec(location.selector);
  return match?.[1]?.trim() === tag.name;
}
