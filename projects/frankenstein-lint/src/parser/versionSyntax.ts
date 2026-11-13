/** Local grammar transitions, independent of command names and graph traversal. */
export interface VersionSyntax {
  modernSnbt: boolean; nearestEntity: boolean; modernSlots: boolean; universalSlotWildcard: boolean;
  inlineLeadingZeroReference: boolean; mixedTeamConditions: boolean; unsignedUuidGroups: boolean;
}
const legacy: VersionSyntax = { modernSnbt: false, nearestEntity: false, modernSlots: false, universalSlotWildcard: false,
  inlineLeadingZeroReference: true, mixedTeamConditions: true, unsignedUuidGroups: false };
export function versionSyntax(version: string): VersionSyntax {
  if (version.startsWith('26.')) { return { ...legacy, modernSnbt: true, nearestEntity: true, modernSlots: true,
    universalSlotWildcard: version === '26.3', mixedTeamConditions: /^26\.1(?:\.|$)/.test(version) }; }
  const parts = version.split('.').map(Number);
  const minor = parts[1] ?? 0; const patch = parts[2] ?? 0;
  return { ...legacy, nearestEntity: minor >= 21, modernSnbt: minor > 21 || (minor === 21 && patch >= 5),
    modernSlots: minor > 21 || (minor === 21 && patch >= 5), inlineLeadingZeroReference: version !== '1.21.5',
    unsignedUuidGroups: minor === 21 && patch < 9 };
}
