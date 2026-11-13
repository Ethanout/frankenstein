import type { FileInput } from '../model/project.js';
import type { ResourceContext, PackLayer } from '../model/resources.js';
import { dataValue, parseDataDocument } from '../structure/document.js';
import { MessageError } from '../model/errors.js';

export interface ResourceProject { context: ResourceContext; locale?: 'zh-cn' | 'en'; target?: string }
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');

/** Explicit static configuration; importing it never loads plugins or evaluates project code. */
export function parseResourceProject(file: FileInput): ResourceProject {
  const parsed = parseDataDocument(file.text);
  if (!parsed.complete || parsed.comments.length) { throw new MessageError('project.configJson', { uri: file.uri }); }
  const value = dataValue(parsed.root);
  if (!record(value) || value.formatVersion !== 1 || !Array.isArray(value.packs) || typeof value.complete !== 'boolean') { throw new MessageError('project.configRequired'); }
  if (Object.keys(value).some(key => !['formatVersion', 'packs', 'complete', 'locale', 'target', 'features'].includes(key))) { throw new MessageError('project.configUnknown'); }
  if (value.locale !== undefined && !['zh-cn', 'en'].includes(String(value.locale))) { throw new MessageError('project.configLocale'); }
  if (value.target !== undefined && typeof value.target !== 'string') { throw new MessageError('project.configTarget'); }
  if (value.features !== undefined && !strings(value.features)) { throw new MessageError('project.configFeatures'); }
  const ids = new Set<string>(); const roots = new Set<string>();
  const packs: PackLayer[] = value.packs.map((pack: unknown) => {
    if (!record(pack) || typeof pack.id !== 'string' || !pack.id || typeof pack.root !== 'string' || !Number.isSafeInteger(pack.priority)
      || !strings(pack.dependencies) || Object.keys(pack).some(key => !['id', 'root', 'priority', 'dependencies', 'enabled', 'readOnly', 'generated', 'features'].includes(key))) { throw new MessageError('project.packRequired'); }
    for (const key of ['enabled', 'readOnly', 'generated']) { if (pack[key] !== undefined && typeof pack[key] !== 'boolean') { throw new MessageError('project.packFlag', { field: key }); } }
    if (pack.features !== undefined && !strings(pack.features)) { throw new MessageError('project.packFeatures'); }
    const root = new URL(pack.root.replaceAll('\\', '/').replace(/\/?$/, '/'), file.uri);
    if (root.protocol !== 'file:' || root.search || root.hash) { throw new MessageError('project.packRoot'); }
    const uri = root.toString().replace(/\/$/, '');
    if (ids.has(pack.id) || roots.has(uri)) { throw new MessageError('project.packDuplicate'); }
    ids.add(pack.id); roots.add(uri);
    return { id: pack.id, root: uri, priority: Number(pack.priority), dependencies: [...pack.dependencies],
      enabled: pack.enabled as boolean | undefined, readOnly: pack.readOnly as boolean | undefined, generated: pack.generated as boolean | undefined,
      features: pack.features as string[] | undefined };
  });
  const missingDependencies = [...new Set(packs.filter(pack => pack.enabled !== false).flatMap(pack => pack.dependencies.filter(id => !packs.some(candidate => candidate.id === id && candidate.enabled !== false))))];
  return { context: { packs, complete: value.complete, missingDependencies, features: value.features as string[] | undefined }, locale: value.locale as ResourceProject['locale'], target: value.target as string | undefined };
}
