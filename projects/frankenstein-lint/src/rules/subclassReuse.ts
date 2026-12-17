import { span, type FileInput, type Finding } from '../core/model.js';
import { msg } from '../model/messages.js';
import { LineIndex, type SourceRange } from '../model/source.js';
import { messageFields } from '../model/text.js';
import { ProjectResourceGraph, type GraphEntry } from '../project/resourceGraph.js';
import { methodId, resourceIdentity, type ResourceIdentity } from '../project/resources.js';
import { versionedResourceSchema } from '../structure/bundle.js';
import { validateStructure } from '../structure/schema.js';

interface Consumer { file: FileInput; identity: ResourceIdentity; range: SourceRange }
interface Subclass { entry: GraphEntry; identity: ResourceIdentity; consumers: Map<string, Consumer>; blocked: boolean }
export interface SubclassReuseResult { file: FileInput; finding?: Finding; unchecked?: Finding['coverage'] }
const classKey = (identity: ResourceIdentity) => JSON.stringify([identity.packRoot, identity.namespace, identity.className]);

/** Absence of other consumers is meaningful only for a complete static project snapshot. */
export function checkSubclassReuse(graph: ProjectResourceGraph): SubclassReuseResult[] {
  const identities = new Map(graph.entries.map(entry => [entry.file.uri, resourceIdentity(entry.file.uri)]));
  const subclasses = new Map<string, Subclass>();
  for (const entry of [...graph.entries].sort((a, b) => a.file.uri.localeCompare(b.file.uri, 'en'))) {
    const identity = identities.get(entry.file.uri);
    if (entry.definition.type !== 'function' || !identity?.isEntry || !/^[a-z0-9_]+(?:\.[a-z0-9_]+)+$/.test(identity.className)
      || entry.definition.readOnly || entry.definition.generated) { continue; }
    const key = classKey(identity);
    if (!subclasses.has(key)) { subclasses.set(key, { entry, identity, consumers: new Map(), blocked: false }); }
  }
  if (!subclasses.size) { return []; }
  let complete = completeReferences(graph);
  for (const reference of graph.references) {
    const targets = graph.definitions(reference.type, reference.id, reference.uri);
    if (!targets.length && reference.required && !graph.hasBuiltin(reference.type, reference.id, reference.uri)) { complete = false; }
    for (const target of targets) {
      const targetIdentity = identities.get(target.uri);
      if (!targetIdentity) { continue; }
      const subclass = subclasses.get(classKey(targetIdentity));
      if (!subclass) { continue; }
      const source = identities.get(reference.uri);
      const sourceEntry = graph.entry(reference.uri);
      if (!source?.method || !sourceEntry || sourceEntry.definition.generated
        || targets.length > 1 || graph.definitions('function', subclass.identity.id, subclass.entry.file.uri).length !== 1) {
        subclass.blocked = true; continue;
      }
      if (classKey(source) === classKey(targetIdentity)) { continue; }
      const consumer: Consumer = { file: sourceEntry.file, identity: source, range: reference.range };
      const key = JSON.stringify([source.packRoot, methodId(source)]);
      if (!subclass.consumers.has(key)) { subclass.consumers.set(key, consumer); }
    }
  }
  return [...subclasses.values()].flatMap((subclass): SubclassReuseResult[] => {
    const consumers = [...subclass.consumers.values()];
    const classes = new Set(consumers.map(consumer => classKey(consumer.identity)));
    if (classes.size > 1) { return []; }
    if (!complete || subclass.blocked) {
      const reasonData = msg('rule.subclassUnchecked', { '0': `${subclass.identity.namespace}:${subclass.identity.className}` });
      return [{ file: subclass.entry.file, unchecked: { code: 'ENVIRONMENT', stage: 'project', affects: ['resources', 'calls'],
        reason: messageFields(reasonData).message, reasonData } }];
    }
    // With no external caller there is no supported destination to recommend.
    if (!consumers.length) { return []; }
    const caller = consumers[0]!.identity;
    const value = msg(consumers.length === 1 ? 'rule.subclassProcess' : 'rule.subclassPrivate', {
      '0': `${subclass.identity.namespace}:${subclass.identity.className}`,
      '1': consumers.length === 1 ? methodId(caller) : `${caller.namespace}:${caller.className}`,
    });
    const finding: Finding = { ...span(), code: 'N38', severity: 'warning', certainty: 'certain', ...messageFields(value),
      related: consumers.map(consumer => {
        const index = new LineIndex(consumer.file.text);
        const start = index.position(consumer.range.start); const end = index.position(consumer.range.end);
        return { uri: consumer.file.uri, span: { line: start.line, start: start.character, end: end.character, endLine: end.line },
          ...messageFields(msg('rule.subclassReference', { '0': methodId(consumer.identity) })) };
      }) };
    return [{ file: subclass.entry.file, finding }];
  });
}

function completeReferences(graph: ProjectResourceGraph): boolean {
  if (!graph.completeFor() || graph.unsafeSources.length || graph.documents.some(file => file.loadIssue)) { return false; }
  return graph.entries.every(entry => {
    if (!entry.data) { return true; }
    if (!entry.data.complete) { return false; }
    const validation = validateStructure(entry.data.root, versionedResourceSchema(graph.grammar, entry.definition.type));
    return !validation.issues.length && !validation.gaps.length;
  });
}
