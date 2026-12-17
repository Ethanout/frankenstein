import { effectBinding, matchesEffectPath } from '../core/commandEffects.js';
import type { CommandCapture, EffectDescription } from '../model/commands.js';
import { qualifiedId } from '../project/resourceGraph.js';
import type { EffectSite, FlowAction, StateLocation } from './model.js';

/** A reviewed terminal pattern is required before a new command's effects count as complete. */
export function describedEffects(captures: CommandCapture[], description: EffectDescription | undefined, site: EffectSite): FlowAction[] | undefined {
  if (!description) { return undefined; }
  const terminal = captures.at(-1); if (!terminal) { return undefined; }
  const actions: FlowAction[] = []; let complete = false;
  const command = { captures };
  for (const capture of captures) {
    for (const rule of description.rules) {
      if (!matchesEffectPath(rule.path, capture.path)) { continue; }
      if (rule.terminal && !['score', 'storage', 'call', 'reference'].includes(rule.kind)) { return undefined; }
      complete ||= !!rule.terminal && matchesEffectPath(rule.terminal, terminal.path);
      const at = { ...site, range: capture.range };
      if (rule.kind === 'call') { actions.push({ kind: 'call', target: capture.text, deferred: !!rule.deferred, site: at }); continue; }
      if (rule.kind === 'reference') {
        if (!rule.resourceType) { return undefined; }
        actions.push({ kind: 'resource-read', type: rule.resourceType, target: capture.text, site: at }); continue;
      }
      if (rule.kind !== 'score' && rule.kind !== 'storage') { continue; }
      const name = effectBinding(command, capture, rule.name);
      const path = effectBinding(command, capture, rule.nbtPath);
      if (rule.kind === 'score' && !name || rule.nbtPath && !path || rule.readUnlessSet) { return undefined; }
      const location: StateLocation = rule.kind === 'score' ? { kind: 'score', holder: name!.text, objective: capture.text }
        : { kind: 'storage', id: qualifiedId(capture.text), path: path?.text ?? '' };
      if (rule.read) { actions.push({ kind: 'read', location, site: at }); }
      if (rule.write) {
        if (!rule.writeMode) { return undefined; }
        const value = effectBinding(command, capture, rule.value);
        if (rule.value && !value) { return undefined; }
        actions.push({ kind: 'write', mode: rule.writeMode, location, source: value ? { constant: value.text } : undefined, site: at });
      }
    }
  }
  return complete ? actions : undefined;
}
