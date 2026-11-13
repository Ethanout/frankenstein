import path from 'node:path';
import { parseDocument } from 'yaml';
import { parse as parseToml } from 'smol-toml';
import { containsPath, emptyBeetOutputs, type BeetConfigFile, type BeetOutputs } from './beet.js';

const names = ['beet.json', 'beet.toml', 'beet.yml', 'beet.yaml', 'pyproject.toml'];
type Config = Record<string, unknown>;
const object = (value: unknown): Config => value && typeof value === 'object' && !Array.isArray(value) ? value as Config : {};
const entries = (value: unknown): unknown[] => Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];

/** Reads configuration data only. Unsupported package/remote inheritance stays a visible discovery gap. */
export async function resolveStaticBeet(files: BeetConfigFile[], read: (filename: string) => Promise<string | undefined>): Promise<BeetOutputs> {
  const result = emptyBeetOutputs();
  const snapshots = new Map(files.map(file => [path.resolve(file.path), file.text]));
  const visited = new Set<string>(); const active = new Set<string>();
  const warning = (detail: string) => { result.warnings.push(detail); result.failed = true; };
  async function load(filename: string): Promise<Config> {
    filename = path.resolve(filename);
    if (active.has(filename)) { warning('Beet configuration inheritance cycle: ' + filename); return {}; }
    if (visited.size >= 256) { warning('Beet static configuration exceeds the 256 file budget.'); return {}; }
    active.add(filename); visited.add(filename); result.dependencies.push(filename);
    try {
      const text = snapshots.get(filename) ?? await read(filename);
      if (text === undefined) { warning('Beet configuration is unavailable: ' + filename); return {}; }
      if (!/\.(?:json|toml|ya?ml)$/i.test(filename)) { warning('Beet executable or package configuration requires an explicit build: ' + filename); return {}; }
      let config: Config;
      if (/\.json$/i.test(filename)) { config = object(JSON.parse(text)); }
      else if (/\.toml$/i.test(filename)) { config = object(parseToml(text)); }
      else { const document = parseDocument(text, { uniqueKeys: false }); if (document.errors.length) { throw document.errors[0]; } config = object(document.toJS({ maxAliasCount: 100 })); }
      if (path.basename(filename) === 'pyproject.toml') { config = object(object(config.tool).beet); if (!Object.keys(config).length) { return {}; } }
      result.detected = true;
      const directory = path.resolve(path.dirname(filename), typeof config.directory === 'string' ? config.directory : '.');
      let inherited: Config = {};
      for (const entry of entries(config.extend)) {
        if (typeof entry !== 'string' || /^https?:|^[\w-]+:/.test(entry)) { warning('Beet inheritance requires runtime resolution: ' + String(entry)); continue; }
        inherited = merge(inherited, await load(path.resolve(directory, entry)));
      }
      return merge(inherited, { ...config, directory });
    } catch (error) { warning('Unable to read Beet configuration ' + filename + ': ' + String(error)); return {}; }
    finally { active.delete(filename); }
  }
  function merge(first: Config, second: Config): Config {
    const value = { ...first, ...second };
    for (const field of ['require', 'pipeline']) { if (field in first && field in second) { value[field] = [...entries(first[field]), ...entries(second[field])]; } }
    return value;
  }
  function collect(config: Config, base: string, depth = 0): void {
    if (depth > 128) { warning('Beet inline project depth exceeded.'); return; }
    const directory = path.resolve(base, typeof config.directory === 'string' ? config.directory : '.');
    if (typeof config.output === 'string') {
      const output = path.resolve(directory, config.output);
      if (containsPath(output, directory)) { warning('Beet output contains the project directory; automatic exclusion skipped: ' + output); }
      else { result.directories.push(output); }
    }
    if (entries(config.require).some(entry => typeof entry === 'string' && (entry === 'bolt' || entry.startsWith('bolt.')))) { result.boltRoots.push(directory); }
    if (entries(config.require).some(entry => typeof entry === 'string' && (entry === 'bolt_expressions' || entry.startsWith('bolt_expressions.')))) { (result.expressionRoots ??= []).push(directory); result.boltRoots.push(directory); }
    if (config.overrides || config.broadcast) { warning('Beet overrides or broadcast require compiler configuration verification.'); }
    for (const child of entries(config.pipeline)) { if (child && typeof child === 'object') { collect(object(child), directory, depth + 1); } }
  }
  const directories = [...new Set(files.filter(file => names.includes(path.basename(file.path))).map(file => path.dirname(path.resolve(file.path))))].sort((a, b) => a.length - b.length);
  for (const directory of directories) {
    if (result.directories.some(output => containsPath(output, directory))) { continue; }
    const selected = names.map(name => path.join(directory, name)).find(filename => snapshots.has(filename));
    if (selected) { const config = await load(selected); if (Object.keys(config).length) { collect(config, directory); } }
  }
  result.directories = [...new Set(result.directories)]; result.boltRoots = [...new Set(result.boltRoots)]; result.dependencies = [...new Set(result.dependencies)];
  return result;
}
