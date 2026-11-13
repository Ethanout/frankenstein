import versions from '../data/minecraft-versions.json' with { type: 'json' };

/** Game behavior policy is independent of parser and effect coverage. */
export interface MinecraftCapabilities {
  itemComponents: boolean;
  yearBasedVersion: boolean;
  commandNumberProviders: boolean;
}

export function compareVersions(left: string, right: string): number {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference) { return Math.sign(difference); }
  }
  return 0;
}

export function minecraftCapabilities(version: string): MinecraftCapabilities | undefined {
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(version)) { return undefined; }
  const supported = versions.supportedRanges.some(range => compareVersions(version, range.since) >= 0 && compareVersions(version, range.through) <= 0);
  if (!supported) { return undefined; }
  return { itemComponents: compareVersions(version, versions.introduced.itemComponents) >= 0,
    yearBasedVersion: compareVersions(version, versions.introduced.yearBasedVersion) >= 0,
    commandNumberProviders: compareVersions(version, versions.introduced.commandNumberProviders) >= 0 };
}
