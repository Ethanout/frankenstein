import { readFile, writeFile } from 'node:fs/promises';

const standard = new URL('../../../docs/standards/reference/rules.md', import.meta.url);
const output = new URL('../src/data/rules.zh-cn.json', import.meta.url);

function detectionPolicy(text, code) {
  if (text === '—') { return { level: null }; }
  if (/^[123]$/.test(text)) { return { level: Number(text) }; }
  const severityByLevel = {};
  for (const part of text.split('；')) {
    const match = /^([123])(?:–([123]))? (提示|建议|报错)$/.exec(part);
    if (!match || Number(match[2] ?? match[1]) < Number(match[1])) { throw Error(`无法读取检测策略：${code}。`); }
    for (let level = Number(match[1]); level <= Number(match[2] ?? match[1]); level++) {
      if (severityByLevel[level]) { throw Error(`检测策略等级重复：${code}@${level}。`); }
      severityByLevel[level] = { 提示: 'information', 建议: 'warning', 报错: 'error' }[match[3]];
    }
  }
  const levels = Object.keys(severityByLevel).map(Number);
  const level = Math.min(...levels);
  if ([1, 2, 3].some(value => value >= level && !severityByLevel[value])) { throw Error(`检测策略等级缺失：${code}。`); }
  return { level, severityByLevel };
}

/** Generated metadata follows the normative table; this script never changes the standard. */
const catalog = {};
for (const line of (await readFile(standard, 'utf8')).split(/\r?\n/)) {
  const columns = line.split(' | ');
  const code = /^\| ([CNSVDFE]\d+)$/.exec(columns[0] ?? '')?.[1];
  if (!code) { continue; }
  const [, obligation, description, detection] = columns;
  if (!['必须', '不得', '应该', '不应', '可以'].includes(obligation)) {
    throw new Error(`无法读取规范条目 ${code}。`);
  }
  if (catalog[code]) { throw new Error(`规范编号重复：${code}。`); }
  catalog[code] = { ...detectionPolicy(detection, code), required: ['必须', '不得'].includes(obligation),
    obligation, description, document: 'reference/rules.md' };
}
if (!Object.keys(catalog).length) { throw new Error('规范中没有可读取的条目。'); }
const serialized = JSON.stringify(catalog, null, 2) + '\n';
const supportUrl = new URL('../docs/rule-support.md', import.meta.url);
const support = await readFile(supportUrl, 'utf8');
const synchronizedSupport = support.replace(/^\| ([CNSVDFE]\d[^|]*?) \| [^|]* \|/gm, (row, label) => {
  const codes = label.split('、').flatMap(part => {
    const range = /^([A-Z])(\d+)[–—-]([A-Z])?(\d+)$/.exec(part);
    return range ? Array.from({ length: Number(range[4]) - Number(range[2]) + 1 }, (_, index) => range[1] + (Number(range[2]) + index)) : [part];
  });
  const levels = codes.map(code => { if (!catalog[code]) { throw Error('能力表编号无效：' + code); } return catalog[code].level ?? '人工'; });
  const displayed = levels.every(level => level === levels[0]) ? [levels[0]] : levels;
  return `| ${label} | ${displayed.join('、')} |`;
});
if (process.argv.includes('--check')) {
  const existing = JSON.parse(await readFile(output, 'utf8'));
  const changed = [...new Set([...Object.keys(existing), ...Object.keys(catalog)])].filter(code => JSON.stringify(existing[code]) !== JSON.stringify(catalog[code]));
  if (changed.length) { throw new Error(`规则元数据落后于规范（${changed.join('、')}），请运行 npm run sync:rules。`); }
  if (support !== synchronizedSupport) { throw Error('规则能力表的起报等级落后于规范，请运行 npm run sync:rules。'); }
} else { await writeFile(output, serialized, 'utf8'); if (support !== synchronizedSupport) { await writeFile(supportUrl, synchronizedSupport, 'utf8'); } }
console.log(`规则元数据：${Object.keys(catalog).length} 条，${process.argv.includes('--check') ? '与规范一致' : '已更新'}。`);
