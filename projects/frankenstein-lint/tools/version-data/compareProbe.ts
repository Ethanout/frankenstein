import type { CommandGrammar, CommandTreeNode } from '../../src/model/commands.js';
import { parseOwnedCommand } from '../../src/parser/commands.js';
import { CommandReader, SyntaxFailure } from '../../src/parser/reader.js';
import { parameterSpec, validateProperties } from '../../src/parser/arguments.js';
import reviews from '../../data/parser/reviewed-differences.json' with { type: 'json' };

interface CommandSample { input: string; accepted: boolean; consumed: number; nodes: { name: string; start: number; end: number }[]; errors: { offset: number }[] }
export interface OfficialProbeReport {
  results: CommandSample[];
  graphs: { name: string; tree: CommandGrammar['tree']; samples: CommandSample[] }[];
  arguments: { path: string[]; samples: { input: string; accepted: boolean; consumed: number; errorOffset?: number }[] }[];
}
const propertiesKey = (value: object) => JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)));

export function compareProbe(grammar: CommandGrammar, report: OfficialProbeReport) {
  const differences: object[] = []; const reviewed: object[] = []; const recovery: object[] = [];
  const command = (sample: CommandSample, graph: CommandGrammar, source: string) => {
    const parsed = parseOwnedCommand(sample.input, graph);
    const nodes = parsed.command!.captures.map(capture => ({ name: capture.name, ...capture.range }));
    const signature = (values: typeof nodes) => JSON.stringify(values.map(node => [node.name, node.start, node.end]));
    if (parsed.complete !== sample.accepted || parsed.command!.syntax!.consumed !== sample.consumed || signature(nodes) !== signature(sample.nodes)) {
      differences.push({ source, input: sample.input, official: sample, actual: { accepted: parsed.complete, consumed: parsed.command!.syntax!.consumed, nodes } });
    }
    if (sample.errors.length === 1 && parsed.findings[0]?.range.start !== sample.errors[0]!.offset) {
      differences.push({ source, input: sample.input, officialError: sample.errors[0]!.offset, actualError: parsed.findings[0]?.range.start });
    }
  };
  for (const sample of report.results) { command(sample, grammar, 'official-command'); }
  for (const graph of report.graphs) {
    for (const sample of graph.samples) { command(sample, { ...grammar, tree: graph.tree }, graph.name); }
  }
  const seen = new Set<string>(); let samples = 0;
  for (const argument of report.arguments) {
    let node: CommandTreeNode = grammar.tree;
    for (const part of argument.path) { node = node.children![part]!; }
    const properties = node.properties ?? {}; const key = node.parser + propertiesKey(properties);
    if (seen.has(key)) { continue; } seen.add(key);
    const spec = parameterSpec(node.parser);
    if (!spec) { differences.push({ parser: node.parser, properties, reason: 'UNSUPPORTED_PARSER' }); continue; }
    for (const sample of argument.samples) {
      samples++;
      const reader = new CommandReader(sample.input, grammar.version); let accepted = false; let errorOffset;
      try { validateProperties(spec, properties, 0); spec.parse(reader, properties, { version: grammar.version, catalogs: grammar.catalogs }); accepted = reader.end && reader.cursor > 0; }
      catch (error) { if (!(error instanceof SyntaxFailure)) { throw error; } errorOffset = error.offset; }
      const evidence = { parser: node.parser, properties, input: sample.input, official: sample.accepted, accepted,
        officialConsumed: sample.consumed, consumed: reader.cursor, officialError: sample.errorOffset, errorOffset };
      if (accepted !== sample.accepted) {
        const review = !sample.accepted && accepted && reviews.reviews.find(review => review.parser === node.parser && propertiesKey(review.properties) === propertiesKey(properties) && review.inputs.includes(sample.input));
        if (review) {
          const wrapped = parseOwnedCommand('probe ' + sample.input, { ...grammar, tree: { type: 'root', children: { probe: { type: 'literal', children: { value: { ...node, children: undefined, childOrder: undefined, redirect: undefined, executable: true } } } } } });
          if (!wrapped.schemaGaps?.length) { differences.push({ ...evidence, reason: '语法通过但没有发布结构未验证状态。' }); }
          else { reviewed.push({ ...evidence, stage: review.stage, reason: review.reason }); }
        } else { differences.push(evidence); }
      } else if (!accepted) {
        const wrapped = parseOwnedCommand('probe ' + sample.input, { ...grammar, tree: { type: 'root', children: { probe: { type: 'literal', children: { value: { ...node, children: undefined, childOrder: undefined, redirect: undefined, executable: true } } } } } });
        const publishedOffset = sample.errorOffset === undefined ? reader.cursor : (wrapped.findings[0]?.range.start ?? 6) - 6;
        const officialOffset = sample.errorOffset ?? sample.consumed;
        if (officialOffset >= 0 && publishedOffset !== officialOffset) {
          differences.push({ ...evidence, reason: '对外诊断位置与官方参数错误或尾随输入位置不一致。', publishedOffset, officialOffset });
        }
        if (reader.cursor !== sample.consumed || errorOffset !== sample.errorOffset) {
          recovery.push({ ...evidence, publishedOffset, officialOffset, reason: officialOffset < 0
            ? '官方异常不含上下文位置（-1）；宿主在当前参数范围内定位，不发布负坐标。'
            : '已核对官方异常位置或尾随输入边界；内部读取器保留失败扫描进度，供结构恢复使用。' });
        }
      }
    }
  }
  return { version: grammar.version, variants: seen.size, samples, differences, reviewed, recovery };
}
