import { readFile, writeFile } from 'node:fs/promises';
const reports = JSON.parse(await readFile('.local/m2/owned-comparison.json', 'utf8'));
const groups = new Map();
for (const report of reports) {
  for (const mismatch of report.mismatches) {
    const key = JSON.stringify(mismatch);
    const group = groups.get(key) ?? { ...mismatch, versions: [] };
    group.versions.push(report.version); groups.set(key, group);
  }
}
await writeFile('.local/m2/owned-differences.json', JSON.stringify([...groups.values()], null, 2) + '\n');
for (const group of groups.values()) { process.stdout.write(JSON.stringify({ ...group, versions: group.versions.length }) + '\n'); }
