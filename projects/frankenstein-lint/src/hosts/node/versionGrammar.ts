import type { CommandGrammar } from '../../model/commands.js';
import { VersionStore } from './versionStore.js';
import { minecraftCapabilities } from '../../version/minecraftVersion.js';
import { loadEnvironments } from './environmentStore.js';
import { boundedRead } from './versionStore.js';
import path from 'node:path';
import { validateEffects } from '../../version/effects.js';
import { sha256 } from '../../version/validate.js';
import type { ParserCatalogs } from '../../model/syntax.js';
import { validateResourceInventory } from '../../structure/resourceInventory.js';
import { validateStructureDescription } from '../../structure/bundle.js';
import { msg, renderMessage, type MessageDescriptor } from '../../model/messages.js';
import { MessageError } from '../../model/errors.js';

export type GrammarResult = { grammar: CommandGrammar; dataIdentity: string; reason?: never; reasonData?: never } | { grammar?: never; dataIdentity?: never; reason: string; reasonData: MessageDescriptor };
function unavailable(reasonData: MessageDescriptor): GrammarResult { return { reason: renderMessage(reasonData, 'zh-cn'), reasonData }; }
export class VersionGrammarLoader {
  private readonly pending = new Map<string, Promise<GrammarResult>>();
  constructor(private readonly store: VersionStore, private readonly environments: string[] = []) {}
  load(version: string): Promise<GrammarResult> {
    if (!version) { return Promise.resolve(unavailable(msg('version.select'))); }
    if (!minecraftCapabilities(version)) { return Promise.resolve(unavailable(msg('version.unsupported', { version }))); }
    const existing = this.pending.get(version); if (existing) { return existing; }
    const result = this.store.load(version).then(bundle => this.environments.length ? loadEnvironments(bundle, this.environments, this.store.directory) : bundle)
      .then(async bundle => {
        // Environment replacements are read from their declared object directories.
        const reference = bundle.manifest.content.effects;
        let effects;
        if (reference) {
          let bytes: Buffer | undefined;
          for (const directory of [...this.environments, this.store.directory]) {
            try { bytes = await boundedRead(path.join(directory, 'objects', `${reference.sha256}.json`), reference.size); break; }
            catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; } }
          }
          if (!bytes) { throw new MessageError('project.objectMissing', { name: 'effects' }); }
          if (sha256(bytes) !== reference.sha256 || bytes.length !== reference.size) { throw new MessageError('project.identity', { name: 'effects' }); }
          effects = validateEffects(JSON.parse(bytes.toString('utf8')));
        }
        let catalogs: ParserCatalogs | undefined;
        const catalogRef = bundle.manifest.content['catalogs/completion'];
        if (catalogRef) {
          let bytes: Buffer | undefined;
          for (const directory of [...this.environments, this.store.directory]) {
            try { bytes = await boundedRead(path.join(directory, 'objects', `${catalogRef.sha256}.json`), catalogRef.size); break; }
            catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; } }
          }
          if (!bytes || sha256(bytes) !== catalogRef.sha256 || bytes.length !== catalogRef.size) { throw new MessageError('project.identity', { name: 'catalogs/completion' }); }
          const value = JSON.parse(bytes.toString('utf8'));
          if (!value || typeof value.registries !== 'object' || Array.isArray(value.registries) || !Array.isArray(value.components)
            || !value.registries
            || !value.components.every((id: unknown) => typeof id === 'string')
            || !Object.values(value.registries).every(entries => Array.isArray(entries) && entries.every(id => typeof id === 'string'))) { throw new MessageError('project.catalogInvalid', { name: 'catalogs/completion' }); }
          const record = (item: unknown): item is Record<string, unknown> => !!item && typeof item === 'object' && !Array.isArray(item);
          if (value.blocks !== undefined && (!record(value.blocks) || !Object.values(value.blocks).every(states => record(states)
            && Object.values(states).every(allowed => Array.isArray(allowed) && allowed.every(entry => typeof entry === 'string'))))) { throw new MessageError('project.catalogInvalid', { name: 'blocks' }); }
          catalogs = value;
        }
        const resourceRef = bundle.manifest.content['catalogs/resources'];
        if (resourceRef) {
          let bytes: Buffer | undefined;
          for (const directory of [...this.environments, this.store.directory]) {
            try { bytes = await boundedRead(path.join(directory, 'objects', resourceRef.sha256 + '.json'), resourceRef.size); break; }
            catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; } }
          }
          if (!bytes || sha256(bytes) !== resourceRef.sha256 || bytes.length !== resourceRef.size) { throw new MessageError('project.identity', { name: 'catalogs/resources' }); }
          const value = JSON.parse(bytes.toString('utf8'));
          if (value.formatVersion === 1) {
            catalogs = { registries: {}, components: [], ...catalogs, resources: validateResourceInventory(value, version) };
          } else if (value.formatVersion !== undefined) { throw new MessageError('project.catalogInvalid', { name: 'catalogs/resources' }); }
        }
        const structureRef = bundle.manifest.content['structures/fields'];
        if (structureRef) {
          let bytes: Buffer | undefined;
          for (const directory of [...this.environments, this.store.directory]) {
            try { bytes = await boundedRead(path.join(directory, 'objects', structureRef.sha256 + '.json'), structureRef.size); break; }
            catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; } }
          }
          if (!bytes || sha256(bytes) !== structureRef.sha256 || bytes.length !== structureRef.size) { throw new MessageError('project.identity', { name: 'structures/fields' }); }
          catalogs = { registries: {}, components: [], ...catalogs, structures: validateStructureDescription(JSON.parse(bytes.toString('utf8')), version) };
        }
        return { grammar: { version, tree: bundle.commands, revision: bundle.manifest.content.commands!.sha256, effects,
          effectRevision: reference?.sha256, catalogs, syntaxRevision: catalogRef?.sha256, dataIdentity: bundle.identity }, dataIdentity: bundle.identity };
      })
      .catch(error => unavailable(msg('version.failed', { version, detail: error instanceof MessageError ? error.messageData : error instanceof Error ? error.message : String(error) })))
      // Deduplicate in-flight requests only. A later import may replace the same version's index or environment.
      .finally(() => { this.pending.delete(version); });
    this.pending.set(version, result); return result;
  }
}
