import { readFile, writeFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const standard = (await readFile(new URL('../../../docs/standards/reference/rules.md', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const catalog = JSON.parse(await readFile(new URL('src/data/rules.zh-cn.json', root), 'utf8'));
const audit = JSON.parse(await readFile(new URL('data/rule-audit.json', root), 'utf8'));
const rules = {};
for (const { codes, ...record } of audit.groups) {
  for (const evidence of record.evidence) { await access(new URL(evidence, root)); }
  for (const code of codes) {
    if (!catalog[code] || rules[code]) { throw Error(`覆盖登记未知或重复：${code}`); }
    if ((record.mode === 'diagnostic') !== (catalog[code].level !== null)) { throw Error(`自动诊断资格不符：${code}`); }
    if (['implemented', 'partial'].includes(record.status) && !record.evidence.length) { throw Error(`缺少证据：${code}`); }
    rules[code] = { ...record, detection: catalog[code].level, source: createHash('sha256').update(JSON.stringify(catalog[code])).digest('hex') };
  }
}
for (const code of Object.keys(catalog)) { if (!rules[code]) { throw Error(`缺少覆盖登记：${code}`); } }
const ordered = Object.fromEntries(Object.keys(catalog).map(code => [code, rules[code]]));
const data = JSON.stringify({ schemaVersion: 1, reviewed: audit.reviewed, standardSha256: createHash('sha256').update(standard).digest('hex'), rules: ordered }, null, 2) + '\n';
const document = '# 规则覆盖矩阵（生成）\n\n来源：data/rule-audit.json；原文和检测资格来自权威规范。此表记录当前实现，不能用于宣布首发已完成。证据文件存在只说明可追溯；具体限制见每条记录。\n\n'
  + '原版参数语法和编辑能力已完成M2本地验收，见[M2能力表](m2-capabilities.md)与[验收记录](m2-acceptance.md)。参数能力不会自动提升下表的规则覆盖、字段验证或效果证明状态。\n\n'
  + '| 编号 | 检测资格 | 模式 | 状态 | 依赖 | 证据 | 范围及限制 |\n| --- | --- | --- | --- | --- | --- | --- |\n'
  + Object.entries(ordered).map(([code, r]) => `| ${code} | ${r.detection ?? '人工/工具'} | ${r.mode} | ${r.status} | ${r.depends.join('、')} | ${r.evidence.join('、') || '—'} | ${r.limit} |`).join('\n') + '\n';
for (const [file, text] of [['data/rule-coverage.json', data], ['docs/rule-matrix.md', document]]) {
  const url = new URL(file, root);
  if (process.argv.includes('--check')) { if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) { throw Error(`覆盖产物过期：${file}`); } }
  else { await writeFile(url, text); }
}
console.log(`已核对 ${Object.keys(rules).length} 条规则的独立覆盖登记。`);
