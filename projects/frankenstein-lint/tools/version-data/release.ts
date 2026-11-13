import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { sha256 } from '../../src/version/validate.js';
import { VersionStore } from '../../src/hosts/node/versionStore.js';
import { importArchive } from './archive.js';
import { canonical } from './canonical.js';

export async function releasePlan(directory: string, archive: string, revision: string, expectedIndex: string, approval?: string) {
  if (!/^[0-9A-Za-z][0-9A-Za-z._-]{0,63}$/.test(revision)) { throw Error('数据 revision 只允许字母、数字、点、下划线和连字符。'); }
  const store = new VersionStore(directory); const index = await store.index();
  const indexIdentity = sha256(await readFile(path.join(directory, 'index.json')));
  if (indexIdentity !== expectedIndex) { throw Error('候选索引身份与指定发布内容不符。'); }
  for (const id of Object.keys(index.versions)) {
    const bundle = await store.load(id);
    if (index.channel === 'stable' && (bundle.manifest.review !== 'reviewed' || bundle.manifest.dataStatus !== 'validated'
      || bundle.manifest.game.type !== 'release' || Object.values(bundle.manifest.engine).some(status => status !== 'implemented'))) {
      throw Error('稳定索引包含未经审核或引擎能力不完整的版本。');
    }
  }
  const archiveIdentity = sha256(await readFile(archive));
  let publishAllowed = false;
  if (approval) {
    const review = JSON.parse(await readFile(approval, 'utf8'));
    if (review.indexSha256 !== indexIdentity || review.archiveSha256 !== archiveIdentity || review.revision !== revision
      || !Array.isArray(review.evidence) || !review.evidence.length || typeof review.reviewer !== 'string' || !review.reviewer.trim()
      || review.channel !== index.channel) { throw Error('发布审核记录缺失或不匹配。'); }
    if (index.channel === 'stable' && (!review.productSupport || !Array.isArray(review.engineEvidence) || !review.engineEvidence.length)) { throw Error('稳定发布缺少产品支持与引擎验收证据。'); }
    publishAllowed = true;
  }
  const temporary = await mkdtemp(path.join(tmpdir(), 'frank-release-validation-'));
  try {
    const unpacked = path.join(temporary, 'data');
    await importArchive(archive, unpacked);
    if (canonical(await new VersionStore(unpacked).index()) !== canonical(index)) { throw Error('压缩包与候选索引内容不一致。'); }
  } finally { await rm(temporary, { recursive: true, force: true }); }
  const plan = { formatVersion: 1, tag: `data-${revision}`, channel: index.channel, prerelease: index.channel !== 'stable', indexSha256: indexIdentity,
    archiveSha256: archiveIdentity, versions: index.versions, publishAllowed, reason: publishAllowed ? 'explicit-maintainer-review' : 'local-artifact-only-no-publish-approval' };
  await writeFile(archive + '.release.json', JSON.stringify(plan, null, 2) + '\n'); return plan;
}
