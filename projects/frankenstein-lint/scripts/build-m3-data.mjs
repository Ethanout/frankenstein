import { buildM3Data } from '../dist/tools/version-data/m3Data.js';
await buildM3Data(process.cwd(), { codecs: 'data/version-data/resource-codecs' });
