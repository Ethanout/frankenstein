import { buildM2Data } from '../dist/tools/version-data/m2Data.js';
await buildM2Data(process.cwd());
process.stdout.write('M2独立候选数据已生成并校验；M1历史产物保持原身份。\n');
