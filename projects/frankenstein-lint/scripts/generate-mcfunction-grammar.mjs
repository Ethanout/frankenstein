import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { lexical } from '../dist/src/parser/lexical.js';
const root = process.cwd(); const data = path.join(root, 'data/version-data/m2-builtin');
const index = JSON.parse(await readFile(path.join(data, 'index.json'), 'utf8')); const commands = new Set();
for (const reference of Object.values(index.versions)) {
  const manifest = JSON.parse(await readFile(path.join(data, 'manifests', reference.manifest + '.json'), 'utf8'));
  const tree = JSON.parse(await readFile(path.join(data, 'objects', manifest.content.commands.sha256 + '.json'), 'utf8'));
  Object.keys(tree.children).forEach(name => commands.add(name));
}
const header = {
  name: 'comment.block.documentation.frank', begin: '\\A(#>)[ \\t]*(\\S*)', end: '^(?!#)',
  beginCaptures: { '1': { name: 'comment.line.number-sign.frank' }, '2': { name: 'entity.name.function.frank' } },
  patterns: [{ match: '^#[ \\t]*(@[A-Za-z_][\\w-]*)', captures: { '1': { name: 'storage.type.annotation.frank' } } }],
};
const grammar = { name: 'MCFunction (frank)', scopeName: 'source.frank-mcfunction', repository: { header }, patterns: [
  { include: '#header' },
  { name: 'comment.line.number-sign.mcfunction', match: '^\\s*#.*$' },
  { name: 'keyword.control.mcfunction', match: '^\\s*\\$?(?:' + [...commands].sort().join('|') + ')(?=\\s|$)' },
  { name: 'variable.other.macro.mcfunction', match: '\\$\\(' + lexical.macroName + '\\)' },
  { name: 'string.quoted.double.mcfunction', begin: '"', end: '"', patterns: [{ name: 'constant.character.escape.mcfunction', match: '\\\\.' }, { name: 'variable.other.macro.mcfunction', match: '\\$\\(' + lexical.macroName + '\\)' }] },
  { name: 'string.quoted.single.mcfunction', begin: "'", end: "'", patterns: [{ name: 'constant.character.escape.mcfunction', match: '\\\\.' }, { name: 'variable.other.macro.mcfunction', match: '\\$\\(' + lexical.macroName + '\\)' }] },
  { name: 'variable.other.selector.mcfunction', match: lexical.selector },
  { name: 'entity.name.type.resource.mcfunction', match: '#?(?=' + lexical.resourceCharacter + '*:)' + lexical.resourceCharacter + '+' },
  { name: 'constant.numeric.mcfunction', match: '(?<![\\w.])' + lexical.number + '(?![\\w.])' },
  { name: 'punctuation.section.mcfunction', match: lexical.punctuation },
  { name: 'punctuation.separator.continuation.mcfunction', match: '\\\\\\s*$' },
] };
const output = path.join(root, 'syntaxes/mcfunction.tmLanguage.json');
const content = JSON.stringify(grammar, null, 2) + '\n';
let previous;
try { previous = await readFile(output, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') { throw error; } }
if (previous !== content) { await writeFile(output, content); }
