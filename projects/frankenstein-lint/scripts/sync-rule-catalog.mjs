import { readFile, writeFile } from 'node:fs/promises';

const standard = new URL('../../../docs/standards/reference/rules.md', import.meta.url);
const output = new URL('../src/data/rules.zh-cn.json', import.meta.url);

/** Generated metadata follows the normative table; this script never changes the standard. */
const catalog = {};
for (const line of (await readFile(standard, 'utf8')).split(/\r?\n/)) {
  const columns = line.split(' | ');
  const code = /^\| ([CNSVDFE]\d+)$/.exec(columns[0] ?? '')?.[1];
  if (!code) { continue; }
  const [, obligation, description, detection] = columns;
  if (!['必须', '不得', '应该', '不应', '可以'].includes(obligation) || !['—', '1', '2', '3'].includes(detection)) {
    throw new Error(`无法读取规范条目 ${code}。`);
  }
  if (catalog[code]) { throw new Error(`规范编号重复：${code}。`); }
  catalog[code] = { level: detection === '—' ? null : Number(detection), required: ['必须', '不得'].includes(obligation),
    obligation, description, document: 'reference/rules.md' };
}
if (!Object.keys(catalog).length) { throw new Error('规范中没有可读取的条目。'); }
const serialized = JSON.stringify(catalog, null, 2) + '\n';
if (process.argv.includes('--check')) {
  const existing = JSON.parse(await readFile(output, 'utf8'));
  const changed = [...new Set([...Object.keys(existing), ...Object.keys(catalog)])].filter(code => JSON.stringify(existing[code]) !== JSON.stringify(catalog[code]));
  if (changed.length) { throw new Error(`规则元数据落后于规范（${changed.join('、')}），请运行 npm run sync:rules。`); }
} else { await writeFile(output, serialized, 'utf8'); }
console.log(`规则元数据：${Object.keys(catalog).length} 条，${process.argv.includes('--check') ? '与规范一致' : '已更新'}。`);
